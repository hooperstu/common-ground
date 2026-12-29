/**
 * Report chart nodes as ECharts options for Noodle's Chart. Noodle's theme supplies type, axes,
 * tooltips and legends; an option here only says what the data is and how it is encoded. Colours
 * come from Noodle's chart colours (useChartColors), never from raw values.
 *
 * The same nodes are drawn for print by kit/charts in Go, from the same frame (data.ts).
 */
import type { EChartsOption as ChartOption } from 'echarts'
import { chartFontSize, type ChartColors } from '../chartTheme.ts'
import {
  apply, column, filter, foldSeries, formatNumber, groupBy, index, key, label, num, parseMeasure, percent, termOf, termOrder, title,
  xyFrame, type Frame, type Table,
} from './data.ts'
import type { Doc, Measure, Node, NumberFormat } from './types.ts'
import { safeChartOption } from './safeOption.ts'
import { fit } from './fit.ts'
import { heightNeeded, needsHeight } from '../chartRoom.ts'

export { guardLinesTooltip } from './safeOption.ts'
import { MORE_TYPES, keyLegend, keySeries, yearLabels } from './more.ts'

export type Ctx = {
  doc: Doc
  colours: ChartColors
  /** The node's dataset with fixed and live filters applied. */
  data: (name: string) => Table | undefined
  /** The rows behind the node's current selection, so a chart can mark what the reader chose. */
  selected?: Set<unknown>
}

/** The chart types drawn from typed nodes. Any other chart type shows its data as a table. */
export const CHART_TYPES = new Set([
  'bar_chart', 'column_chart', 'stacked_chart', 'line_chart', 'area_chart', 'scatter_chart', 'pie_chart', 'histogram',
  'heatmap', 'calendar_heatmap', 'treemap', 'sunburst', 'funnel', 'waterfall', 'radar_chart', 'pyramid_chart', 'sankey',
  'slope_chart', 'gauge', 'sparkline', 'chart',
  // more.ts: planning, quality and relationship charts
  'pareto_chart', 'bullet_chart', 'burn_down', 'chord', 'network', 'rag_strip', 'risk_matrix', 'tree', 'small_multiples',
  'box_plot', 'bump_chart', 'control_chart', 'gantt', 'milestones',
])

const s = (n: Node, k: string) => (typeof n[k] === 'string' ? (n[k] as string) : undefined)
const b = (n: Node, k: string) => n[k] === true
const f = (n: Node, k: string) => (typeof n[k] === 'number' ? (n[k] as number) : undefined)

export function toneColour(c: ChartColors, tone: string | undefined): string | undefined {
  if (!tone) return undefined
  const letters: Record<string, string> = { r: 'red', o: 'orange', a: 'yellow', g: 'green', b: 'blue', n: 'grey', p: 'purple' }
  const name = letters[tone] ?? tone
  return (c.tone as Record<string, string>)[name]
}

const fmt = (n: Node): NumberFormat => (n.number_format as NumberFormat) ?? {}

/** The hit id of a mark, as in the drawing lists: x:<value>|s:<series>. */
export const hit = (x: string, series = '') => (series ? `x:${x}|s:${series}` : `x:${x}`)

function legend(n: Node, count: number) {
  const pos = s(n, 'legend') ?? 'auto'
  if (pos === 'none' || count < 2) return { show: false }
  if (pos === 'bottom') return { show: true, bottom: 0 }
  if (pos === 'right') return { show: true, right: 0, orient: 'vertical' as const, top: 'middle' }
  return { show: true, top: 0 }
}

/** Whether the key takes a line above the plot, or one below it. */
const keyOnTop = (n: Node, count: number) => count > 1 && !['none', 'bottom', 'right'].includes(s(n, 'legend') ?? 'auto')
const keyBelow = (n: Node, count: number) => count > 1 && s(n, 'legend') === 'bottom'

function marks(n: Node, c: ChartColors, horizontal: boolean) {
  const list = (n.marks as { kind: string; value: unknown; label?: string; tone?: string }[] | undefined) ?? []
  const lines: object[] = []
  const areas: object[] = []
  for (const m of list) {
    const colour = toneColour(c, m.tone) ?? c.reference
    const valueAxis = m.kind.startsWith('y') !== horizontal ? 'yAxis' : 'xAxis'
    const lab = m.label ? { formatter: m.label, color: colour } : { show: false }
    if (m.kind.endsWith('_line')) lines.push({ [valueAxis]: m.value, label: lab, lineStyle: { color: colour, type: 'dashed' } })
    else if (Array.isArray(m.value))
      areas.push([{ [valueAxis]: m.value[0], label: lab, itemStyle: { color: colour, opacity: 0.12 } }, { [valueAxis]: m.value[1] }])
  }
  return {
    ...(lines.length && { markLine: { symbol: 'none', silent: true, data: lines } }),
    ...(areas.length && { markArea: { silent: true, data: areas } }),
  }
}

function seriesColour(f: Frame, i: number, c: ChartColors) {
  return f.series[i].colour ?? c.categorical[i % c.categorical.length]
}

function valueAxis(n: Node, nf: NumberFormat, name: string, horizontalName = false) {
  return {
    type: s(n, 'y_type') === 'log' ? ('log' as const) : ('value' as const),
    name,
    nameLocation: 'middle' as const,
    nameGap: horizontalName ? 30 : 44,
    min: f(n, 'y_min'),
    max: f(n, 'y_max'),
    axisLabel: { formatter: (v: number) => formatNumber(v, { ...nf, unit: undefined }) },
  }
}

/** The axis name of a percent stack, unless its own name already says share. */
const shareOf = (name: string) => (/^share of /i.test(name) ? name : `Share of ${name.toLowerCase()}`)

/** A percent stack's values are shares of 1: y_min and y_max written in percent (-100 to 100) are read as such. */
function shareBounds(n: Node): Node {
  const [lo, hi] = [f(n, 'y_min'), f(n, 'y_max')]
  if (Math.abs(lo ?? 0) <= 1 && Math.abs(hi ?? 0) <= 1) return n
  return { ...n, ...(lo !== undefined && { y_min: lo / 100 }), ...(hi !== undefined && { y_max: hi / 100 }) } as Node
}

