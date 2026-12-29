import { useEffect, useRef, useState } from 'react'
import type { Feature } from 'geojson'
import type { GeoJSONSource, Marker } from 'maplibre-gl'
import { basemap, boundsOf, move, PIN, usePins } from '../components/mapParts'
import { formatDuration } from '../lib/fairness'
import { Map as NoodleMap, textOn, type MapInstance } from '../vendor/noodle'
import { logistics, placeOf, type Snapshot } from './engine'

const SOURCE = 'logistics'
const LINE = 'logistics-line'

function features({ plan, selected }: Snapshot): Feature[] {
  return (plan?.routes ?? []).map((r) => ({
    type: 'Feature',
    properties: { id: r.id, colour: r.color, exact: r.exact, opacity: selected && selected !== r.id ? 0.25 : 1, order: selected === r.id ? 1 : 0 },
    geometry: { type: 'LineString', coordinates: r.coords },
  }))
}

function draw(map: MapInstance, state: Snapshot) {
  const data = { type: 'FeatureCollection' as const, features: features(state) }
  const source = map.getSource(SOURCE) as GeoJSONSource | undefined
  if (source) return void source.setData(data)
  map.addSource(SOURCE, { type: 'geojson', data })
  const layout = { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': ['get', 'order'] } as never
  const opacity = ['get', 'opacity'] as never
  const exact = (is: boolean) => ['==', ['get', 'exact'], is] as never
  map.addLayer({ id: 'logistics-casing', type: 'line', source: SOURCE, filter: exact(true), layout, paint: { 'line-color': 'white', 'line-width': 7, 'line-opacity': opacity } })
  map.addLayer({ id: LINE, type: 'line', source: SOURCE, filter: exact(true), layout, paint: { 'line-color': ['get', 'colour'] as never, 'line-width': 4, 'line-opacity': opacity } })
  // Straight, dotted lines until the road route arrives.
  map.addLayer({ id: 'logistics-draft', type: 'line', source: SOURCE, filter: exact(false), paint: { 'line-color': ['get', 'colour'] as never, 'line-width': 2.5, 'line-opacity': opacity, 'line-dasharray': [1, 3] } })
}

const HOME = '<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7M5 10v10h14V10"/></svg>'

export function LogisticsMap({ state }: { state: Snapshot }) {
  const [ready, setReady] = useState<{ map: MapInstance; Marker: typeof Marker } | null>(null)
  const latest = useRef(state)
  latest.current = state
  const pins = usePins()
  const { bases, stops, plan, selected } = state

  const onReady = async (map: MapInstance) => {
    const { Marker } = await import('maplibre-gl')
    // A theme change brings a new style, without our layers.
    map.on('style.load', () => draw(map, latest.current))
    map.on('click', (e) => {
      if (!map.getLayer(LINE)) return
      const hit = map.queryRenderedFeatures([[e.point.x - 4, e.point.y - 4], [e.point.x + 4, e.point.y + 4]], { layers: [LINE] })[0]
      const id = hit ? String(hit.properties.id) : null
      logistics.select(id === latest.current.selected ? null : id)
    })
    setReady({ map, Marker })
  }

  useEffect(() => {
    if (!ready) return
    const { map } = ready
    if (map.isStyleLoaded() || map.getSource(SOURCE)) draw(map, state)
    else map.once('idle', () => draw(map, latest.current))
    const visits = new Map(plan?.routes.flatMap((r) => r.stops.map((s, i) => [s.entry.id, { route: r, order: i + 1 }] as const)))
    pins.sync(map, ready.Marker, [
      ...stops.flatMap((e) => {
        const place = placeOf(e)
        if (!place) return []
        const visit = visits.get(e.id)
        return [{
          key: `stop ${e.id}`, lat: place.lat, lng: place.lng,
          create: (el: HTMLElement) => {
            el.className = `${PIN} size-6 cursor-pointer border-2 border-surface-3 text-2xs`
            el.addEventListener('click', (click) => {
              click.stopPropagation()
              const route = latest.current.plan?.routes.find((r) => r.stops.some((s) => s.entry.id === e.id))
              logistics.select(!route || route.id === latest.current.selected ? null : route.id)
            })
          },
          update: (el: HTMLElement) => {
            el.textContent = visit ? String(visit.order) : '–'
            el.title = visit ? `Vehicle ${visit.route.number}, stop ${visit.order}: ${e.text}` : e.text
            el.classList.toggle('bg-surface-3', !visit)
            el.classList.toggle('text-fg', !visit)
            el.style.background = visit?.route.color ?? ''
            el.style.color = visit ? textOn(visit.route.color) : ''
            el.style.opacity = visit && selected && selected !== visit.route.id ? '0.35' : '1'
          },
        }]
      }),
      ...bases.flatMap((e) => {
        const place = placeOf(e)
        return place ? [{
          key: `base ${e.id}`, lat: place.lat, lng: place.lng,
          create: (el: HTMLElement) => { el.className = `${PIN} size-8 border-2 border-primary-fg bg-primary text-primary-fg`; el.innerHTML = HOME },
          update: (el: HTMLElement) => { el.title = `Base: ${e.text}` },
        }] : []
      }),
    ])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, state])

  useEffect(() => () => pins.clear(), []) // eslint-disable-line react-hooks/exhaustive-deps

  // A place was added, moved or removed: show them all.
  const points = [...bases, ...stops].flatMap((e) => { const p = placeOf(e); return p ? [[p.lng, p.lat] as [number, number]] : [] })
  const key = points.join()
  useEffect(() => {
    if (ready && points.length) ready.map.fitBounds(boundsOf(points), move())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key])

  // A vehicle was selected: show its whole route.
  useEffect(() => {
    const route = plan?.routes.find((r) => r.id === selected)
    if (ready && route) ready.map.fitBounds(boundsOf(route.coords), move())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, selected])

  const longest = Math.max(0, ...(plan?.routes ?? []).map((r) => r.totalSeconds))
  return (
    <div className="relative h-full">
      <NoodleMap className="h-full" height="100%" style={basemap} center={[-2.5, 54.2]} zoom={5} legend={false} label="Vehicle routes" onReady={(map) => void onReady(map)} />
      {!!plan?.routes.length && (
        <p aria-live="polite" className="pointer-events-none absolute top-2 left-1/2 z-(--layer-sticky) m-0 max-w-[calc(100%-6rem)] -translate-x-1/2 truncate rounded-sm border border-line-strong bg-surface-3 px-3 py-1.5 text-xs text-fg shadow-elevation-2" data-numeric>
          <strong className="font-semibold">{plan.routes.length} {plan.routes.length === 1 ? 'vehicle' : 'vehicles'}</strong>
          {' · '}{formatDuration(plan.routes.reduce((a, r) => a + r.driveSeconds, 0))} driving<span className="max-sm:hidden"> · all done in {formatDuration(longest)}</span>
        </p>
      )}
    </div>
  )
}
