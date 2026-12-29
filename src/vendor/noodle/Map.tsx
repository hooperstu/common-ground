import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import clsx from 'clsx'
import { MapPinOff } from 'lucide-react'
import type { GeoJSONSource, LngLatBoundsLike, MapGeoJSONFeature, MapLibreMap, MapMouseEvent } from 'maplibre-gl'
// MapLibre finds its worker next to its own module, which Vite's dependency
// pre-bundling breaks. Let Vite bundle the worker and hand MapLibre the URL.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { GeoJSON } from 'geojson'
import { useBrand, useTheme, type Theme } from './theme'
import { htmlLabels, resolveMapStyle, streetNames, type MapStyle } from './mapStyle'
import { chartColors, textOn, type ChartColors } from './chartTheme'
import { NonIdealState } from './Callout'
import { Legend, Swatch } from './Tag'
import { Switch } from './Toggles'
import { Slider } from './Slider'
import { buildLayer, describeLayerFeature, formatMapValue, hitPrefix, layerKey, parseHit, type BuiltLayer, type MapHit, type MapLayerKey, type MapLayerSpec } from './mapLayers'

export type { MapLibreMap as MapInstance }
export type { MapStyle }

/** MapLibre is large: load it once, on first use, in its own chunk. */
let lib: Promise<typeof import('maplibre-gl')> | undefined
function loadMaplibre() {
  lib ??= import('maplibre-gl').then((m) => {
    m.setWorkerUrl(workerUrl)
    return m
  })
  return lib
}

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

/** GeoJSON that swaps with the zoom level. Make one with geojsonByZoom(). */
export type GeoJSONByZoom = {
  kind: 'geojson-by-zoom'
  /** The URL for a zoom level (floored and clamped to minZoom..maxZoom). */
  url: (zoom: number) => string
  /** Point a GeoJSON source of any MapLibre map at it: sets the data now and on every zoomend. Returns an unbind function. */
  bind: (map: MapLibreMap, sourceId: string) => () => void
}

/** Where a layer's features come from: GeoJSON, a URL the app serves, or per-zoom GeoJSON. */
export type MapData = GeoJSON | string | GeoJSONByZoom

export type MapChoropleth = {
  source: MapData
  /** Values keyed by this feature property. Default 'id'. */
  idProperty?: string
  /** Feature property shown as the name in the tooltip. Default 'name'. */
  nameProperty?: string
  /** The value for each feature id. Features without one are drawn as "No data". */
  values: Record<string, number>
  /** 'sequential' (magnitude, light to dark) or 'diverging' (below and above a midpoint). Default 'sequential'. */
  scale?: 'sequential' | 'diverging'
  /** [low, high]. Default: the values' range; for diverging, symmetric around 0. The midpoint of a diverging scale is the middle of the domain. */
  domain?: [number, number]
  /** Number of colour bands. Default 5. Diverging scales use an odd number (4 becomes 5). */
  steps?: 3 | 4 | 5 | 7
  /** What the value is, e.g. "Children per woman". Heads the legend and labels the tooltip. */
  label?: string
  /** Formats values in the legend and tooltip. */
  format?: (value: number) => string
}

export type MapPoints = {
  data: MapData
  /** A colour MapLibre can read: take it from useChartColors(). Default: the first categorical colour. */
  color?: string
  /** Radius in px. Default 5. */
  radius?: number
  idProperty?: string
  nameProperty?: string
  /** Feature property shown as the value in the tooltip. */
  valueProperty?: string
  /** Legend entry for the points, e.g. "Depots". */
  label?: string
  format?: (value: number) => string
}

/**
 * A time slider under the map that filters features by a numeric property
 * (a year, or epoch milliseconds): 'cumulative' shows everything up to the
 * slider's time, 'window' only the last `window` before it. Play steps
 * through the times; it never starts by itself.
 */
export type MapTimeline = {
  /** Feature property holding the time, as a number. Features without a number in it are always shown. */
  property: string
  /** First and last time on the slider. */
  range: [number, number]
  /** Distance between times on the slider, and how far each play step moves. Default 1. */
  step?: number
  /** 'cumulative' (up to the time, default) or 'window' (the `window` before it, up to and including the time). */
  mode?: 'cumulative' | 'window'
  /** Width of the window in property units. Default `step`. */
  window?: number
  /** Ids of the `layers` entries to filter, and 'points' for the points prop. Default: every `layers` entry and points. */
  layers?: string[]
  /** The slider's name, e.g. "Year". Default "Time". */
  label?: string
  /** Text for a time, shown and read out, e.g. (t) => new Date(t).getUTCFullYear(). */
  format?: (value: number) => string
  /** The time shown, if you keep it. Default (uncontrolled): the end of the range, so everything shows. */
  value?: number
  /** Every change: drag, key and each play step. */
  onChange?: (value: number) => void
  /** Time on each step while playing, in ms. Default 1000. */
  playInterval?: number
}

/** The MapLibre filter that keeps features at `t` on a timeline (and those with no time). */
export function timelineFilter(tl: Pick<MapTimeline, 'property' | 'mode' | 'window' | 'step'>, t: number): unknown[] {
  const time = ['get', tl.property]
  const upTo = ['<=', time, t]
  const inTime = tl.mode === 'window' ? ['all', ['>', time, t - (tl.window ?? tl.step ?? 1)], upTo] : upTo
  return ['any', ['!=', ['typeof', time], 'number'], inTime]
}

/** Whether a feature is shown at `t` on a timeline: the same rule as timelineFilter, in JS. */
export function inTimeline(tl: Pick<MapTimeline, 'property' | 'mode' | 'window' | 'step'>, t: number, properties: Record<string, unknown> | null | undefined): boolean {
  const v = properties?.[tl.property]
  if (typeof v !== 'number') return true
  if (v > t) return false
  return tl.mode !== 'window' || v > t - (tl.window ?? tl.step ?? 1)
}

/** Which layer a feature is in: 'choropleth' or 'points' (the Map's own props), or the id of a `layers` entry. */
export type MapLayer = 'choropleth' | 'points' | (string & {})

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/**
 * GeoJSON served per zoom level, e.g. geojsonByZoom('/tiles/world/geojson/countries/{z}.json', { maxZoom: 6 }).
 * Pass it as a choropleth `source` or points `data`; the Map swaps the data on zoomend.
 * With your own MapLibre map, call `.bind(map, sourceId)` on it after adding a GeoJSON source.
 */
