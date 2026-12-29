import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import clsx from 'clsx'
import { ChartColumn, Table2 } from 'lucide-react'
import type { ECharts, EChartsOption } from 'echarts'
import type { GeoJSON } from 'geojson'
import { useBrand, useTheme, type BrandId, type Theme } from './theme'
import { chartColors, echartsTheme, textScale, type ChartColors } from './chartTheme'
import { widestText } from './textWidth'
import { IconButton } from './Button'
import { Table, type TableColumn } from './Table'
import { formatUtc } from './time'
import { heightNeeded } from './chartRoom'
import { EASED_MARKS, markCount, takeTurn } from './chartTurns'
import { clearOfLegend, legendExtra, legendLines } from './chartLegend'

export type { EChartsOption as ChartOption, ECharts as ChartInstance }
export type { ChartColors }

type EChartsLib = typeof import('echarts')

/** ECharts is large: load it once, on first use, in its own chunk. */
let lib: Promise<EChartsLib> | undefined
let loaded: EChartsLib | undefined
const registered = new Set<string>()
/** Register Noodle's ECharts theme for a theme and brand (once), and return its name. */
function registerChartTheme(echarts: EChartsLib, theme: Theme, brand: BrandId = 'noodle') {
  // The reader's text size is part of the name, so a larger browser text size gets larger chart text.
  const scale = textScale()
  const name = `noodle-${brand}-${theme}${scale === 1 ? '' : `-${scale}`}`
  if (!registered.has(name)) {
    // Single quotes: ECharts writes the family into a double-quoted SVG style attribute.
    const font = getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim().replaceAll('"', "'") || 'sans-serif'
    echarts.registerTheme(name, echartsTheme(theme, font, brand, scale))
    registered.add(name)
  }
  return name
}
function loadEcharts(theme: Theme, brand: BrandId = 'noodle') {
  lib ??= import('echarts').then((m) => (loaded = m))
  return Promise.all([lib, chartFont()]).then(([echarts]) => ({ echarts, name: registerChartTheme(echarts, theme, brand) }))
}

/**
 * Waits for the page's font. A canvas doesn't redraw when a font arrives, and ECharts keeps the widths it
 * measured with the stand-in, so words would be drawn over or cut off.
 */
let font: Promise<unknown> | undefined
function chartFont() {
  const fonts = typeof document === 'undefined' ? undefined : document.fonts
  if (!fonts?.load) return undefined
  const family = getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim() || 'sans-serif'
  return (font ??= Promise.all(['400', '600'].map((weight) => fonts.load(`${weight} 12px ${family}`))).catch(() => undefined))
}

/** What chartToImage needs to know about an instance Chart made. */
type Meta = { theme: Theme; brand: BrandId; themeName: string; renderer: 'canvas' | 'svg' }
const META = new WeakMap<ECharts, Meta>()

/** Maps registered by name, so the same GeoJSON object isn't re-registered on every render. */
const registeredMaps = new Map<string, object>()
function registerMaps(echarts: EChartsLib, maps: Record<string, GeoJSON> | undefined) {
  if (!maps) return
  for (const [name, geo] of Object.entries(maps)) {
    if (registeredMaps.get(name) === geo) continue
    // ECharts' GeoJSON type is its own, narrower copy of the spec.
    echarts.registerMap(name, geo as Parameters<EChartsLib['registerMap']>[1])
    registeredMaps.set(name, geo)
  }
}

/** The chart colours for the current theme and brand. Re-renders when either changes. */
export function useChartColors(): ChartColors {
  const [theme] = useTheme()
  const [brand] = useBrand()
  return useMemo(() => chartColors(theme, brand), [theme, brand])
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/* ------------------------------------------------------------------ */
/* Tooltip names are text                                              */
/* ------------------------------------------------------------------ */

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escapeHtml = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c])

/**
 * The tooltip of a `lines` series: its item's name (or "from > to") and value,
 * escaped, so a name taken from data shows as text and never goes into the
 * page as markup. No markup of ours either (no inline style), for a strict CSP.
 */
