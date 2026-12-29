/**
 * Map layers (FB-027): what `<Map layers>` draws, as plain functions so they
 * can be read, tested and reused with your own MapLibre map. Class breaks
 * (quantile or equal interval, 1 to 9 classes), colour ramps sampled from the
 * chart tokens, great-circle arcs, hit ids, and the MapLibre sources and
 * layers for areas, points, clusters, lines, arcs and heat. Every colour comes
 * from ChartColors (the tokens); nothing here fetches anything.
 */
import type { Feature, FeatureCollection, GeoJSON, Geometry, LineString, MultiLineString, Position } from 'geojson'
import type { ChartColors } from './chartTheme'

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

/** Features as GeoJSON, or a URL the app serves (same origin: nothing is fetched from another host). */
export type MapLayerData = GeoJSON | string

/** How values are split into classes: 'quantile' (about the same number of features in each) or 'equal' (equal widths). */
export type MapClassMethod = 'quantile' | 'equal'

type LayerBase = {
  /** Unique among the map's layers. Names its MapLibre layers `noodle-layer-<id>-…`. */
  id: string
  /** Heads the layer's key and names its switch, e.g. "Depots". Default: the id. */
  label?: string
  /** Feature property holding the feature's id (joins values, makes hit ids). Default 'id'. */
  idProperty?: string
  /** Feature property shown as the name in the tooltip. Default 'name'. */
  nameProperty?: string
  /** Formats this layer's numbers in the key and tooltip. */
  format?: (value: number) => string
  /** Shown when the map loads. The key's switch turns it on and off. Default true. */
  visible?: boolean
  /** Prefix of this layer's hit ids. Defaults: areas 'place', points 'pt', clusters 'pts', lines and arcs 'link'. Use 'shape' for analyst shapes. */
  hit?: string
}

type Categorised = {
  /** Feature property holding a category. Colours by category, in the order of `categories`. */
  categoryProperty?: string
  /** The terms, in key order: each takes the next categorical colour. Terms past the palette, and values not listed, fold into "Other". Default: the values met in the data, in order. */
  categories?: string[]
}

/** Polygons: a choropleth joined on id, or analyst shapes with a value or category. */
export type MapAreasLayer = LayerBase & Categorised & {
  type: 'areas'
  data: MapLayerData
  /** Values by feature id (idProperty). Features without one are "No data". */
  values?: Record<string, number>
  /** Or: the feature property holding the value. */
  valueProperty?: string
  /** 'quantile' (default) or 'equal'. Diverging scales default to 'equal' over a domain symmetric around 0. */
  method?: MapClassMethod
  /** Number of classes, 1 to 9. Default 5. */
  classes?: number
  /** 'sequential' (default) or 'diverging'. */
  scale?: 'sequential' | 'diverging'
  /** [low, high] for 'equal'. Default: the values' range (diverging: symmetric around 0). */
  domain?: [number, number]
  /** One colour for every shape when there is no value or category. Default: the first categorical colour. */
  color?: string
}

/** Points, coloured by category and sized by value, or clustered. */
export type MapPointsLayer = LayerBase & Categorised & {
  type: 'points'
  data: MapLayerData
  /** Feature property holding the value: shown in the tooltip; sizes the circles when sizeByValue. */
  valueProperty?: string
  /** Circle area in proportion to the value (radius ∝ √value). The key shows the maximum and a quarter of it. */
  sizeByValue?: boolean
  /** The value drawn at maxRadius. Default: the largest value in GeoJSON data (needed when data is a URL). */
  maxValue?: number
  /** Radius in px for a fixed size. Default 5. */
  radius?: number
  /** Radius in px of the largest value when sizeByValue. Default 18. */
  maxRadius?: number
  /** One colour when there is no category. Default: the first categorical colour. */
  color?: string
  /** Group nearby points into a counted circle. Clicking a cluster zooms in to split it. */
  cluster?: boolean | { radius?: number; maxZoom?: number }
}

/** Lines (routes, links), drawn as given. */
export type MapLinesLayer = LayerBase & Categorised & {
  type: 'lines'
  data: MapLayerData
  /** Feature property holding the value: shown in the tooltip; sets the width when widthByValue. */
  valueProperty?: string
  /** Width in proportion to the value. */
  widthByValue?: boolean
  /** The value drawn at maxWidth. Default: the largest value in GeoJSON data. */
  maxValue?: number
  /** Width in px for a fixed width. Default 2. */
  width?: number
  /** Width in px of the largest value when widthByValue. Default 8. */
  maxWidth?: number
  color?: string
}

