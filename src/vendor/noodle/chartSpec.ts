/**
 * Chart specs: a small, serialisable description of a chart ("bar of value by
 * region, summed") and the functions that turn rows into an ECharts option for
 * Noodle's <Chart>. Pure: no React and no DOM, so a Web Worker (a notebook
 * kernel) can build the option and post it back. Options hold plain data only
 * (no functions), so they survive postMessage.
 *
 * Colours are left to <Chart>'s theme. The one exception is a heatmap's scale:
 * pass `{ sequential }` from useChartColors() so it follows the theme.
 */

export type ChartKind =
  | 'bar' | 'line' | 'area' | 'scatter' | 'pie' | 'histogram' | 'heatmap'
  // FB-116: report kinds.
  | 'funnel' | 'pyramid' | 'treemap' | 'sunburst' | 'radar' | 'gauge' | 'waterfall' | 'boxplot' | 'calendar' | 'sankey'
  | 'sparkline' | 'pareto' | 'bullet' | 'slope' | 'bump' | 'control' | 'burndown' | 'diverging' | 'rag' | 'riskmatrix' | 'milestones'
  | 'tree' | 'network' | 'chord' | 'multiples'
export type ChartAggregate = 'sum' | 'avg' | 'count' | 'min' | 'max' | 'none'
export type ChartSpec = {
  kind: ChartKind
  /** Category, time or numeric field along the bottom (the slices of a pie, the binned field of a histogram). */
  x: string
  /** One or more measure fields. [] is allowed with aggregate 'count'. Pie and heatmap use the first. */
  y: string[]
  /** Split into one series per value of this field (group by). A heatmap's rows. */
  series?: string
  aggregate: ChartAggregate
  stacked?: boolean
  /** Bar only: bars run left to right. */
  horizontal?: boolean
  /** Category order. Dates, lines and areas always run in x order. */
  sort?: 'x' | 'value-desc' | 'value-asc' | 'none'
  /** Top N categories (bar), or slices (pie, default 8, the last being Other). */
  limit?: number
  /** Histogram bins, default 10. */
  bins?: number
  title?: string
  /** Treemap and sunburst: the fields from the outer level in (default [x, series]). */
  path?: string[]
  /** Sankey: the field naming where each flow goes (x is where it comes from). */
  target?: string
  /** Gauge: the top of the scale (default: a round number above the value). */
  max?: number
  /** Waterfall: end with a Total bar. Default true. */
  total?: boolean
  /** Bar, line, area: horizontal reference lines (a target, a limit, an average). */
  reference?: { value: number; label?: string }[]
  /** Bar, line, area: shaded value ranges (a tolerance, a normal range). */
  bands?: { from: number; to: number; label?: string }[]
  /** Line, area, bar: add a moving average of each measure over this many points. */
  movingAverage?: number
  /** Bar, line, area: measures drawn against a second axis on the right (a rate beside a count). */
  secondaryAxis?: string[]
  /** RAG strip: the status words in order, worst first. Default ['red', 'amber', 'green']. */
  statuses?: string[]
  /** Small multiples: what each small chart is. Default 'line'. */
  facetKind?: 'line' | 'bar'
}
export type ChartField = { name: string; type: 'number' | 'string' | 'boolean' | 'date' | string }
/** Optional theme colours chartOption can't know by itself (it is pure). */
export type ChartSpecColors = {
  /** A heatmap's and a calendar's scale, low to high (useChartColors().sequential). */
  sequential?: string[]
  /** Meaning colours (useChartColors().tone): a waterfall's rises (green), falls (red) and total (grey); RAG and risk colours. */
  tone?: Partial<Record<'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'grey' | 'purple', string>>
  /** Below to above (useChartColors().diverging): a diverging bar's two ends. */
  diverging?: string[]
  /** Reference lines and bands (useChartColors().reference). */
  reference?: string
}

type Row = Record<string, unknown>
type Option = Record<string, unknown>

/** Series colours run out after this many: the rest fold into "Other". */
const MAX_SERIES = 8
const PIE_LIMIT = 8
const OTHER = 'Other'
const BLANK = '(blank)'
const ISO_DATE = /^\d{4}-\d{2}(-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?)?$/

const KIND_WORDS: Record<ChartKind, string> = {
  bar: 'Bar chart', line: 'Line chart', area: 'Area chart', scatter: 'Scatter plot', pie: 'Pie chart', histogram: 'Histogram', heatmap: 'Heatmap',
  funnel: 'Funnel', pyramid: 'Pyramid', treemap: 'Treemap', sunburst: 'Sunburst', radar: 'Radar chart', gauge: 'Gauge', waterfall: 'Waterfall chart',
  boxplot: 'Box plot', calendar: 'Calendar heatmap', sankey: 'Sankey diagram',
  sparkline: 'Sparkline', pareto: 'Pareto chart', bullet: 'Bullet chart', slope: 'Slope chart', bump: 'Bump chart', control: 'Control chart',
  burndown: 'Burn-down chart', diverging: 'Diverging bar chart', rag: 'RAG strip', riskmatrix: 'Risk matrix', milestones: 'Milestones',
  tree: 'Tree', network: 'Network diagram', chord: 'Chord diagram', multiples: 'Small multiples',
}
const AGG_WORDS: Record<ChartAggregate, string> = { sum: 'Sum', avg: 'Average', count: 'Count', min: 'Min', max: 'Max', none: '' }

/* ---- Values -------------------------------------------------------------- */

const isDateValue = (v: unknown) => (v instanceof Date && !Number.isNaN(v.getTime())) || (typeof v === 'string' && ISO_DATE.test(v.trim()))

function dateKey(d: Date) {
  const iso = d.toISOString()
  return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso.slice(0, 16).replace('T', ' ')
}

/** A value as a category name. */
function keyOf(v: unknown): string {
  if (v == null || v === '') return BLANK
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? BLANK : dateKey(v)
  return String(v)
}

/** A value as a number, or null. Numeric strings count (drivers return decimals as strings). */
function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'bigint') return Number(v)
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  return null
}

/** Short, exact-enough number for labels (bin edges, scale ends). */
const short = (n: number) => (Number.isInteger(n) ? String(n) : String(Number(n.toPrecision(4))))

type XKind = 'date' | 'number' | 'string'
function xKindOf(rows: Row[], field: string): XKind {
  for (const r of rows) {
    const v = r[field]
    if (v == null || v === '') continue
    if (isDateValue(v)) return 'date'
    if (num(v) !== null) return 'number'
    return 'string'
  }
  return 'string'
}

function compareKeys(kind: XKind, nums: Map<string, number>) {
  return (a: string, b: string) => {
    if (a === OTHER || a === BLANK) return 1
    if (b === OTHER || b === BLANK) return -1
    if (kind === 'number') return (nums.get(a) ?? 0) - (nums.get(b) ?? 0)
    return a.localeCompare(b, undefined, { numeric: true })
  }
}

/* ---- Aggregation --------------------------------------------------------- */

type Acc = { n: number; rows: number; sum: number; min: number; max: number; first: number | null }
const newAcc = (): Acc => ({ n: 0, rows: 0, sum: 0, min: Infinity, max: -Infinity, first: null })

function add(acc: Acc, v: number | null) {
  acc.rows++
  if (v === null) return
  acc.n++
  acc.sum += v
  if (v < acc.min) acc.min = v
  if (v > acc.max) acc.max = v
  if (acc.first === null) acc.first = v
}

function result(acc: Acc | undefined, how: ChartAggregate): number | null {
  if (!acc) return null
  if (how === 'count') return acc.rows
  if (!acc.n) return null
  switch (how) {
    case 'sum': return acc.sum
    case 'avg': return Math.round((acc.sum / acc.n) * 100) / 100
    case 'min': return acc.min
    case 'max': return acc.max
    default: return acc.first
  }
}

/* ---- Checks -------------------------------------------------------------- */

function check(rows: Row[], spec: ChartSpec) {
  if (!spec.x) throw new Error('Choose a field for X.')
  if (!rows.length) return
  const keys = new Set<string>()
  for (const r of rows.slice(0, 500)) for (const k of Object.keys(r)) keys.add(k)
  for (const f of [spec.x, ...spec.y, spec.series, spec.target, ...(spec.path ?? [])]) {
    if (f && !keys.has(f)) throw new Error(`There is no field called "${f}" in the data.`)
  }
}

/** The measures a spec plots: ['count'] for a count, else its Y fields. */
function measuresOf(spec: ChartSpec, max = Infinity): string[] {
  if (spec.aggregate === 'count') return ['count']
  if (!spec.y.length) throw new Error('Choose at least one Y field, or use Count.')
  return spec.y.slice(0, max)
}

const measureLabel = (m: string, how: ChartAggregate) => (how === 'count' ? 'Count' : how === 'none' ? m : `${AGG_WORDS[how]} of ${m}`)

/**
 * The series values to keep, ranked by size: at most MAX_SERIES, the rest
 * folded into "Other" (series colours are never cycled).
 */
function seriesKeys(rows: Row[], field: string, measure: string, how: ChartAggregate, max = MAX_SERIES): { keep: Set<string>; fold: boolean; order: string[] } {
  const size = new Map<string, number>()
  const seen: string[] = []
  for (const r of rows) {
    const k = keyOf(r[field])
    if (!size.has(k)) seen.push(k)
    const v = how === 'count' ? 1 : Math.abs(num(r[measure]) ?? 0)
    size.set(k, (size.get(k) ?? 0) + v)
  }
  if (seen.length <= max) return { keep: new Set(seen), fold: false, order: seen }
  const ranked = [...seen].sort((a, b) => (size.get(b) ?? 0) - (size.get(a) ?? 0)).slice(0, max - 1)
  const keep = new Set(ranked)
  return { keep, fold: true, order: [...seen.filter((s) => keep.has(s)), OTHER] }
}

