/**
 * Plotly figures (application/vnd.plotly.v1+json: what `fig.show()` and a
 * figure as a cell's value send from Jupyter) as an option for Noodle's
 * <Chart>. Plotly.js is not needed: this is a pure conversion of the figure's
 * JSON, so it also runs in a worker.
 *
 * Drawn: scatter and scattergl (markers, lines, splines and steps, filled and
 * stacked areas), bar (vertical, horizontal, grouped, stacked), histogram
 * (count, percent, probability), pie and donut, and heatmap. The figure's
 * title, axis titles, axis types (log, date, category), legend and height are
 * kept; its colours and fonts are not (Noodle's theme draws it, so it passes
 * contrast and follows the theme). Hidden traces are left out; "legendonly"
 * traces start switched off in the legend. Numpy arrays sent as
 * `{ dtype, bdata, shape }` (Plotly 6) are decoded.
 *
 * Other trace types are listed in `skipped`. A figure with nothing drawable
 * gives null, so the output falls back to its next MIME type.
 */
import { roomForNames } from './axisRoom.ts'

/** A Plotly figure: traces and layout, as Plotly's JSON has them. */
export type PlotlyFigure = { data?: Record<string, unknown>[]; layout?: Record<string, unknown> }

/** What plotlyToChart gives: the option, the title (drawn above the canvas), a table for "Show as table" and what was left out. */
export type PlotlyChart = {
  option: Record<string, unknown>
  title?: string
  /** layout.height, when set. */
  height?: number
  /** The numbers behind the chart, for "Show as table". */
  table: { columns: string[]; rows: (string | number | null)[][] }
  /** Trace types that could not be drawn. */
  skipped: string[]
}

/** The MIME type Plotly figures arrive as. */
export const PLOTLY_MIME = 'application/vnd.plotly.v1+json'

type Rec = Record<string, unknown>
type Cell = string | number | null
type AxisKind = 'category' | 'time' | 'value' | 'log'

const DTYPES: Record<string, [bytes: number, read: (v: DataView, o: number) => number]> = {
  f8: [8, (v, o) => v.getFloat64(o, true)], f4: [4, (v, o) => v.getFloat32(o, true)],
  i1: [1, (v, o) => v.getInt8(o)], u1: [1, (v, o) => v.getUint8(o)],
  i2: [2, (v, o) => v.getInt16(o, true)], u2: [2, (v, o) => v.getUint16(o, true)],
  i4: [4, (v, o) => v.getInt32(o, true)], u4: [4, (v, o) => v.getUint32(o, true)],
  i8: [8, (v, o) => Number(v.getBigInt64(o, true))], u8: [8, (v, o) => Number(v.getBigUint64(o, true))],
}

/** A Plotly array: a plain list, or a numpy array encoded as base64 with its dtype. */
function arr(v: unknown): unknown[] {
  if (Array.isArray(v)) return v
  if (!v || typeof v !== 'object' || !('bdata' in v) || !('dtype' in v)) return []
  const { dtype, bdata, shape } = v as { dtype: string; bdata: string; shape?: string | number[] }
  const d = DTYPES[String(dtype).replace(/^[<>|=]/, '')]
  if (!d || typeof bdata !== 'string') return []
  let bin: string
  try {
    bin = atob(bdata)
  } catch {
    return []
  }
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const view = new DataView(bytes.buffer)
  const flat: number[] = []
  for (let o = 0; o + d[0] <= bytes.length; o += d[0]) flat.push(d[1](view, o))
  const dims = typeof shape === 'string' ? shape.split(',').map(Number) : shape
  // The shape is the figure's own claim: believe it only when it accounts for exactly the numbers that came (FB-306).
  if (Array.isArray(dims) && dims.length === 2 && flat.length > 0 && dims.every((d) => Number.isSafeInteger(d) && d > 0) && dims[0] * dims[1] === flat.length) {
    return Array.from({ length: dims[0] }, (_, r) => flat.slice(r * dims[1], (r + 1) * dims[1]))
  }
  return flat
}

/** Plotly titles are a string or { text }, and may hold <b>, <br> and the like. */
function words(t: unknown): string | undefined {
  const s = typeof t === 'string' ? t : t && typeof t === 'object' && typeof (t as Rec).text === 'string' ? ((t as Rec).text as string) : undefined
  if (s === undefined) return undefined
  const plain = s.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
  return plain || undefined
}