/** Great-circle arcs: each segment of a LineString is bent along the great circle, across the antimeridian too. GeoJSON objects only. */
export type MapArcsLayer = Omit<MapLinesLayer, 'type' | 'data'> & {
  type: 'arcs'
  data: GeoJSON
}

/** Density of points, as a heat surface on the sequential set. Not hittable: pair it with a points layer for detail. */
export type MapHeatLayer = Omit<LayerBase, 'hit'> & {
  type: 'heat'
  data: MapLayerData
  /** Feature property weighting each point. Default: every point weighs 1. */
  weightProperty?: string
  /** The weight that counts as full. Default: the largest weight in GeoJSON data. */
  maxWeight?: number
  /** Blur radius in px. Default 24. */
  radius?: number
}

/** One entry of the Map's `layers` prop. */
export type MapLayerSpec = MapAreasLayer | MapPointsLayer | MapLinesLayer | MapArcsLayer | MapHeatLayer

/** What the pointer or keyboard is on: passed to onFeatureHover and onSelect. */
export type MapHit = {
  /** `<prefix>:<id>`, e.g. 'place:FRA', 'pt:DEP-01', 'pts:12', 'link:R-7'. What `selected` takes. */
  hit: string
  /** The feature's id (idProperty), or the cluster id. */
  id: string
  /** The layer: a `layers` id, or 'choropleth' / 'points' for the Map's own props. */
  layer: string
  name: string
  value?: number
  /** The value as the layer formats it, or "No data". */
  valueText?: string
  /** What the value is (the layer's label). */
  valueLabel?: string
  category?: string
  /** The feature's properties, as MapLibre gives them. */
  properties: Record<string, unknown>
}

/* ------------------------------------------------------------------ */
/* Classes                                                             */
/* ------------------------------------------------------------------ */

const clampClasses = (n: number | undefined) => Math.min(9, Math.max(1, Math.round(n ?? 5)))

/** Linear quantile (type 7) of sorted values. */
function quantile(sorted: number[], p: number) {
  const h = (sorted.length - 1) * p
  const lo = Math.floor(h)
  return sorted[lo] + (h - lo) * ((sorted[lo + 1] ?? sorted[lo]) - sorted[lo])
}

/**
 * The inner class breaks of values, ascending: up to `classes - 1` of them.
 * A value v is in class i when breaks[i - 1] <= v < breaks[i]. Repeated
 * breaks are dropped (so skewed data gives fewer classes), as are breaks at or
 * outside the values' ends. One distinct value gives no breaks.
 */
export function classBreaks(values: number[], { method = 'quantile', classes = 5, domain }: { method?: MapClassMethod; classes?: number; domain?: [number, number] } = {}): number[] {
  const vals = values.filter(Number.isFinite).sort((a, b) => a - b)
  const n = clampClasses(classes)
  if (!vals.length || n === 1) return []
  const [lo, hi] = domain ?? [vals[0], vals.at(-1)!]
  const raw: number[] = []
  for (let i = 1; i < n; i++) raw.push(method === 'equal' ? lo + ((hi - lo) * i) / n : quantile(vals, i / n))
  // Round away float noise (0.30000000000000004) so labels and joins agree.
  const tidy = raw.map((b) => Number(b.toPrecision(12)))
  const out: number[] = []
  for (const b of tidy) if (b > lo && b < hi && b !== out.at(-1)) out.push(b)
  // Quantiles can land on the low end when most values are equal to it.
  return method === 'quantile' ? out.filter((b) => b > vals[0]) : out
}

/* ------------------------------------------------------------------ */
/* Colour ramps from the tokens                                        */
/* ------------------------------------------------------------------ */

type Lab = [number, number, number]
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)

function hexToOklab(hex: string): Lab {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}

function oklabToHex([L, a, b]: Lab) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
  return `#${rgb.map((x) => Math.round(toSrgb(Math.max(0, Math.min(1, x))) * 255).toString(16).padStart(2, '0')).join('')}`
}