/* ---- Layout -------------------------------------------------------------- */

function frame(spec: ChartSpec, legend: boolean, bottom = 8) {
  const titleH = spec.title ? 28 : 0
  const out: Option = {}
  if (spec.title) out.title = { text: spec.title, left: 0, top: 0 }
  if (legend) out.legend = { type: 'scroll', top: titleH }
  out.grid = { left: 8, right: 16, top: titleH + (legend ? 28 : 0) + 24, bottom, containLabel: true }
  return out
}

/* ---- Bar, line, area ----------------------------------------------------- */

function cartesian(rows: Row[], spec: ChartSpec, colors?: ChartSpecColors): Option {
  const how = spec.aggregate
  const measures = measuresOf(spec)
  const xKind = xKindOf(rows, spec.x)
  const split = spec.series ? seriesKeys(rows, spec.series, measures[0], how) : null

  const nameOf = (s: string | null, m: string) =>
    s === null ? measureLabel(m, how) : measures.length > 1 ? `${s} · ${measureLabel(m, how)}` : s
  const names: string[] = []
  const measureOfName = new Map<string, string>()
  for (const s of split ? split.order : [null]) for (const m of measures) { names.push(nameOf(s, m)); measureOfName.set(nameOf(s, m), m) }

  const groups = new Map<string, Map<string, Acc>>()
  const xNums = new Map<string, number>()
  for (const r of rows) {
    const x = keyOf(r[spec.x])
    if (xKind === 'number') xNums.set(x, num(r[spec.x]) ?? 0)
    let g = groups.get(x)
    if (!g) groups.set(x, (g = new Map()))
    const s = split ? (split.keep.has(keyOf(r[spec.series!])) ? keyOf(r[spec.series!]) : OTHER) : null
    for (const m of measures) {
      const name = nameOf(s, m)
      let acc = g.get(name)
      if (!acc) g.set(name, (acc = newAcc()))
      add(acc, how === 'count' ? null : num(r[m]))
    }
  }

  let cats = [...groups.keys()]
  const value = (c: string, n: string) => result(groups.get(c)?.get(n), how)
  const total = (c: string) => names.reduce((t, n) => t + (value(c, n) ?? 0), 0)
  const byX = compareKeys(xKind, xNums)

  const inXOrder = xKind === 'date' || spec.kind !== 'bar'
  const sort = inXOrder ? 'x' : (spec.sort ?? (xKind === 'number' ? 'x' : 'none'))
  const limit = spec.kind === 'bar' && spec.limit && spec.limit > 0 ? Math.floor(spec.limit) : 0
  if (limit && cats.length > limit) {
    // Dates keep the latest periods; anything else keeps the biggest categories.
    const keep = new Set(xKind === 'date' ? [...cats].sort(byX).slice(-limit) : [...cats].sort((a, b) => total(b) - total(a)).slice(0, limit))
    cats = cats.filter((c) => keep.has(c))
  }
  if (sort === 'x') cats.sort(byX)
  else if (sort === 'value-desc') cats.sort((a, b) => total(b) - total(a))
  else if (sort === 'value-asc') cats.sort((a, b) => total(a) - total(b))

  const horizontal = spec.kind === 'bar' && !!spec.horizontal
  const stack = spec.stacked && names.length > 1 ? 'total' : undefined
  const legend = names.length > 1
  const single = names.length === 1 || (split && measures.length === 1)
  const catAxis: Option = horizontal
    ? { type: 'category', name: spec.x, data: cats, inverse: true, nameLocation: 'start' }
    : { type: 'category', name: spec.x, data: cats, nameLocation: 'middle', nameGap: 28 }
  const valAxis: Option = { type: 'value', ...(single && { name: measureLabel(measures[0], how) }), ...(horizontal && { nameLocation: 'middle', nameGap: 28 }) }

  const secondary = new Set(horizontal ? [] : (spec.secondaryAxis ?? []).filter((m) => measures.includes(m)))
  const series: Option[] = names.map((name) => ({
    type: spec.kind === 'bar' ? 'bar' : 'line',
    name,
    data: cats.map((c) => value(c, name)),
    ...(stack && !secondary.has(measureOfName.get(name)!) && { stack }),
    ...(spec.kind === 'area' && { areaStyle: { opacity: stack ? 0.7 : 0.2 } }),
    ...(secondary.has(measureOfName.get(name)!) && { yAxisIndex: 1 }),
    emphasis: { focus: 'series' },
  }))
  const avgWindow = Math.floor(spec.movingAverage ?? 0)
  if (avgWindow > 1) {
    for (const name of [...names]) {
      series.push({
        type: 'line', name: `${name}, ${avgWindow}-point average`, showSymbol: false, smooth: false,
        lineStyle: { type: 'dashed', width: 1.5 }, data: movingAverage(cats.map((c) => value(c, name)), avgWindow),
        ...(secondary.has(measureOfName.get(name)!) && { yAxisIndex: 1 }),
      })
    }
  }
  const marks = referenceMarks(spec, colors, horizontal)
  if (marks && series[0]) Object.assign(series[0], marks)
  const yAxes = secondary.size
    ? [
      { type: 'value', name: measures.filter((m) => !secondary.has(m)).map((m) => measureLabel(m, how)).join(', ') },
      { type: 'value', name: [...secondary].map((m) => measureLabel(m, how)).join(', '), splitLine: { show: false } },
    ]
    : valAxis

  return {
    ...frame(spec, legend || avgWindow > 1, 32),
    tooltip: { trigger: 'axis', axisPointer: { type: spec.kind === 'bar' ? 'shadow' : 'line' } },
    xAxis: horizontal ? valAxis : catAxis,
    yAxis: horizontal ? catAxis : yAxes,
    series,
  }
}

/** A moving average over `window` points (null until there are enough). */
export function movingAverage(values: (number | null)[], window: number): (number | null)[] {
  return values.map((_, i) => {
    if (i < window - 1) return null
    const part = values.slice(i - window + 1, i + 1).filter((v): v is number => v !== null)
    return part.length ? Math.round((part.reduce((a, b) => a + b, 0) / part.length) * 100) / 100 : null
  })
}

/** Reference lines and bands as ECharts markLine / markArea on the value axis. */
function referenceMarks(spec: ChartSpec, colors?: ChartSpecColors, horizontal = false): Option | null {
  const axis = horizontal ? 'xAxis' : 'yAxis'
  const lines = (spec.reference ?? []).filter((r) => Number.isFinite(r.value))
  const bands = (spec.bands ?? []).filter((b) => Number.isFinite(b.from) && Number.isFinite(b.to))
  if (!lines.length && !bands.length) return null
  const out: Option = {}
  if (lines.length) {
    out.markLine = {
      silent: true, symbol: 'none',
      lineStyle: { type: 'dashed', width: 1.5, ...(colors?.reference && { color: colors.reference }) },
      label: { position: 'insideEndTop', formatter: '{b}', textBorderWidth: 0 },
      data: lines.map((r) => ({ name: r.label ?? String(r.value), [axis]: r.value })),
    }
  }
  if (bands.length) {
    out.markArea = {
      silent: true,
      itemStyle: { opacity: 0.12, ...(colors?.reference && { color: colors.reference }) },
      label: { position: 'insideTopLeft' },
      data: bands.map((b) => [{ name: b.label ?? '', [axis]: Math.min(b.from, b.to) }, { [axis]: Math.max(b.from, b.to) }]),
    }
  }
  return out
}

/* ---- Histogram ----------------------------------------------------------- */

function histogram(rows: Row[], spec: ChartSpec): Option {
  const bins = Math.max(1, Math.min(100, Math.floor(spec.bins ?? 10)))
  const values = rows.map((r) => num(r[spec.x]))
  const present = values.filter((v): v is number => v !== null)
  if (rows.length && !present.length) throw new Error(`A histogram needs a numeric X field; "${spec.x}" has no numbers.`)
  const min = present.length ? Math.min(...present) : 0
  const max = present.length ? Math.max(...present) : 0
  const width = (max - min) / bins || 1
  const labels = Array.from({ length: bins }, (_, i) => `${short(min + i * width)}–${short(min + (i + 1) * width)}`)

  const split = spec.series ? seriesKeys(rows, spec.series, spec.x, 'count') : null
  const names = split ? split.order : ['Count']
  const counts = new Map(names.map((n) => [n, new Array<number>(bins).fill(0)]))
  rows.forEach((r, i) => {
    const v = values[i]
    if (v === null) return
    const b = Math.min(bins - 1, Math.floor((v - min) / width))
    const s = split ? (split.keep.has(keyOf(r[spec.series!])) ? keyOf(r[spec.series!]) : OTHER) : 'Count'
    counts.get(s)![b]++
  })
  const stack = spec.stacked && names.length > 1 ? 'total' : undefined
  return {
    ...frame(spec, names.length > 1, 32),
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: { type: 'category', name: spec.x, data: labels, nameLocation: 'middle', nameGap: 28 },
    yAxis: { type: 'value', name: 'Count' },
    series: names.map((name) => ({ type: 'bar', name, data: counts.get(name), barCategoryGap: '4%', ...(stack && { stack }), emphasis: { focus: 'series' } })),
  }
}

/* ---- Scatter ------------------------------------------------------------- */