function linesTooltip(params: unknown): string {
  const p = (Array.isArray(params) ? params[0] : params) as Loose | undefined
  if (!p) return ''
  const d = (p.data && typeof p.data === 'object' && !Array.isArray(p.data) ? p.data : {}) as Loose
  const name = p.name || d.name || [d.fromName, d.toName].filter((n) => n != null && n !== '').join(' > ')
  const value = Array.isArray(p.value) ? null : p.value
  const seriesName = typeof p.seriesName === 'string' && p.seriesName && !/^series\d+$/.test(p.seriesName) ? p.seriesName : ''
  const line = [name, value].filter((x) => x != null && x !== '').map(escapeHtml).join(' ')
  return seriesName ? `${escapeHtml(seriesName)}<br>${line}` : line
}

const hasFormatter = (t: unknown) => asArray(t as Loose | Loose[]).some((x) => x && typeof x === 'object' && (x as Loose).formatter != null)

/**
 * Defence in depth for GHSA-fgmj-fm8m-jvvx: ECharts before 6.1.0 put a Lines
 * item's name into the HTML tooltip unescaped. Every `lines` series that has
 * no formatter of its own (and no chart-wide one) gets linesTooltip. Exported
 * for tests only.
 */
export function escapeLinesTooltips(option: EChartsOption): EChartsOption {
  const o = option as Loose
  if (hasFormatter(o.tooltip)) return option
  const series = asArray(o.series as Loose | Loose[])
  if (!series.some((s) => s?.type === 'lines' && !hasFormatter(s.tooltip))) return option
  const guarded = series.map((s) => (s?.type === 'lines' && !hasFormatter(s.tooltip) ? { ...s, tooltip: { ...(s.tooltip as Loose), formatter: linesTooltip } } : s))
  return { ...option, series: (Array.isArray(o.series) ? guarded : guarded[0]) as EChartsOption['series'] }
}

/* ------------------------------------------------------------------ */
/* Image export                                                        */
/* ------------------------------------------------------------------ */

export type ChartImageOptions = {
  /** 'png' (default) or 'svg'. Either works whatever the chart's renderer. */
  type?: 'png' | 'svg'
  /** PNG resolution multiplier. Default 2 (sharp in print and on retina). Ignored for SVG. */
  pixelRatio?: number
  /** Fill behind the chart. Default: the theme's surface colour, so text keeps its contrast. 'transparent' for none. */
  background?: string
  /** Components left out of the image. Default: toolbox and dataZoom (controls, not data). */
  excludeComponents?: string[]
  /**
   * Draw it in this theme rather than the one on screen: 'light' for paper
   * (what Chart does when the page is printed). Default: the chart's own.
   */
  theme?: Theme
}

function svgDataUrl(svg: string) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/**
 * The chart as an image, as a data URL: for reports, PDFs, thumbnails and
 * downloads. Pass the instance from `onReady`. Synchronous; works for either
 * renderer (a chart drawn on canvas is re-drawn off screen for SVG, and the
 * other way round). Fonts are the page's, so render while the page is open.
 *
 *   const [chart, setChart] = useState<ChartInstance>()
 *   <Chart … onReady={setChart} />
 *   const png = chartToImage(chart, { type: 'png', pixelRatio: 2 })
 */
export function chartToImage(chart: ECharts, { type = 'png', pixelRatio = 2, background, excludeComponents = ['toolbox', 'dataZoom'], theme }: ChartImageOptions = {}): string {
  const meta = META.get(chart)
  const renderer = meta?.renderer ?? ((chart.getZr().painter as { type?: string }).type === 'svg' ? 'svg' : 'canvas')
  const drawIn = theme ?? meta?.theme
  const bg = background ?? (meta && drawIn ? chartColors(drawIn, meta.brand).surface : 'transparent')
  const sameTheme = !theme || theme === meta?.theme
  if (type === 'png' && renderer === 'canvas' && sameTheme) {
    return chart.getDataURL({ type, pixelRatio, backgroundColor: bg, excludeComponents: excludeComponents as never })
  }
  // Otherwise draw a copy of the current option off screen (SVG via ECharts' string renderer, so the background and exclusions apply).
  if (!loaded || !meta) throw new Error('chartToImage: pass an instance from <Chart onReady>, or use the chart\'s own renderer.')
  const themeName = sameTheme ? meta.themeName : registerChartTheme(loaded, theme!, meta.brand)
  const option = chart.getOption() as Record<string, unknown>
  for (const c of excludeComponents) delete option[c]
  const size = { width: chart.getWidth(), height: chart.getHeight() }
  const copyOption = { ...option, animation: false, backgroundColor: bg }
  if (type === 'svg') {
    const copy = loaded.init(null, themeName, { renderer: 'svg', ssr: true, ...size })
    try {
      copy.setOption(copyOption)
      return svgDataUrl(copy.renderToSVGString())
    } finally {
      copy.dispose()
    }
  }
  const box = document.createElement('div')
  const copy = loaded.init(box, themeName, { renderer: 'canvas', devicePixelRatio: pixelRatio, ...size })
  try {
    copy.setOption(copyOption)
    return copy.getDataURL({ type: 'png', pixelRatio, backgroundColor: bg })
  } finally {
    copy.dispose()
  }
}

