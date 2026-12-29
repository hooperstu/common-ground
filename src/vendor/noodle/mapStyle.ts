/**
 * Map styles and helpers that need nothing from another host: the bundled
 * world basemap (Natural Earth 1:110m countries, coloured from tokens),
 * resolving a Map `style`, and place labels drawn as HTML so a style needs
 * no glyphs. The basemap's data loads on first use, in its own chunk.
 */
import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson'
import type { MapGeoJSONFeature, MapLibreMap, MapOptions } from 'maplibre-gl'
import { tokenColor } from './chartTheme'
import type { BrandId, Theme } from './tokens/index.ts'

type StyleSpecification = Exclude<MapOptions['style'], string | undefined>

/**
 * A Map basemap: a style URL or object the app serves itself, 'blank' (a plain
 * background in the theme's surface colour) or 'outline' (the bundled world
 * basemap: land, sea, coasts and country boundaries in the theme's colours).
 */
export type MapStyle = string | StyleSpecification | 'blank' | 'outline' | StreetsStyle

/** The bundled countries: `id` is Natural Earth's ADM0_A3 code ('FRA', 'GBR'), `name` its NAME. */
export type WorldCountries = FeatureCollection<Polygon | MultiPolygon, { id: string; name: string }>

let world: Promise<WorldCountries> | undefined

/**
 * The world's countries at 1:110m (Natural Earth 5.1.2, public domain), bundled
 * with Noodle: 177 shapes, 168 KB (56 KB gzipped), loaded on the first call in
 * a chunk of its own and kept. Join a choropleth on `id` (ADM0_A3).
 */
export function worldCountries(): Promise<WorldCountries> {
  world ??= import('./basemap/world-110m.json').then((m) => (m.default ?? m) as unknown as WorldCountries)
  return world
}

/** The colours of the bundled basemap. */
export type BasemapColors = {
  /** Sea and everything off the land: surface-0. */
  water: string
  /** Land: surface-1, the panel colour, so data drawn on land reads as it does on a panel. */
  land: string
  /** Coasts and country boundaries: fg-subtle, held at 4.5:1 against both land and sea in every theme and brand (CONTRAST_PAIRS, tokens:check), above the 3:1 a meaningful line needs. */
  boundary: string
}

/** The basemap's colours for a theme and brand, from the semantic tokens. */
export function basemapColors(theme: Theme, brand: BrandId = 'noodle'): BasemapColors {
  return { water: tokenColor(theme, 'surface-0', brand), land: tokenColor(theme, 'surface-1', brand), boundary: tokenColor(theme, 'fg-subtle', brand) }
}

/** Layer ids of the bundled basemap, bottom to top. Add your own layers after them (or before 'noodle-basemap-boundary' to keep borders on top). */
export const BASEMAP_LAYERS = ['noodle-basemap-water', 'noodle-basemap-land', 'noodle-basemap-boundary'] as const

/**
 * The bundled basemap as a MapLibre style object, from countries you already
 * hold (see worldCountries). No glyphs, sprite or tiles: nothing is fetched.
 */
