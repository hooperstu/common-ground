import { useEffect, useRef, useState } from 'react'
import type { GeoJSONSource, Marker, StyleSpecification } from 'maplibre-gl'
import type { Feature } from 'geojson'
import { CONFIG } from '../config'
import { engine, type Leg, type Snapshot } from '../engine'
import { formatDuration } from '../lib/fairness'
import { greatCircle, initialsOf, Map as NoodleMap, textOn, type MapInstance, type Theme } from '../vendor/noodle'

/** Dark turns the tiles' light and dark round, and their hues back, so roads and names stay readable. */
const basemap = (theme: Theme): StyleSpecification => ({
  version: 8,
  sources: { osm: { type: 'raster', tiles: [CONFIG.tileUrl], tileSize: 256, maxzoom: 19, attribution: CONFIG.tileAttribution } },
  layers: [{
    id: 'osm', type: 'raster', source: 'osm',
    paint: theme === 'dark' ? { 'raster-brightness-min': 0.9, 'raster-brightness-max': 0.08, 'raster-hue-rotate': 180, 'raster-saturation': -0.4 } : {},
  }],
})

type Bounds = [[number, number], [number, number]]
const boundsOf = (points: [number, number][]): Bounds => {
  const x = points.map((p) => p[0]), y = points.map((p) => p[1])
  return [[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)]]
}
const move = () => ({ padding: 48, maxZoom: 12, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500 })

/** The line drawn for a leg: a flight follows the great circle. */
const pathOf = (leg: Leg): [number, number][] => leg.mode === 'fly'
  ? leg.coords.flatMap((p, i) => (i ? greatCircle(leg.coords[i - 1], p) : [p])) as [number, number][]
  : leg.coords

/* ---- Lines and the fair zone, as MapLibre layers ------------------------- */

const SOURCE = 'common-ground'
const CASING = 'white'
const DASH_PX = 14

/** Dashes in line widths. A shared car paints one stripe per person, longest first, so together they alternate. */
function dashOf(leg: Leg, stripe: number, width: number): number[] {
  if (!leg.exact && leg.mode !== 'fly') return [1, 3]
  if (leg.mode === 'fly') return [3, 1.5]
  if (leg.mode === 'transit') return [1, 1]
  if (leg.toMeetPoint) return [2, 1.5]
  const n = leg.colours.length
  return n > 1 && stripe < n - 1 ? [((stripe + 1) * DASH_PX) / width, ((n - 1 - stripe) * DASH_PX) / width] : [1, 0]
}

function features({ result, selected }: Snapshot): Feature[] {
  if (!result) return []
  const out: Feature[] = []
  if (result.zone) {
    const ring = result.zone.polygon.map(([lat, lng]) => [lng, lat])
    out.push({ type: 'Feature', properties: { kind: 'zone' }, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } })
  }
  for (const leg of result.legs) {
    const on = selected == null || leg.people.includes(selected)
    const top = selected != null && on
    const width = !leg.exact && leg.mode !== 'fly' ? 2.5 : leg.people.length > 1 ? 6 : 4
    const geometry = { type: 'LineString' as const, coordinates: pathOf(leg) }
    const base = { id: leg.id, person: leg.people[0], people: leg.people.join(','), opacity: on ? 1 : 0.25, top, width }
    if (leg.exact || leg.mode === 'fly') out.push({ type: 'Feature', properties: { ...base, kind: 'casing', width: width + 3 }, geometry })
    for (let i = leg.colours.length - 1; i >= 0; i--) {
      out.push({ type: 'Feature', properties: { ...base, kind: 'line', colour: leg.colours[i], order: leg.colours.length - i, dash: dashOf(leg, i, width).join(' ') }, geometry })
      if (!leg.exact) break // one thin line until the road route arrives
    }
  }
  return out
}

/** The dash pattern for each feature. MapLibre can't read an array from a property, so the patterns in use are listed. */
function dashExpression(list: Feature[]) {
  const used = [...new Set(list.map((f) => f.properties?.dash as string | undefined).filter((d) => d !== undefined))]
  const solid = ['literal', [1, 0]]
  return used.length ? ['match', ['get', 'dash'], ...used.flatMap((d) => [d, ['literal', d.split(' ').map(Number)]]), solid] : solid
}