/* ------------------------------------------------------------------ */
/* View as table                                                       */
/* ------------------------------------------------------------------ */

export type ChartTableCell = string | number | null
export type ChartTableData = {
  columns: string[]
  rows: ChartTableCell[][]
  /** What the first column sorts by, one per row, when its words would sort wrongly (dates). */
  order?: number[]
}

const asArray = <T,>(x: T | T[] | undefined | null): T[] => (x == null ? [] : Array.isArray(x) ? x : [x])
type Loose = Record<string, unknown>

function cellValue(d: unknown): ChartTableCell {
  if (d == null || d === '-') return null
  if (typeof d === 'number' || typeof d === 'string') return d
  if (Array.isArray(d)) return cellValue(d[d.length - 1])
  if (typeof d === 'object' && 'value' in d) return cellValue((d as Loose).value)
  return null
}

/**
 * The data behind a simple option, as a table: a dataset source, a category
 * axis with one column per series, a time axis likewise (one row per moment),
 * or one series of named values (pie, funnel). Null when the option is shaped otherwise: pass `table` yourself.
 */
export function chartTable(option: EChartsOption): ChartTableData | null {
  const o = option as Loose
  const source = (asArray(o.dataset as Loose | Loose[])[0] as Loose | undefined)?.source
  if (Array.isArray(source) && source.length) {
    if (Array.isArray(source[0])) return { columns: source[0].map(String), rows: source.slice(1).map((r: unknown[]) => r.map(cellValue)) }
    if (typeof source[0] === 'object') {
      const columns = Object.keys(source[0] as Loose)
      return { columns, rows: source.map((r: Loose) => columns.map((c) => cellValue(r[c]))) }
    }
  }
  const series = (asArray(o.series as Loose | Loose[]) as Loose[]).filter((s) => Array.isArray(s.data))
  if (!series.length) return null
  const axes = [...asArray(o.xAxis as Loose | Loose[]), ...asArray(o.yAxis as Loose | Loose[])] as Loose[]
  const cat = axes.find((a) => a.type === 'category' && Array.isArray(a.data))
  if (cat) {
    const cats = (cat.data as unknown[]).map((c) => cellValue(c))
    return {
      columns: [typeof cat.name === 'string' && cat.name ? cat.name : 'Category', ...series.map((s, i) => (typeof s.name === 'string' ? s.name : `Series ${i + 1}`))],
      rows: cats.map((c, i) => [c, ...series.map((s) => cellValue((s.data as unknown[])[i]))]),
    }
  }
  const time = axes.find((a) => a.type === 'time')
  if (time) return timeTable(time, asArray(o.yAxis as Loose | Loose[]).includes(time) ? 1 : 0, series)
  const named = series.find((s) => (s.data as unknown[]).every((d) => d && typeof d === 'object' && 'name' in d && 'value' in d))
  if (named) {
    return {
      columns: ['Name', typeof named.name === 'string' ? named.name : 'Value'],
      rows: (named.data as Loose[]).map((d) => [String(d.name), cellValue(d.value)]),
    }
  }
  return null
}

/** One row per moment any series has a point at, one column per series. `at` is where a point keeps its time. */
function timeTable(axis: Loose, at: 0 | 1, series: Loose[]): ChartTableData | null {
  const moments = new Map<number, ChartTableCell[]>()
  series.forEach((s, i) => {
    for (const d of s.data as unknown[]) {
      const point = d && typeof d === 'object' && 'value' in d ? (d as Loose).value : d
      if (!Array.isArray(point)) continue
      const ms = new Date(point[at] as string | number).getTime()
      if (Number.isNaN(ms)) continue
      if (!moments.has(ms)) moments.set(ms, series.map(() => null))
      moments.get(ms)![i] = cellValue(point[1 - at])
    }
  })
  if (!moments.size) return null
  const order = [...moments.keys()].sort((a, b) => a - b)
  const time = order.some((ms) => ms % 86_400_000 !== 0)
  const seconds = order.some((ms) => ms % 60_000 !== 0)
  return {
    columns: [typeof axis.name === 'string' && axis.name.trim() ? axis.name : 'Time', ...series.map((s, i) => (typeof s.name === 'string' ? s.name : `Series ${i + 1}`))],
    rows: order.map((ms) => [formatUtc(ms, { time, seconds }), ...moments.get(ms)!]),
    order,
  }
}