/**
 * n colours along a token ramp (the sequential or diverging set), low to
 * high. Up to the ramp's length they are token colours themselves, spread
 * evenly and symmetrically (so an odd count on the diverging set keeps its
 * neutral middle); past it, in-between colours are mixed in OKLab between
 * neighbouring tokens, so the ramp still reads one way. One colour is the
 * ramp's middle.
 */
export function rampColors(palette: string[], n: number): string[] {
  const count = clampClasses(n)
  const last = palette.length - 1
  if (count === 1) return [palette[Math.floor(last / 2)]]
  if (count <= palette.length) {
    const idx: number[] = []
    for (let i = 0; i < count; i++) {
      const mirror = count - 1 - i
      idx.push(i <= mirror ? Math.floor((i * last) / (count - 1) + 1e-9) : last - idx[mirror])
    }
    return idx.map((i) => palette[i])
  }
  return Array.from({ length: count }, (_, i) => {
    const t = (i * last) / (count - 1)
    const lo = Math.floor(t)
    const f = t - lo
    if (f < 1e-9 || lo + 1 > last) return palette[Math.min(lo, last)]
    const [a, b] = [hexToOklab(palette[lo]), hexToOklab(palette[lo + 1])]
    return oklabToHex([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f])
  })
}

/* ------------------------------------------------------------------ */
/* Bands: what the key shows                                           */
/* ------------------------------------------------------------------ */

export type MapBand = { from?: number; to?: number; color: string; label: string }

const defaultFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })
export const formatMapValue = (f: ((v: number) => string) | undefined, v: number) => (f ? f(v) : defaultFormat.format(v))

/**
 * The classes of a set of values, with key labels: "under X", "X to Y" and
 * "Y and over"; one distinct value is labelled as itself, and a single class
 * as the values' range. `classOf(v)` is the index of v's class.
 */
export function valueBands(
  values: number[],
  { method, classes = 5, scale = 'sequential', domain, format }: { method?: MapClassMethod; classes?: number; scale?: 'sequential' | 'diverging'; domain?: [number, number]; format?: (v: number) => string },
  k: ChartColors,
): { bands: MapBand[]; breaks: number[]; classOf: (v: number) => number; colorOf: (v: number) => string; noData: string } {
  const vals = values.filter(Number.isFinite)
  const diverging = scale === 'diverging'
  let dom = domain
  if (!dom && diverging && vals.length) {
    const m = Math.max(...vals.map(Math.abs)) || 1
    dom = [-m, m]
  }
  const breaks = classBreaks(vals, { method: method ?? (diverging ? 'equal' : 'quantile'), classes, domain: dom })
  const colors = rampColors(diverging ? k.diverging : k.sequential, breaks.length + 1)
  const f = (v: number) => formatMapValue(format, v)
  const distinct = new Set(vals)
  let bands: MapBand[]
  if (!breaks.length) {
    const [lo, hi] = vals.length ? [Math.min(...vals), Math.max(...vals)] : [0, 0]
    // One class: the one value as itself, never "under …".
    const color = rampColors(diverging ? k.diverging : k.sequential, 1)[0]
    bands = [{ from: lo, to: hi, color, label: distinct.size <= 1 ? (vals.length ? f(lo) : 'No values') : `${f(lo)} to ${f(hi)}` }]
  } else {
    bands = colors.map((color, i) => {
      const from = i === 0 ? undefined : breaks[i - 1]
      const to = i === breaks.length ? undefined : breaks[i]
      const label = from === undefined ? `under ${f(to!)}` : to === undefined ? `${f(from)} and over` : `${f(from)} to ${f(to)}`
      return { from, to, color, label }
    })
  }
  const classOf = (v: number) => {
    let i = 0
    while (i < breaks.length && v >= breaks[i]) i++
    return i
  }
  return { bands, breaks, classOf, colorOf: (v) => bands[classOf(v)].color, noData: k.surface2 }
}

/** Category → colour, in the order of the terms; terms past the palette, and unlisted values, are "Other" in fg-subtle. */
export function categoryColors(categories: string[], k: ChartColors): { entries: { label: string; color: string }[]; other: string; colorOf: (c: unknown) => string } {
  const room = categories.length > k.categorical.length ? k.categorical.length - 1 : categories.length
  const entries = categories.slice(0, room).map((label, i) => ({ label, color: k.categorical[i] }))
  const byLabel = new globalThis.Map(entries.map((e) => [e.label, e.color]))
  const other = k.fgSubtle
  return { entries, other, colorOf: (c) => byLabel.get(String(c)) ?? other }
}

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */

const RAD = Math.PI / 180

/**
 * Points along the great circle from `a` to `b` ([lng, lat]), `steps` segments.
 * Longitudes are unwrapped (they may pass ±180) so a line across the
 * antimeridian is drawn the short way round.
 */
export function greatCircle(a: Position, b: Position, steps = 64): Position[] {
  const [l1, p1, l2, p2] = [a[0] * RAD, a[1] * RAD, b[0] * RAD, b[1] * RAD]
  const d = 2 * Math.asin(Math.sqrt(Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin((l2 - l1) / 2) ** 2))
  if (d < 1e-9) return [a, b]
  const out: Position[] = []
  for (let i = 0; i <= steps; i++) {
    const f = i / steps
    const A = Math.sin((1 - f) * d) / Math.sin(d)
    const B = Math.sin(f * d) / Math.sin(d)
    const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2)
    const y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2)
    const z = A * Math.sin(p1) + B * Math.sin(p2)
    let lng = Math.atan2(y, x) / RAD
    const lat = Math.atan2(z, Math.sqrt(x * x + y * y)) / RAD
    const prev = out.at(-1)
    if (prev) while (lng - prev[0] > 180) lng -= 360
    if (prev) while (lng - prev[0] < -180) lng += 360
    out.push([lng, lat])
  }
  return out
}

const bendLine = (coords: Position[]) => coords.flatMap((p, i) => (i === 0 ? [p] : greatCircle(coords[i - 1], p).slice(1)))

/** GeoJSON with every LineString segment bent along its great circle (other geometry passes through). */
export function arcsOf(data: GeoJSON): GeoJSON {
  const geom = (g: Geometry | null): Geometry | null => {
    if (!g) return g
    if (g.type === 'LineString') return { ...g, coordinates: bendLine(g.coordinates) } as LineString
    if (g.type === 'MultiLineString') return { ...g, coordinates: g.coordinates.map(bendLine) } as MultiLineString
    if (g.type === 'GeometryCollection') return { ...g, geometries: g.geometries.map((x) => geom(x)!) }
    return g
  }
  if (data.type === 'FeatureCollection') return { ...data, features: data.features.map((f) => ({ ...f, geometry: geom(f.geometry)! })) }
  if (data.type === 'Feature') return { ...data, geometry: geom(data.geometry)! }
  return geom(data as Geometry)!
}

/* ------------------------------------------------------------------ */
/* Reading GeoJSON                                                     */
/* ------------------------------------------------------------------ */

/** The features of GeoJSON passed as an object (a URL gives none). */
export function featuresOf(data: MapLayerData | undefined): Feature[] {
  if (!data || typeof data === 'string') return []
  if (data.type === 'FeatureCollection') return (data as FeatureCollection).features
  if (data.type === 'Feature') return [data as Feature]
  return [{ type: 'Feature', geometry: data as Geometry, properties: {} }]
}

const numbersOf = (data: MapLayerData | undefined, prop: string | undefined) =>
  prop ? featuresOf(data).map((f) => Number(f.properties?.[prop])).filter(Number.isFinite) : []

/** The categories of a layer: its terms, or the values met in its GeoJSON, in order. */
export function layerCategories(l: MapLayerSpec): string[] {
  if (l.type === 'heat' || !l.categoryProperty) return []
  if (l.categories) return l.categories
  const seen: string[] = []
  for (const f of featuresOf(l.data)) {
    const c = f.properties?.[l.categoryProperty]
    if (c != null && !seen.includes(String(c))) seen.push(String(c))
  }
  return seen
}

/** The numbers an areas layer is classed on. */
const areaValues = (l: MapAreasLayer) => (l.values ? Object.values(l.values) : numbersOf(l.data, l.valueProperty))

/** The largest value of a points, lines or arcs layer (for size and width by value). */
export function layerMax(l: MapPointsLayer | MapLinesLayer | MapArcsLayer): number {
  if (l.maxValue) return l.maxValue
  const vals = numbersOf(l.data, l.valueProperty)
  return vals.length ? Math.max(...vals) : 1
}