function scatter(rows: Row[], spec: ChartSpec): Option {
  if (!spec.y.length) throw new Error('Choose a Y field to plot against X.')
  const xKind = xKindOf(rows, spec.x)
  const split = spec.series ? seriesKeys(rows, spec.series, spec.y[0], 'count') : null
  const nameOf = (s: string | null, m: string) => (s === null ? m : spec.y.length > 1 ? `${s} · ${m}` : s)
  const names: string[] = []
  for (const s of split ? split.order : [null]) for (const m of spec.y) names.push(nameOf(s, m))
  const data = new Map<string, unknown[][]>(names.map((n) => [n, []]))
  const xValue = (v: unknown) => (xKind === 'number' ? num(v) : keyOf(v))
  const source: unknown[][] = [[spec.x, ...(spec.series ? [spec.series] : []), ...spec.y]]
  for (const r of rows) {
    const x = xValue(r[spec.x])
    if (x === null) continue
    const s = split ? (split.keep.has(keyOf(r[spec.series!])) ? keyOf(r[spec.series!]) : OTHER) : null
    source.push([x, ...(spec.series ? [keyOf(r[spec.series])] : []), ...spec.y.map((m) => num(r[m]))])
    for (const m of spec.y) {
      const y = num(r[m])
      if (y !== null) data.get(nameOf(s, m))!.push([x, y])
    }
  }
  const xAxis: Option =
    xKind === 'number' ? { type: 'value', name: spec.x, scale: true, nameLocation: 'middle', nameGap: 28 }
      : xKind === 'date' ? { type: 'time', name: spec.x, nameLocation: 'middle', nameGap: 28 }
        : { type: 'category', name: spec.x, nameLocation: 'middle', nameGap: 28 }
  return {
    ...frame(spec, names.length > 1, 32),
    // The points as a table, for <Chart table="auto">. The series carry their own data, so ECharts ignores it.
    dataset: { source },
    tooltip: { trigger: 'item' },
    xAxis,
    yAxis: { type: 'value', scale: true, ...(spec.y.length === 1 && { name: spec.y[0] }) },
    series: names.map((name) => ({ type: 'scatter', name, data: data.get(name), emphasis: { focus: 'series' } })),
  }
}

/* ---- Pie ----------------------------------------------------------------- */

function pie(rows: Row[], spec: ChartSpec): Option {
  const how = spec.aggregate
  const [m] = measuresOf(spec, 1)
  const limit = Math.max(2, Math.floor(spec.limit ?? PIE_LIMIT))
  const tally = (keyFor: (r: Row) => string) => {
    const g = new Map<string, Acc>()
    for (const r of rows) {
      const k = keyFor(r)
      let acc = g.get(k)
      if (!acc) g.set(k, (acc = newAcc()))
      add(acc, how === 'count' ? null : num(r[m]))
    }
    return g
  }
  let groups = tally((r) => keyOf(r[spec.x]))
  if (groups.size > limit) {
    // The biggest limit − 1 slices, and the rest as Other (worked out from their rows, so averages stay right).
    const keep = new Set([...groups.keys()].sort((a, b) => (result(groups.get(b), how) ?? 0) - (result(groups.get(a), how) ?? 0)).slice(0, limit - 1))
    groups = tally((r) => (keep.has(keyOf(r[spec.x])) ? keyOf(r[spec.x]) : OTHER))
  }
  const data = [...groups.entries()]
    .map(([name, acc]) => ({ name, value: result(acc, how) }))
    .filter((d) => d.value !== null)
    .sort((a, b) => (a.name === OTHER ? 1 : b.name === OTHER ? -1 : (b.value ?? 0) - (a.value ?? 0)))
  const top = spec.title ? 28 : 0
  return {
    ...(spec.title && { title: { text: spec.title, left: 0, top: 0 } }),
    tooltip: { trigger: 'item' },
    series: [{
      type: 'pie',
      name: measureLabel(m, how),
      radius: ['40%', '70%'],
      center: ['50%', top ? '56%' : '50%'],
      label: { formatter: '{b}' },
      data,
    }],
  }
}

/* ---- Heatmap ------------------------------------------------------------- */

function heatmap(rows: Row[], spec: ChartSpec, colors?: ChartSpecColors): Option {
  if (!spec.series) throw new Error('A heatmap needs a Series field for its rows.')
  const how = spec.aggregate
  const [m] = measuresOf(spec, 1)
  const xKind = xKindOf(rows, spec.x)
  const yKind = xKindOf(rows, spec.series)
  const cells = new Map<string, Acc>()
  const xs = new Map<string, number>()
  const ys = new Map<string, number>()
  for (const r of rows) {
    const x = keyOf(r[spec.x])
    const y = keyOf(r[spec.series])
    xs.set(x, num(r[spec.x]) ?? 0)
    ys.set(y, num(r[spec.series]) ?? 0)
    const k = `${x}\u0000${y}`
    let acc = cells.get(k)
    if (!acc) cells.set(k, (acc = newAcc()))
    add(acc, how === 'count' ? null : num(r[m]))
  }
  const xCats = [...xs.keys()].sort(compareKeys(xKind, xs))
  const yCats = [...ys.keys()].sort(compareKeys(yKind, ys))
  const data: number[][] = []
  const source: unknown[][] = [[spec.x, spec.series, measureLabel(m, how)]]
  xCats.forEach((x, i) => yCats.forEach((y, j) => {
    const v = result(cells.get(`${x}\u0000${y}`), how)
    if (v === null) return
    data.push([i, j, v])
    source.push([x, y, v])
  }))
  const values = data.map((d) => d[2])
  const min = values.length ? Math.min(...values) : 0
  const max = values.length ? Math.max(...values) : 0
  return {
    ...frame(spec, false, 56),
    dataset: { source },
    tooltip: { trigger: 'item' },
    xAxis: { type: 'category', name: spec.x, data: xCats, nameLocation: 'middle', nameGap: 28 },
    yAxis: { type: 'category', name: spec.series, data: yCats },
    visualMap: {
      min, max, calculable: false, orient: 'horizontal', left: 'center', bottom: 0, itemWidth: 12, itemHeight: 160, text: [short(max), short(min)],
      ...(colors?.sequential?.length && { inRange: { color: colors.sequential } }),
    },
    series: [{ type: 'heatmap', name: measureLabel(m, how), data }],
  }
}

/* ---- FB-116: report kinds ------------------------------------------------ */

/** One measure aggregated by one key: [name, value] in first-seen order, nulls dropped. */
function tally(rows: Row[], keyFor: (r: Row) => string, m: string, how: ChartAggregate): [string, number][] {
  const g = new Map<string, Acc>()
  for (const r of rows) {
    const k = keyFor(r)
    let acc = g.get(k)
    if (!acc) g.set(k, (acc = newAcc()))
    add(acc, how === 'count' ? null : num(r[m]))
  }
  return [...g.entries()].map(([k, acc]) => [k, result(acc, how)] as [string, number | null]).filter((e): e is [string, number] => e[1] !== null)
}

/** A round number at or above n, for a scale's top (1, 2, 2.5, 5 × 10^k). */
function niceCeil(n: number): number {
  if (!(n > 0)) return 1
  const p = 10 ** Math.floor(Math.log10(n))
  for (const s of [1, 2, 2.5, 5, 10]) if (s * p >= n) return s * p
  return 10 * p
}

/** Funnel (stages narrowing, biggest first) and pyramid (the same, smallest on top). Labelled on the marks, so no legend. */
function funnel(rows: Row[], spec: ChartSpec): Option {
  const how = spec.aggregate
  const [m] = measuresOf(spec, 1)
  const data = tally(rows, (r) => keyOf(r[spec.x]), m, how).map(([name, value]) => ({ name, value }))
  const top = spec.title ? 36 : 8
  return {
    ...(spec.title && { title: { text: spec.title, left: 0, top: 0 } }),
    tooltip: { trigger: 'item' },
    series: [{
      type: 'funnel',
      name: measureLabel(m, how),
      sort: spec.kind === 'pyramid' ? 'ascending' : 'descending',
      top, bottom: 8, left: '10%', width: '80%', gap: 2,
      label: { show: true, position: 'inside', formatter: '{b}: {c}' },
      data,
    }],
  }
}

type TreeNode = { name: string; value?: number; children?: TreeNode[] }

/** Treemap and sunburst: nested boxes or rings, from the path fields outer to inner, sized by the measure. */
function hierarchy(rows: Row[], spec: ChartSpec): Option {
  const how = spec.aggregate
  const [m] = measuresOf(spec, 1)
  const path = spec.path?.length ? spec.path : [spec.x, spec.series].filter((f): f is string => !!f)
  // Aggregate at the leaves; inner levels are the sum of their children (ECharts adds them up).
  const leaves = new Map<string, Acc>()
  for (const r of rows) {
    const k = path.map((f) => keyOf(r[f])).join('\u0000')
    let acc = leaves.get(k)
    if (!acc) leaves.set(k, (acc = newAcc()))
    add(acc, how === 'count' ? null : num(r[m]))
  }
  const root: TreeNode = { name: '', children: [] }
  for (const [k, acc] of leaves) {
    const v = result(acc, how)
    if (v === null || v <= 0) continue
    let at = root
    for (const name of k.split('\u0000')) {
      let next = at.children!.find((c) => c.name === name)
      if (!next) at.children!.push((next = { name, children: [] }))
      at = next
    }
    at.value = v
    delete at.children
  }
  const top = spec.title ? 28 : 0
  const base = {
    ...(spec.title && { title: { text: spec.title, left: 0, top: 0 } }),
    tooltip: { trigger: 'item' },
  }
  if (spec.kind === 'sunburst') {
    return { ...base, series: [{ type: 'sunburst', name: measureLabel(m, how), radius: ['12%', '90%'], center: ['50%', top ? '54%' : '50%'], nodeClick: false, label: { minAngle: 8 }, emphasis: { focus: 'ancestor' }, data: root.children }] }
  }
  return {
    ...base,
    series: [{
      type: 'treemap', name: measureLabel(m, how), top: top + 4, left: 4, right: 4, bottom: 4,
      roam: false, nodeClick: false, breadcrumb: { show: false },
      label: { show: true, formatter: '{b}', textBorderWidth: 0 }, upperLabel: { show: path.length > 1, height: 18, textBorderWidth: 0 },
      // Level 0 is the root: no label of its own, only its children's.
      levels: [{ upperLabel: { show: false } }, { itemStyle: { gapWidth: 2 } }, { itemStyle: { gapWidth: 1 } }],
      data: root.children,
    }],
  }
}