/** Series named by a word list the node gives (terms): in the list's order, in its colours. */
function byTerms(ctx: Ctx, fr: Frame, list: string | undefined): Frame {
  const words = list ? ctx.doc.terms?.[list] : undefined
  if (!words?.length) return fr
  const at = new Map(words.map((w, i) => [key(w.code), { w, i: w.order ?? i }]))
  if (!fr.series.some((se) => at.has(se.key))) return fr
  const series = [...fr.series]
    .sort((a, z) => (at.get(a.key)?.i ?? 1e9) - (at.get(z.key)?.i ?? 1e9))
    .map((se) => {
      const w = at.get(se.key)?.w
      return w ? { ...se, name: w.label, colour: se.colour ?? w.colour ?? toneColour(ctx.colours, w.tone) } : se
    })
  return { ...fr, series }
}

/** Each series as an index: 100 at the category index_to names (a date may be given as its first characters). */
export function indexTo(fr: Frame, at: unknown): Frame {
  const want = key(at)
  let j = fr.keys.findIndex((k) => key(k) === want || key(k).startsWith(want))
  if (j < 0) j = 0
  return {
    ...fr,
    series: fr.series.map((se) => {
      const base = se.values[j]
      return { ...se, values: se.values.map((v) => (v === undefined || !base ? undefined : (100 * v) / base)) }
    }),
  }
}

/**
 * A diverging stack (survey answers): series in the word list's order, the first half drawn left of the centre line
 * (as negative values), the second half right of it, and a middle series split in half across it. Each side stacks
 * outward from the centre, the series nearest the middle first.
 */
export function diverge(fr: Frame): Frame {
  const k = fr.series.length
  const mid = Math.floor(k / 2)
  const odd = k % 2 === 1
  const scale = (se: Frame['series'][number], by: number) => ({ ...se, values: se.values.map((v) => (v === undefined ? v : v * by)) })
  const left = fr.series.slice(0, mid).reverse().map((se) => scale(se, -1))
  const right = fr.series.slice(odd ? mid + 1 : mid)
  const middle = odd ? [scale(fr.series[mid], -0.5)] : []
  const middleRight = odd ? [scale(fr.series[mid], 0.5)] : []
  return { ...fr, series: [...middle, ...left, ...middleRight, ...right] }
}

/** The mean of each point and the window-1 before it; none until the window is full. */
export function movingAverage(values: (number | undefined)[], window: number): (number | null)[] {
  return values.map((_, i) => {
    if (i + 1 < window) return null
    const w = values.slice(i + 1 - window, i + 1)
    return w.some((v) => v === undefined) ? null : (w as number[]).reduce((a, v) => a + v, 0) / window
  })
}

function xyOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const c = ctx.colours
  const type = n.type
  const horizontal = b(n, 'horizontal')
  let stack = s(n, 'stack') ?? 'none'
  if (type === 'stacked_chart') stack = b(n, 'percent') ? 'percent' : 'stack'
  const stacked = stack === 'stack' || stack === 'percent'
  let fr = foldSeries(
    xyFrame(ctx.doc, t, n as never, (tone) => toneColour(c, tone)),
    c.categorical.length,
    toneColour(c, 'grey'),
  )
  fr = byTerms(ctx, fr, s(n, 'terms'))
  if (n.index_to !== undefined && n.index_to !== null) fr = indexTo(fr, n.index_to)
  if (stack === 'percent') fr = percent(fr)
  const sides = b(n, 'diverging') && stacked && !!n.series && fr.series.length > 1
  if (sides) fr = diverge(fr)
  const nf: NumberFormat = stack === 'percent' ? { ...fmt(n), percent: true } : fmt(n)
  const isLine = type === 'line_chart' || type === 'area_chart'
  const isScatter = type === 'scatter_chart'
  const catAxis = {
    type: fr.isTime && isLine ? ('time' as const) : ('category' as const),
    data: fr.isTime && isLine ? undefined : fr.categories,
    name: fr.xLabel,
    nameLocation: 'middle' as const,
    nameGap: 30,
    boundaryGap: !isLine,
    // The period asked for, so a gap in the figures is seen as a gap (FB-386).
    ...(fr.isTime && isLine && { min: s(n, 'x_min'), max: s(n, 'x_max') }),
  }
  const yName = stack === 'percent' ? shareOf(fr.yLabel) : fr.yLabel
  const vAxis = valueAxis(stack === 'percent' ? shareBounds(n) : n, nf, yName, horizontal)
  const series = fr.series.map((se, i) => {
    const data = fr.isTime && isLine ? se.values.map((v, j) => [key(fr.keys[j]), v ?? null]) : se.values.map((v) => v ?? null)
    const base = {
      name: se.name,
      color: seriesColour(fr, i, c),
      data,
      ...(stacked && { stack: 'all' }),
      ...(b(n, 'labels') && { label: { show: true, position: horizontal ? 'right' : 'top', formatter: (p: { value: unknown }) => formatNumber(num(Array.isArray(p.value) ? p.value[1] : p.value) ?? NaN, nf) } }),
      ...(i === 0 && marks(n, c, horizontal)),
    }
    if (isLine)
      return {
        ...base,
        type: 'line' as const,
        step: b(n, 'step') ? ('middle' as const) : undefined,
        smooth: b(n, 'smooth'),
        showSymbol: b(n, 'points') || fr.categories.length === 1,
        connectNulls: stacked,
        ...(type === 'area_chart' && { areaStyle: { opacity: stacked ? 0.35 : 0.18 } }),
      }
    return { ...base, type: 'bar' as const, ...(b(n, 'diverging') && !sides && { itemStyle: { color: (p: { value: number }) => (p.value < 0 ? c.diverging[0] : seriesColour(fr, i, c)) } }) }
  })
  if (isScatter) return scatterOption(ctx, n, t)
  const point = (v: number | null | undefined, j: number) => (fr.isTime && isLine ? [key(fr.keys[j]), v ?? null] : v ?? null)
  // colour_by: each bar (one series) takes the colour of its row's word list value or tone field
  const cb = n.colour_by as { field: string; terms?: string; tone_field?: string } | undefined
  let colourKey: { name: string; colour: string; order: number }[] = []
  if (cb && series.length === 1 && !isLine) {
    const xf = s(n, 'x')!
    const byX = new Map(groupBy(t, xf).map((g) => [key(g.keys[0]), g.rows[0]]))
    const [ci, ti] = [index(t, cb.field), cb.tone_field ? index(t, cb.tone_field) : -1]
    const list = cb.terms ?? column(t, cb.field)?.terms
    series[0].data = fr.series[0].values.map((v, j) => {
      const row = byX.get(key(fr.keys[j]))
      const term = row && ci >= 0 ? termOf(ctx.doc, list, row[ci]) : undefined
      const colour = (row && ti >= 0 ? toneColour(c, key(row[ti])) : undefined) ?? term?.colour ?? toneColour(c, term?.tone)
      if (colour && row && ci >= 0) {
        const name = term?.label ?? key(row[ci])
        if (!colourKey.some((x) => x.name === name)) colourKey.push({ name, colour, order: term?.order ?? Number.MAX_SAFE_INTEGER })
      }
      return colour ? { value: v ?? null, itemStyle: { color: colour } } : v ?? null
    }) as never
    // The key: each colour the bars use and the word it stands for, in the word list's order, unless legend is none.
    colourKey = s(n, 'legend') === 'none' ? [] : colourKey.sort((a, c) => a.order - c.order)
  }
  // moving_average: a dashed line of each series' trailing mean over that many points
  const ma = f(n, 'moving_average')
  if (ma && ma > 1)
    for (const [i, se] of fr.series.entries())
      series.push({
        type: 'line', name: `${se.name}, ${ma}-point average`, color: seriesColour(fr, i, c), showSymbol: false, smooth: false,
        lineStyle: { type: 'dashed' }, data: movingAverage(se.values, ma).map(point),
      } as never)
  // band: [low, high] fields drawn as a shaded range behind the lines (a fan chart, a confidence interval), or a
  // list of such pairs, widest first, each one stacked on its own and drawn darker than the one around it
  const bands = bandPairs(n.band)
  if (bands.length && isLine) {
    const drawn: object[] = []
    bands.forEach((band, b) => {
      const bf = xyFrame(ctx.doc, t, { ...(n as Record<string, unknown>), y: band, series: undefined } as never, () => undefined)
      const at = new Map(bf.keys.map((k, j) => [key(k), j]))
      const lowV = fr.keys.map((k) => bf.series[0]?.values[at.get(key(k)) ?? -1])
      const highV = fr.keys.map((k) => bf.series[1]?.values[at.get(key(k)) ?? -1])
      const name = `${bf.series[0]?.name ?? band[0]} to ${bf.series[1]?.name ?? band[1]}`
      const stack = b ? `band${b}` : 'band'
      const opacity = bands.length === 1 ? 0.9 : 0.45 + (0.5 * b) / (bands.length - 1)
      drawn.push(
        { type: 'line', name: '', stack, silent: true, showSymbol: false, lineStyle: { opacity: 0 }, tooltip: { show: false }, data: lowV.map((v, j) => point(v ?? null, j)) },
        {
          type: 'line', name, stack, showSymbol: false, lineStyle: { opacity: 0 }, color: c.band, areaStyle: { color: c.band, opacity },
          // drawn as the width above the low line; the tooltip gives the high value
          data: highV.map((h, j) => point(h === undefined || lowV[j] === undefined ? null : h - lowV[j]!, j)),
          tooltip: { valueFormatter: () => '' },
        },
      )
    })
    series.unshift(...(drawn as never[]))
  }
  // secondary_y: more measures against a second value axis on the right
  const yAxes: object[] = [vAxis]
  if (n.secondary_y && !horizontal) {
    const sec = xyFrame(ctx.doc, t, { ...(n as Record<string, unknown>), y: n.secondary_y as Measure | Measure[], series: undefined } as never, () => undefined)
    const at = new Map(sec.keys.map((k, j) => [key(k), j]))
    const kind = s(n, 'secondary_kind') ?? 'line'
    sec.series.forEach((se, i) =>
      series.push({
        type: kind === 'bar' ? 'bar' : 'line', name: se.name, yAxisIndex: 1, showSymbol: kind === 'line' && fr.categories.length < 40,
        color: c.categorical[(fr.series.length + i) % c.categorical.length],
        data: fr.keys.map((k, j) => point(se.values[at.get(key(k)) ?? -1], j)),
      } as never),
    )
    yAxes.push({ ...valueAxis(n, fmt(n), sec.series.length === 1 ? sec.series[0].name : ''), min: undefined, max: undefined, splitLine: { show: false } })
  }
  // With a colour key, the legend names the key's words and any other line or bar (a second axis, an average).
  const others = colourKey.length ? series.slice(1).map((x) => ({ name: (x as { name?: string }).name ?? '' })).filter((x) => x.name) : []
  if (colourKey.length) series.push(...(keySeries(colourKey) as never[]))
  return {
    legend: colourKey.length ? keyLegend([...colourKey, ...others]) : legend(n, series.length),
    tooltip: { trigger: 'axis', valueFormatter: (v: unknown) => formatNumber(num(v) ?? NaN, nf) },
    // a value written past the longest bar needs room beyond the plot
    grid: { containLabel: true, left: 8, right: horizontal && b(n, 'labels') ? 48 : 16, top: (keyOnTop(n, series.length) && !colourKey.length ? 32 : 12) + (!horizontal && b(n, 'labels') ? 12 : 0), bottom: colourKey.length || keyBelow(n, series.length) ? 64 : 36 },
    xAxis: horizontal ? vAxis : catAxis,
    // a horizontal chart's category labels name themselves; its axis name would sit on top of them
    yAxis: horizontal ? { ...catAxis, name: undefined, inverse: true } : yAxes.length > 1 ? yAxes : vAxis,
    series,
  } as ChartOption
}

function scatterOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const c = ctx.colours
  const xi = index(t, s(n, 'x')!)
  const yi = index(t, parseMeasure(n.y as Measure).field)
  const si = s(n, 'series') ? index(t, s(n, 'series')!) : -1
  const sizeI = s(n, 'size') ? index(t, s(n, 'size')!) : -1
  const labI = s(n, 'label') ? index(t, s(n, 'label')!) : -1
  const groups = si >= 0 ? groupBy(t, s(n, 'series')!) : [{ keys: [null], rows: t.rows }]
  const maxSize = sizeI >= 0 ? t.rows.reduce((a, r) => Math.max(a, num(r[sizeI]) ?? 0), 1) : 1
  const scol = si >= 0 ? t.columns[si] : undefined
  const series = groups.slice(0, c.categorical.length).map((g, i) => ({
    type: 'scatter' as const,
    name: si >= 0 ? label(ctx.doc, scol, g.keys[0]) : title(column(t, s(n, 'y') ?? '')),
    color: toneColour(c, termOf(ctx.doc, scol?.terms, g.keys[0])?.tone) ?? c.categorical[i],
    data: g.rows
      .filter((r) => num(r[xi]) !== undefined && num(r[yi]) !== undefined)
      .map((r) => ({ value: [r[xi], r[yi]], name: labI >= 0 ? key(r[labI]) : undefined, symbolSize: sizeI >= 0 ? 6 + 24 * Math.sqrt((num(r[sizeI]) ?? 0) / maxSize) : 8 })),
    ...(b(n, 'connect') && { type: 'line' as const, showSymbol: true }),
    ...(i === 0 && marks(n, c, false)),
  }))
  const nf = fmt(n)
  const how = s(n, 'trend')
  if (how === 'linear' || how === 'loess') {
    const logX = s(n, 'x_type') === 'log'
    const pts = t.rows
      .map((r) => [num(r[xi]), num(r[yi])] as const)
      .filter((p): p is readonly [number, number] => p[0] !== undefined && p[1] !== undefined && (!logX || p[0] > 0))
      .map(([x, y]) => [logX ? Math.log10(x) : x, y] as [number, number])
    const line = how === 'linear' ? linearTrend(pts) : loess(pts)
    if (line.length)
      series.push({
        type: 'line', name: how === 'linear' ? 'Line of best fit' : 'Smoothed trend', color: c.reference, showSymbol: false, silent: true,
        lineStyle: { type: 'dashed' }, data: line.map(([x, y]) => ({ value: [logX ? 10 ** x : x, y] })),
      } as never)
  }
  return {
    legend: legend(n, series.length),
    tooltip: { trigger: 'item' },
    grid: { containLabel: true, left: 8, right: 16, top: keyOnTop(n, series.length) ? 32 : 12, bottom: keyBelow(n, series.length) ? 56 : 28 },
    xAxis: { type: s(n, 'x_type') === 'log' ? 'log' : 'value', name: s(n, 'x_name') ?? title(t.columns[xi]), nameLocation: 'middle', nameGap: 28, scale: true, ...yearLabels(t.columns[xi]) },
    yAxis: { ...valueAxis(n, nf, s(n, 'y_name') ?? title(t.columns[yi])), scale: true },
    series,
  } as ChartOption
}

/** The least-squares line through the points, as its two ends. */
export function linearTrend(pts: [number, number][]): [number, number][] {
  const n = pts.length
  if (n < 2) return []
  const mx = pts.reduce((a, p) => a + p[0], 0) / n
  const my = pts.reduce((a, p) => a + p[1], 0) / n
  const sxx = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0)
  if (!sxx) return []
  const slope = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / sxx
  let [lo, hi] = [pts[0][0], pts[0][0]]
  for (const p of pts) (lo = Math.min(lo, p[0])), (hi = Math.max(hi, p[0]))
  return [[lo, my + slope * (lo - mx)], [hi, my + slope * (hi - mx)]]
}

/** A locally weighted line (LOWESS: tricube weights, three quarters of the points each), at 40 places. */
export function loess(pts: [number, number][], span = 0.75): [number, number][] {
  const n = pts.length
  if (n < 3) return linearTrend(pts)
  const sorted = [...pts].sort((a, b) => a[0] - b[0])
  const k = Math.max(3, Math.ceil(span * n))
  const [lo, hi] = [sorted[0][0], sorted[n - 1][0]]
  const out: [number, number][] = []
  for (let i = 0; i < 40; i++) {
    const x0 = lo + ((hi - lo) * i) / 39
    const d = sorted.map((p) => Math.abs(p[0] - x0)).sort((a, b) => a - b)
    const h = d[k - 1] || 1
    let [sw, sx, sy, sxx, sxy] = [0, 0, 0, 0, 0]
    for (const [x, y] of sorted) {
      const u = Math.abs(x - x0) / h
      if (u >= 1) continue
      const w = (1 - u ** 3) ** 3
      sw += w, sx += w * x, sy += w * y, sxx += w * x * x, sxy += w * x * y
    }
    const den = sw * sxx - sx * sx
    out.push([x0, den ? (sy * sxx - sx * sxy) / den + ((sw * sxy - sx * sy) / den) * x0 : sy / (sw || 1)])
  }
  return out
}

function pieOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const c = ctx.colours
  const lab = s(n, 'label')!
  const col = column(t, lab)
  const m = parseMeasure(n.value as Measure)
  const order = termOrder(ctx.doc, col)
  const groups = groupBy(t, lab)
  if (order) groups.sort((a, b2) => (order.get(key(a.keys[0])) ?? 0) - (order.get(key(b2.keys[0])) ?? 0))
  const data = groups
    .map((g, i) => {
      const term = termOf(ctx.doc, col?.terms, g.keys[0])
      return { name: label(ctx.doc, col, g.keys[0]), value: apply(t, m, g.rows) ?? 0, itemStyle: { color: term?.colour ?? toneColour(c, term?.tone) ?? c.categorical[i % c.categorical.length] }, hit: hit(key(g.keys[0])) }
    })
    .filter((d) => d.value > 0)
  const totalV = data.reduce((a, d) => a + d.value, 0)
  const donut = b(n, 'donut')
  const total = n.total
  return {
    legend: { ...legend(n, data.length), ...(s(n, 'legend') === undefined && { right: 0, orient: 'vertical', top: 'middle', show: true }) },
    tooltip: { trigger: 'item', valueFormatter: (v: unknown) => formatNumber(num(v) ?? NaN, fmt(n)) },
    series: [{
      type: 'pie',
      radius: donut ? ['55%', '80%'] : '80%',
      center: ['40%', '50%'],
      data,
      label: { show: b(n, 'labels'), formatter: '{d}%' },
    }],
    ...(donut && total !== undefined && total !== false && {
      // ds-lint-ignore-next-line: ECharts draws on canvas and needs px; 20 is Noodle's type.lg
      graphic: [{ type: 'text', left: '40%', top: 'middle', style: { text: `${formatNumber(totalV, fmt(n))}${typeof total === 'string' ? `\n${total}` : ''}`, textAlign: 'center', fill: c.fg, fontSize: chartFontSize('lg'), fontWeight: 600 } }],
    }),
  } as ChartOption
}

/** The most bins a histogram draws (audit F-962688e2c0). */
const MAX_BINS = 1000

function histogramOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const i = index(t, s(n, 'value')!)
  const logX = s(n, 'x_type') === 'log'
  const xs = t.rows.map((r) => num(r[i])).filter((x): x is number => x !== undefined && (!logX || x > 0))
  // A loop, not Math.min(...xs): spreading a large column overflows the call stack.
  let lo = xs.length ? xs[0] : 0
  let hi = xs.length ? xs[0] : 1
  for (const x of xs) {
    if (x < lo) lo = x
    if (x > hi) hi = x
  }
  // On a log axis each band doubles (1-2, 2-4, 4-8 ...); else equal widths
  const tx = (x: number) => (logX ? Math.log2(x) : x)
  // bins and bin_width are the analyst's, the range the data's: the bin count stays bounded and a
  // width that is not a positive finite number, or makes too many bins, gives way to a nice one
  // (audit F-962688e2c0).
  const bins = Math.min(Math.max(Math.floor(f(n, 'bins') ?? 10), 1), MAX_BINS)
  let width = logX ? 1 : f(n, 'bin_width') ?? niceStep(hi - lo, bins)
  if (!logX && (!(width > 0 && Number.isFinite(width)) || !((hi - lo) / width < MAX_BINS))) width = niceStep(hi - lo, bins)
  const start = Math.floor(tx(lo) / width) * width
  let nb = Math.floor((tx(hi) - start) / width) + 1
  if (!Number.isFinite(nb) || nb < 1) nb = 1
  nb = Math.min(nb, MAX_BINS)
  const centre = (k: number) => (logX ? 2 ** (start + k + 0.5) : start + width * (k + 0.5))
  const count = (rows: Table['rows']) => {
    const counts = new Array(nb).fill(0)
    for (const r of rows) {
      const x = num(r[i])
      if (x === undefined || (logX && x <= 0)) continue
      counts[Math.min(nb - 1, Math.floor((tx(x) - start) / width))]++
    }
    if (b(n, 'cumulative')) for (let k = 1; k < nb; k++) counts[k] += counts[k - 1]
    return counts
  }
  const sf = s(n, 'series')
  const list = s(n, 'terms') ?? (sf ? column(t, sf)?.terms : undefined)
  const groups = sf ? groupBy(t, sf) : [{ keys: [null], rows: t.rows }]
  if (sf && list) {
    const order = new Map((ctx.doc.terms?.[list] ?? []).map((w, k) => [key(w.code), w.order ?? k]))
    groups.sort((a, z) => (order.get(key(a.keys[0])) ?? 1e9) - (order.get(key(z.keys[0])) ?? 1e9))
  }
  const polygon = b(n, 'polygon') || groups.length > 1
  const nf = fmt(n)
  const series = groups.slice(0, ctx.colours.categorical.length).map((g, k) => {
    const term = sf ? termOf(ctx.doc, list, g.keys[0]) : undefined
    return {
      type: polygon ? 'line' : 'bar',
      name: sf ? term?.label ?? label(ctx.doc, column(t, sf), g.keys[0]) : title(t.columns[i]),
      barWidth: '99%',
      color: term?.colour ?? toneColour(ctx.colours, term?.tone) ?? ctx.colours.categorical[k],
      data: count(g.rows).map((v, j) => [centre(j), v]),
    }
  })
  return {
    legend: legend(n, series.length),
    tooltip: { trigger: 'axis' },
    grid: { containLabel: true, left: 8, right: 16, top: keyOnTop(n, series.length) ? 32 : 12, bottom: keyBelow(n, series.length) ? 56 : 28 },
    xAxis: logX
      ? { type: 'log', logBase: 2, min: 2 ** start, max: 2 ** (start + nb), name: s(n, 'x_name') ?? title(t.columns[i]), nameLocation: 'middle', nameGap: 28, axisLabel: { formatter: (v: number) => formatNumber(v, nf) } }
      : { type: 'value', min: start, max: start + width * nb, name: s(n, 'x_name') ?? title(t.columns[i]), nameLocation: 'middle', nameGap: 28, axisLabel: { formatter: (v: number) => formatNumber(v, nf) } },
    // Counts start at 0, or the bars' heights mislead (ECharts otherwise scales from the smallest count).
    yAxis: { type: 'value', min: 0, name: s(n, 'y_name') ?? 'Count', nameLocation: 'middle', nameGap: 36 },
    series,
  } as ChartOption
}