export function geojsonByZoom(template: string, { minZoom = 0, maxZoom = 22 }: { minZoom?: number; maxZoom?: number } = {}): GeoJSONByZoom {
  const url = (zoom: number) => template.replaceAll('{z}', String(Math.min(maxZoom, Math.max(minZoom, Math.floor(zoom)))))
  return {
    kind: 'geojson-by-zoom',
    url,
    bind(map, sourceId) {
      let current = ''
      const update = () => {
        const next = url(map.getZoom())
        if (next === current) return
        current = next
        ;(map.getSource(sourceId) as GeoJSONSource | undefined)?.setData(next)
      }
      update()
      map.on('zoomend', update)
      return () => {
        map.off('zoomend', update)
      }
    },
  }
}

const isByZoom = (d: MapData): d is GeoJSONByZoom => typeof d === 'object' && (d as GeoJSONByZoom).kind === 'geojson-by-zoom'
const initialData = (d: MapData, zoom: number) => (isByZoom(d) ? d.url(zoom) : (d as GeoJSON | string))

/** Bounding box [[w, s], [e, n]] of GeoJSON objects (URLs are skipped: pass `bounds` for those). */
function dataBounds(...data: (MapData | undefined)[]): [[number, number], [number, number]] | undefined {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity
  const walk = (c: unknown): void => {
    if (!Array.isArray(c)) return
    if (typeof c[0] === 'number') {
      const [x, y] = c as number[]
      if (x < w) w = x
      if (x > e) e = x
      if (y < s) s = y
      if (y > n) n = y
      return
    }
    for (const x of c) walk(x)
  }
  const visit = (g: any): void => {
    if (!g) return
    if (g.type === 'FeatureCollection') g.features.forEach(visit)
    else if (g.type === 'Feature') visit(g.geometry)
    else if (g.type === 'GeometryCollection') g.geometries.forEach(visit)
    else walk(g.coordinates)
  }
  for (const d of data) if (d && typeof d === 'object' && !isByZoom(d)) visit(d)
  return w <= e && s <= n ? [[w, s], [e, n]] : undefined
}

const fmt = formatMapValue

/** Indices into the 7-step sequential / diverging sets for each band count (symmetric, so diverging keeps its grey middle). */
const STEP_INDEX: Record<3 | 4 | 5 | 7, number[]> = { 3: [0, 3, 6], 4: [0, 2, 4, 6], 5: [0, 1, 3, 5, 6], 7: [0, 1, 2, 3, 4, 5, 6] }

/** The colour bands of a choropleth: [from, to) and colour, low to high. */
export function choroplethBands(c: MapChoropleth, k: ChartColors) {
  const diverging = c.scale === 'diverging'
  const steps = diverging && c.steps === 4 ? 5 : c.steps ?? 5
  const palette = diverging ? k.diverging : k.sequential
  const vals = Object.values(c.values).filter(Number.isFinite)
  let [lo, hi] = c.domain ?? (vals.length ? [Math.min(...vals), Math.max(...vals)] : [0, 1])
  if (!c.domain && diverging) {
    const m = Math.max(Math.abs(lo), Math.abs(hi)) || 1
    ;[lo, hi] = [-m, m]
  }
  if (hi === lo) hi = lo + 1
  const width = (hi - lo) / steps
  const bands = STEP_INDEX[steps].map((idx, i) => ({ from: lo + i * width, to: lo + (i + 1) * width, color: palette[idx] }))
  const colorOf = (v: number) => bands[Math.min(steps - 1, Math.max(0, Math.floor((v - lo) / width)))].color
  return { bands, colorOf, noData: k.surface2 }
}


/* ------------------------------------------------------------------ */
/* Layers                                                              */
/* ------------------------------------------------------------------ */

const SRC = { choropleth: 'noodle-choropleth', points: 'noodle-points' } as const
const LEGACY_LAYERS = ['noodle-choropleth-fill', 'noodle-choropleth-line', 'noodle-points'] as const

/** Selected, then hovered, then resting (feature-state). */
const byState = (selected: unknown, hover: unknown, rest: unknown) => [
  'case', ['boolean', ['feature-state', 'selected'], false], selected, ['boolean', ['feature-state', 'hover'], false], hover, rest,
]

type Latest = {
  choropleth?: MapChoropleth
  points?: MapPoints
  layers?: MapLayerSpec[]
  hidden: Set<string>
  selected?: string[]
  k: ChartColors
  onFeatureClick?: (id: string, layer: MapLayer, hit: MapHit) => void
  onFeatureHover?: (hit: MapHit | null) => void
  onSelect?: (hit: MapHit) => void
  onReady?: (map: MapLibreMap) => void
  onUnavailable?: () => void
  tintBackground: boolean
  timeline?: MapTimeline
  time?: number
  projection: 'mercator' | 'globe'
}

/** A MapLibre layer that answers hover and click: its source, hit prefix and how to describe a feature. */
type Hittable = { source: string; prefix: string; layer: string; describe: (f: MapGeoJSONFeature) => MapHit; cluster?: boolean }

type Applied = { unbind: (() => void)[]; built: BuiltLayer[]; hittable: globalThis.Map<string, Hittable>; timed?: boolean }

function describeLegacy(f: MapGeoJSONFeature, layer: 'choropleth' | 'points', { choropleth, points }: Latest): MapHit {
  const p = (f.properties ?? {}) as Record<string, unknown>
  if (layer === 'choropleth' && choropleth) {
    const id = String(p[choropleth.idProperty ?? 'id'] ?? f.id ?? '')
    const v = choropleth.values[id]
    const value = Number.isFinite(v) ? v : undefined
    return { hit: `place:${id}`, id, layer, name: String(p[choropleth.nameProperty ?? 'name'] ?? id), value, valueText: value === undefined ? 'No data' : fmt(choropleth.format, value), valueLabel: choropleth.label ?? 'Value', properties: p }
  }
  const id = String(p[points?.idProperty ?? 'id'] ?? f.id ?? '')
  const raw = points?.valueProperty ? p[points.valueProperty] : undefined
  const value = typeof raw === 'number' ? raw : undefined
  const valueText = value !== undefined ? fmt(points?.format, value) : raw != null ? String(raw) : undefined
  return { hit: `pt:${id}`, id, layer, name: String(p[points?.nameProperty ?? 'name'] ?? id), value, valueText, valueLabel: points?.label ?? 'Value', properties: p }
}