/** Radar: x names the spokes, series the shapes compared (one per value, at most 8). */
function radar(rows: Row[], spec: ChartSpec): Option {
  const how = spec.aggregate
  const [m] = measuresOf(spec, 1)
  const spokes = tally(rows, (r) => keyOf(r[spec.x]), m, 'count').map(([k]) => k)
  if (spokes.length < 3) throw new Error('A radar chart needs at least three values of X for its spokes.')
  const split = spec.series ? seriesKeys(rows, spec.series, m, how) : null
  const names = split ? split.order : [measureLabel(m, how)]
  const cell = new Map<string, Acc>()
  for (const r of rows) {
    const s = split ? (split.keep.has(keyOf(r[spec.series!])) ? keyOf(r[spec.series!]) : OTHER) : names[0]
    const k = `${s}\u0000${keyOf(r[spec.x])}`
    let acc = cell.get(k)
    if (!acc) cell.set(k, (acc = newAcc()))
    add(acc, how === 'count' ? null : num(r[m]))
  }
  const data = names.map((name) => ({ name, value: spokes.map((x) => result(cell.get(`${name}\u0000${x}`), how) ?? 0) }))
  const max = niceCeil(Math.max(0, ...data.flatMap((d) => d.value)))
  const legend = names.length > 1
  const top = (spec.title ? 28 : 0) + (legend ? 28 : 0)
  return {
    ...(spec.title && { title: { text: spec.title, left: 0, top: 0 } }),
    ...(legend && { legend: { type: 'scroll', top: spec.title ? 28 : 0 } }),
    tooltip: { trigger: 'item' },
    radar: { indicator: spokes.map((name) => ({ name, max })), center: ['50%', top ? '57%' : '52%'], radius: top ? '55%' : '65%' },
    series: [{ type: 'radar', name: measureLabel(m, how), data, emphasis: { focus: 'self' } }],
  }
}

/** Gauge: one number against a scale (aggregated over every row). */
function gauge(rows: Row[], spec: ChartSpec): Option {
  const how = spec.aggregate
  const [m] = measuresOf(spec, 1)
  const [[, value] = ['', 0]] = tally(rows, () => 'all', m, how)
  const max = spec.max && spec.max > 0 ? spec.max : niceCeil(value)
  return {
    ...(spec.title && { title: { text: spec.title, left: 0, top: 0 } }),
    tooltip: { trigger: 'item' },
    series: [{
      type: 'gauge', name: measureLabel(m, how), min: 0, max, startAngle: 200, endAngle: -20, splitNumber: 4, radius: '85%', center: ['50%', '58%'],
      progress: { show: true, width: 12 }, axisLine: { lineStyle: { width: 12 } }, pointer: { show: false },
      axisTick: { show: false }, splitLine: { show: false }, axisLabel: { distance: 20 },
      detail: { valueAnimation: false, offsetCenter: [0, '10%'], formatter: '{value}' },
      title: { offsetCenter: [0, '45%'] },
      data: [{ value, name: measureLabel(m, how) }],
    }],
  }
}

/** Waterfall: each category's change, floating from the running total; rises green, falls red, the total grey. */
function waterfall(rows: Row[], spec: ChartSpec, colors?: ChartSpecColors): Option {
  const how = spec.aggregate === 'count' ? 'count' : spec.aggregate === 'none' ? 'sum' : spec.aggregate
  const [m] = measuresOf(spec, 1)
  const steps = tally(rows, (r) => keyOf(r[spec.x]), m, how)
  const cats = steps.map(([k]) => k)
  const base: (number | string)[] = [], up: (number | string)[] = [], down: (number | string)[] = []
  let run = 0
  for (const [, d] of steps) {
    const start = run, end = run + d
    base.push(Math.min(start, end))
    up.push(d >= 0 ? d : '-')
    down.push(d < 0 ? -d : '-')
    run = end
  }
  const withTotal = spec.total !== false
  if (withTotal) {
    cats.push('Total')
    base.push(Math.min(0, run))
    up.push('-')
    down.push('-')
  }
  const totalData = cats.map((_, i) => (withTotal && i === cats.length - 1 ? Math.abs(run) : '-'))
  const t = colors?.tone
  return {
    ...frame(spec, true, 32),
    legend: { top: spec.title ? 28 : 0, data: ['Rise', 'Fall', ...(withTotal ? ['Total'] : [])] },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: { type: 'category', name: spec.x, data: cats, nameLocation: 'middle', nameGap: 28 },
    yAxis: { type: 'value', name: measureLabel(m, how) },
    series: [
      // The invisible base each bar floats on. Silent, and left out of the legend and tooltip.
      { type: 'bar', name: 'Base', stack: 'w', silent: true, itemStyle: { color: 'transparent' }, emphasis: { disabled: true }, tooltip: { show: false }, data: base },
      { type: 'bar', name: 'Rise', stack: 'w', ...(t?.green && { itemStyle: { color: t.green } }), data: up },
      { type: 'bar', name: 'Fall', stack: 'w', ...(t?.red && { itemStyle: { color: t.red } }), data: down },
      ...(withTotal ? [{ type: 'bar', name: 'Total', stack: 'w', ...(t?.grey && { itemStyle: { color: t.grey } }), data: totalData }] : []),
    ],
  }
}

/** The five numbers of a box (Tukey: whiskers at the last values within 1.5 × IQR) and the outliers past them. */
export function boxStats(values: number[]): { box: [number, number, number, number, number]; outliers: number[] } | null {
  const v = values.filter((n) => Number.isFinite(n)).sort((a, b) => a - b)
  if (!v.length) return null
  const q = (p: number) => {
    const i = (v.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i)
    return v[lo] + (v[hi] - v[lo]) * (i - lo)
  }
  const q1 = q(0.25), med = q(0.5), q3 = q(0.75), iqr = q3 - q1
  const inside = v.filter((n) => n >= q1 - 1.5 * iqr && n <= q3 + 1.5 * iqr)
  return { box: [inside[0], q1, med, q3, inside[inside.length - 1]], outliers: v.filter((n) => n < inside[0] || n > inside[inside.length - 1]) }
}

/** Box plot: the spread of a measure per category (raw values, not aggregated), with outliers as points. */
function boxplot(rows: Row[], spec: ChartSpec): Option {
  const [m] = spec.y
  if (!m) throw new Error('Choose a Y field: a box plot shows its spread.')
  const xKind = xKindOf(rows, spec.x)
  const groups = new Map<string, number[]>()
  const xs = new Map<string, number>()
  for (const r of rows) {
    const v = num(r[m])
    if (v === null) continue
    const k = keyOf(r[spec.x])
    xs.set(k, num(r[spec.x]) ?? 0)
    groups.set(k, [...(groups.get(k) ?? []), v])
  }
  const cats = [...groups.keys()].sort(compareKeys(xKind, xs))
  const boxes: number[][] = [], outliers: number[][] = []
  cats.forEach((c, i) => {
    const s = boxStats(groups.get(c)!)!
    boxes.push(s.box)
    for (const o of s.outliers) outliers.push([i, o])
  })
  return {
    ...frame(spec, false, 32),
    tooltip: { trigger: 'item' },
    xAxis: { type: 'category', name: spec.x, data: cats, nameLocation: 'middle', nameGap: 28 },
    yAxis: { type: 'value', name: m, scale: true },
    series: [
      { type: 'boxplot', name: m, data: boxes },
      { type: 'scatter', name: 'Outliers', data: outliers, symbolSize: 6 },
    ],
  }
}

/** Calendar heatmap: a measure per day, laid out as weeks of the year. */
function calendar(rows: Row[], spec: ChartSpec, colors?: ChartSpecColors): Option {
  const how = spec.aggregate
  const [m] = measuresOf(spec, 1)
  const day = (v: unknown): string | null => {
    if (!isDateValue(v)) return null
    const d = v instanceof Date ? v : new Date(String(v).trim().slice(0, 10) + 'T00:00:00Z')
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
  }
  const data = tally(rows.filter((r) => day(r[spec.x]) !== null), (r) => day(r[spec.x])!, m, how).sort((a, b) => a[0].localeCompare(b[0]))
  if (rows.length && !data.length) throw new Error(`A calendar heatmap needs dates in X; "${spec.x}" has none.`)
  const values = data.map((d) => d[1])
  const min = values.length ? Math.min(...values) : 0
  const max = values.length ? Math.max(...values) : 0
  const range = data.length ? [data[0][0], data[data.length - 1][0]] : [new Date().toISOString().slice(0, 10)]
  return {
    ...(spec.title && { title: { text: spec.title, left: 0, top: 0 } }),
    dataset: { source: [[spec.x, measureLabel(m, how)], ...data] },
    tooltip: { trigger: 'item' },
    calendar: { range, top: spec.title ? 56 : 32, left: 32, right: 8, cellSize: ['auto', 14], splitLine: { show: false }, yearLabel: { show: false } },
    visualMap: {
      min, max, calculable: false, orient: 'horizontal', left: 'center', bottom: 0, itemWidth: 12, itemHeight: 160, text: [short(max), short(min)],
      ...(colors?.sequential?.length && { inRange: { color: colors.sequential } }),
    },
    series: [{ type: 'heatmap', coordinateSystem: 'calendar', name: measureLabel(m, how), data }],
  }
}