export function niceStep(span: number, n: number) {
  if (span <= 0 || n < 1) return 1
  const raw = span / n
  const p = 10 ** Math.floor(Math.log10(raw))
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= raw * 0.999) return m * p
  return 10 * p
}

/** A heatmap's column names, every one of them: on one line, wrapped, or on a slant when the columns are narrow. */
function columnNames(names: string[]) {
  const longest = names.reduce((a, x) => Math.max(a, x.length), 0)
  if (names.length > 24) return {} // too many to name: ECharts names what fits
  const column = Math.floor(COLUMNS_WIDTH / names.length)
  if (longest * CHAR <= column) return { interval: 0, hideOverlap: false }
  const word = names.reduce((a, x) => Math.max(a, ...x.split(/\s+/).map((w) => w.length)), 0)
  if (word * CHAR <= column) return { interval: 0, hideOverlap: false, width: Math.max(column, Math.ceil(word * CHAR * 1.2)), overflow: 'break' as const }
  return { interval: 0, hideOverlap: false, rotate: 40 }
}
/** The narrowest a report or a notebook cell draws a heatmap's columns together, and one character of a label, in px. */
const COLUMNS_WIDTH = 320
const CHAR = 6.5

function heatmapOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const c = ctx.colours
  const [xf, yf] = [s(n, 'x')!, s(n, 'y')!]
  const m = parseMeasure(n.value as Measure)
  const xs = groupBy(t, xf).map((g) => g.keys[0])
  const ys = groupBy(t, yf).map((g) => g.keys[0])
  const xc = column(t, xf)
  const yc = column(t, yf)
  const data: [number, number, number | null][] = []
  for (const g of groupBy(t, xf, yf)) data.push([xs.findIndex((x) => key(x) === key(g.keys[0])), ys.findIndex((y) => key(y) === key(g.keys[1])), apply(t, m, g.rows) ?? null])
  const vals = data.map((d) => d[2]).filter((v): v is number => v !== null)
  const ramp = s(n, 'ramp') === 'diverging' ? c.diverging : c.sequential
  return {
    tooltip: { position: 'top' },
    grid: { containLabel: true, left: 8, right: 16, top: 12, bottom: 48 },
    xAxis: { type: 'category', data: xs.map((x) => label(ctx.doc, xc, x)), splitArea: { show: true }, axisLabel: columnNames(xs.map((x) => label(ctx.doc, xc, x))) },
    yAxis: { type: 'category', data: ys.map((y) => label(ctx.doc, yc, y)), splitArea: { show: true } },
    visualMap: { min: vals.reduce((a, v) => (v < a ? v : a), 0), max: vals.reduce((a, v) => (v > a ? v : a), 1), calculable: true, orient: 'horizontal', left: 'center', bottom: 0, inRange: { color: ramp } },
    series: [{ type: 'heatmap', data, label: { show: b(n, 'labels') } }],
  } as ChartOption
}

function calendarOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const di = index(t, s(n, 'date')!)
  const m = parseMeasure(n.value as Measure)
  const data = groupBy(t, s(n, 'date')!).map((g) => [key(g.keys[0]).slice(0, 10), apply(t, m, g.rows) ?? 0])
  const years = [...new Set(t.rows.map((r) => key(r[di]).slice(0, 4)))].sort()
  const year = f(n, 'year') ?? Number(years[years.length - 1] ?? new Date().getFullYear())
  const vals = data.map((d) => d[1] as number)
  return {
    tooltip: {},
    visualMap: { min: 0, max: vals.reduce((a, v) => (v > a ? v : a), 1), orient: 'horizontal', left: 'center', bottom: 0, inRange: { color: ctx.colours.sequential } },
    calendar: { range: String(year), cellSize: ['auto', 14], top: 24, left: 32, right: 8 },
    series: [{ type: 'heatmap', coordinateSystem: 'calendar', data }],
  } as ChartOption
}

type TreeNode = { name: string; value: number; children?: TreeNode[] }

function hierarchy(ctx: Ctx, t: Table, path: string[], m: ReturnType<typeof parseMeasure>): TreeNode[] {
  const rec = (rows: Table['rows'], depth: number): TreeNode[] =>
    groupBy({ ...t, rows }, path[depth]).map((g) => {
      const node: TreeNode = { name: label(ctx.doc, column(t, path[depth]), g.keys[0]), value: apply(t, m, g.rows) ?? 0 }
      if (depth + 1 < path.length) node.children = rec(g.rows, depth + 1)
      return node
    })
  return rec(t.rows, 0)
}

function treeOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const path = (n.path as string[]) ?? []
  const data = hierarchy(ctx, t, path, parseMeasure(n.value as Measure))
  if (n.type === 'sunburst') return { tooltip: {}, series: [{ type: 'sunburst', data, radius: [0, '90%'], label: { rotate: 'radial' } }] } as ChartOption
  return { tooltip: {}, series: [{ type: 'treemap', data, roam: false, nodeClick: false, breadcrumb: { show: false }, levels: [{ itemStyle: { gapWidth: 2 } }] }] } as ChartOption
}

function funnelOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const col = column(t, s(n, 'stage')!)
  const m = parseMeasure(n.value as Measure)
  const order = termOrder(ctx.doc, col)
  const groups = groupBy(t, s(n, 'stage')!)
  if (order) groups.sort((a, b2) => (order.get(key(a.keys[0])) ?? 0) - (order.get(key(b2.keys[0])) ?? 0))
  return {
    tooltip: { trigger: 'item' },
    series: [{ type: 'funnel', sort: s(n, 'sort') === 'ascending' ? 'ascending' : s(n, 'sort') === 'none' ? 'none' : 'descending', left: '10%', width: '80%', data: groups.map((g) => ({ name: label(ctx.doc, col, g.keys[0]), value: apply(t, m, g.rows) ?? 0 })) }],
  } as ChartOption
}

function waterfallOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const c = ctx.colours
  const li = index(t, s(n, 'label')!)
  const vi = index(t, s(n, 'value')!)
  const cats: string[] = []
  const base: (number | string)[] = []
  const up: (number | string)[] = []
  const down: (number | string)[] = []
  const whole: (number | string)[] = []
  let run = 0
  // start_label: the first row is the start value, drawn whole from 0 under that name, like the total
  const rows = [...t.rows]
  if (s(n, 'start_label') && rows.length) {
    run = num(rows.shift()![vi]) ?? 0
    cats.push(s(n, 'start_label')!)
    base.push(0), up.push('-'), down.push('-'), whole.push(run)
  }
  for (const r of rows) {
    const v = num(r[vi]) ?? 0
    cats.push(label(ctx.doc, t.columns[li], r[li]))
    base.push(v >= 0 ? run : run + v)
    up.push(v >= 0 ? v : '-')
    down.push(v < 0 ? -v : '-')
    whole.push('-')
    run += v
  }
  cats.push(s(n, 'total_label') ?? 'Total')
  base.push(0), up.push('-'), down.push('-'), whole.push(run)
  return {
    tooltip: { trigger: 'axis' },
    grid: { containLabel: true, left: 8, right: 16, top: 12, bottom: 28 },
    xAxis: { type: 'category', data: cats },
    yAxis: { type: 'value', axisLabel: { formatter: (v: number) => formatNumber(v, fmt(n)) } },
    series: [
      { type: 'bar', stack: 'w', silent: true, itemStyle: { color: 'transparent' }, data: base },
      { type: 'bar', stack: 'w', name: 'Rise', color: c.tone.green, data: up },
      { type: 'bar', stack: 'w', name: 'Fall', color: c.tone.red, data: down },
      { type: 'bar', stack: 'w', name: s(n, 'total_label') ?? 'Total', color: c.categorical[0], data: whole },
    ],
  } as ChartOption
}

function radarOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const axes = (n.axes as string[]) ?? []
  const sf = s(n, 'series')
  const groups = sf ? groupBy(t, sf) : [{ keys: [null], rows: t.rows }]
  const vals = groups.map((g) => axes.map((a) => apply(t, { agg: 'mean', field: a }, g.rows) ?? 0))
  const max = f(n, 'max') ?? vals.flat().reduce((a, v) => (v > a ? v : a), 1)
  return {
    legend: legend(n, groups.length),
    tooltip: {},
    radar: { indicator: axes.map((a) => ({ name: title(column(t, a), a), max })) },
    series: [{ type: 'radar', data: groups.slice(0, ctx.colours.categorical.length).map((g, i) => ({ name: sf ? label(ctx.doc, column(t, sf), g.keys[0]) : 'Mean', value: vals[i], itemStyle: { color: ctx.colours.categorical[i] }, areaStyle: { opacity: 0.12 } })) }],
  } as ChartOption
}

function pyramidOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const c = ctx.colours
  const band = s(n, 'band')!
  const [lm, rm] = [parseMeasure(n.left as Measure), parseMeasure(n.right as Measure)]
  const groups = groupBy(t, band)
  const col = column(t, band)
  return {
    legend: { show: true, top: 0 },
    tooltip: { trigger: 'axis', valueFormatter: (v: unknown) => formatNumber(Math.abs(num(v) ?? 0)) },
    grid: { containLabel: true, left: 8, right: 16, top: 32, bottom: 8 },
    xAxis: { type: 'value', axisLabel: { formatter: (v: number) => formatNumber(Math.abs(v)) } },
    yAxis: { type: 'category', data: groups.map((g) => label(ctx.doc, col, g.keys[0])) },
    series: [
      { type: 'bar', stack: 'p', name: s(n, 'left_name') ?? title(column(t, lm.field), lm.field), color: c.categorical[0], data: groups.map((g) => -(apply(t, lm, g.rows) ?? 0)) },
      { type: 'bar', stack: 'p', name: s(n, 'right_name') ?? title(column(t, rm.field), rm.field), color: c.categorical[1], data: groups.map((g) => apply(t, rm, g.rows) ?? 0) },
    ],
  } as ChartOption
}

function sankeyOption(_ctx: Ctx, n: Node, t: Table): ChartOption {
  const [sf, tf] = [s(n, 'source')!, s(n, 'target')!]
  const m = parseMeasure(n.value as Measure)
  const links = groupBy(t, sf, tf).map((g) => ({ source: key(g.keys[0]), target: key(g.keys[1]), value: apply(t, m, g.rows) ?? 0 }))
  const names = [...new Set(links.flatMap((l) => [l.source, l.target]))]
  // Flows run top to bottom (Noodle rule 13). Names sit above their bar; the
  // last row (nothing flows out of it) has them below.
  const sinks = new Set(names.filter((name) => !links.some((l) => l.source === name)))
  const data = names.map((name) => (sinks.has(name) ? { name, label: { position: 'bottom' } } : { name }))
  return {
    tooltip: {},
    series: [{ type: 'sankey', orient: 'vertical', top: 28, bottom: 28, left: 8, right: 8, label: { position: 'top' }, data, links, emphasis: { focus: 'adjacency' } }],
  } as ChartOption
}

function slopeOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const li = index(t, s(n, 'label')!)
  const [bi, ai] = [index(t, s(n, 'before')!), index(t, s(n, 'after')!)]
  const names = [s(n, 'before_name') ?? title(t.columns[bi]), s(n, 'after_name') ?? title(t.columns[ai])]
  const rows = t.rows.slice(0, ctx.colours.categorical.length)
  return {
    legend: legend(n, rows.length),
    tooltip: { trigger: 'item' },
    grid: { containLabel: true, left: 8, right: 16, top: 32, bottom: 28 },
    xAxis: { type: 'category', data: names, boundaryGap: false },
    yAxis: { type: 'value', scale: true },
    series: rows.map((r, i) => ({ type: 'line', name: label(ctx.doc, t.columns[li], r[li]), color: ctx.colours.categorical[i], data: [r[bi], r[ai]], endLabel: { show: true, formatter: '{a}' } })),
  } as ChartOption
}