function draw(map: MapInstance, state: Snapshot) {
  const list = features(state)
  const data = { type: 'FeatureCollection' as const, features: list }
  const source = map.getSource(SOURCE) as GeoJSONSource | undefined
  if (source) source.setData(data)
  else {
    map.addSource(SOURCE, { type: 'geojson', data })
    const zone = ['==', ['get', 'kind'], 'zone'] as never
    const ink = getComputedStyle(map.getContainer()).color
    map.addLayer({ id: 'cg-zone', type: 'fill', source: SOURCE, filter: zone, paint: { 'fill-color': ink, 'fill-opacity': 0.1 } })
    map.addLayer({ id: 'cg-zone-edge', type: 'line', source: SOURCE, filter: zone, paint: { 'line-color': ink, 'line-width': 1.5, 'line-dasharray': [4, 3] } })
    // The selected person's lines, casing and all, sit above everyone else's.
    for (const top of [false, true]) {
      const only = (kind: string) => ['all', ['==', ['get', 'kind'], kind], ['==', ['get', 'top'], top]] as never
      const paint = { 'line-width': ['get', 'width'], 'line-opacity': ['get', 'opacity'] } as never as { 'line-width': number }
      map.addLayer({ id: `cg-casing-${top}`, type: 'line', source: SOURCE, filter: only('casing'), layout: { 'line-join': 'round' }, paint: { ...paint, 'line-color': CASING } })
      map.addLayer({ id: `cg-line-${top}`, type: 'line', source: SOURCE, filter: only('line'), layout: { 'line-join': 'round', 'line-sort-key': ['get', 'order'] as never }, paint: { ...paint, 'line-color': ['get', 'colour'] as never } })
    }
  }
  const dash = dashExpression(list)
  for (const top of [false, true]) map.setPaintProperty(`cg-line-${top}`, 'line-dasharray', dash as never)
}

/* ---- Pins, as elements over the map --------------------------------------- */

type Pin = { marker: Marker; el: HTMLElement }
const PIN = 'flex items-center justify-center rounded-full font-semibold shadow-elevation-2'

/** Keeps one marker per key, made on first sight and removed when it is no longer listed. */
function usePins() {
  const pins = useRef(new Map<string, Pin>())
  return {
    clear: () => { pins.current.forEach((p) => p.marker.remove()); pins.current.clear() },
    sync(map: MapInstance, make: typeof Marker, list: { key: string; lat: number; lng: number; create: (el: HTMLElement) => void; update: (el: HTMLElement) => void; onMoved?: (lat: number, lng: number) => void }[]) {
      const live = new Set(list.map((p) => p.key))
      for (const [key, pin] of pins.current) if (!live.has(key)) { pin.marker.remove(); pins.current.delete(key) }
      for (const p of list) {
        let pin = pins.current.get(p.key)
        if (!pin) {
          const el = document.createElement('div')
          p.create(el)
          const marker = new make({ element: el, draggable: !!p.onMoved }).setLngLat([p.lng, p.lat]).addTo(map)
          if (p.onMoved) marker.on('dragend', () => { const at = marker.getLngLat(); p.onMoved!(at.lat, at.lng) })
          pin = { marker, el }
          pins.current.set(p.key, pin)
        }
        pin.marker.setLngLat([p.lng, p.lat])
        p.update(pin.el)
      }
    },
  }
}

const STAR = '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 2.5l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.5l-5.9 3.2 1.2-6.6L2.5 9.5l6.6-.9z"/></svg>'
const CAR = '<svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h15l-4-4M20 16H5l4 4"/></svg>'