/** Adds (or re-adds) the choropleth, points and `layers`. */
function applyLayers(map: MapLibreMap, latest: Latest, previous: Applied | undefined): Applied {
  const { choropleth, points, layers = [], k, tintBackground, hidden } = latest
  for (const b of previous?.built ?? []) for (const l of [...b.layers].reverse()) if (map.getLayer(l.id)) map.removeLayer(l.id)
  for (const b of previous?.built ?? []) if (map.getSource(b.sourceId)) map.removeSource(b.sourceId)
  for (const id of LEGACY_LAYERS) if (map.getLayer(id)) map.removeLayer(id)
  for (const id of Object.values(SRC)) if (map.getSource(id)) map.removeSource(id)
  if (tintBackground && map.getLayer('background')) map.setPaintProperty('background', 'background-color', k.surface)
  // Data goes under the basemap's place names.
  const beforeId = map.getStyle().layers.find((l) => l.type === 'symbol')?.id
  const unbind: (() => void)[] = []
  const hittable = new globalThis.Map<string, Hittable>()
  const zoom = map.getZoom()

  if (choropleth) {
    const idProp = choropleth.idProperty ?? 'id'
    const { colorOf, noData } = choroplethBands(choropleth, k)
    const pairs = Object.entries(choropleth.values).filter(([, v]) => Number.isFinite(v)).flatMap(([id, v]) => [id, colorOf(v)])
    const fill = pairs.length ? ['match', ['to-string', ['get', idProp]], ...pairs, noData] : noData
    map.addSource(SRC.choropleth, { type: 'geojson', data: initialData(choropleth.source, zoom) as never, promoteId: idProp })
    map.addLayer({ id: 'noodle-choropleth-fill', type: 'fill', source: SRC.choropleth, paint: { 'fill-color': fill as never, 'fill-opacity': 0.9 } }, beforeId)
    map.addLayer({
      id: 'noodle-choropleth-line',
      type: 'line',
      source: SRC.choropleth,
      paint: { 'line-color': byState(k.fg, k.fg, k.surface) as never, 'line-width': byState(3, 2, 0.75) as never },
    }, beforeId)
    if (isByZoom(choropleth.source)) unbind.push(choropleth.source.bind(map, SRC.choropleth))
    hittable.set('noodle-choropleth-fill', { source: SRC.choropleth, prefix: 'place', layer: 'choropleth', describe: (f) => describeLegacy(f, 'choropleth', latest) })
  }

  const built = layers.map((l) => buildLayer(l, k))
  for (const b of built) {
    map.addSource(b.sourceId, { ...b.source, data: initialData(b.source.data as MapData, zoom) } as never)
    for (const l of b.layers) {
      const visibility = hidden.has(b.spec.id) ? 'none' : 'visible'
      map.addLayer({ ...l, layout: { ...l.layout, visibility } } as never, l.type === 'circle' ? undefined : beforeId)
    }
    for (const id of b.hitLayers) {
      const cluster = id === b.clusterLayer
      hittable.set(id, { source: b.sourceId, prefix: cluster ? 'pts' : hitPrefix(b.spec), layer: b.spec.id, cluster, describe: (f) => describeLayerFeature(b, f, cluster) })
    }
    if (b.clusterLayer) {
      const fill = (b.layers.find((l) => l.id === b.clusterLayer)?.paint?.['circle-color'] as string) ?? k.categorical[0]
      unbind.push(htmlLabels(map, { layer: b.clusterLayer, text: (f) => String(f.properties?.point_count_abbreviated ?? f.properties?.point_count ?? ''), color: () => textOn(fill) }))
    }
    const src = b.spec.data as MapData
    if (typeof src === 'object' && isByZoom(src)) unbind.push(src.bind(map, b.sourceId))
  }

  if (points) {
    map.addSource(SRC.points, { type: 'geojson', data: initialData(points.data, zoom) as never, promoteId: points.idProperty ?? 'id' })
    map.addLayer({
      id: 'noodle-points',
      type: 'circle',
      source: SRC.points,
      paint: {
        'circle-color': points.color ?? k.categorical[0],
        'circle-radius': points.radius ?? 5,
        'circle-opacity': 0.9,
        // A surface ring keeps overlapping points apart; hover and selection ring in the text colour.
        'circle-stroke-color': byState(k.fg, k.fg, k.surface) as never,
        'circle-stroke-width': byState(3, 2, 1.5) as never,
      },
    })
    if (isByZoom(points.data)) unbind.push(points.data.bind(map, SRC.points))
    hittable.set('noodle-points', { source: SRC.points, prefix: 'pt', layer: 'points', describe: (f) => describeLegacy(f, 'points', latest) })
  }
  const names = streetNames(map)
  if (names) unbind.push(names)
  applySelection(map, latest.selected, hittable)
  const result = { unbind, built, hittable }
  applyTime(map, latest, result)
  return result
}

/**
 * Filters the timeline's layers to the current time: a layer filter (kept with
 * the layer's own), and for a clustered layer of GeoJSON objects, the source's
 * data, so the counts are of the features shown.
 */
function applyTime(map: MapLibreMap, latest: Latest, applied: Applied) {
  const { timeline: tl, time } = latest
  // No timeline now or before: leave every filter as built.
  if (!tl && !applied.timed) return
  applied.timed = Boolean(tl)
  const on = (id: string) => Boolean(tl && time !== undefined && (!tl.layers || tl.layers.includes(id)))
  const own = (f: unknown) => (f === undefined ? [] : [f])
  for (const b of applied.built) {
    const active = on(b.spec.id)
    const timed = active ? timelineFilter(tl!, time!) : undefined
    const data = b.spec.data as MapData
    const clusteredObject = Boolean(b.clusterLayer) && typeof data === 'object' && !isByZoom(data)
    if (clusteredObject) {
      const src = map.getSource(b.sourceId) as GeoJSONSource | undefined
      const fc = data as GeoJSON
      const next = active && fc.type === 'FeatureCollection' ? { ...fc, features: fc.features.filter((f) => inTimeline(tl!, time!, f.properties)) } : fc
      src?.setData(next as never)
      continue
    }
    for (const l of b.layers) {
      if (!map.getLayer(l.id)) continue
      const parts = [...own(l.filter), ...(timed ? [timed] : [])]
      map.setFilter(l.id, (parts.length === 0 ? null : parts.length === 1 ? parts[0] : ['all', ...parts]) as never)
    }
  }
  if (map.getLayer('noodle-points')) map.setFilter('noodle-points', (on('points') ? timelineFilter(tl!, time!) : null) as never)
}