function gaugeOption(ctx: Ctx, n: Node): ChartOption {
  const v = num(n.value) ?? 0
  const [lo, hi] = [f(n, 'min') ?? 0, f(n, 'max') ?? 100]
  // bands: toned stretches of the dial, each up to its `to` value
  const bands = ((n.bands as { to: number; tone: string }[]) ?? []).filter((x) => typeof x?.to === 'number')
  const axisLine = bands.length
    ? { axisLine: { lineStyle: { width: 14, color: bands.map((x) => [Math.min(1, Math.max(0, (x.to - lo) / (hi - lo || 1))), toneColour(ctx.colours, x.tone) ?? ctx.colours.line]) } } }
    : {}
  return {
    series: [{ type: 'gauge', min: lo, max: hi, progress: { show: !bands.length }, ...axisLine, ...(bands.length && { pointer: { show: true } }), detail: { formatter: (x: number) => formatNumber(x, fmt(n)) }, data: [{ value: v, name: s(n, 'label') ?? '' }], itemStyle: { color: ctx.colours.categorical[0] } }],
  } as ChartOption
}

function sparklineOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const fr = xyFrame(ctx.doc, t, { x: s(n, 'x')!, y: n.y as Measure }, () => undefined)
  const column = s(n, 'kind') === 'column'
  return {
    grid: { left: 2, right: 2, top: 2, bottom: 2 },
    xAxis: { type: 'category', show: false, data: fr.categories, boundaryGap: column },
    yAxis: { type: 'value', show: false, scale: !column },
    tooltip: { trigger: 'axis' },
    series: [{ type: column ? 'bar' : 'line', data: fr.series[0]?.values.map((v) => v ?? null) ?? [], showSymbol: false, color: ctx.colours.categorical[0], lineStyle: { width: 1.5 } }],
  } as ChartOption
}

/**
 * The generic `chart` node: an ECharts option the analyst wrote. Colours given as tones
 * ("kit:blue") become Noodle tone colours; `bind` fills dataset.source from the bound dataset so
 * filters redraw it. Functions cannot arrive through JSON, and external images are refused by the
 * schema checks on the server.
 */
function passThrough(ctx: Ctx, n: Node, t: Table | undefined): ChartOption {
  const fix = (v: unknown): unknown => {
    if (typeof v === 'string' && v.startsWith('kit:')) return toneColour(ctx.colours, v.slice(4)) ?? v
    if (Array.isArray(v)) return v.map(fix)
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fix(x)]))
    return v
  }
  // Tooltip templates, title links and the like are made inert first (safeOption.ts).
  const option = fix(safeChartOption(n.option)) as Record<string, unknown>
  const bind = n.bind as { columns?: string[] } | undefined
  if (bind && t) {
    const cols = bind.columns ?? t.columns.map((c) => c.name)
    const idx = cols.map((c) => index(t, c))
    option.dataset = { source: [cols, ...t.rows.map((r) => idx.map((i) => r[i]))] }
  }
  return option as ChartOption
}

/** The ECharts option for a chart node, or undefined when the type is not drawn (show its table). */
/** A line chart's band: one [low, high] pair of fields, or a list of pairs (widest first). */
export function bandPairs(v: unknown): string[][] {
  if (!Array.isArray(v) || !v.length) return []
  if (v.every((x) => typeof x === 'string')) return v.length === 2 ? [v as string[]] : []
  return v.filter((x): x is string[] => Array.isArray(x) && x.length === 2 && x.every((f) => typeof f === 'string'))
}

export function chartOption(ctx: Ctx, n: Node): ChartOption | undefined {
  const o = kitOption(ctx, n)
  // Series a builder did not colour itself (funnel, treemap slices) take the report's chart colours,
  // so a report colour theme reaches them too (design 19). An analyst's own option is left alone.
  if (!o || n.type === 'chart') return o
  const px = heightNeeded(o)
  const drawn = fit((o as { color?: unknown }).color === undefined ? ({ ...o, color: ctx.colours.categorical } as ChartOption) : o)
  return px ? needsHeight(drawn, px) : drawn
}

function kitOption(ctx: Ctx, n: Node): ChartOption | undefined {
  const name = s(n, 'dataset')
  const t = name ? ctx.data(name) : undefined
  if (n.type === 'chart') return passThrough(ctx, n, t)
  if (n.type === 'gauge') return gaugeOption(ctx, n)
  if (!t) return undefined
  switch (n.type) {
    case 'bar_chart':
    case 'column_chart':
    case 'stacked_chart':
    case 'line_chart':
    case 'area_chart':
      return xyOption(ctx, n, t)
    case 'scatter_chart':
      return scatterOption(ctx, n, t)
    case 'pie_chart':
      return pieOption(ctx, n, t)
    case 'histogram':
      return histogramOption(ctx, n, t)
    case 'heatmap':
      return heatmapOption(ctx, n, t)
    case 'calendar_heatmap':
      return calendarOption(ctx, n, t)
    case 'treemap':
    case 'sunburst':
      return treeOption(ctx, n, t)
    case 'funnel':
      return funnelOption(ctx, n, t)
    case 'waterfall':
      return waterfallOption(ctx, n, t)
    case 'radar_chart':
      return radarOption(ctx, n, t)
    case 'pyramid_chart':
      return pyramidOption(ctx, n, t)
    case 'sankey':
      return sankeyOption(ctx, n, t)
    case 'slope_chart':
      return slopeOption(ctx, n, t)
    case 'sparkline':
      return sparklineOption(ctx, n, t)
  }
  const more = MORE_TYPES[n.type]
  return more ? more(ctx, n, t) : undefined
}

/** Apply a node's fixed filter to a table. */
export const fixed = (t: Table, n: Node) => filter(t, n.filter as Record<string, never>)