const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })
const formatCell = (v: ChartTableCell) => (v == null ? '–' : typeof v === 'number' ? numberFormat.format(v) : v)

function ChartDataTable({ data, label, height }: { data: ChartTableData; label: string; height: number | string }) {
  const rows = useMemo(() => data.rows.map((cells, i) => ({ key: String(i), cells, order: data.order?.[i] })), [data])
  const columns = useMemo<TableColumn<{ key: string; cells: ChartTableCell[]; order?: number }>[]>(
    () =>
      data.columns.map((name, i) => {
        const numeric = rows.some((r) => typeof r.cells[i] === 'number')
        return {
          key: String(i),
          header: name,
          stacked: i === 0 ? 'title' : undefined,
          align: numeric && i > 0 ? 'right' : 'left',
          sort: (r) => (i === 0 && r.order != null ? r.order : r.cells[i]),
          cell: (r) => formatCell(r.cells[i]),
        }
      }),
    [data, rows],
  )
  return (
    <div className="w-full min-w-0 overflow-auto" style={{ maxHeight: height }}>
      <Table label={`${label} (data)`} columns={columns} rows={rows} rowKey={(r) => r.key} stackBelow={360} />
    </div>
  )
}

/** How wide a legend's words are drawn, in px. */
const measureLegend = (text: string) => widestText([text], '2xs')

/* ------------------------------------------------------------------ */
/* Chart                                                               */
/* ------------------------------------------------------------------ */

/**
 * A chart, drawn by Apache ECharts in the Noodle look. Pass any ECharts
 * option: the theme supplies colours, type, axes, tooltips and legends, so an
 * option only says what the data is and how it is encoded.
 *
 * Follows the theme, resizes with its container, and doesn't animate under
 * prefers-reduced-motion. Take series colours from useChartColors().
 *
 * `table` adds a "Show as table" toggle (the numbers, for screen readers and
 * anyone who wants them); `maps` registers GeoJSON for geo and map series;
 * `onReady` hands over the instance, e.g. for chartToImage(); `onBrush` lets
 * people drag across the x axis to pick a span (a time window, FB-165).
 *
 * Charts on one page are drawn one after another, in page order, so the page
 * can scroll while they come in. More than 500 marks appear without easing in.
 *
 * In print the chart is drawn again in the light theme as an image
 * (chartToImage, on the browser's beforeprint), so it reads on paper whatever
 * the screen's theme, and keeps its label as the image's text alternative.
 */