/* ------------------------------------------------------------------ */
/* Keys                                                                */
/* ------------------------------------------------------------------ */

/** A layer's key, as data: what Map draws bottom left, one panel per layer. */
export type MapLayerKey = {
  id: string
  label: string
  /** 'square' areas, 'round' points, 'line' lines and arcs, 'ramp' heat. */
  shape: 'square' | 'round' | 'line' | 'ramp'
  items: { label: string; color: string }[]
  /** Proportional circles (points sized by value): the maximum and a quarter of it, with their radii in px. */
  sizes?: { label: string; radius: number }[]
  /** Widths (lines by value): the maximum and a quarter of it, in px. */
  widths?: { label: string; width: number }[]
}

/** The key of a layer: bands and No data, categories and Other, one colour, sizes, or the heat ramp. */
export function layerKey(l: MapLayerSpec, k: ChartColors): MapLayerKey {
  const label = l.label ?? l.id
  const f = (v: number) => formatMapValue(l.format, v)
  if (l.type === 'heat') return { id: l.id, label, shape: 'ramp', items: rampColors(k.sequential, 5).map((color, i) => ({ label: i === 0 ? 'Fewer' : i === 4 ? 'More' : '', color })) }
  const shape = l.type === 'areas' ? 'square' : l.type === 'points' ? 'round' : 'line'
  let items: { label: string; color: string }[]
  const cats = layerCategories(l)
  if (l.type === 'areas' && (l.values || l.valueProperty)) {
    const vals = areaValues(l)
    items = valueBands(vals, { method: l.method, classes: l.classes, scale: l.scale, domain: l.domain, format: l.format }, k).bands.map(({ label: t, color }) => ({ label: t, color }))
    items.push({ label: 'No data', color: k.surface2 })
  } else if (cats.length) {
    const c = categoryColors(cats, k)
    items = [...c.entries]
    // "Other" when terms fold, when the data holds a value not in the terms, or when a URL's data can't be read here.
    const listed = new Set(cats)
    const unlisted = featuresOf(l.data).some((x) => x.properties?.[l.categoryProperty!] != null && !listed.has(String(x.properties[l.categoryProperty!])))
    if (cats.length > c.entries.length || unlisted || (l.categories && typeof l.data === 'string')) items.push({ label: 'Other', color: c.other })
  } else items = [{ label, color: l.color ?? k.categorical[0] }]
  const key: MapLayerKey = { id: l.id, label, shape, items }
  if (l.type === 'points' && l.sizeByValue) {
    const max = layerMax(l)
    const r = l.maxRadius ?? 18
    key.sizes = [{ label: f(max), radius: r }, { label: f(max / 4), radius: r / 2 }]
  }
  if ((l.type === 'lines' || l.type === 'arcs') && l.widthByValue) {
    const max = layerMax(l)
    const w = l.maxWidth ?? 8
    key.widths = [{ label: f(max), width: w }, { label: f(max / 4), width: w / 4 }]
  }
  return key
}

/* ------------------------------------------------------------------ */
/* MapLibre sources and layers                                         */
/* ------------------------------------------------------------------ */

/** The default hit-id prefix of a layer. */
export const hitPrefix = (l: MapLayerSpec) => (l.type === 'heat' ? '' : l.hit ?? (l.type === 'areas' ? 'place' : l.type === 'points' ? 'pt' : 'link'))

export const layerSourceId = (id: string) => `noodle-src-${id}`

type Expr = unknown[]
const state = (name: string): Expr => ['boolean', ['feature-state', name], false]
/** Selected, then hovered, then resting. */
const byState = (selected: unknown, hover: unknown, rest: unknown) => ['case', state('selected'), selected, state('hover'), hover, rest]

/** A MapLibre layer as the Map adds it (a LayerSpecification without the type import). */
export type MapLibreLayer = { id: string; type: string; source: string; filter?: unknown; paint?: Record<string, unknown>; layout?: Record<string, unknown> }

/** One built layer: its source, MapLibre layers bottom to top, which of them answer hover and click, and the cluster layer. */
export type BuiltLayer = {
  spec: MapLayerSpec
  sourceId: string
  source: Record<string, unknown>
  layers: MapLibreLayer[]
  hitLayers: string[]
  clusterLayer?: string
}