const DATE = /^\d{4}-\d{2}(-\d{2}([ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?)?)?/
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null)
const cell = (v: unknown): Cell => (v === null || v === undefined ? null : typeof v === 'number' ? (Number.isFinite(v) ? v : null) : String(v))

function axisKind(values: unknown[], declared: unknown): AxisKind {
  if (declared === 'log') return 'log'
  if (declared === 'date') return 'time'
  if (declared === 'category' || declared === 'multicategory') return 'category'
  if (declared === 'linear') return 'value'
  const first = values.find((v) => v !== null && v !== undefined)
  if (typeof first === 'number') return 'value'
  if (typeof first === 'string' && DATE.test(first)) return 'time'
  return 'category'
}

const short = (n: number) => (Number.isInteger(n) ? String(n) : String(+n.toPrecision(4)))

type Series = { name: string; type: string; xs: unknown[]; ys: unknown[]; extra: Rec; hidden: boolean }

/**
 * A Plotly figure as a Chart option, or null when none of its traces can be
 * drawn (or it isn't a figure). Pass `colors.sequential` from useChartColors()
 * so a heatmap's scale follows the theme.
 */
export function plotlyToChart(figure: unknown, colors?: { sequential?: string[] }): PlotlyChart | null {
  if (!figure || typeof figure !== 'object') return null
  const fig = figure as PlotlyFigure
  const traces = Array.isArray(fig.data) ? fig.data.filter((t) => t && typeof t === 'object') : []
  const layout: Rec = fig.layout && typeof fig.layout === 'object' ? fig.layout : {}
  const xaxis = (layout.xaxis ?? {}) as Rec
  const yaxis = (layout.yaxis ?? {}) as Rec
  const title = words(layout.title)
  const height = typeof layout.height === 'number' && layout.height > 0 ? layout.height : undefined
  const skipped: string[] = []
  const done = (option: Rec, table: PlotlyChart['table']): PlotlyChart => ({ option, title, height, table, skipped: [...new Set(skipped)] })
  const visible = traces.filter((t) => t.visible !== false)
  const nameOf = (t: Rec, i: number) => words(t.name) ?? `Trace ${i + 1}`

  // ---- Pie: drawn alone (it has no axes) -------------------------------------------
  const pies = visible.filter((t) => t.type === 'pie')
  if (pies.length) {
    for (const t of visible) if (t.type !== 'pie') skipped.push(String(t.type ?? 'scatter'))
    const t = pies[0]
    if (pies.length > 1) skipped.push('pie (only the first is drawn)')
    const labels = arr(t.labels)
    const values = arr(t.values)
    const n = Math.max(labels.length, values.length)
    const data = Array.from({ length: n }, (_, i) => ({ name: String(labels[i] ?? i), value: num(values[i]) ?? (values.length ? 0 : 1) }))
    const hole = typeof t.hole === 'number' && t.hole > 0 && t.hole < 1 ? t.hole : 0
    const name = nameOf(t, 0)
    return done(
      {
        tooltip: { trigger: 'item' },
        legend: { show: layout.showlegend !== false, type: 'scroll', top: 0 },
        series: [{ type: 'pie', name, radius: hole ? [`${Math.round(hole * 70)}%`, '70%'] : '70%', top: 24, data }],
      },
      { columns: ['Name', name], rows: data.map((d) => [d.name, d.value]) },
    )
  }

  // ---- Heatmap: drawn alone ----------------------------------------------------------
  const heat = visible.find((t) => t.type === 'heatmap')
  if (heat) {
    for (const t of visible) if (t !== heat) skipped.push(String(t.type ?? 'scatter'))
    const z = arr(heat.z).map((row) => arr(row))
    const xs = arr(heat.x).length ? arr(heat.x) : (z[0] ?? []).map((_, i) => i)
    const ys = arr(heat.y).length ? arr(heat.y) : z.map((_, i) => i)
    const data: [number, number, number | null][] = []
    let lo = Infinity
    let hi = -Infinity
    z.forEach((row, r) => row.forEach((v, c) => {
      const n = num(v)
      data.push([c, r, n])
      if (n !== null) { lo = Math.min(lo, n); hi = Math.max(hi, n) }
    }))
    if (!data.length) return null
    const xName = words(xaxis.title)
    const yName = words(yaxis.title)
    return done(
      roomForNames({
        tooltip: { position: 'top' },
        grid: { left: 8, right: 16, top: 16, bottom: 56, containLabel: true },
        xAxis: { type: 'category', data: xs.map(String), name: xName, nameLocation: 'middle', nameGap: 28 },
        yAxis: { type: 'category', data: ys.map(String), name: yName, nameLocation: 'middle', nameGap: 40 },
        visualMap: {
          min: Number.isFinite(lo) ? lo : 0, max: Number.isFinite(hi) ? hi : 1, calculable: true, orient: 'horizontal', left: 'center', bottom: 0,
          ...(colors?.sequential?.length && { inRange: { color: colors.sequential } }),
        },
        series: [{ type: 'heatmap', name: nameOf(heat, 0), data }],
      }),
      { columns: [xName ?? 'x', yName ?? 'y', nameOf(heat, 0)], rows: data.map(([c, r, v]) => [cell(xs[c]), cell(ys[r]), v]) },
    )
  }

  // ---- Cartesian: scatter, lines, areas, bars, histograms ---------------------------
  const series: Series[] = []
  const hists: { t: Rec; i: number; values: number[]; horizontal: boolean }[] = []
  visible.forEach((t, i) => {
    const type = String(t.type ?? 'scatter')
    const name = nameOf(t, i)
    const hidden = t.visible === 'legendonly'
    let xs = arr(t.x)
    let ys = arr(t.y)
    if (type === 'scatter' || type === 'scattergl') {
      if (!xs.length) xs = ys.map((_, k) => k)
      const mode = typeof t.mode === 'string' ? t.mode : ys.length < 20 ? 'lines+markers' : 'lines'
      const lines = mode.includes('lines')
      const line = (t.line ?? {}) as Rec
      const fill = typeof t.fill === 'string' && t.fill !== 'none'
      const stack = typeof t.stackgroup === 'string' ? t.stackgroup : undefined
      series.push({
        name, xs, ys, hidden,
        type: lines || stack ? 'line' : 'scatter',
        extra: {
          ...(lines && { showSymbol: mode.includes('markers') }),
          ...(line.shape === 'spline' && { smooth: true }),
          ...(typeof line.shape === 'string' && /^(hv|vh|hvh|vhv)$/.test(line.shape) && { step: line.shape === 'vh' ? 'start' : line.shape === 'hv' ? 'end' : 'middle' }),
          ...((fill || stack) && { areaStyle: {} }),
          ...(stack && { stack }),
        },
      })
    } else if (type === 'bar') {
      const horizontal = t.orientation === 'h'
      if (horizontal && !ys.length) ys = xs.map((_, k) => k)
      if (!horizontal && !xs.length) xs = ys.map((_, k) => k)
      // Kept as category-then-value; flipped when the axes are built.
      series.push({ name, type: horizontal ? 'barh' : 'bar', xs: horizontal ? ys : xs, ys: horizontal ? xs : ys, hidden, extra: {} })
    } else if (type === 'histogram') {
      const horizontal = !xs.length && ys.length > 0
      hists.push({ t, i, horizontal, values: (horizontal ? ys : xs).map(num).filter((n): n is number => n !== null) })
    } else skipped.push(type)
  })

  // Histograms share their bins, so their bars line up.
  if (hists.length) {
    const all = hists.flatMap((h) => h.values)
    if (all.length) {
      let lo = Infinity
      let hi = -Infinity
      for (const v of all) { if (v < lo) lo = v; if (v > hi) hi = v }
      const asked = hists.map((h) => num(h.t.nbinsx) ?? num(h.t.nbinsy)).find((n) => n !== null && n > 0)
      const bins = Math.max(1, Math.min(200, Math.round(asked ?? Math.ceil(Math.log2(Math.max(...hists.map((h) => h.values.length))) + 1))))
      const width = (hi - lo) / bins || 1
      const labels = Array.from({ length: bins }, (_, b) => `${short(lo + b * width)}–${short(lo + (b + 1) * width)}`)
      for (const h of hists) {
        const counts = new Array<number>(bins).fill(0)
        for (const v of h.values) counts[Math.min(bins - 1, Math.floor((v - lo) / width))]++
        const norm = h.t.histnorm
        const scaled = norm === 'percent' ? counts.map((c) => (100 * c) / (h.values.length || 1)) : norm === 'probability' ? counts.map((c) => c / (h.values.length || 1)) : counts
        series.push({ name: nameOf(h.t, h.i), type: h.horizontal ? 'barh' : 'bar', xs: labels, ys: scaled, hidden: h.t.visible === 'legendonly', extra: { barCategoryGap: '2%' } })
      }
    } else skipped.push('histogram (no numbers)')
  }
  if (!series.length) return null

  const horizontal = series.some((s) => s.type === 'barh')
  const barLike = series.filter((s) => s.type === 'bar' || s.type === 'barh')
  if (horizontal && series.some((s) => s.type !== 'barh')) {
    // Horizontal bars and anything vertical can't share axes: keep the horizontal bars.
    for (const s of series.filter((s) => s.type !== 'barh')) skipped.push(s.type === 'line' || s.type === 'scatter' ? 'scatter' : s.type)
    series.splice(0, series.length, ...series.filter((s) => s.type === 'barh'))
  }

  const catAxis = horizontal ? yaxis : xaxis
  const valAxis = horizontal ? xaxis : yaxis
  const kind: AxisKind = barLike.length && !horizontal && series.every((s) => s.type === 'bar') && axisKind(series.flatMap((s) => s.xs), catAxis.type) === 'value'
    ? 'category' // numeric vertical bars are drawn as categories: each bar labelled, and the table lines up
    : axisKind(series.flatMap((s) => s.xs), catAxis.type)
  const isCat = kind === 'category'
  const xName = words(catAxis.title)
  const yName = words(valAxis.title)

  // The x values, in order: first seen for categories, ascending otherwise.
  const keys = new Map<string, unknown>()
  for (const s of series) for (const x of s.xs) if (x !== null && x !== undefined && !keys.has(String(x))) keys.set(String(x), x)
  let order = [...keys.values()]
  if (!isCat) order = order.sort((a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0))
  const index = new Map(order.map((x, i) => [String(x), i]))

  const barmode = layout.barmode
  const stackBars = barmode === 'stack' || barmode === 'relative'
  const aligned = series.map((s) => {
    const row: Cell[] = new Array(order.length).fill(null)
    s.xs.forEach((x, k) => {
      const at = index.get(String(x))
      if (at !== undefined) row[at] = num(s.ys[k])
    })
    return row
  })
  const echartsSeries = series.map((s, j) => {
    const isBar = s.type === 'bar' || s.type === 'barh'
    const data = isCat ? aligned[j] : s.xs.map((x, k) => [x, num(s.ys[k])])
    return {
      type: isBar ? 'bar' : s.type,
      name: s.name,
      data,
      ...(isBar && stackBars && { stack: 'bars' }),
      ...(isBar && barmode === 'overlay' && { barGap: '-100%' }),
      ...s.extra,
    }
  })
  const table = {
    columns: [xName ?? (horizontal ? 'y' : 'x'), ...series.map((s) => s.name)],
    rows: order.map((x, i) => [cell(x), ...aligned.map((a) => a[i])]),
  }
  const hiddenNames = series.filter((s) => s.hidden).map((s) => s.name)
  const legendShown = layout.showlegend === true || (layout.showlegend !== false && series.length > 1)
  const legend = { show: legendShown, type: 'scroll', top: 0, ...(hiddenNames.length && { selected: Object.fromEntries(hiddenNames.map((n) => [n, false])) }) }

  const axisType = (k: AxisKind) => (k === 'time' ? 'time' : k === 'log' ? 'log' : k === 'category' ? 'category' : 'value')
  // Axis names as chartOption places them: the value axis's at its top end (vertical) or under it (horizontal).
  const categoryAxis = { type: axisType(kind), name: xName, ...(horizontal ? { nameLocation: 'start' } : { nameLocation: 'middle', nameGap: 28 }), ...(isCat && { data: order.map(String) }), ...(!isCat && kind !== 'time' && { scale: true }) }
  const valueAxis = { type: valAxis.type === 'log' ? 'log' : 'value', name: yName, ...(horizontal && { nameLocation: 'middle', nameGap: 28 }), ...(!barLike.length && { scale: true }) }
  return done(
    {
      tooltip: { trigger: series.every((s) => s.type === 'scatter') ? 'item' : 'axis' },
      legend,
      grid: { left: 8, right: 16, top: (legendShown ? 28 : 0) + (yName && !horizontal ? 32 : 16), bottom: (horizontal ? yName : xName) ? 40 : 16, containLabel: true },
      xAxis: horizontal ? valueAxis : categoryAxis,
      yAxis: horizontal ? categoryAxis : valueAxis,
      series: echartsSeries,
    },
    table,
  )
}