export function MeetingMap({ state }: { state: Snapshot }) {
  const [ready, setReady] = useState<{ map: MapInstance; Marker: typeof Marker } | null>(null)
  const latest = useRef(state)
  latest.current = state
  const pins = usePins()
  const { people, result, selected } = state

  const onReady = async (map: MapInstance) => {
    const { Marker } = await import('maplibre-gl')
    // A theme change brings a new style, without our layers.
    map.on('style.load', () => draw(map, latest.current))
    map.on('click', (e) => {
      const hit = map.queryRenderedFeatures([[e.point.x - 4, e.point.y - 4], [e.point.x + 4, e.point.y + 4]], { layers: ['cg-line-true', 'cg-line-false'].filter((id) => map.getLayer(id)) })[0]
      const chosen = latest.current.selected
      const onIt = hit && chosen != null && String(hit.properties.people).split(',').includes(String(chosen))
      if (hit ? true : chosen != null) engine.select(hit && !onIt ? Number(hit.properties.person) : null)
    })
    setReady({ map, Marker })
  }

  useEffect(() => {
    if (!ready) return
    const { map } = ready
    if (map.isStyleLoaded() || map.getSource(SOURCE)) draw(map, state)
    else map.once('idle', () => draw(map, latest.current))
    pins.sync(map, ready.Marker, [
      ...people.map((p) => ({
        key: `person ${p.id}`, lat: p.lat, lng: p.lng,
        create: (el: HTMLElement) => {
          el.className = `${PIN} size-7 cursor-grab border-2 border-surface-3 text-2xs`
          el.addEventListener('click', (e) => { e.stopPropagation(); engine.select(latest.current.selected === p.id ? null : p.id) })
        },
        update: (el: HTMLElement) => {
          el.textContent = initialsOf(p.name)
          el.title = `${p.name}, ${p.label}`
          el.style.background = p.color
          el.style.color = textOn(p.color)
        },
        onMoved: (lat: number, lng: number) => engine.movePerson(p.id, lat, lng),
      })),
      ...(result?.meetPoints ?? []).map((m) => ({
        key: `pickup ${m.id}`, lat: m.lat, lng: m.lng,
        create: (el: HTMLElement) => { el.className = `${PIN} size-6 border-3 bg-surface-3 text-fg`; el.innerHTML = CAR },
        update: (el: HTMLElement) => { el.style.borderColor = m.driver.color; el.title = `${m.stops > 1 ? `Stop ${m.stop} of ${m.stops}: ` : ''}${m.driver.name} collects ${m.people.map((p) => p.name).join(', ')}` },
      })),
      ...(result ? [{
        key: 'meeting point', ...result.point,
        create: (el: HTMLElement) => { el.className = `${PIN} size-9 border-2 border-primary-fg bg-primary text-primary-fg`; el.innerHTML = STAR },
        update: (el: HTMLElement) => { el.title = 'Meeting point' },
      }] : []),
    ])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, state])

  useEffect(() => () => pins.clear(), []) // eslint-disable-line react-hooks/exhaustive-deps

  // Someone was added or removed: show everyone.
  const ids = people.map((p) => p.id).join()
  useEffect(() => {
    if (!ready || !people.length) return
    ready.map.fitBounds(boundsOf(people.map((p) => [p.lng, p.lat])), move())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, ids])

  // Someone was selected: show their whole journey.
  useEffect(() => {
    const mine = result?.legs.filter((l) => l.people.includes(selected!)).flatMap(pathOf)
    if (ready && selected != null && mine?.length) ready.map.fitBounds(boundsOf(mine), move())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, selected])

  const name = result?.town
  return (
    <div className="relative h-full">
      <NoodleMap
        className="h-full" height="100%" style={basemap} center={[-2.5, 54.2]} zoom={5} legend={false}
        label={name ? `The fairest meeting point is ${name}` : 'Where everyone is'} onReady={(map) => void onReady(map)}
      />
      {result && (
        <p aria-live="polite" className="pointer-events-none absolute top-2 left-1/2 z-(--layer-sticky) m-0 max-w-[calc(100%-6rem)] -translate-x-1/2 truncate rounded-sm border border-line-strong bg-surface-3 px-3 py-1.5 text-xs text-fg shadow-elevation-2" data-numeric>
          {name && <strong className="font-semibold">{name} · </strong>}
          average {formatDuration(result.average)}<span className="max-sm:hidden"> · longest {formatDuration(result.longest)}</span>
        </p>
      )}
    </div>
  )
}