/** Sankey: flows from x to target, as wide as the measure. Flows must not loop back. */
function sankey(rows: Row[], spec: ChartSpec): Option {
  if (!spec.target) throw new Error('A sankey diagram needs a Target field: where each flow goes.')
  const how = spec.aggregate === 'none' ? 'sum' : spec.aggregate
  const [m] = measuresOf(spec, 1)
  const links = tally(rows, (r) => `${keyOf(r[spec.x])}\u0000${keyOf(r[spec.target!])}`, m, how)
    .map(([k, value]) => { const [source, target] = k.split('\u0000'); return { source, target, value } })
    .filter((l) => l.value > 0)
  for (const l of links) if (l.source === l.target) throw new Error(`"${l.source}" flows to itself; a sankey diagram can't draw a loop.`)
  // A flow back to an earlier node makes a cycle, which a sankey can't lay out.
  const out = new Map<string, string[]>()
  for (const l of links) out.set(l.source, [...(out.get(l.source) ?? []), l.target])
  const state = new Map<string, 1 | 2>()
  const visit = (n: string): void => {
    state.set(n, 1)
    for (const t of out.get(n) ?? []) {
      if (state.get(t) === 1) throw new Error(`The flows loop back (through "${t}"); a sankey diagram needs flows that only go forward.`)
      if (!state.has(t)) visit(t)
    }
    state.set(n, 2)
  }
  for (const n of out.keys()) if (!state.has(n)) visit(n)
  const names = [...new Set(links.flatMap((l) => [l.source, l.target]))]
  return {
    ...(spec.title && { title: { text: spec.title, left: 0, top: 0 } }),
    tooltip: { trigger: 'item' },
    series: [{
      type: 'sankey', name: measureLabel(m, how), top: spec.title ? 36 : 8, bottom: 8, left: 8, right: 96,
      emphasis: { focus: 'adjacency' }, nodeGap: 10, lineStyle: { color: 'gradient', opacity: 0.4 },
      data: names.map((name) => ({ name })), links,
    }],
  }
}

/* ---- FB-116: report kinds, batch 2 ---------------------------------------- */

/** The values of x in reading order: dates and numbers ascending; words as they first appear (the query's order). */
function xOrder(rows: Row[], field: string): string[] {
  const xKind = xKindOf(rows, field)
  const seen = [...new Set(rows.map((r) => keyOf(r[field])))]
  if (xKind === 'string') return seen
  const xs = new Map<string, number>()
  for (const r of rows) xs.set(keyOf(r[field]), num(r[field]) ?? 0)
  return seen.sort(compareKeys(xKind, xs))
}

/** x categories in their natural order (dates and numbers ascending), with a measure each. */
function ordered(rows: Row[], spec: ChartSpec, how: ChartAggregate, m: string): [string, number][] {
  const order = new Map(xOrder(rows, spec.x).map((k, i) => [k, i]))
  return tally(rows, (r) => keyOf(r[spec.x]), m, how).sort((a, b) => order.get(a[0])! - order.get(b[0])!)
}

/** Sparkline: a trend in a small space, no axes, for a table cell or a KPI tile. */
function sparkline(rows: Row[], spec: ChartSpec): Option {
  const how = spec.aggregate
  const [m] = measuresOf(spec, 1)
  const pts = ordered(rows, spec, how, m)
  return {
    grid: { left: 2, right: 2, top: 2, bottom: 2 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'line' } },
    xAxis: { type: 'category', show: false, boundaryGap: false, data: pts.map((p) => p[0]) },
    yAxis: { type: 'value', show: false, scale: true },
    series: [{ type: 'line', name: measureLabel(m, how), showSymbol: false, lineStyle: { width: 1.5 }, areaStyle: { opacity: 0.12 }, data: pts.map((p) => p[1]) }],
  }
}

/** Pareto: categories largest first, with the running share on a 0–100% axis and an 80% line. */
function pareto(rows: Row[], spec: ChartSpec, colors?: ChartSpecColors): Option {
  const how = spec.aggregate
  const [m] = measuresOf(spec, 1)
  const bars = tally(rows, (r) => keyOf(r[spec.x]), m, how).filter((b) => b[1] > 0).sort((a, b) => b[1] - a[1])
  const total = bars.reduce((t, b) => t + b[1], 0) || 1
  let run = 0
  const share = bars.map((b) => { run += b[1]; return Math.round((run / total) * 1000) / 10 })
  return {
    ...frame(spec, true, 32),
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: { type: 'category', name: spec.x, data: bars.map((b) => b[0]), nameLocation: 'middle', nameGap: 28 },
    yAxis: [{ type: 'value', name: measureLabel(m, how) }, { type: 'value', name: 'Running share (%)', min: 0, max: 100, splitLine: { show: false } }],
    series: [
      { type: 'bar', name: measureLabel(m, how), data: bars.map((b) => b[1]) },
      {
        type: 'line', name: 'Running share (%)', yAxisIndex: 1, data: share, symbolSize: 5,
        markLine: { silent: true, symbol: 'none', lineStyle: { type: 'dashed', ...(colors?.reference && { color: colors.reference }) }, label: { show: false }, data: [{ yAxis: 80 }] },
      },
    ],
  }
}

/** Bullet: each category's actual (y[0]) as a bar, its target (y[1]) as a tick across it. */
function bullet(rows: Row[], spec: ChartSpec): Option {
  const how = spec.aggregate === 'count' || spec.aggregate === 'none' ? 'sum' : spec.aggregate
  if (!spec.y.length) throw new Error('A bullet chart needs a Y field for the actual value, and a second for the target.')
  const [actual, target] = spec.y
  const cats = tally(rows, (r) => keyOf(r[spec.x]), actual, how)
  const targets = target ? new Map(tally(rows, (r) => keyOf(r[spec.x]), target, how)) : null
  return {
    ...frame(spec, !!targets, 32),
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: { type: 'value', name: measureLabel(actual, how), nameLocation: 'middle', nameGap: 28 },
    yAxis: { type: 'category', data: cats.map((c) => c[0]), inverse: true },
    series: [
      { type: 'bar', name: 'Actual', barWidth: '40%', data: cats.map((c) => c[1]) },
      ...(targets ? [{ type: 'scatter', name: 'Target', symbol: 'rect', symbolSize: [3, 22], data: cats.map((c) => targets.get(c[0]) ?? null) }] : []),
    ],
  }
}

/**
 * Slope (each series from its first x to its last) and bump (each series'
 * rank at every x, 1 at the top). Lines are named at their ends, so no legend.
 */
function slopeOrBump(rows: Row[], spec: ChartSpec): Option {
  if (!spec.series) throw new Error(`A ${spec.kind === 'slope' ? 'slope' : 'bump'} chart needs a Series field: the things that move.`)
  const how = spec.aggregate
  const [m] = measuresOf(spec, 1)
  let cats = xOrder(rows, spec.x)
  if (spec.kind === 'slope') cats = cats.length > 1 ? [cats[0], cats[cats.length - 1]] : cats
  const split = seriesKeys(rows, spec.series, m, how)
  const cell = new Map(tally(rows, (r) => `${split.keep.has(keyOf(r[spec.series!])) ? keyOf(r[spec.series!]) : OTHER}\u0000${keyOf(r[spec.x])}`, m, how))
  const val = (s: string, c: string) => cell.get(`${s}\u0000${c}`) ?? null
  const data = new Map(split.order.map((s) => [s, cats.map((c) => val(s, c))]))
  if (spec.kind === 'bump') {
    cats.forEach((_, i) => {
      const ranked = split.order.filter((s) => data.get(s)![i] !== null).sort((a, b) => (data.get(b)![i] as number) - (data.get(a)![i] as number))
      for (const s of split.order) data.get(s)![i] = ranked.includes(s) ? ranked.indexOf(s) + 1 : null
    })
  }
  return {
    ...frame(spec, false, 32),
    grid: { left: 8, right: 120, top: (spec.title ? 28 : 0) + 24, bottom: 32, containLabel: true },
    tooltip: { trigger: 'axis' },
    xAxis: { type: 'category', name: spec.x, data: cats, boundaryGap: spec.kind === 'slope', nameLocation: 'middle', nameGap: 28 },
    yAxis: spec.kind === 'bump'
      ? { type: 'value', name: 'Rank', inverse: true, min: 1, max: Math.max(1, split.order.length), interval: 1 }
      : { type: 'value', name: measureLabel(m, how), scale: true },
    series: split.order.map((s) => ({
      type: 'line', name: s, data: data.get(s), symbolSize: 7,
      endLabel: { show: true, formatter: '{a}', textBorderWidth: 0 }, labelLayout: { moveOverlap: 'shiftY' }, emphasis: { focus: 'series' },
    })),
  }
}

/** The centre line and control limits (mean ± 3 standard deviations) of a series. */
export function controlLimits(values: number[]): { mean: number; ucl: number; lcl: number } | null {
  const v = values.filter((n) => Number.isFinite(n))
  if (!v.length) return null
  const mean = v.reduce((a, b) => a + b, 0) / v.length
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, v.length - 1))
  const r = (n: number) => Math.round(n * 100) / 100
  return { mean: r(mean), ucl: r(mean + 3 * sd), lcl: r(mean - 3 * sd) }
}