export function Chart({ option: given, height: givenHeight = 320, label, onEvents, onReady, onBrush, renderer = 'canvas', table, maps, className }: {
  option: EChartsOption
  /** Height in px, or any CSS length. Width always fills the container. */
  height?: number | string
  /** Accessible name: what the chart shows. Say the finding, not the chart type. */
  label: string
  /** ECharts events, e.g. { click: (p) => select(p.name) }. */
  onEvents?: Record<string, (params: any) => void>
  /** The ECharts instance, once drawn (and again if it is re-made on a theme or renderer change): for dispatchAction, chartToImage and the like. */
  onReady?: (chart: ECharts) => void
  /**
   * Drag across the chart to pick a span of the x axis: called with its ends in
   * axis values (ms on a time axis, indices on a category axis), then the
   * selection clears. Pointer only, so pair it with a keyboard way to set the
   * same span (TimeRangePicker).
   */
  onBrush?: (span: { from: number; to: number }) => void
  /** 'canvas' (default) is fastest; 'svg' keeps text and shapes as vectors (crisp print, smaller files for simple charts). */
  renderer?: 'canvas' | 'svg'
  /** Adds a "Show as table" toggle. 'auto' derives the table from the option (see chartTable); or pass columns and rows. */
  table?: ChartTableData | 'auto'
  /** GeoJSON by map name, registered (echarts.registerMap) before the option is set: for `geo` and `map` series. */
  maps?: Record<string, GeoJSON>
  className?: string
}) {
  const [theme] = useTheme()
  const [brand] = useBrand()
  const el = useRef<HTMLDivElement>(null)
  // Ends this chart's turn, once its marks are drawn.
  const endTurn = useRef<() => void>(undefined)
  const [chart, setChart] = useState<ECharts>()
  const [showTable, setShowTable] = useState(false)

  // A legend that wraps gets room of its own (FB-367).
  const [width, setWidth] = useState(0)
  const extra = useMemo(() => legendExtra(legendLines(given, width, measureLegend)), [given, width])
  // A chart with a row per name (report kit) is drawn tall enough to read them all.
  const tall = typeof givenHeight === 'number' ? Math.max(givenHeight, heightNeeded(given)) : undefined
  const option = useMemo(() => clearOfLegend(given, extra, tall), [given, extra, tall])
  const height = tall === undefined ? givenHeight : tall + extra

  // One instance per theme and renderer: ECharts can't change either after init.
  useEffect(() => {
    let alive = true
    let instance: ECharts | undefined
    let ro: ResizeObserver | undefined
    loadEcharts(theme, brand).then(({ echarts, name }) => {
      if (!alive || !el.current) return
      endTurn.current = takeTurn(el.current, () => {
        if (!alive || !el.current) return
        instance = echarts.init(el.current, name, { renderer })
        META.set(instance, { theme, brand, themeName: name, renderer })
        ro = new ResizeObserver(() => {
          instance?.resize()
          setWidth((w) => el.current?.clientWidth || w) // hidden behind its table: keep the last width
        })
        ro.observe(el.current)
        setWidth(el.current.clientWidth)
        setChart(instance)
      })
    })
    return () => {
      alive = false
      endTurn.current?.()
      ro?.disconnect()
      instance?.dispose()
      setChart(undefined)
    }
  }, [theme, brand, renderer])

  const brushing = !!onBrush
  const brushFn = useRef(onBrush)
  brushFn.current = onBrush
  useEffect(() => {
    if (!chart) return
    try {
      if (loaded) registerMaps(loaded, maps)
      // ECharts writes aria-label onto the element: give it our label rather than its generated description.
      chart.setOption({ aria: { enabled: true, label: { description: label } }, ...((reducedMotion() || markCount(option) > EASED_MARKS) && { animation: false }), ...escapeLinesTooltips(option), ...(brushing && brushOption(chartColors(theme, brand), option)) }, { notMerge: true })
    } finally {
      endTurn.current?.()
    }
    // Dragging brushes at once, with no toolbox button to press first. setOption resets the cursor, so take it again each time.
    if (brushing) chart.dispatchAction({ type: 'takeGlobalCursor', key: 'brush', brushOption: { brushType: 'lineX', brushMode: 'single' } })
  }, [chart, option, maps, label, brushing, theme, brand])

  useEffect(() => {
    if (!chart || !brushing) return
    const end = (params: unknown) => {
      const r = (params as { areas?: { coordRange?: unknown }[] }).areas?.[0]?.coordRange
      if (Array.isArray(r) && typeof r[0] === 'number' && typeof r[1] === 'number' && r[0] !== r[1]) brushFn.current?.({ from: Math.min(r[0], r[1]), to: Math.max(r[0], r[1]) })
      // The new span arrives as new data; the drawn selection would only sit over it.
      chart.dispatchAction({ type: 'brush', areas: [] })
    }
    chart.on('brushEnd', end)
    return () => {
      chart.off('brushEnd', end)
    }
  }, [chart, brushing])

  // Escape hides the tip without moving the pointer (WCAG 1.4.13), and does nothing else while one shows:
  // a dialog round the chart stays open.
  useEffect(() => {
    if (!chart) return
    let shown = false
    const show = () => { shown = true }
    const hide = () => { shown = false }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !shown) return
      e.preventDefault()
      e.stopPropagation()
      chart.dispatchAction({ type: 'hideTip' })
      shown = false
    }
    chart.on('showTip', show)
    chart.on('hideTip', hide)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('keydown', key, true)
      chart.off('showTip', show)
      chart.off('hideTip', hide)
    }
  }, [chart])

  useEffect(() => {
    if (!chart || !onEvents) return
    for (const [name, fn] of Object.entries(onEvents)) chart.on(name, fn)
    return () => {
      for (const [name, fn] of Object.entries(onEvents)) chart.off(name, fn)
    }
  }, [chart, onEvents])

  useEffect(() => {
    if (chart) onReady?.(chart)
  }, [chart, onReady])

  // Print: just before the browser prints, draw the chart in the light theme as an image and print that instead.
  const [printImage, setPrintImage] = useState<string | null>(null)
  useEffect(() => {
    if (!chart) return
    const before = () => {
      // Already laid out for paper (the canvas hidden, so sized to nothing): keep the image drawn last time.
      if (!el.current?.offsetWidth) return
      try {
        const url = chartToImage(chart, { type: 'png', theme: 'light', pixelRatio: 2 })
        // Synchronously, so the image is in the page the browser is about to print.
        flushSync(() => setPrintImage(url))
      } catch {
        // No image: the chart prints as drawn on screen.
      }
    }
    window.addEventListener('beforeprint', before)
    return () => window.removeEventListener('beforeprint', before)
  }, [chart])

  const tableData = useMemo(() => (table === 'auto' ? chartTable(option) : table ?? null), [table, option])

  // Windows high contrast can't recolour a canvas: keep the chart on its own theme's surface, so its text stays readable (FB-320).
  const { surface } = useChartColors()
  const canvas = <div ref={el} role="img" aria-label={label} hidden={showTable} data-chart-canvas="" className={clsx('w-full min-w-0 forced-color-adjust-none forced-colors:bg-(--chart-surface)', printImage && !showTable && 'print:hidden')} style={{ height, '--chart-surface': surface } as CSSProperties} />
  // Screen: never shown (display: none, so not in the accessibility tree). Paper: in place of the canvas.
  const paper = printImage && !showTable ? <img src={printImage} alt={label} data-chart-print="" className="hidden h-auto w-full print:block" /> : null
  // data-chart: kept whole on paper (base.css), never split across two pages.
  if (!table) return <div data-chart="" className={clsx('w-full min-w-0', className)}>{canvas}{paper}</div>
  return (
    <div data-chart="" className={clsx('flex w-full min-w-0 flex-col gap-1', className)}>
      {tableData && (
        <div className="flex justify-end" data-print="hide">
          <IconButton
            size="sm"
            icon={showTable ? ChartColumn : Table2}
            label={showTable ? 'Show as chart' : 'Show as table'}
            onClick={() => setShowTable((s) => !s)}
          />
        </div>
      )}
      {canvas}
      {paper}
      {showTable && tableData && <ChartDataTable data={tableData} label={label} height={height} />}
    </div>
  )
}