/** Marks the features named by hit ids as selected (feature-state), on every source with that prefix. */
function applySelection(map: MapLibreMap, selected: string[] | undefined, hittable: globalThis.Map<string, Hittable>) {
  const sources = new globalThis.Map<string, Set<string>>()
  for (const h of hittable.values()) if (!h.cluster) (sources.get(h.prefix) ?? sources.set(h.prefix, new Set()).get(h.prefix)!).add(h.source)
  for (const set of sources.values()) for (const source of set) if (map.getSource(source)) map.removeFeatureState({ source })
  for (const hit of selected ?? []) {
    const [prefix, id] = parseHit(hit)
    for (const source of sources.get(prefix) ?? []) if (map.getSource(source)) map.setFeatureState({ source, id }, { selected: true })
  }
}

/** Whether two basemaps are the same one, so an object written inline in JSX doesn't reload the map on every render. */
const sameStyle = (a: MapStyle | undefined, b: MapStyle | undefined) =>
  a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b))

/** How long the tip waits before it goes or changes, so the pointer can travel onto it (ms). */
const TIP_GRACE = 300
/** How far the pointer goes on one feature before the tip moves to it (px). */
const TIP_REACH = 80

type Hover = { x: number; y: number; flip: boolean; hit: MapHit }

/* ------------------------------------------------------------------ */
/* Key                                                                 */
/* ------------------------------------------------------------------ */