/** Control chart: a measure in order with its mean and control limits; points outside are marked. */
function control(rows: Row[], spec: ChartSpec, colors?: ChartSpecColors): Option {
  const how = spec.aggregate
  const [m] = measuresOf(spec, 1)
  const pts = ordered(rows, spec, how, m)
  const lim = controlLimits(pts.map((p) => p[1])) ?? { mean: 0, ucl: 0, lcl: 0 }
  const out = pts.map((p) => (p[1] > lim.ucl || p[1] < lim.lcl ? p[1] : null))
  return {
    ...frame(spec, true, 32),
    tooltip: { trigger: 'axis' },
    xAxis: { type: 'category', name: spec.x, data: pts.map((p) => p[0]), nameLocation: 'middle', nameGap: 28 },
    yAxis: { type: 'value', name: measureLabel(m, how), scale: true },
    series: [
      {
        type: 'line', name: measureLabel(m, how), data: pts.map((p) => p[1]), symbolSize: 5,
        markLine: {
          silent: true, symbol: 'none', label: { position: 'insideEndTop', formatter: '{b}', textBorderWidth: 0 },
          lineStyle: { type: 'dashed', ...(colors?.reference && { color: colors.reference }) },
          data: [{ name: `Mean ${short(lim.mean)}`, yAxis: lim.mean }, { name: `Upper limit ${short(lim.ucl)}`, yAxis: lim.ucl }, { name: `Lower limit ${short(lim.lcl)}`, yAxis: lim.lcl }],
        },
      },
      { type: 'scatter', name: 'Outside the limits', data: out, symbol: 'diamond', symbolSize: 11, ...(colors?.tone?.red && { itemStyle: { color: colors.tone.red } }) },
    ],
  }
}

/** Burn-down: work remaining (y[0]) over time, against a straight line to zero. */
function burndown(rows: Row[], spec: ChartSpec): Option {
  const how = spec.aggregate === 'count' ? 'count' : spec.aggregate === 'none' ? 'sum' : spec.aggregate
  const [m] = measuresOf(spec, 1)
  const pts = ordered(rows, spec, how, m)
  const start = pts[0]?.[1] ?? 0
  const n = Math.max(1, pts.length - 1)
  return {
    ...frame(spec, true, 32),
    tooltip: { trigger: 'axis' },
    xAxis: { type: 'category', name: spec.x, data: pts.map((p) => p[0]), boundaryGap: false, nameLocation: 'middle', nameGap: 28 },
    yAxis: { type: 'value', name: measureLabel(m, how), min: 0 },
    series: [
      { type: 'line', name: 'Remaining', data: pts.map((p) => p[1]), symbolSize: 5 },
      { type: 'line', name: 'Ideal', data: pts.map((_, i) => Math.round(start * (1 - i / n) * 100) / 100), showSymbol: false, lineStyle: { type: 'dashed', width: 1.5 } },
    ],
  }
}

/** Diverging bars: each category's value either side of zero, sorted, the two sides in the diverging ends. */
function diverging(rows: Row[], spec: ChartSpec, colors?: ChartSpecColors): Option {
  const how = spec.aggregate
  const [m] = measuresOf(spec, 1)
  const bars = tally(rows, (r) => keyOf(r[spec.x]), m, how).sort((a, b) => b[1] - a[1])
  const below = colors?.diverging?.[0], above = colors?.diverging?.[colors.diverging.length - 1]
  return {
    ...frame(spec, false, 32),
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    // Room past the longest bar each way, so its value label never sits on the category names.
    xAxis: { type: 'value', name: measureLabel(m, how), nameLocation: 'middle', nameGap: 28, boundaryGap: ['12%', '12%'] },
    yAxis: { type: 'category', data: bars.map((b) => b[0]), inverse: true, axisTick: { show: false } },
    series: [{
      type: 'bar', name: measureLabel(m, how),
      label: { show: true, position: 'right', formatter: '{c}' },
      data: bars.map(([, v]) => ({ value: v, ...((v < 0 ? below : above) && { itemStyle: { color: v < 0 ? below : above } }), ...(v < 0 && { label: { position: 'left' } }) })),
    }],
  }
}

const RAG_TONE: Record<string, 'red' | 'yellow' | 'green' | 'grey' | 'blue' | 'orange'> = {
  red: 'red', r: 'red', amber: 'yellow', a: 'yellow', yellow: 'yellow', green: 'green', g: 'green', grey: 'grey', gray: 'grey', blue: 'blue', complete: 'blue', done: 'blue',
}

/** RAG strip: a status word (y[0]) per item (series) per period (x), as coloured cells with the word in the legend. */
function rag(rows: Row[], spec: ChartSpec, colors?: ChartSpecColors): Option {
  if (!spec.series) throw new Error('A RAG strip needs a Series field: one row per item.')
  const [field] = spec.y
  if (!field) throw new Error('Choose a Y field holding the status (red, amber, green).')
  const statuses = spec.statuses?.length ? spec.statuses : ['red', 'amber', 'green']
  const index = new Map(statuses.map((s, i) => [s.toLowerCase(), i]))
  const cats = xOrder(rows, spec.x)
  const items = [...new Set(rows.map((r) => keyOf(r[spec.series!])))]
  const cells = new Map<string, number>()
  for (const r of rows) {
    const i = index.get(String(r[field] ?? '').trim().toLowerCase())
    if (i !== undefined) cells.set(`${keyOf(r[spec.x])}\u0000${keyOf(r[spec.series])}`, i)
  }
  const data: number[][] = []
  cats.forEach((c, i) => items.forEach((it, j) => {
    const v = cells.get(`${c}\u0000${it}`)
    if (v !== undefined) data.push([i, j, v])
  }))
  const word = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
  return {
    ...frame(spec, false, 48),
    tooltip: { trigger: 'item' },
    xAxis: { type: 'category', data: cats, splitArea: { show: false }, axisTick: { show: false } },
    yAxis: { type: 'category', data: items, inverse: true, axisTick: { show: false } },
    visualMap: {
      type: 'piecewise', dimension: 2, orient: 'horizontal', left: 'center', bottom: 0,
      pieces: statuses.map((s, i) => {
        const tone = RAG_TONE[s.toLowerCase()]
        const color = tone && colors?.tone?.[tone]
        return { value: i, label: word(s), ...(color && { color }) }
      }),
    },
    series: [{ type: 'heatmap', name: field, data, itemStyle: { borderWidth: 2, borderColor: 'transparent' }, label: { show: false } }],
  }
}