export function basemapStyleFrom(countries: WorldCountries, theme: Theme, brand: BrandId = 'noodle'): StyleSpecification {
  const c = basemapColors(theme, brand)
  return {
    version: 8,
    name: `Noodle outline (${theme})`,
    sources: { 'noodle-basemap': { type: 'geojson', data: countries as never, attribution: 'Natural Earth' } },
    layers: [
      { id: BASEMAP_LAYERS[0], type: 'background', paint: { 'background-color': c.water } },
      { id: BASEMAP_LAYERS[1], type: 'fill', source: 'noodle-basemap', paint: { 'fill-color': c.land, 'fill-antialias': false } },
      {
        id: BASEMAP_LAYERS[2],
        type: 'line',
        source: 'noodle-basemap',
        layout: { 'line-join': 'round' },
        paint: { 'line-color': c.boundary, 'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.6, 4, 1, 8, 1.5] },
      },
    ],
  }
}

/**
 * The bundled world basemap ('outline') as a MapLibre style object, for a
 * theme and brand. Loads the countries on first use (see worldCountries).
 * Use it with your own MapLibre map; `<Map style="outline">` does this for you.
 */
export async function basemapStyle(theme: Theme, brand: BrandId = 'noodle'): Promise<StyleSpecification> {
  return basemapStyleFrom(await worldCountries(), theme, brand)
}

/* ------------------------------------------------------------------ */
/* Street detail from the app's own vector tiles                       */
/* ------------------------------------------------------------------ */

/** Source-layer names and the road class property in a vector tile schema. */
export type StreetSchema = {
  /** Polygon layer of lakes, reservoirs and wide rivers. */
  water: string
  /** Line layer of rivers, canals and streams. Omit when the schema has none. */
  waterway?: string
  /** Line layer of roads and paths. */
  roads: string
  /** Road property holding the class ('motorway', 'primary', 'residential' …). */
  roadClass: string
  /** Polygon layer of building footprints. */
  buildings: string
  /** Sea polygons, for `coast: 'tiles'`: the layer, and [property, value] when it shares one with lakes. */
  ocean?: { layer: string; match?: readonly [string, string] }
  /** Polygon layer of land use, and its class property: built-up areas (BUILT_UP_CLASSES) are tinted. */
  landuse?: { layer: string; class: string }
  /** Line layer of boundaries, with `admin_level` and `maritime` properties, for `coast: 'tiles'`. */
  boundaries?: string
  /** Point layer of place names, with its class and name properties, for `names`. */
  places?: { layer: string; class: string; name: string }
}

/** OpenMapTiles (planetiler, tilemaker's default) and Shortbread (VersaTiles) names. */
export const STREET_SCHEMAS = {
  openmaptiles: { water: 'water', waterway: 'waterway', roads: 'transportation', roadClass: 'class', buildings: 'building', ocean: { layer: 'water', match: ['class', 'ocean'] }, landuse: { layer: 'landuse', class: 'class' }, boundaries: 'boundary', places: { layer: 'place', class: 'class', name: 'name' } },
  shortbread: { water: 'water_polygons', waterway: 'water_lines', roads: 'streets', roadClass: 'kind', buildings: 'buildings', ocean: { layer: 'ocean' }, landuse: { layer: 'land', class: 'kind' }, boundaries: 'boundaries', places: { layer: 'place_labels', class: 'kind', name: 'name' } },
} as const satisfies Record<string, StreetSchema>

/** Road classes drawn as major roads, in both schemas. Everything else is a minor road. */
export const MAJOR_ROAD_CLASSES = ['motorway', 'trunk', 'primary', 'secondary'] as const

/** Land use classes tinted as built-up areas, in both schemas. */
export const BUILT_UP_CLASSES = ['residential', 'commercial', 'retail', 'industrial', 'suburb', 'quarter', 'neighbourhood'] as const

/** Place classes that get a name, biggest first, and the zoom each starts at, so a region shows its towns before its suburbs. */
export const PLACE_NAMES: readonly { classes: readonly string[]; fromZoom: number }[] = [
  { classes: ['capital', 'state_capital', 'city'], fromZoom: 0 },
  { classes: ['town'], fromZoom: 7 },
  { classes: ['village'], fromZoom: 10 },
  { classes: ['suburb', 'hamlet', 'quarter'], fromZoom: 12 },
  { classes: ['neighbourhood'], fromZoom: 14 },
]

export type StreetTilesOptions = {
  /**
   * Your vector tiles, served from your own origin: a tile URL template such as
   * '/tiles/london/{z}/{x}/{y}.pbf', or a TileJSON URL such as '/tiles/london.json'.
   * A URL on another host is refused (it would leave an air-gapped install).
   */
  tiles: string
  /** 'openmaptiles' (default), 'shortbread', or your own source-layer names. */
  schema?: keyof typeof STREET_SCHEMAS | StreetSchema
  /** Zoom from which streets, water and buildings show. Default 12. For a map of a region, the lowest zoom your tiles hold. */
  fromZoom?: number
  /** Highest zoom the tiles hold; MapLibre overzooms past it. Default 14. Ignored for TileJSON. */
  maxzoom?: number
  /** Attribution for the tiles, in the map's corner. Default '© OpenStreetMap contributors (ODbL)', which OpenStreetMap's licence asks for. */
  attribution?: string
  /**
   * Where land, sea and boundaries come from once streets show. 'outline'
   * (default): the bundled world shapes, right for a country or a city inland.
   * 'tiles': your tiles, for a small stretch of coast, where the world shapes
   * are too coarse. The tiles must have been built with the coastline.
   */
  coast?: 'outline' | 'tiles'
  /**
   * Names of cities, towns, villages and suburbs, from the tiles, drawn as
   * HTML (no glyphs) and kept from overlapping. Default false. Pass a property
   * name for a language: names: 'name:en' ('name', then 'name:latin', where it is missing).
   */
  names?: boolean | string
}

/** A Map `style` for the bundled outline basemap with street detail from your tiles. Make one with streetsStyle(). */
export type StreetsStyle = { kind: 'noodle-streets'; streets: StreetTilesOptions }

/**
 * The bundled outline basemap plus street detail (water, buildings, minor and
 * major roads) from vector tiles your app serves, coloured from tokens and
 * following the theme: `<Map style={streetsStyle({ tiles: '/tiles/london/{z}/{x}/{y}.pbf' })}>`.
 * For a region with a coast, take the coast from the tiles too, and turn on
 * place names: `streetsStyle({ tiles, fromZoom: 6, coast: 'tiles', names: true })`.
 * No glyphs or sprites, so roads have no names.
 */
export function streetsStyle(streets: StreetTilesOptions): StreetsStyle {
  sameOriginTiles(streets.tiles)
  return { kind: 'noodle-streets', streets }
}

const isStreets = (s: unknown): s is StreetsStyle => typeof s === 'object' && s !== null && (s as StreetsStyle).kind === 'noodle-streets'

/** Throws for a tile URL on another host: tiles come from the app's own origin. */
export function sameOriginTiles(url: string): void {
  if (/^(data|blob):/i.test(url)) return
  // A relative URL ('/tiles/…', 'tiles/…') resolves against the page, so it is the page's origin.
  if (!/^[a-z][a-z0-9+.-]*:|^\/\//i.test(url)) return
  const here = typeof location === 'undefined' ? undefined : location.origin
  let there: string | undefined
  try {
    // {z}/{x}/{y} aren't valid in every URL position; swap them out to parse the host.
    there = new URL(url.replace(/\{[a-z]+\}/gi, '0'), here).origin
  } catch {
    there = undefined
  }
  if (!there || there !== here) throw new Error(`Noodle Map: street tiles must come from this site, not ${url}. Serve them from your own origin, e.g. /tiles/<name>/{z}/{x}/{y}.pbf.`)
}

/** The colours of street detail, from the semantic tokens. */
export type StreetColors = {
  /** Lakes and rivers: surface-0, the sea colour, outlined in line-strong so they show on land. */
  water: string
  waterEdge: string
  /** Built-up areas: surface-2, no outline. */
  builtUp: string
  /** Building footprints: surface-2, outlined in line-strong. */
  building: string
  buildingEdge: string
  /** Minor roads: line-strong (context, like a grid line). */
  minorRoad: string
  /** Major roads: fg-subtle, the boundary colour, 4.5:1 on land in every theme and brand. */
  majorRoad: string
  /** The coast and country boundaries from the tiles: fg-subtle, as on the outline basemap. */
  coast: string
}

export function streetColors(theme: Theme, brand: BrandId = 'noodle'): StreetColors {
  const t = (n: string) => tokenColor(theme, n, brand)
  return { water: t('surface-0'), waterEdge: t('line-strong'), builtUp: t('surface-2'), building: t('surface-2'), buildingEdge: t('line-strong'), minorRoad: t('line-strong'), majorRoad: t('fg-subtle'), coast: t('fg-subtle') }
}

/**
 * Layer ids of the street detail, bottom to top. They sit under the basemap's
 * boundary layer. Land, coast and border are there only with `coast: 'tiles'`,
 * place only with `names`, and any whose source layer the schema lacks is left out.
 */
export const STREET_LAYERS = [
  'noodle-streets-land', 'noodle-streets-built-up', 'noodle-streets-ocean', 'noodle-streets-water', 'noodle-streets-waterway', 'noodle-streets-building',
  'noodle-streets-road-minor', 'noodle-streets-road-major', 'noodle-streets-coast', 'noodle-streets-border', 'noodle-streets-place',
] as const
const PLACE_LAYER = 'noodle-streets-place'

/**
 * The outline basemap with street detail from your vector tiles, as a MapLibre
 * style object, from countries you already hold. Nothing is fetched but your tiles.
 */
export function streetsStyleFrom(countries: WorldCountries, options: StreetTilesOptions, theme: Theme, brand: BrandId = 'noodle'): StyleSpecification {
  sameOriginTiles(options.tiles)
  const base = basemapStyleFrom(countries, theme, brand)
  const c = streetColors(theme, brand)
  const schema: StreetSchema = typeof options.schema === 'object' ? options.schema : STREET_SCHEMAS[options.schema ?? 'openmaptiles']
  const minzoom = options.fromZoom ?? 12
  const attribution = options.attribution ?? '© OpenStreetMap contributors (ODbL)'
  const template = /\{z\}/.test(options.tiles)
  const source = template
    ? { type: 'vector' as const, tiles: [options.tiles], maxzoom: options.maxzoom ?? 14, attribution }
    : { type: 'vector' as const, url: options.tiles, attribution }
  const major = ['match', ['get', schema.roadClass], [...MAJOR_ROAD_CLASSES], true, false]
  const width = (lo: number, hi: number) => ['interpolate', ['exponential', 1.6], ['zoom'], minzoom, lo, 18, hi]
  const src = 'noodle-streets'
  const round = { 'line-cap': 'round', 'line-join': 'round' }
  const own = options.coast === 'tiles'
  const { ocean, landuse, boundaries, places } = schema
  const id = (part: string) => `noodle-streets-${part}`
  const layers = [
    // From here in, everything is land until the tiles' water covers it.
    ...(own ? [{ id: id('land'), type: 'background', minzoom, paint: { 'background-color': base.layers[1].paint!['fill-color' as never] } }] : []),
    ...(landuse ? [{ id: id('built-up'), type: 'fill', source: src, 'source-layer': landuse.layer, minzoom, filter: ['match', ['get', landuse.class], [...BUILT_UP_CLASSES], true, false], paint: { 'fill-color': c.builtUp, 'fill-antialias': false } }] : []),
    ...(own && ocean && ocean.layer !== schema.water ? [{ id: id('ocean'), type: 'fill', source: src, 'source-layer': ocean.layer, minzoom, paint: { 'fill-color': c.water, 'fill-antialias': false } }] : []),
    { id: id('water'), type: 'fill', source: src, 'source-layer': schema.water, minzoom, paint: { 'fill-color': c.water, 'fill-outline-color': c.waterEdge } },
    ...(schema.waterway ? [{ id: id('waterway'), type: 'line', source: src, 'source-layer': schema.waterway, minzoom, layout: round, paint: { 'line-color': c.waterEdge, 'line-width': width(0.75, 3) } }] : []),
    { id: id('building'), type: 'fill', source: src, 'source-layer': schema.buildings, minzoom: Math.max(minzoom, 14), paint: { 'fill-color': c.building, 'fill-outline-color': c.buildingEdge } },
    { id: id('road-minor'), type: 'line', source: src, 'source-layer': schema.roads, minzoom, filter: ['!', major], layout: round, paint: { 'line-color': c.minorRoad, 'line-width': width(0.5, 6) } },
    { id: id('road-major'), type: 'line', source: src, 'source-layer': schema.roads, minzoom, filter: major, layout: round, paint: { 'line-color': c.majorRoad, 'line-width': width(1, 10) } },
    ...(own && ocean ? [{ id: id('coast'), type: 'line', source: src, 'source-layer': ocean.layer, minzoom, ...(ocean.match && { filter: ['==', ['get', ocean.match[0]], ocean.match[1]] }), layout: { 'line-join': 'round' }, paint: { 'line-color': c.coast, 'line-width': width(1, 2) } }] : []),
    ...(own && boundaries ? [{ id: id('border'), type: 'line', source: src, 'source-layer': boundaries, minzoom, filter: ['all', ['<=', ['to-number', ['get', 'admin_level'], 99], 2], ['!', ['in', ['to-string', ['get', 'maritime']], ['literal', ['1', 'true']]]]], layout: { 'line-join': 'round' }, paint: { 'line-color': c.coast, 'line-width': width(1, 2), 'line-dasharray': [4, 2] } }] : []),
    // Nothing to see: the points streetNames() hangs its HTML labels on.
    ...(options.names && places ? [{
      id: PLACE_LAYER, type: 'circle', source: src, 'source-layer': places.layer, minzoom,
      filter: ['any', ...PLACE_NAMES.map((n) => ['all', ['>=', ['zoom'], n.fromZoom], ['match', ['get', places.class], [...n.classes], true, false]])],
      metadata: { 'noodle:names': [...(typeof options.names === 'string' ? [options.names] : []), places.name, 'name', 'name:latin'], 'noodle:class': places.class },
      paint: { 'circle-radius': 1, 'circle-opacity': 0 },
    }] : []),
  ]
  const [water, land, boundary] = base.layers
  // With its own coast, the coarse world shapes stop where the tiles start.
  const until = <T extends object>(l: T): T => (own ? { ...l, maxzoom: minzoom } : l)
  return { ...base, name: `Noodle streets (${theme})`, sources: { ...base.sources, [src]: source }, layers: [water, until(land), ...(layers as StyleSpecification['layers']), until(boundary)] }
}

/**
 * Draws the place names of a streetsStyle({ names }) basemap, biggest places
 * first, and returns a function that removes them. The Map does this for you;
 * call it on style.load with your own MapLibre map. Null when the map's style
 * has no place layer.
 */
export function streetNames(map: MapLibreMap): (() => void) | null {
  const meta = (map.getLayer(PLACE_LAYER) as { metadata?: { 'noodle:names': string[]; 'noodle:class': string } } | undefined)?.metadata
  if (!meta) return null
  const rank = (f: MapGeoJSONFeature) => PLACE_NAMES.findIndex((n) => n.classes.includes(String(f.properties?.[meta['noodle:class']])))
  return htmlLabels(map, {
    layer: PLACE_LAYER,
    // tilemaker writes only 'name:latin', planetiler 'name' as well.
    text: (f) => meta['noodle:names'].map((n) => f.properties?.[n]).find(Boolean),
    // OpenMapTiles ranks places inside a class too: 1 is the most important.
    priority: (f) => rank(f) * 100 + Number(f.properties?.rank ?? 50),
    halo: true,
  })
}

/** A plain background in the theme's surface colour: no tiles, no data. */
export function blankStyle(theme: Theme, brand: BrandId = 'noodle'): StyleSpecification {
  return { version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': tokenColor(theme, 'surface-1', brand) } }] }
}

/** The theme's --map-style token, unquoted ('' when unset or outside a browser). */
export function mapStyleToken(): string {
  if (typeof document === 'undefined') return ''
  return getComputedStyle(document.documentElement).getPropertyValue('--map-style').trim().replace(/^["']|["']$/g, '')
}

/**
 * What a Map `style` means, ready for MapLibre: 'blank', 'outline' and
 * streetsStyle() become style objects in the theme's colours; a URL or object passes through; with
 * none, the theme's --map-style token is used (and 'blank' when that is unset).
 */
export async function resolveMapStyle(style: MapStyle | undefined, theme: Theme, brand: BrandId = 'noodle'): Promise<string | StyleSpecification> {
  const chosen = style ?? (mapStyleToken() || 'blank')
  if (chosen === 'blank') return blankStyle(theme, brand)
  if (chosen === 'outline') return basemapStyle(theme, brand)
  if (isStreets(chosen)) return streetsStyleFrom(await worldCountries(), chosen.streets, theme, brand)
  return chosen
}

/* ------------------------------------------------------------------ */
/* Labels drawn as HTML                                                */
/* ------------------------------------------------------------------ */

export type HtmlLabelOptions = {
  /** The layer whose point features get a label (a circle or symbol layer, clusters included), as filtered and in its zoom range. */
  layer: string
  /** The label for a feature, or null for none. */
  text: (feature: MapGeoJSONFeature) => string | null | undefined
  /** Label colour for a feature, e.g. textOn(fill) for a count on a filled circle. Default: the fg token. */
  color?: (feature: MapGeoJSONFeature) => string
  /** 'center' (on the point, for counts) or 'right' (beside it, for names). Default 'center'. */
  anchor?: 'center' | 'right'
  /** Offset in px from the point when anchor is 'right'. Default 8. */
  offset?: number
  /**
   * Lower is more important. With it, a label that would cover a more
   * important one is left out until there is room. Default: every label is drawn.
   */
  priority?: (feature: MapGeoJSONFeature) => number
  /** An outline in the land colour, so a name reads over roads and boundaries. Default false. */
  halo?: boolean
}

/**
 * Text labels for a point layer, drawn as HTML over the map instead of a
 * MapLibre symbol layer, so the style needs no glyphs (nothing fetched). They
 * follow pan and zoom, are hidden from screen readers (put the same facts in
 * the map's label, tooltip or a table), and are positioned with CSSOM only, so
 * they work under a strict CSP. Returns a function that removes them.
 * Points only: for areas, label a point layer of their centres.
 */
export function htmlLabels(map: MapLibreMap, { layer, text, color, anchor = 'center', offset = 8, priority, halo = false }: HtmlLabelOptions): () => void {
  const container = map.getContainer()
  const box = document.createElement('div')
  box.className = 'noodle-map-labels pointer-events-none absolute inset-0 overflow-hidden'
  box.setAttribute('aria-hidden', 'true')
  container.insertBefore(box, container.querySelector('.maplibregl-control-container'))
  const els = new globalThis.Map<string, HTMLElement>()
  let frame = 0

  /** The layer's features in the loaded tiles, honouring its filter, zoom range and visibility. */
  const shown = (): MapGeoJSONFeature[] => {
    const l = map.getLayer(layer) as { source?: string; sourceLayer?: string; minzoom?: number; maxzoom?: number } | undefined
    if (!l?.source || map.getLayoutProperty(layer, 'visibility') === 'none') return []
    const z = map.getZoom()
    if (z < (l.minzoom ?? 0) || z >= (l.maxzoom ?? 24)) return []
    const filter = map.getFilter(layer)
    return map.querySourceFeatures(l.source, { sourceLayer: l.sourceLayer, ...(filter ? { filter } : {}) }) as MapGeoJSONFeature[]
  }
  const wrap = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180
  // On a globe, a point on the far side projects onto the canvas too. It is visible
  // only if the screen point maps back to it (otherwise it lands on the near side).
  const occluded = (lng: number, lat: number, p: { x: number; y: number }) => {
    if (map.getProjection?.()?.type !== 'globe') return false
    const back = map.unproject([p.x, p.y])
    return Math.abs(back.lat - lat) > 2 || Math.abs(wrap(back.lng - lng)) > 2
  }

  /** The longitudes at which a point is on screen: once, or once per copy of the world in view. */
  const copies = (lng: number): number[] => {
    if (map.getRenderWorldCopies?.() !== true || map.getProjection?.()?.type === 'globe') return [lng]
    const view = map.getBounds()
    const first = lng + 360 * Math.ceil((view.getWest() - lng) / 360)
    const out: number[] = []
    for (let x = first; x <= view.getEast(); x += 360) out.push(x)
    return out
  }

  const draw = () => {
    frame = 0
    const seen = new Set<string>()
    const placed: { x: number; y: number; w: number; h: number }[] = []
    const canvas = map.getCanvas()
    const [w, h] = [canvas.clientWidth, canvas.clientHeight]
    const features = shown()
    if (priority) features.sort((a, b) => priority(a) - priority(b))
    for (const f of features) {
      if (f.geometry.type !== 'Point') continue
      const [lng0, lat] = f.geometry.coordinates as [number, number]
      // A flat map zoomed out repeats the world, so a point can be on screen more than once: each copy is drawn, so each is labelled.
      for (const [copy, lng] of copies(lng0).entries()) {
        // A point near a tile edge comes back once per tile: one label each.
        const key = `${f.id ?? f.properties?.cluster_id ?? ''}@${wrap(lng0).toFixed(4)},${lat.toFixed(4)}#${copy}`
        if (seen.has(key)) continue
        const p = map.project([lng, lat])
        if (p.x < 0 || p.y < 0 || p.x > w || p.y > h || occluded(lng, lat, p)) continue
        const label = text(f)
        if (label == null || label === '') continue
        let el = els.get(key)
        if (!el) {
          el = document.createElement('span')
          el.className = 'absolute left-0 top-0 whitespace-nowrap text-2xs font-semibold text-fg'
          if (halo) el.classList.add('noodle-map-halo')
          el.dataset.numeric = ''
          box.appendChild(el)
          els.set(key, el)
        }
        if (el.textContent !== label) el.textContent = label
        if (priority) {
          const [bw, bh] = [el.offsetWidth, el.offsetHeight]
          const at = { x: anchor === 'right' ? p.x + offset : p.x - bw / 2, y: p.y - bh / 2, w: bw, h: bh }
          // No room: not marked as seen, so it is taken off below.
          if (placed.some((o) => at.x < o.x + o.w + 4 && o.x < at.x + at.w + 4 && at.y < o.y + o.h && o.y < at.y + at.h)) continue
          placed.push(at)
        }
        seen.add(key)
        if (color) el.style.color = color(f)
        el.style.transform = anchor === 'right'
          ? `translate(${Math.round(p.x + offset)}px, ${Math.round(p.y)}px) translateY(-50%)`
          : `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%)`
      }
    }
    for (const [key, el] of els) {
      if (seen.has(key)) continue
      el.remove()
      els.delete(key)
    }
  }
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  map.on('render', schedule)
  schedule()
  return () => {
    map.off('render', schedule)
    if (frame) cancelAnimationFrame(frame)
    box.remove()
    els.clear()
  }
}