function colorExpr(l: Exclude<MapLayerSpec, MapHeatLayer>, k: ChartColors): unknown {
  const cats = layerCategories(l)
  if (l.categoryProperty && cats.length) {
    const c = categoryColors(cats, k)
    if (!c.entries.length) return c.other
    return ['match', ['to-string', ['get', l.categoryProperty]], ...c.entries.flatMap((e) => [e.label, e.color]), c.other]
  }
  return l.color ?? k.categorical[0]
}

const num = (prop: string): Expr => ['to-number', ['get', prop], 0]

/**
 * The MapLibre source and layers for one `layers` entry, coloured from `k`.
 * Hover and selection are feature-state ('hover', 'selected'); features are
 * keyed by idProperty (promoteId). Marks are ringed or cased in fg-subtle,
 * which holds 4.5:1 on land and sea in every brand and theme, so a mark is
 * found at 3:1 whatever its fill; hovered and selected marks ring in fg.
 */
export function buildLayer(l: MapLayerSpec, k: ChartColors): BuiltLayer {
  const sourceId = layerSourceId(l.id)
  const pre = `noodle-layer-${l.id}`
  const idProp = l.idProperty ?? 'id'
  const base = { type: 'geojson', promoteId: idProp }

  if (l.type === 'heat') {
    const max = l.maxWeight ?? (l.weightProperty ? Math.max(1, ...numbersOf(l.data, l.weightProperty)) : 1)
    const ramp = rampColors(k.sequential, 5)
    return {
      spec: l, sourceId, source: { ...base, data: l.data }, hitLayers: [],
      layers: [{
        id: `${pre}-heat`, type: 'heatmap', source: sourceId,
        paint: {
          'heatmap-weight': l.weightProperty ? ['/', num(l.weightProperty), max] : 1,
          'heatmap-radius': l.radius ?? 24,
          'heatmap-opacity': 0.85,
          'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'transparent', 0.1, ramp[0], 0.3, ramp[1], 0.5, ramp[2], 0.75, ramp[3], 1, ramp[4]],
        },
      }],
    }
  }

  if (l.type === 'areas') {
    let fill: unknown = colorExpr(l, k)
    if (l.values || l.valueProperty) {
      const vb = valueBands(areaValues(l), { method: l.method, classes: l.classes, scale: l.scale, domain: l.domain }, k)
      if (l.values) {
        const pairs = Object.entries(l.values).filter(([, v]) => Number.isFinite(v)).flatMap(([id, v]) => [id, vb.colorOf(v)])
        fill = pairs.length ? ['match', ['to-string', ['get', idProp]], ...pairs, vb.noData] : vb.noData
      } else {
        const p = l.valueProperty!
        const step = vb.breaks.length ? ['step', ['to-number', ['get', p]], vb.bands[0].color, ...vb.breaks.flatMap((b, i) => [b, vb.bands[i + 1].color])] : vb.bands[0].color
        fill = ['case', ['==', ['typeof', ['get', p]], 'number'], step, vb.noData]
      }
    }
    return {
      spec: l, sourceId, source: { ...base, data: l.data }, hitLayers: [`${pre}-fill`],
      layers: [
        { id: `${pre}-fill`, type: 'fill', source: sourceId, paint: { 'fill-color': fill, 'fill-opacity': 0.9 } },
        { id: `${pre}-line`, type: 'line', source: sourceId, paint: { 'line-color': byState(k.fg, k.fg, k.surface), 'line-width': byState(3, 2, 0.75) } },
      ],
    }
  }

  const color = colorExpr(l, k)

  if (l.type === 'points') {
    const max = layerMax(l)
    const r = l.maxRadius ?? 18
    const radius = l.sizeByValue && l.valueProperty ? ['max', 2, ['*', r, ['sqrt', ['/', ['max', 0, num(l.valueProperty)], max]]]] : l.radius ?? 5
    const cl = l.cluster ? (typeof l.cluster === 'object' ? l.cluster : {}) : undefined
    const point: MapLibreLayer = {
      id: `${pre}-points`, type: 'circle', source: sourceId,
      ...(cl ? { filter: ['!', ['has', 'point_count']] } : {}),
      paint: {
        'circle-color': color,
        'circle-radius': radius,
        'circle-opacity': 0.9,
        'circle-stroke-color': byState(k.fg, k.fg, k.fgSubtle),
        'circle-stroke-width': byState(3, 2, 1),
      },
    }
    if (!cl) return { spec: l, sourceId, source: { ...base, data: l.data }, layers: [point], hitLayers: [point.id] }
    const cluster: MapLibreLayer = {
      id: `${pre}-clusters`, type: 'circle', source: sourceId, filter: ['has', 'point_count'],
      paint: {
        'circle-color': typeof color === 'string' ? color : k.categorical[0],
        'circle-radius': ['step', ['get', 'point_count'], 12, 10, 16, 100, 22, 1000, 28],
        // Solid: with the map showing through, a count (textOn the fill) falls under 4.5:1 on a dark map.
        'circle-opacity': 1,
        'circle-stroke-color': byState(k.fg, k.fg, k.fgSubtle),
        'circle-stroke-width': byState(3, 2, 1),
      },
    }
    return {
      // Clusters get MapLibre's own ids (cluster_id); single points keep idProperty.
      spec: l, sourceId, source: { type: 'geojson', data: l.data, cluster: true, clusterRadius: cl.radius ?? 40, clusterMaxZoom: cl.maxZoom ?? 14, promoteId: idProp },
      layers: [cluster, point], hitLayers: [point.id, cluster.id], clusterLayer: cluster.id,
    }
  }

  // Lines and arcs: a casing under the coloured line.
  const max = layerMax(l)
  const w = l.maxWidth ?? 8
  const width = l.widthByValue && l.valueProperty ? ['max', 1, ['*', w, ['/', ['max', 0, num(l.valueProperty)], max]]] : l.width ?? 2
  const data = l.type === 'arcs' ? arcsOf(l.data) : l.data
  return {
    spec: l, sourceId, source: { ...base, data }, hitLayers: [`${pre}-line`],
    layers: [
      { id: `${pre}-casing`, type: 'line', source: sourceId, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': byState(k.fg, k.fg, k.fgSubtle), 'line-width': ['+', width, byState(4, 3, 2)] } },
      { id: `${pre}-line`, type: 'line', source: sourceId, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': width, 'line-opacity': 0.95 } },
    ],
  }
}

/**
 * What a feature of a built layer is, for the tooltip, onFeatureHover and
 * onSelect. `f` is a MapLibre feature (properties, id).
 */
export function describeLayerFeature(b: BuiltLayer, f: { id?: string | number; properties?: Record<string, unknown> | null }, isCluster: boolean): MapHit {
  const l = b.spec
  const p = (f.properties ?? {}) as Record<string, unknown>
  if (isCluster) {
    const n = Number(p.point_count)
    const id = String(p.cluster_id ?? f.id ?? '')
    return { hit: `pts:${id}`, id, layer: l.id, name: `${n} ${l.label ?? 'points'}`, value: n, valueText: String(n), valueLabel: 'Count', properties: p }
  }
  const id = String(p[l.idProperty ?? 'id'] ?? f.id ?? '')
  const name = String(p[l.nameProperty ?? 'name'] ?? id)
  let value: number | undefined
  let valueText: string | undefined
  if (l.type === 'areas' && l.values) {
    const v = l.values[id]
    value = Number.isFinite(v) ? v : undefined
    valueText = value === undefined ? 'No data' : formatMapValue(l.format, value)
  } else {
    const prop = l.type === 'heat' ? l.weightProperty : l.valueProperty
    const raw = prop ? p[prop] : undefined
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      value = raw
      valueText = formatMapValue(l.format, raw)
    } else if (l.type === 'areas' && prop) valueText = 'No data'
  }
  const catProp = l.type === 'heat' ? undefined : l.categoryProperty
  const category = catProp && p[catProp] != null ? String(p[catProp]) : undefined
  return { hit: `${hitPrefix(l)}:${id}`, id, layer: l.id, name, value, valueText, valueLabel: l.label ?? 'Value', category, properties: p }
}

/** Splits a hit id at its first colon: ['pt', 'DEP-01']. */
export function parseHit(hit: string): [string, string] {
  const i = hit.indexOf(':')
  return i < 0 ? ['', hit] : [hit.slice(0, i), hit.slice(i + 1)]
}