/** One layer's key: bands, categories, a ramp, proportional circles or widths. */
function LayerKeyView({ k, color }: { k: MapLayerKey; color: string }) {
  if (k.shape === 'ramp') {
    return (
      <div className="flex items-center gap-1.5 text-2xs text-fg-muted">
        <span>Fewer</span>
        <span className="flex" aria-hidden>
          {k.items.map((i, n) => <Swatch key={n} color={i.color} />)}
        </span>
        <span>More</span>
      </div>
    )
  }
  // A single-colour layer's swatch sits in the heading (see the key below), so it isn't listed twice.
  const items = k.items.length === 1 && k.items[0].label === k.label ? [] : k.items
  return (
    <div className="flex flex-col gap-1">
      {items.length > 0 && (
        <ul aria-label="Legend" className="flex flex-col gap-0.5 text-2xs text-fg-muted">
          {items.map((i) => (
            <li key={i.label} className="flex items-center gap-1.5">
              {k.shape === 'line'
                ? <span aria-hidden className="inline-block h-0.5 w-4 shrink-0 rounded-full" style={{ background: i.color }} />
                : <Swatch color={i.color} shape={k.shape === 'round' ? 'round' : 'square'} />}
              {i.label}
            </li>
          ))}
        </ul>
      )}
      {k.sizes && (
        <ul aria-label="Circle sizes" className="flex items-end gap-3 text-2xs text-fg-muted" data-numeric>
          {k.sizes.map((s) => (
            <li key={s.label} className="flex items-center gap-1.5">
              <svg aria-hidden width={s.radius * 2 + 2} height={s.radius * 2 + 2} className="shrink-0">
                <circle cx={s.radius + 1} cy={s.radius + 1} r={s.radius} fill="none" stroke={color} strokeWidth={1} />
              </svg>
              {s.label}
            </li>
          ))}
        </ul>
      )}
      {k.widths && (
        <ul aria-label="Line widths" className="flex flex-col gap-1 text-2xs text-fg-muted" data-numeric>
          {k.widths.map((w) => (
            <li key={w.label} className="flex items-center gap-1.5">
              <span aria-hidden className="inline-block w-4 shrink-0 rounded-full" style={{ height: Math.max(1, w.width), background: color }} />
              {w.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Map                                                                 */
/* ------------------------------------------------------------------ */

/**
 * A pannable map on MapLibre, coloured with the chart tokens: a choropleth
 * (values by feature id, banded on the sequential or diverging set), points,
 * and any number of `layers` (areas, points sized and coloured by value or
 * category, clusters, lines, great-circle arcs, heat), each with its own key
 * and switch bottom left. A hover tooltip and onFeatureHover; a click or
 * Enter selects by hit id ('place:FRA', 'pt:DEP-01'); `selected` marks hits.
 *
 * The basemap is `style`: 'blank' (no tiles), 'outline' (the bundled world
 * basemap: Natural Earth countries in the theme's colours, loaded with the map,
 * nothing fetched from another host), or a style URL or object the app serves
 * itself. With no `style` it is the theme's --map-style token: "blank" in a
 * release; Noodle's own sites set it to "outline". Follows the theme and
 * brand, resizes with its container, is removed on unmount.
 * Focus the map and use the arrow keys to pan and + / - to zoom; Tab on to the
 * feature list and use the arrow keys and Enter to pick a feature.
 */
export function Map({
  label, height = 380, style, choropleth, points, layers, bounds, center, zoom, fitToData = true, onFeatureClick, onFeatureHover, onSelect, selected,
  onReady, onUnavailable, cooperativeGestures = false, legend = true, zoomButtons = true, scaleBar = false, fullscreen = false, projection = 'mercator', timeline, className,
}: {
  /** Accessible name: what the map shows. Say the finding. */
  label: string
  /** Height of the map in px, or any CSS length. */
  height?: number | string
  /** The basemap: 'blank', 'outline' (bundled), or a style URL or object you serve. A function gets the theme, so your own light and dark basemaps can follow it. A new value swaps the basemap and keeps the view and the data. Default: the --map-style token. */
  style?: MapStyle | ((theme: Theme) => MapStyle)
  choropleth?: MapChoropleth
  points?: MapPoints
  /** Layers drawn above the choropleth, bottom to top, each with a key and a switch (bottom left). See MapLayerSpec. */
  layers?: MapLayerSpec[]
  /** Fits the map to [[west, south], [east, north]] on load and whenever it changes. */
  bounds?: LngLatBoundsLike
  center?: [number, number]
  zoom?: number
  /** With no bounds or center, start fitted to the GeoJSON passed as objects. Default true. */
  fitToData?: boolean
  /** A feature was clicked or picked with Enter: its id (idProperty), its layer and the hit. */
  onFeatureClick?: (id: string, layer: MapLayer, hit: MapHit) => void
  /** The pointer (or the keyboard list) moved onto a feature, or off every feature (null). For your own tooltip or a details strip. */
  onFeatureHover?: (hit: MapHit | null) => void
  /** A feature was clicked or picked with Enter. Toggle its `hit` in your selection. */
  onSelect?: (hit: MapHit) => void
  /** Hit ids to mark as selected: 'place:FRA', 'pt:DEP-01', 'link:R-7', 'shape:A1'. Keep it in step with your filters. */
  selected?: string[]
  /** The MapLibre instance, once the first style has loaded: for fitBounds, flyTo, your own layers. */
  onReady?: (map: MapLibreMap) => void
  /**
   * The browser cannot draw the map (WebGL is switched off or missing, as on some locked-down
   * laptops). The map shows "The map can't be shown in this browser" in its frame; use this to
   * offer the same data another way, such as a table.
   */
  onUnavailable?: () => void
  /** Scroll zooms only with ctrl/cmd, and touch pans with two fingers, so a page can scroll past the map. Default false. */
  cooperativeGestures?: boolean
  /** Show the legend above the map (choropleth and points) and the layer keys. Default true. */
  legend?: boolean
  /** The + and − buttons, top right. Default true. Read when the map is made. */
  zoomButtons?: boolean
  /** A scale bar, bottom right: true or 'metric', or 'imperial'. Default false. Read when the map is made. */
  scaleBar?: boolean | 'metric' | 'imperial'
  /** A fullscreen button, top right; the keys come too. Default false. Read when the map is made. */
  fullscreen?: boolean
  /** 'mercator' (flat, default) or 'globe': the world as a sphere when zoomed out, turning flat as you zoom in. */
  projection?: 'mercator' | 'globe'
  /** A time slider under the map, with Play and Pause, that filters layers by a time property. See MapTimeline. */
  timeline?: MapTimeline
  className?: string
}) {
  const [theme] = useTheme()
  const [brand] = useBrand()
  const k = useMemo(() => chartColors(theme, brand), [theme, brand])
  const box = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const styleLoaded = useRef(false)
  const applied = useRef<Applied | undefined>(undefined)
  const [ready, setReady] = useState(false)
  const [hover, setHover] = useState<Hover | null>(null)
  // Escape hides the tip without moving the pointer (WCAG 1.4.13), and does nothing else while one shows.
  const tipShown = hover !== null
  useEffect(() => {
    if (!tipShown) return
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      setHover(null)
    }
    document.addEventListener('keydown', key, true)
    return () => document.removeEventListener('keydown', key, true)
  }, [tipShown])
  // The tip can be pointed at (WCAG 1.4.13): it stays put, and waits a moment before it goes or changes, so the pointer can reach it.
  const tip = useRef<HTMLDivElement>(null)
  const tipHold = useRef<{ keep: () => void; release: () => void } | null>(null)
  const [focused, setFocused] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [hidden, setHidden] = useState<Set<string>>(() => new Set((layers ?? []).filter((l) => l.visible === false).map((l) => l.id)))
  const [kb, setKb] = useState<{ items: (MapHit & { source: string; featureId: string | number | undefined })[]; index: number } | null>(null)
  const hintId = useId()
  const listId = useId()

  const chosen = typeof style === 'function' ? style(theme) : style
  const held = useRef(chosen)
  if (!sameStyle(held.current, chosen)) held.current = chosen
  const basemap = held.current
  const look = `${theme}/${brand}`
  const followsTheme = style === undefined || style === 'blank' || style === 'outline' || typeof style === 'function' || (typeof style === 'object' && (style as { kind?: string }).kind === 'noodle-streets')

  // The timeline's time: kept by the app (timeline.value) or here, starting at the end so everything shows.
  const [ownTime, setOwnTime] = useState<number | undefined>(timeline?.range[1])
  const time = timeline ? timeline.value ?? ownTime ?? timeline.range[1] : undefined
  const setTime = (t: number) => {
    setOwnTime(t)
    timeline?.onChange?.(t)
  }

  // Map listeners outlive renders: they read the latest props through a ref.
  const current: Latest = { choropleth, points, layers, hidden, selected, k, onFeatureClick, onFeatureHover, onSelect, onReady, onUnavailable, tintBackground: style === undefined, timeline, time, projection }
  const latest = useRef<Latest>(current)
  latest.current = current

  const relayer = (map: MapLibreMap) => {
    applied.current?.unbind.forEach((u) => u())
    applied.current = applyLayers(map, latest.current, applied.current)
  }

  /** Picks a hit: the click callback, onSelect, and a cluster zooms in to split. */
  const pick = (map: MapLibreMap, hit: MapHit, h: Hittable | undefined, at?: [number, number]) => {
    if (h?.cluster && at) {
      const src = map.getSource(h.source) as GeoJSONSource | undefined
      src?.getClusterExpansionZoom(Number(hit.id)).then((z) => map.easeTo({ center: at, zoom: z }), () => {})
    }
    latest.current.onFeatureClick?.(hit.id, hit.layer, hit)
    latest.current.onSelect?.(hit)
  }

  // What the map was last told to draw: its theme and brand, and its basemap.
  const shown = useRef({ look, basemap })

  // Make the map once.
  useEffect(() => {
    const container = box.current
    if (!container) return
    let alive = true
    let map: MapLibreMap | undefined
    let ro: ResizeObserver | undefined
    let waiting: ReturnType<typeof setTimeout> | undefined
    shown.current = { look, basemap }
    Promise.all([loadMaplibre(), resolveMapStyle(basemap, theme, brand)]).then(([{ Map: MapLibre, NavigationControl, ScaleControl, FullscreenControl }, firstStyle]) => {
      if (!alive) return
      const objects = (layers ?? []).map((l) => (typeof l.data === 'object' && !isByZoom(l.data as MapData) ? (l.data as MapData) : undefined))
      const start = bounds ?? (fitToData && !center ? dataBounds(choropleth?.source, points?.data, ...objects) : undefined)
      try {
        map = new MapLibre({
          container,
          style: firstStyle,
          bounds: start,
          fitBoundsOptions: { padding: 32 },
          center,
          zoom,
          attributionControl: { compact: true },
          cooperativeGestures,
          dragRotate: false,
          pitchWithRotate: false,
          locale: { 'Map.Title': label },
        })
      } catch {
        // MapLibre throws when the browser gives it no WebGL context. Say so in the frame; the page carries on.
        container.replaceChildren()
        setUnavailable(true)
        latest.current.onUnavailable?.()
        return
      }
      mapRef.current = map
      if (zoomButtons) map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
      if (fullscreen) map.addControl(new FullscreenControl({ container: frame.current ?? undefined }), 'top-right')
      if (scaleBar) map.addControl(new ScaleControl({ unit: scaleBar === 'imperial' ? 'imperial' : 'metric' }), 'bottom-right')
      map.touchZoomRotate.disableRotation()
      map.keyboard.disableRotation()
      const canvas = map.getCanvas()
      canvas.setAttribute('aria-describedby', hintId)
      canvas.addEventListener('focus', () => setFocused(canvas.matches(':focus-visible')))
      canvas.addEventListener('blur', () => setFocused(false))

      let created = false
      map.on('style.load', () => {
        const m = map!
        styleLoaded.current = true
        // A new style brings its own projection: put the chosen one back.
        if (latest.current.projection === 'globe' || m.getProjection?.()?.type === 'globe') m.setProjection({ type: latest.current.projection })
        relayer(m)
        if (created) return
        created = true
        let hovered: { source: string; id: string | number } | null = null
        let lastHit = ''
        const clear = () => {
          if (hovered && m.getSource(hovered.source)) m.setFeatureState(hovered, { hover: false })
          hovered = null
        }
        /** The topmost Noodle feature under a point. */
        const at = (e: MapMouseEvent) => {
          const ids = [...(applied.current?.hittable.keys() ?? [])].filter((id) => m.getLayer(id))
          const f = ids.length ? m.queryRenderedFeatures(e.point, { layers: ids })[0] : undefined
          const h = f && applied.current?.hittable.get(f.layer.id)
          return f && h ? { f, h, hit: h.describe(f) } : undefined
        }
        /** Where the tip was put, and how far the pointer last was from it. */
        let anchor: { x: number; y: number } | null = null
        let lastGap = Infinity
        const keep = () => {
          clearTimeout(waiting)
          waiting = undefined
        }
        const later = (run: () => void) => {
          keep()
          waiting = setTimeout(run, TIP_GRACE)
        }
        /** How far a point on the map is from the tip, in pixels; Infinity with no tip. */
        const gapTo = (p: { x: number; y: number }) => {
          const t = tip.current?.getBoundingClientRect()
          if (!t) return Infinity
          const c = m.getCanvas().getBoundingClientRect()
          const x = c.left + p.x
          const y = c.top + p.y
          return Math.hypot(Math.max(t.left - x, 0, x - t.right), Math.max(t.top - y, 0, y - t.bottom))
        }
        const leave = () => {
          keep()
          anchor = null
          lastGap = Infinity
          m.getCanvas().style.cursor = ''
          clear()
          setHover(null)
          if (lastHit) latest.current.onFeatureHover?.(null)
          lastHit = ''
        }
        const show = (e: MapMouseEvent, { f, h, hit }: NonNullable<ReturnType<typeof at>>) => {
          keep()
          if (f.id != null && (hovered?.id !== f.id || hovered.source !== h.source)) {
            clear()
            hovered = { source: h.source, id: f.id }
            m.setFeatureState(hovered, { hover: true })
          }
          // On the same feature the tip stays where it is, unless the pointer has gone well away from it.
          if (!anchor || !tip.current || hit.hit !== lastHit || Math.hypot(e.point.x - anchor.x, e.point.y - anchor.y) > TIP_REACH) {
            anchor = { x: e.point.x, y: e.point.y }
            lastGap = Infinity
          }
          setHover({ ...anchor, flip: anchor.x > m.getCanvas().clientWidth - 220, hit })
          if (hit.hit !== lastHit) latest.current.onFeatureHover?.(hit)
          lastHit = hit.hit
        }
        m.on('mousemove', (e: MapMouseEvent) => {
          const found = at(e)
          m.getCanvas().style.cursor = found ? 'pointer' : ''
          const gap = gapTo(e.point)
          const nearing = gap < lastGap && gap <= TIP_REACH
          lastGap = gap
          if (found && (found.hit.hit === lastHit || !nearing)) return show(e, found)
          // Off the feature, or over another one on the way to the tip.
          if (found) later(() => show(e, found))
          else if (nearing || !waiting) later(leave)
        })
        m.on('mouseout', () => later(leave))
        // The map moved under the tip, so it no longer points at its feature.
        m.on('movestart', leave)
        tipHold.current = { keep, release: () => later(leave) }
        m.on('click', (e: MapMouseEvent) => {
          const found = at(e)
          if (!found) return
          const g = found.f.geometry
          pick(m, found.hit, found.h, g.type === 'Point' ? (g.coordinates as [number, number]) : undefined)
        })
        setReady(true)
        latest.current.onReady?.(m)
      })

      // Panels resize the container without a window resize event.
      ro = new ResizeObserver(() => map?.resize())
      ro.observe(container)
    }).catch(() => {
      // MapLibre itself or the style did not load.
      if (!alive) return
      setUnavailable(true)
      latest.current.onUnavailable?.()
    })
    return () => {
      alive = false
      clearTimeout(waiting)
      tipHold.current = null
      ro?.disconnect()
      applied.current?.unbind.forEach((u) => u())
      applied.current = undefined
      map?.remove()
      mapRef.current = null
      styleLoaded.current = false
    }
    // The map is made once; later prop changes reach it through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A theme or brand change re-colours the layers; a basemap that follows the theme, or a new `style`, is
  // swapped (style.load re-adds the layers). `ready` catches a change made while MapLibre was loading.
  useEffect(() => {
    const map = mapRef.current
    if (!map || (shown.current.look === look && shown.current.basemap === basemap)) return
    const swap = followsTheme || shown.current.basemap !== basemap
    if (swap) {
      let current = true
      resolveMapStyle(basemap, theme, brand).then((next) => {
        if (!current || mapRef.current !== map) return
        shown.current = { look, basemap }
        styleLoaded.current = false
        map.setStyle(next, { diff: false })
      })
      return () => {
        current = false
      }
    }
    shown.current = { look, basemap }
    if (styleLoaded.current) relayer(map)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, look, basemap])

  // New data or values: re-add the layers.
  useEffect(() => {
    const map = mapRef.current
    if (ready && map && styleLoaded.current) relayer(map)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, choropleth, points, layers])

  // The timeline moved, or its settings changed: filter again.
  const timeKey = timeline ? JSON.stringify([time, timeline.property, timeline.mode, timeline.window, timeline.step, timeline.layers]) : ''
  const firstTime = useRef(timeKey)
  useEffect(() => {
    const map = mapRef.current
    if (timeKey === firstTime.current) return
    firstTime.current = timeKey
    if (ready && map && styleLoaded.current && applied.current) applyTime(map, latest.current, applied.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, timeKey])

  // Flat or globe (style.load sets the first one).
  const firstProjection = useRef(projection)
  useEffect(() => {
    const map = mapRef.current
    if (projection === firstProjection.current) return
    firstProjection.current = projection
    if (ready && map && styleLoaded.current) map.setProjection({ type: projection })
  }, [ready, projection])

  // A key's switch: show or hide that layer's MapLibre layers.
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !styleLoaded.current) return
    for (const b of applied.current?.built ?? []) {
      for (const l of b.layers) if (map.getLayer(l.id)) map.setLayoutProperty(l.id, 'visibility', hidden.has(b.spec.id) ? 'none' : 'visible')
    }
  }, [ready, hidden])

  // Selection by hit id.
  const selectedKey = JSON.stringify(selected ?? [])
  useEffect(() => {
    const map = mapRef.current
    if (ready && map && styleLoaded.current && applied.current) applySelection(map, selected, applied.current.hittable)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, selectedKey])

  // New bounds: fit to them.
  const boundsKey = JSON.stringify(bounds ?? null)
  const firstBounds = useRef(boundsKey)
  useEffect(() => {
    if (boundsKey === firstBounds.current || !bounds) return
    firstBounds.current = boundsKey
    mapRef.current?.fitBounds(bounds, { padding: 16, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boundsKey])

  /* ---- The keyboard feature list ---------------------------------- */

  /** The features in view of every shown layer, one per hit id, in layer order then by name. */
  const collect = () => {
    const map = mapRef.current
    const a = applied.current
    if (!map || !a) return []
    const items: (MapHit & { source: string; featureId: string | number | undefined })[] = []
    const seen = new Set<string>()
    const done = new Set<string>()
    for (const [layerId, h] of a.hittable) {
      if (h.cluster || done.has(layerId) || hidden.has(h.layer) || !map.getLayer(layerId)) continue
      done.add(layerId)
      const found: typeof items = []
      for (const f of map.querySourceFeatures(h.source) as MapGeoJSONFeature[]) {
        if (f.properties?.point_count != null) continue
        const hit = h.describe(f)
        if (seen.has(hit.hit)) continue
        seen.add(hit.hit)
        found.push({ ...hit, source: h.source, featureId: f.id })
      }
      items.push(...found.sort((x, y) => x.name.localeCompare(y.name)))
    }
    return items
  }

  const moveTo = (items: NonNullable<typeof kb>['items'], index: number) => {
    const map = mapRef.current
    const prev = kb?.items[kb.index]
    if (map && prev?.featureId != null && map.getSource(prev.source)) map.setFeatureState({ source: prev.source, id: prev.featureId }, { hover: false })
    const next = items[index]
    if (map && next?.featureId != null && map.getSource(next.source)) map.setFeatureState({ source: next.source, id: next.featureId }, { hover: true })
    setKb({ items, index })
    latest.current.onFeatureHover?.(next ?? null)
  }

  const onListKey = (e: KeyboardEvent) => {
    if (!kb?.items.length) return
    const last = kb.items.length - 1
    const step: Record<string, number> = { ArrowDown: kb.index + 1, ArrowRight: kb.index + 1, ArrowUp: kb.index - 1, ArrowLeft: kb.index - 1, Home: 0, End: last }
    if (e.key in step) {
      e.preventDefault()
      moveTo(kb.items, Math.min(last, Math.max(0, step[e.key])))
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      const item = kb.items[kb.index]
      const map = mapRef.current
      if (item && map) pick(map, item, undefined)
    }
  }

  const leaveList = () => {
    const map = mapRef.current
    const prev = kb?.items[kb.index]
    if (map && prev?.featureId != null && map.getSource(prev.source)) map.setFeatureState({ source: prev.source, id: prev.featureId }, { hover: false })
    if (prev) latest.current.onFeatureHover?.(null)
    setKb(null)
  }

  /* ---- Keys and legend --------------------------------------------- */

  const legendItems = useMemo(() => {
    const items: { label: string; color: string; shape: 'square' | 'round' }[] = []
    if (choropleth) {
      const { bands, noData } = choroplethBands(choropleth, k)
      for (const b of bands) items.push({ label: `${fmt(choropleth.format, b.from)} to ${fmt(choropleth.format, b.to)}`, color: b.color, shape: 'square' })
      if (Object.keys(choropleth.values).length) items.push({ label: 'No data', color: noData, shape: 'square' })
    }
    return items
  }, [choropleth, k])

  const keys = useMemo(() => (layers ?? []).map((l) => layerKey(l, k)), [layers, k])
  const switches = keys.length > 1
  const hasHittable = Boolean(choropleth || points || (layers ?? []).some((l) => l.type !== 'heat'))
  const active = kb?.items[kb.index]
  const selectedSet = new Set(selected ?? [])

  return (
    <div className={clsx('flex w-full min-w-0 flex-col gap-2', className)}>
      {legend && !unavailable && (legendItems.length > 0 || points?.label) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {choropleth && legendItems.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {choropleth.label && <span className="text-2xs font-medium text-fg">{choropleth.label}</span>}
              <Legend className="flex-wrap gap-y-1" items={legendItems} />
            </div>
          )}
          {points?.label && <Legend shape="round" items={[{ label: points.label, color: points.color ?? k.categorical[0] }]} />}
        </div>
      )}
      <div ref={frame} className="relative w-full min-w-0 overflow-hidden rounded-sm border border-line [&:fullscreen]:rounded-none [&:fullscreen]:border-0 [&:fullscreen]:bg-surface-0" style={{ height }}>
        <div ref={box} className={clsx('noodle-map h-full w-full', unavailable && 'hidden')} />
        {unavailable && (
          <NonIdealState
            icon={MapPinOff}
            title="The map can't be shown in this browser"
            description="The map needs WebGL, which is switched off or missing here."
            className="bg-surface-1 text-xs"
          />
        )}
        <p
          id={hintId}
          className={clsx(
            focused
              ? 'pointer-events-none absolute top-2 left-2 z-(--layer-sticky) rounded-sm bg-surface-3 px-2 py-1 text-2xs text-fg-muted shadow-elevation-2'
              : 'sr-only',
          )}
        >
          Arrow keys pan, plus and minus zoom.{hasHittable ? ' Tab again for the list of features.' : ''}
        </p>
        {hasHittable && !unavailable && (
          <div
            role="listbox"
            tabIndex={0}
            aria-label={`Features on the map: ${label}`}
            aria-activedescendant={active ? `${listId}-${kb!.index}` : undefined}
            onFocus={() => {
              const items = collect()
              moveTo(items, 0)
            }}
            onBlur={leaveList}
            onKeyDown={onListKey}
            className="noodle-map-features sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-(--layer-sticky) focus:max-w-72 focus:rounded-sm focus:bg-surface-3 focus:px-2 focus:py-1.5 focus:text-2xs focus:text-fg focus:shadow-elevation-2"
          >
            {kb && !kb.items.length && <div className="text-fg-muted">No features in view.</div>}
            {kb?.items.map((it, i) => (
              <div
                key={it.hit}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={selectedSet.has(it.hit)}
                className={i === kb.index ? 'flex flex-col' : 'sr-only'}
              >
                <span className="font-semibold">{it.name}{selectedSet.has(it.hit) ? ' (selected)' : ''}</span>
                {it.valueText != null && <span className="text-fg-muted">{it.valueLabel ?? 'Value'}: <span className="text-fg">{it.valueText}</span></span>}
                {it.category != null && <span className="text-fg-muted">{it.category}</span>}
              </div>
            ))}
            {kb && kb.items.length > 0 && <div aria-hidden className="mt-1 text-fg-muted" data-numeric>{kb.index + 1} of {kb.items.length} · ↑ ↓ move, Enter selects</div>}
          </div>
        )}
        {legend && keys.length > 0 && !unavailable && (
          <div className="noodle-map-keys absolute bottom-2 left-2 z-(--layer-sticky) flex max-h-[calc(100%-1rem)] max-w-64 flex-col gap-1.5 overflow-auto rounded-sm border border-line-strong bg-surface-1 px-2 py-1.5 shadow-elevation-1">
            {keys.map((key) => {
              const off = hidden.has(key.id)
              const color = k.fgMuted
              const single = key.items.length === 1 && key.items[0].label === key.label ? key.items[0].color : undefined
              const mark = single && (key.shape === 'line'
                ? <span aria-hidden className="inline-block h-0.5 w-4 shrink-0 rounded-full" style={{ background: single }} />
                : <Swatch color={single} shape={key.shape === 'round' ? 'round' : 'square'} />)
              return (
                <section key={key.id} aria-label={`Key: ${key.label}`} className="flex flex-col gap-0.5">
                  {switches ? (
                    <Switch
                      className="text-2xs font-medium text-fg"
                      checked={!off}
                      data-print="hide"
                      onCheckedChange={(on: boolean) => setHidden((h) => {
                        const next = new Set(h)
                        if (on) next.delete(key.id)
                        else next.add(key.id)
                        return next
                      })}
                    >
                      <span className="flex items-center gap-1.5">{mark}{key.label}</span>
                    </Switch>
                  ) : (
                    <span className="flex items-center gap-1.5 text-2xs font-medium text-fg">{mark}{key.label}</span>
                  )}
                  {!off && <LayerKeyView k={key} color={color} />}
                </section>
              )
            })}
          </div>
        )}
        {hover && (
          <div ref={tip} data-numeric onMouseEnter={() => tipHold.current?.keep()} onMouseLeave={() => tipHold.current?.release()} className="noodle-map-tip absolute z-(--layer-sticky) max-w-60 rounded-sm bg-surface-3 px-2 py-1.5 text-2xs text-fg shadow-elevation-2" style={hover.flip ? { right: `calc(100% - ${hover.x - 12}px)`, top: hover.y + 12 } : { left: hover.x + 12, top: hover.y + 12 }}>
            <div className="font-semibold">{hover.hit.name}</div>
            {hover.hit.valueText != null && (
              <div className="text-fg-muted">
                {hover.hit.valueLabel ?? 'Value'}: <span className="text-fg">{hover.hit.valueText}</span>
              </div>
            )}
            {hover.hit.category != null && <div className="text-fg-muted">{hover.hit.category}</div>}
          </div>
        )}
      </div>
      {timeline && time !== undefined && (
        <div data-print="hide" className="noodle-map-timeline">
          <Slider
            label={timeline.label ?? 'Time'}
            min={timeline.range[0]}
            max={timeline.range[1]}
            step={timeline.step ?? 1}
            value={time}
            onValueChange={setTime}
            format={timeline.format}
            play
            playInterval={timeline.playInterval}
            size="sm"
          />
        </div>
      )}
      {timeline && time !== undefined && (
        <p data-print="only" className="text-2xs text-fg-muted" data-numeric>
          {timeline.label ?? 'Time'}: {timeline.format ? timeline.format(time) : time.toLocaleString()}{timeline.mode === 'window' ? ' (window)' : ''}
        </p>
      )}
    </div>
  )
}