/** The brush Chart adds for onBrush: a span of the first x axis, in the chart's band and line colours. */
function brushOption(c: ChartColors, option: EChartsOption) {
  return {
    // ECharts adds brush buttons to a toolbox, making one if there is none. Dragging is the way in, so hide the one it would make.
    ...(!option.toolbox && { toolbox: { show: false } }),
    brush: {
      xAxisIndex: 0,
      brushType: 'lineX' as const,
      brushMode: 'single' as const,
      transformable: false,
      brushStyle: { color: c.band, borderColor: c.lineStrong, borderWidth: 1, opacity: 0.6 },
      outOfBrush: { colorAlpha: 1 },
    },
  }
}

/**
 * A chart with its words: a title that states the finding, an optional
 * subtitle (units, period), and a source line. Text lives outside the canvas
 * so it wraps on a phone and can be selected and read by screen readers.
 */
export function ChartFigure({ title, subtitle, source, children, className }: {
  title?: ReactNode
  subtitle?: ReactNode
  source?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <figure className={clsx('m-0 flex min-w-0 flex-col gap-2', className)}>
      {(title || subtitle) && (
        <figcaption>
          {title && <div className="text-sm font-semibold text-fg">{title}</div>}
          {subtitle && <div className="text-2xs text-fg-subtle">{subtitle}</div>}
        </figcaption>
      )}
      {children}
      {source && <div className="text-2xs text-fg-subtle">{source}</div>}
    </figure>
  )
}

/** A reference line (target, average, today) for a series' markLine.data. */
export type ReferenceLine = ({ xAxis: number | string } | { yAxis: number | string }) & { label: { formatter: string; position: 'end' | 'insideEndTop' } | { show: false } }
export function referenceLine(axis: 'xAxis' | 'yAxis', value: number | string, label?: string): ReferenceLine {
  const l: ReferenceLine['label'] = label ? { formatter: label, position: axis === 'xAxis' ? 'end' : 'insideEndTop' } : { show: false }
  return axis === 'xAxis' ? { xAxis: value, label: l } : { yAxis: value, label: l }
}