/** Risk matrix: risks counted by likelihood (x) and impact (series), on a grid shaded by their product. */
function riskMatrix(rows: Row[], spec: ChartSpec, colors?: ChartSpecColors): Option {
  if (!spec.series) throw new Error('A risk matrix needs a Series field for impact (x is likelihood).')
  const levels = (field: string) => {
    const values = [...new Set(rows.map((r) => num(r[field])).filter((v): v is number => v !== null))]
    const top = Math.max(5, ...values)
    return Array.from({ length: top }, (_, i) => String(i + 1))
  }
  const lx = levels(spec.x), ly = levels(spec.series)
  const counts = new Map<string, number>()
  for (const r of rows) {
    const a = num(r[spec.x]), b = num(r[spec.series])
    if (a === null || b === null || a < 1 || b < 1) continue
    const k = `${Math.round(a)}\u0000${Math.round(b)}`
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  const data: (number | string)[][] = []
  lx.forEach((x, i) => ly.forEach((y, j) => {
    const n = counts.get(`${x}\u0000${y}`) ?? 0
    data.push([i, j, (i + 1) * (j + 1), n ? String(n) : ''])
  }))
  const max = lx.length * ly.length
  const t = colors?.tone
  return {
    ...frame(spec, false, 48),
    tooltip: { trigger: 'item' },
    xAxis: { type: 'category', name: spec.x, data: lx, nameLocation: 'middle', nameGap: 28 },
    yAxis: { type: 'category', name: spec.series, data: ly },
    visualMap: {
      type: 'piecewise', dimension: 2, orient: 'horizontal', left: 'center', bottom: 0,
      pieces: [
        { min: 1, max: Math.round(max * 0.2), label: 'Low', ...(t?.green && { color: t.green }) },
        { min: Math.round(max * 0.2) + 1, max: Math.round(max * 0.48), label: 'Medium', ...(t?.yellow && { color: t.yellow }) },
        { min: Math.round(max * 0.48) + 1, max, label: 'High', ...(t?.red && { color: t.red }) },
      ],
    },
    series: [{ type: 'heatmap', name: 'Risks', data, label: { show: true, formatter: '{@[3]}', fontWeight: 'bold' }, itemStyle: { borderWidth: 2, borderColor: 'transparent' } }],
  }
}

/** Milestones: named events (series is the name) on a time line, in lanes when lanes come from y[0]. */
function milestones(rows: Row[], spec: ChartSpec): Option {
  if (!spec.series) throw new Error('Milestones need a Series field: the name of each milestone.')
  const lane = spec.y[0]
  const lanes = lane ? [...new Set(rows.map((r) => keyOf(r[lane])))] : ['Milestones']
  const data = rows
    .filter((r) => isDateValue(r[spec.x]))
    .map((r) => {
      const v = r[spec.x]
      const iso = v instanceof Date ? dateKey(v) : String(v).trim().slice(0, 10)
      return { name: keyOf(r[spec.series!]), value: [iso, lane ? keyOf(r[lane]) : 'Milestones'] }
    })
    .sort((a, b) => a.value[0].localeCompare(b.value[0]))
  if (rows.length && !data.length) throw new Error(`Milestones need dates in X; "${spec.x}" has none.`)
  return {
    ...frame(spec, false, 32),
    tooltip: { trigger: 'item' },
    grid: { left: 8, right: 64, top: (spec.title ? 28 : 0) + 24, bottom: 32, containLabel: true },
    xAxis: { type: 'time', name: spec.x, nameLocation: 'middle', nameGap: 28 },
    yAxis: { type: 'category', data: lanes, inverse: true, axisTick: { show: false } },
    series: [{
      type: 'scatter', name: 'Milestones', symbol: 'diamond', symbolSize: 14, data,
      label: { show: true, position: 'top', formatter: '{b}', textBorderWidth: 0 }, labelLayout: { hideOverlap: true },
    }],
  }
}

/* ---- FB-116: report kinds, batch 3 ---------------------------------------- */

/** Tree: the path fields as a left-to-right hierarchy under one root (the title, or "All"). */
function tree(rows: Row[], spec: ChartSpec): Option {
  const path = spec.path?.length ? spec.path : [spec.x, spec.series].filter((f): f is string => !!f)
  const root: TreeNode = { name: spec.title ?? 'All', children: [] }
  for (const r of rows) {
    let at = root
    for (const f of path) {
      const name = keyOf(r[f])
      let next = at.children!.find((c) => c.name === name)
      if (!next) at.children!.push((next = { name, children: [] }))
      at = next
    }
  }
  const prune = (n: TreeNode): TreeNode => (n.children?.length ? { name: n.name, children: n.children.map(prune) } : { name: n.name })
  return {
    tooltip: { trigger: 'item' },
    series: [{
      type: 'tree', name: spec.title ?? 'Tree', data: [prune(root)], orient: 'LR', top: 16, bottom: 16, left: '18%', right: 128,
      symbolSize: 8, expandAndCollapse: false, initialTreeDepth: -1, roam: false,
      label: { position: 'left', verticalAlign: 'middle', align: 'right', textBorderWidth: 0 },
      leaves: { label: { position: 'right', align: 'left' } },
    }],
  }
}

/**
 * Network (nodes on a circle, links between them) and chord (arcs round a
 * circle, ribbons between them): who connects to whom, from x to target,
 * weighted by the measure. Loops are allowed; the layout is fixed, so the same
 * data always draws the same picture.
 */
function networkOrChord(rows: Row[], spec: ChartSpec): Option {
  if (!spec.target) throw new Error(`A ${spec.kind} diagram needs a Target field: who each row connects to.`)
  const how = spec.aggregate === 'none' ? 'sum' : spec.aggregate
  const [m] = measuresOf(spec, 1)
  const links = tally(rows, (r) => `${keyOf(r[spec.x])}\u0000${keyOf(r[spec.target!])}`, m, how)
    .map(([k, value]) => { const [source, target] = k.split('\u0000'); return { source, target, value } })
    .filter((l) => l.value > 0 && l.source !== l.target)
  const names = [...new Set(links.flatMap((l) => [l.source, l.target]))]
  const weight = new Map<string, number>()
  for (const l of links) for (const n of [l.source, l.target]) weight.set(n, (weight.get(n) ?? 0) + l.value)
  const heaviest = Math.max(1, ...weight.values())
  const base = {
    ...(spec.title && { title: { text: spec.title, left: 0, top: 0 } }),
    tooltip: { trigger: 'item' },
  }
  if (spec.kind === 'chord') {
    return { ...base, series: [{ type: 'chord', name: measureLabel(m, how), radius: ['62%', '70%'], center: ['50%', spec.title ? '54%' : '50%'], padAngle: 2, data: names.map((name) => ({ name })), links }] }
  }
  const strongest = Math.max(1, ...links.map((l) => l.value))
  return {
    ...base,
    series: [{
      type: 'graph', name: measureLabel(m, how), layout: 'circular', roam: false,
      top: spec.title ? 64 : 40, bottom: 40, left: 96, right: 96,
      label: { show: true, position: 'right', textBorderWidth: 0 }, emphasis: { focus: 'adjacency', lineStyle: { width: 4 } },
      edgeSymbol: ['none', 'arrow'], edgeSymbolSize: 7, lineStyle: { color: 'source', opacity: 0.5, curveness: 0.2 },
      data: names.map((name) => ({ name, value: weight.get(name), symbolSize: 8 + Math.round((weight.get(name)! / heaviest) * 16) })),
      links: links.map((l) => ({ ...l, lineStyle: { width: 1 + Math.round((l.value / strongest) * 4) } })),
    }],
  }
}

/** Small multiples: one small line or bar chart per series value (at most 12), on one shared scale. */
function multiples(rows: Row[], spec: ChartSpec): Option {
  if (!spec.series) throw new Error('Small multiples need a Series field: one small chart per value.')
  const how = spec.aggregate
  const [m] = measuresOf(spec, 1)
  const split = seriesKeys(rows, spec.series, m, how, 12)
  const facets = split.order
  const cats = xOrder(rows, spec.x)
  const cell = new Map(tally(rows, (r) => `${split.keep.has(keyOf(r[spec.series!])) ? keyOf(r[spec.series!]) : OTHER}\u0000${keyOf(r[spec.x])}`, m, how))
  const data = facets.map((f) => cats.map((c) => cell.get(`${f}\u0000${c}`) ?? null))
  const top = Math.max(0, ...data.flat().filter((v): v is number => v !== null))
  const bottom = Math.min(0, ...data.flat().filter((v): v is number => v !== null))
  const cols = Math.ceil(Math.sqrt(facets.length)), rowsN = Math.ceil(facets.length / cols)
  const head = spec.title ? 8 : 2
  const w = 100 / cols, h = (100 - head) / rowsN
  const pct = (n: number) => `${Math.round(n * 100) / 100}%`
  const label = measureLabel(m, how)
  return {
    ...(spec.title ? { title: [{ text: spec.title, left: 0, top: 0 }, ...facets.map((f, i) => ({ text: f, left: pct((i % cols) * w + 1), top: pct(head + Math.floor(i / cols) * h), textStyle: { fontWeight: 'normal' } }))] }
      : { title: facets.map((f, i) => ({ text: f, left: pct((i % cols) * w + 1), top: pct(head + Math.floor(i / cols) * h), textStyle: { fontWeight: 'normal' } })) }),
    tooltip: { trigger: 'axis' },
    grid: facets.map((_, i) => ({ left: pct((i % cols) * w + 4), width: pct(w - 6), top: pct(head + Math.floor(i / cols) * h + 9), height: pct(h - 16), containLabel: false })),
    xAxis: facets.map((_, i) => ({ type: 'category', gridIndex: i, data: cats, axisLabel: { show: Math.floor(i / cols) === rowsN - 1 || i + cols >= facets.length, hideOverlap: true }, axisTick: { show: false } })),
    yAxis: facets.map((_, i) => ({ type: 'value', gridIndex: i, min: bottom, max: niceCeil(top), splitNumber: 2, axisLabel: { show: i % cols === 0 } })),
    // One name for every small chart, so they share one colour and need no legend: the titles say which is which.
    series: facets.map((f, i) => ({ type: spec.facetKind === 'bar' ? 'bar' : 'line', name: label, xAxisIndex: i, yAxisIndex: i, showSymbol: false, data: data[i], emphasis: { disabled: true }, ...(spec.facetKind !== 'bar' && { areaStyle: { opacity: 0.12 } }), id: `facet-${f}` })),
  }
}

/* ---- Public API ---------------------------------------------------------- */

/**
 * Rows + spec → an ECharts option for Noodle's <Chart> (no colours: Chart
 * themes it). Throws a readable Error for an unusable spec (missing field).
 * `colors.sequential` sets a heatmap's scale (from useChartColors()).
 */
export function chartOption(rows: Record<string, unknown>[], spec: ChartSpec, colors?: ChartSpecColors): Record<string, unknown> {
  check(rows, spec)
  switch (spec.kind) {
    case 'bar':
    case 'line':
    case 'area': return cartesian(rows, spec, colors)
    case 'histogram': return histogram(rows, spec)
    case 'scatter': return scatter(rows, spec)
    case 'pie': return pie(rows, spec)
    case 'heatmap': return heatmap(rows, spec, colors)
    case 'funnel':
    case 'pyramid': return funnel(rows, spec)
    case 'treemap':
    case 'sunburst': return hierarchy(rows, spec)
    case 'radar': return radar(rows, spec)
    case 'gauge': return gauge(rows, spec)
    case 'waterfall': return waterfall(rows, spec, colors)
    case 'boxplot': return boxplot(rows, spec)
    case 'calendar': return calendar(rows, spec, colors)
    case 'sankey': return sankey(rows, spec)
    case 'sparkline': return sparkline(rows, spec)
    case 'pareto': return pareto(rows, spec, colors)
    case 'bullet': return bullet(rows, spec)
    case 'slope':
    case 'bump': return slopeOrBump(rows, spec)
    case 'control': return control(rows, spec, colors)
    case 'burndown': return burndown(rows, spec)
    case 'diverging': return diverging(rows, spec, colors)
    case 'rag': return rag(rows, spec, colors)
    case 'riskmatrix': return riskMatrix(rows, spec, colors)
    case 'milestones': return milestones(rows, spec)
    case 'tree': return tree(rows, spec)
    case 'network':
    case 'chord': return networkOrChord(rows, spec)
    case 'multiples': return multiples(rows, spec)
    default: throw new Error(`Unknown chart type "${String((spec as { kind: unknown }).kind)}".`)
  }
}

const looksLikeId = (name: string) => /(^id$|_id$|Id$)/.test(name)

/** A sensible first chart for these fields (date x → line, string x + number → bar, two numbers → scatter, …). */
export function suggestChart(fields: ChartField[]): ChartSpec {
  const nums = fields.filter((f) => f.type === 'number' && !looksLikeId(f.name))
  const dates = fields.filter((f) => f.type === 'date')
  const cats = fields.filter((f) => f.type === 'string' || f.type === 'boolean')
  if (dates.length && nums.length) return { kind: 'line', x: dates[0].name, y: [nums[0].name], aggregate: 'sum', sort: 'x' }
  if (cats.length && nums.length) return { kind: 'bar', x: cats[0].name, y: [nums[0].name], aggregate: 'sum', sort: 'value-desc' }
  if (nums.length >= 2) return { kind: 'scatter', x: nums[0].name, y: [nums[1].name], aggregate: 'none' }
  if (nums.length === 1) return { kind: 'histogram', x: nums[0].name, y: [], aggregate: 'count', bins: 10 }
  if (dates.length) return { kind: 'line', x: dates[0].name, y: [], aggregate: 'count', sort: 'x' }
  if (cats.length) return { kind: 'bar', x: cats[0].name, y: [], aggregate: 'count', sort: 'value-desc' }
  return { kind: 'bar', x: fields[0]?.name ?? '', y: [], aggregate: 'count' }
}

/** Field types from rows (first non-null values; Date objects and ISO date strings → 'date'). */
export function inferFields(rows: Record<string, unknown>[]): ChartField[] {
  const names: string[] = []
  for (const r of rows.slice(0, 200)) for (const k of Object.keys(r)) if (!names.includes(k)) names.push(k)
  return names.map((name) => {
    const seen: unknown[] = []
    for (const r of rows) {
      const v = r[name]
      if (v == null || v === '') continue
      seen.push(v)
      if (seen.length >= 20) break
    }
    const v = seen[0]
    let type: ChartField['type'] = 'string'
    if (v === undefined) type = 'string'
    else if (typeof v === 'number' || typeof v === 'bigint') type = 'number'
    else if (typeof v === 'boolean') type = 'boolean'
    else if (isDateValue(v)) type = 'date'
    else if (typeof v === 'string' && seen.every((s) => typeof s === 'string' && num(s) !== null)) type = 'number'
    return { name, type }
  })
}

const UNITS: Record<ChartKind, [string, string]> = {
  bar: ['bar', 'bars'], line: ['point', 'points'], area: ['point', 'points'], scatter: ['point', 'points'],
  pie: ['slice', 'slices'], histogram: ['bin', 'bins'], heatmap: ['cell', 'cells'],
  funnel: ['stage', 'stages'], pyramid: ['stage', 'stages'], treemap: ['box', 'boxes'], sunburst: ['segment', 'segments'],
  radar: ['spoke', 'spokes'], gauge: ['value', 'values'], waterfall: ['step', 'steps'], boxplot: ['box', 'boxes'],
  calendar: ['day', 'days'], sankey: ['flow', 'flows'],
  sparkline: ['point', 'points'], pareto: ['bar', 'bars'], bullet: ['bar', 'bars'], slope: ['line', 'lines'], bump: ['line', 'lines'],
  control: ['point', 'points'], burndown: ['point', 'points'], diverging: ['bar', 'bars'], rag: ['cell', 'cells'], riskmatrix: ['risk', 'risks'],
  milestones: ['milestone', 'milestones'],
  tree: ['leaf', 'leaves'], network: ['link', 'links'], chord: ['link', 'links'], multiples: ['chart', 'charts'],
}

/** How many marks an option draws, for describeChart. */
function markCount(option: Option, spec: ChartSpec): number {
  const series = (option.series as { data?: unknown[] }[] | undefined) ?? []
  if (spec.kind === 'scatter' || spec.kind === 'heatmap' || spec.kind === 'pie' || spec.kind === 'funnel' || spec.kind === 'pyramid' || spec.kind === 'calendar' || spec.kind === 'gauge') return series.reduce((n, s) => n + (s.data?.length ?? 0), 0)
  if (spec.kind === 'milestones' || spec.kind === 'rag') return series.reduce((n, s) => n + (s.data?.length ?? 0), 0)
  if (spec.kind === 'riskmatrix') return ((series[0]?.data ?? []) as unknown[][]).filter((d) => d[3]).reduce((n, d) => n + Number(d[3]), 0)
  if (spec.kind === 'slope' || spec.kind === 'bump') return series.length
  if (spec.kind === 'sparkline' || spec.kind === 'control' || spec.kind === 'burndown') return series[0]?.data?.length ?? 0
  if (spec.kind === 'network' || spec.kind === 'chord') return ((series[0] as { links?: unknown[] })?.links ?? []).length
  if (spec.kind === 'multiples') return series.length
  if (spec.kind === 'tree') {
    const leaves = (nodes: { children?: unknown[] }[] = []): number => nodes.reduce((n, d) => n + (d.children?.length ? leaves(d.children as { children?: unknown[] }[]) : 1), 0)
    return leaves(series[0]?.data as { children?: unknown[] }[])
  }
  if (spec.kind === 'sankey') return ((series[0] as { links?: unknown[] })?.links ?? []).length
  if (spec.kind === 'treemap' || spec.kind === 'sunburst') {
    const leaves = (nodes: { children?: unknown[] }[] = []): number => nodes.reduce((n, d) => n + (d.children?.length ? leaves(d.children as { children?: unknown[] }[]) : 1), 0)
    return leaves(series[0]?.data as { children?: unknown[] }[])
  }
  if (spec.kind === 'radar') return ((option.radar as { indicator?: unknown[] } | undefined)?.indicator ?? []).length
  const axis = [option.xAxis, option.yAxis].find((a) => (a as Option | undefined)?.type === 'category') as { data?: unknown[] } | undefined
  return axis?.data?.length ?? 0
}

/**
 * A short accessible description: "Bar chart of value by region, sum, 6 bars".
 * Pass the rows to include the number of marks. Starts with the title, if any.
 */
export function describeChart(spec: ChartSpec, rows?: Record<string, unknown>[]): string {
  const how = spec.aggregate
  const what = how === 'count' ? 'count' : spec.y.length ? spec.y.join(' and ') : 'count'
  let text: string
  if (spec.kind === 'histogram') text = `Histogram of ${spec.x}`
  else if (spec.kind === 'scatter') text = `Scatter plot of ${spec.y.join(' and ') || '…'} against ${spec.x}`
  else if (spec.kind === 'heatmap') text = `Heatmap of ${what} by ${spec.x} and ${spec.series ?? '…'}`
  else if (spec.kind === 'sankey') text = `Sankey diagram of ${what} from ${spec.x} to ${spec.target ?? '…'}`
  else if (spec.kind === 'network' || spec.kind === 'chord') text = `${KIND_WORDS[spec.kind]} of ${what} between ${spec.x} and ${spec.target ?? '…'}`
  else if (spec.kind === 'tree') text = `Tree of ${(spec.path ?? [spec.x, spec.series].filter(Boolean)).join(' then ')}`
  else if (spec.kind === 'multiples') text = `Small multiples: ${spec.facetKind === 'bar' ? 'bar charts' : 'line charts'} of ${what} by ${spec.x}, one per ${spec.series ?? '…'}`
  else if (spec.kind === 'treemap' || spec.kind === 'sunburst') text = `${KIND_WORDS[spec.kind]} of ${what} by ${(spec.path ?? [spec.x, spec.series].filter(Boolean)).join(' then ')}`
  else if (spec.kind === 'gauge') text = `Gauge of ${what}`
  else if (spec.kind === 'calendar') text = `Calendar heatmap of ${what} by day of ${spec.x}`
  else if (spec.kind === 'boxplot') text = `Box plot of ${spec.y[0] ?? '…'} by ${spec.x}`
  else if (spec.kind === 'bullet') text = `Bullet chart of ${spec.y[0] ?? '…'}${spec.y[1] ? ` against ${spec.y[1]}` : ''} by ${spec.x}`
  else if (spec.kind === 'slope' || spec.kind === 'bump') text = `${KIND_WORDS[spec.kind]} of ${what} by ${spec.x}, one line per ${spec.series ?? '…'}`
  else if (spec.kind === 'rag') text = `RAG strip of ${spec.y[0] ?? '…'} by ${spec.x}, one row per ${spec.series ?? '…'}`
  else if (spec.kind === 'riskmatrix') text = `Risk matrix of ${spec.x} against ${spec.series ?? '…'}`
  else if (spec.kind === 'milestones') text = `Milestones by ${spec.x}`
  else text = `${KIND_WORDS[spec.kind]} of ${what} by ${spec.x || '…'}`
  if (spec.series && (spec.kind === 'bar' || spec.kind === 'line' || spec.kind === 'area' || spec.kind === 'scatter' || spec.kind === 'histogram' || spec.kind === 'radar')) text += `, split by ${spec.series}`
  if (!['histogram', 'scatter', 'boxplot', 'rag', 'riskmatrix', 'milestones', 'tree'].includes(spec.kind) && how !== 'count' && how !== 'none') text += `, ${AGG_WORDS[how].toLowerCase()}`
  if (spec.stacked && spec.series && (spec.kind === 'bar' || spec.kind === 'area' || spec.kind === 'line' || spec.kind === 'histogram')) text += ', stacked'
  if (rows) {
    try {
      const n = markCount(chartOption(rows, spec), spec)
      const unit = spec.kind === 'bar' && (spec.series || spec.y.length > 1) ? ['category', 'categories'] : UNITS[spec.kind]
      text += `, ${n} ${n === 1 ? unit[0] : unit[1]}`
    } catch {
      // An unusable spec still gets its words; the builder shows the reason.
    }
  }
  return spec.title ? `${spec.title}. ${text}` : text
}
