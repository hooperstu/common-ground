/**
 * The report kit's planning, quality and relationship charts as ECharts options: Pareto, bullet,
 * burn-down, chord, network, RAG strip, risk matrix, tree, small multiples, box plot (with violin,
 * strip and barcode), bump, control chart, Gantt and milestones. Each draws what the prototype's
 * example of the same name drew, from the node's dataset, in Noodle's chart colours.
 *
 * Numbers that the chart derives (cumulative shares, quartiles, control limits, the ideal line) are
 * worked out here from the rows, so a filter redraws them.
 */
import { compose, normalise, ragLabel, ragTone, type RagRule } from './rag.ts'
import type { EChartsOption as ChartOption } from 'echarts'
import {
  apply, column, groupBy, index, key, label, num, parseMeasure, parseMeasures, measureLabel, termOf, termOrder, title, formatNumber,
  type Table,
} from './data.ts'
import type { Ctx } from './options.ts'
import { needsHeight } from '../chartRoom.ts'
import { chartFontSize } from '../chartTheme.ts'
import type { Measure, Node, NumberFormat, Scalar } from './types.ts'

const s = (n: Node, k: string) => (typeof n[k] === 'string' ? (n[k] as string) : undefined)
const b = (n: Node, k: string) => n[k] === true
const f = (n: Node, k: string) => (typeof n[k] === 'number' ? (n[k] as number) : undefined)
/** The most likelihood or impact levels a risk matrix draws without labels for them (kit/charts MaxRiskLevels). */
const MAX_RISK_LEVELS = 10
const fmt = (n: Node): NumberFormat => (n.number_format as NumberFormat) ?? {}
const grid = (top = 12, bottom = 28) => ({ containLabel: true, left: 8, right: 16, top, bottom })

function tone(ctx: Ctx, name: string | undefined): string | undefined {
  if (!name) return undefined
  const letters: Record<string, string> = { r: 'red', o: 'orange', a: 'yellow', amber: 'yellow', g: 'green', b: 'blue', n: 'grey', p: 'purple' }
  return (ctx.colours.tone as Record<string, string>)[letters[name] ?? name]
}

/** The colour a term gives a value: its own colour, else its tone. */
function termColour(ctx: Ctx, list: string | undefined, v: unknown): string | undefined {
  const term = termOf(ctx.doc, list, v)
  return term?.colour ?? tone(ctx, term?.tone)
}

/** Groups of a field, in the word list's order when it has one, else as they first appear. */
function ordered(ctx: Ctx, t: Table, field: string, list?: string) {
  const col = column(t, field)
  const gs = groupBy(t, field)
  const order = termOrder(ctx.doc, col) ?? (list ? new Map((ctx.doc.terms?.[list] ?? []).map((x, i) => [key(x.code), x.order ?? i])) : undefined)
  if (order) gs.sort((a, c) => (order.get(key(a.keys[0])) ?? 1e9) - (order.get(key(c.keys[0])) ?? 1e9))
  return gs
}

const ms = (v: unknown) => {
  if (typeof v === 'number') return v
  const t = Date.parse(key(v).length === 10 ? `${key(v)}T00:00:00Z` : key(v))
  return Number.isNaN(t) ? undefined : t
}

// --------------------------------------------------------------------------------------- Pareto

export function paretoOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const lab = s(n, 'label')!
  const m = parseMeasure(n.value as Measure)
  const col = column(t, lab)
  const rows = groupBy(t, lab)
    .map((g) => ({ name: label(ctx.doc, col, g.keys[0]), v: apply(t, m, g.rows) ?? 0 }))
    .sort((a, c) => c.v - a.v)
  const total = rows.reduce((a, r) => a + r.v, 0) || 1
  let run = 0
  const cum = rows.map((r) => ((run += r.v), Math.round((1000 * run) / total) / 10))
  const nf = fmt(n)
  return {
    legend: { show: true, top: 0 },
    tooltip: { trigger: 'axis' },
    grid: grid(32),
    xAxis: { type: 'category', data: rows.map((r) => r.name) },
    yAxis: [
      { type: 'value', name: measureLabel(t, m), nameLocation: 'middle', nameGap: 44, axisLabel: { formatter: (v: number) => formatNumber(v, { ...nf, unit: undefined }) } },
      { type: 'value', min: 0, max: 100, name: 'Cumulative share', axisLabel: { formatter: '{value}%' }, splitLine: { show: false } },
    ],
    series: [
      { type: 'bar', name: measureLabel(t, m), color: ctx.colours.categorical[0], data: rows.map((r) => r.v) },
      { type: 'line', name: 'Cumulative share', yAxisIndex: 1, color: ctx.colours.reference, data: cum, tooltip: { valueFormatter: (v: unknown) => `${v}%` },
        markLine: { symbol: 'none', silent: true, lineStyle: { type: 'dashed', color: ctx.colours.reference }, data: [{ yAxis: 80 }], label: { show: false } } },
    ],
  } as ChartOption
}

// --------------------------------------------------------------------------------------- Bullet

export function bulletOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const c = ctx.colours
  const [li, vi, ti] = [index(t, s(n, 'label')!), index(t, s(n, 'value')!), index(t, s(n, 'target')!)]
  const bands = ((n.bands as string[]) ?? []).map((x) => index(t, x)).filter((i) => i >= 0)
  const names = t.rows.map((r) => label(ctx.doc, t.columns[li], r[li]))
  // Bands from poor to good, shaded from strong to faint, each the step from the band below it.
  const shades = [c.lineStrong, c.line, c.band, c.surface2]
  const bandSeries = bands.map((bi, k) => ({
    type: 'bar', stack: 'bands', silent: true, barWidth: '60%', name: title(t.columns[bi]),
    itemStyle: { color: shades[k % shades.length] },
    data: t.rows.map((r) => {
      const hi = num(r[bi]) ?? 0
      const lo = k ? num(r[bands[k - 1]]) ?? 0 : 0
      return Math.max(0, hi - lo)
    }),
  }))
  const nf = fmt(n)
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: grid(12, 28),
    xAxis: { type: 'value', axisLabel: { formatter: (v: number) => formatNumber(v, { ...nf, unit: undefined }) } },
    yAxis: { type: 'category', data: names, inverse: true },
    series: [
      ...bandSeries,
      { type: 'bar', name: title(t.columns[vi]), barWidth: '24%', barGap: '-70%', z: 3, color: c.fg, data: t.rows.map((r) => num(r[vi]) ?? null) },
      { type: 'scatter', name: title(t.columns[ti]), symbol: 'rect', symbolSize: [3, 26], z: 4, color: c.reference, data: t.rows.map((r, i) => [num(r[ti]) ?? null, i]) },
    ],
  } as ChartOption
}

// ------------------------------------------------------------------------------------ Burn-down

export function burnDownOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const xf = s(n, 'x')!
  const m = parseMeasure(n.remaining as Measure)
  const gs = inTime(groupBy(t, xf), (g) => g.keys[0])
  const xs = gs.map((g) => key(g.keys[0]))
  const remaining = gs.map((g) => apply(t, m, g.rows) ?? null)
  const ii = s(n, 'ideal') ? index(t, s(n, 'ideal')!) : -1
  let ideal: (number | null)[]
  if (ii >= 0) ideal = gs.map((g) => num(g.rows[0][ii]) ?? null)
  else {
    const first = remaining.find((v) => v !== null) ?? 0
    ideal = xs.map((_, k) => (xs.length > 1 ? Math.round((10 * first * (xs.length - 1 - k)) / (xs.length - 1)) / 10 : first))
  }
  const xc = column(t, xf)
  return {
    legend: { show: true, top: 0 },
    tooltip: { trigger: 'axis' },
    grid: grid(32),
    xAxis: { type: 'category', boundaryGap: false, data: xs.map((x) => label(ctx.doc, xc, x)), name: s(n, 'x_name') ?? title(xc, xf), nameLocation: 'middle', nameGap: 28 },
    yAxis: { type: 'value', min: 0, name: s(n, 'y_name') ?? measureLabel(t, m), nameLocation: 'middle', nameGap: 44 },
    series: [
      { type: 'line', name: 'Remaining', color: ctx.colours.categorical[0], data: remaining, showSymbol: true, areaStyle: { opacity: 0.12 } },
      { type: 'line', name: 'Ideal', color: ctx.colours.reference, lineStyle: { type: 'dashed' }, showSymbol: false, data: ideal },
    ],
  } as ChartOption
}

// ------------------------------------------------------------------------- chord and network

export function chordOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const [sf, tf] = [s(n, 'source')!, s(n, 'target')!]
  const m = parseMeasure(n.value as Measure)
  const links = groupBy(t, sf, tf).map((g) => ({ source: key(g.keys[0]), target: key(g.keys[1]), value: apply(t, m, g.rows) ?? 0 }))
  const names = [...new Set(links.flatMap((l) => [l.source, l.target]))]
  const size = new Map<string, number>()
  // all a group sends and receives; a flow within one group counts once
  for (const l of links) for (const k of new Set([l.source, l.target])) size.set(k, (size.get(k) ?? 0) + l.value)
  const most = Math.max(1, ...size.values())
  const heaviest = Math.max(1, ...links.map((l) => l.value))
  const cat = ctx.colours.categorical
  return {
    tooltip: { trigger: 'item', valueFormatter: (v: unknown) => formatNumber(num(v) ?? NaN, fmt(n)) },
    legend: { show: false },
    series: [{
      type: 'graph', layout: 'circular', circular: { rotateLabel: true }, roam: false,
      label: { show: true, position: 'right' },
      lineStyle: { curveness: 0.35, opacity: 0.55, color: 'source' },
      edgeSymbol: ['none', 'arrow'], edgeSymbolSize: 6,
      data: names.map((name, i) => ({ name, value: size.get(name), symbolSize: 10 + 30 * Math.sqrt((size.get(name) ?? 0) / most), itemStyle: { color: cat[i % cat.length] } })),
      links: links.map((l) => ({ ...l, lineStyle: { width: 1 + 11 * (l.value / heaviest) } })),
    }],
  } as ChartOption
}

/**
 * Where a network's nodes settle: linked nodes pull together, all push apart. Worked out here, not by the
 * chart library, so the drawn picture is the settled one: the chart then fits it to its frame whatever its
 * shape, and labels are hidden by where they end up. Starts from a circle, so the same data gives the same picture.
 */
function settle(ids: string[], links: { source: string; target: string }[]): [number, number][] {
  const n = ids.length
  const at = new Map(ids.map((id, i) => [id, i]))
  const pairs = links.map((l) => [at.get(l.source), at.get(l.target)]).filter((p): p is [number, number] => p[0] !== undefined && p[1] !== undefined && p[0] !== p[1])
  const degree = new Float64Array(n)
  for (const [a, b] of pairs) degree[a]++, degree[b]++
  const x = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * i) / n) * Math.sqrt(n))
  const y = Float64Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * i) / n) * Math.sqrt(n))
  const rounds = Math.max(60, Math.min(400, Math.round(8e6 / (n * n + 1))))
  for (let r = 0; r < rounds; r++) {
    const dx = new Float64Array(n), dy = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const [ex, ey] = [x[i] - x[j], y[i] - y[j]]
        const push = 1 / (ex * ex + ey * ey + 0.01)
        dx[i] += ex * push; dy[i] += ey * push
        dx[j] -= ex * push; dy[j] -= ey * push
      }
      // Held to the middle, harder up and down: charts are wider than they are high.
      dx[i] -= x[i] * 0.06; dy[i] -= y[i] * 0.12
    }
    for (const [a, b] of pairs) {
      const pull = 0.9 / Math.sqrt(Math.max(degree[a], degree[b]))
      const [ex, ey] = [(x[a] - x[b]) * pull, (y[a] - y[b]) * pull]
      dx[a] -= ex; dy[a] -= ey
      dx[b] += ex; dy[b] += ey
    }
    const most = 0.6 * (1 - r / rounds) + 0.01 // smaller and smaller steps, until it rests
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(dx[i], dy[i]) || 1
      const step = Math.min(d, most) / d
      x[i] += dx[i] * step; y[i] += dy[i] * step
    }
  }
  // In units as large as pixels: the chart library rounds a line to the half unit, which would tilt it in smaller ones.
  return ids.map((_, i) => [x[i] * 100, y[i] * 100])
}

export function networkOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const nodes = s(n, 'nodes') ? ctx.data(s(n, 'nodes')!) : undefined
  const [sf, tf] = [s(n, 'source')!, s(n, 'target')!]
  const [si, ti] = [index(t, sf), index(t, tf)]
  const vi = s(n, 'value') ? index(t, s(n, 'value')!) : -1
  const links = t.rows.map((r) => ({ source: key(r[si]), target: key(r[ti]), value: vi >= 0 ? num(r[vi]) : undefined }))
  const heaviest = Math.max(1, ...links.map((l) => l.value ?? 1))
  const kinds: string[] = []
  const kindColours: string[] = []
  const data: { id: string; [k: string]: unknown }[] = []
  const cat = ctx.colours.categorical
  if (nodes) {
    const idI = index(nodes, s(n, 'node_id') ?? 'id')
    const labI = s(n, 'node_label') ? index(nodes, s(n, 'node_label')!) : -1
    const kindI = s(n, 'node_kind') ? index(nodes, s(n, 'node_kind')!) : -1
    const sizeI = s(n, 'node_size') ? index(nodes, s(n, 'node_size')!) : -1
    const big = sizeI >= 0 ? Math.max(1, ...nodes.rows.map((r) => num(r[sizeI]) ?? 0)) : 1
    const terms = s(n, 'terms') ?? (kindI >= 0 ? nodes.columns[kindI].terms : undefined)
    for (const r of nodes.rows) {
      const kind = kindI >= 0 ? (termOf(ctx.doc, terms, r[kindI])?.label ?? key(r[kindI])) : ''
      // The key shows the colour the nodes are drawn in: the word list's, else the palette's.
      if (kindI >= 0 && !kinds.includes(kind)) kindColours.push(termColour(ctx, terms, r[kindI]) ?? cat[kinds.length % cat.length]), kinds.push(kind)
      data.push({
        id: key(r[idI]), name: labI >= 0 ? key(r[labI]) : key(r[idI]),
        value: sizeI >= 0 ? num(r[sizeI]) : undefined,
        symbolSize: sizeI >= 0 ? 8 + 28 * Math.sqrt((num(r[sizeI]) ?? 0) / big) : 14,
        ...(kindI >= 0 && { category: kinds.indexOf(kind) }),
      })
    }
  } else {
    for (const id of new Set(links.flatMap((l) => [l.source, l.target]))) data.push({ id, name: id, symbolSize: 14 })
  }
  const layout = s(n, 'layout') ?? 'force'
  if (layout === 'force') {
    const nodeIds = data.map((d) => d.id)
    settle(nodeIds, links).forEach(([x, y], i) => Object.assign(data[i], { x, y }))
  }
  return {
    legend: kinds.length > 1 ? { show: true, top: 0, data: kinds } : { show: false },
    tooltip: { trigger: 'item' },
    series: [{
      type: 'graph', layout: layout === 'force' ? 'none' : layout, roam: true, draggable: layout === 'force',
      // Under the key, with room at the right for the names, which stand to the right of their nodes.
      ...(layout === 'force' && { left: 24, right: '20%', bottom: 24, top: 24, preserveAspect: true }),
      ...(kinds.length > 1 && { top: 44 }),
      circular: { rotateLabel: true },
      categories: kinds.map((name, i) => ({ name, itemStyle: { color: kindColours[i] } })),
      label: { show: true, position: 'right', width: 165, overflow: 'truncate', minMargin: 4 },
      labelLayout: { hideOverlap: true },
      lineStyle: { color: ctx.colours.lineStrong, opacity: 0.7 },
      emphasis: { focus: 'adjacency' },
      data,
      links: links.map((l) => ({ source: l.source, target: l.target, value: l.value, lineStyle: { width: l.value !== undefined ? 1 + 5 * (l.value / heaviest) : 1 } })),
    }],
  } as ChartOption
}

// -------------------------------------------------------------------- RAG strip and risk matrix

/**
 * Items in the time order of their periods. ISO dates, months and years sort as text; "Week of 8 Nov 1915"
 * doesn't, so periods written in words keep the order the rows give them.
 */
function inTime<T>(items: T[], period: (x: T) => Scalar): T[] {
  const at = (x: T) => key(period(x))
  return items.every((x) => /^\d{4}\b/.test(at(x))) ? [...items].sort((a, c) => (at(a) < at(c) ? -1 : at(a) > at(c) ? 1 : 0)) : items
}

export function ragStripOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const [itf, pf, stf] = [s(n, 'item')!, s(n, 'period')!, s(n, 'status')!]
  const sti = index(t, stf)
  const terms = s(n, 'terms') ?? t.columns[sti]?.terms
  const items = groupBy(t, itf).map((g) => g.keys[0])
  const periods = inTime(groupBy(t, pf), (g) => g.keys[0]).map((g) => g.keys[0])
  const [ic, pc] = [column(t, itf), column(t, pf)]
  // A status with no word-list colour is read as a RAG status (red, amber, green…) and toned (design 19).
  const colourOf = (v: unknown) => termColour(ctx, terms, v) ?? (normalise(v).ok ? tone(ctx, ragTone(normalise(v).status)) : undefined) ?? ctx.colours.line
  const latest = groupBy(t, pf, itf).map((g) => ({ period: g.keys[0], item: g.keys[1], v: g.rows[g.rows.length - 1][sti] }))
  const data: object[] = latest.map(({ period, item, v }) => {
    const term = termOf(ctx.doc, terms, v)
    return {
      value: [periods.findIndex((p) => key(p) === key(period)), items.findIndex((x) => key(x) === key(item)), 1],
      name: term?.label ?? key(v),
      itemStyle: { color: colourOf(v), borderColor: ctx.colours.surface, borderWidth: 2 },
    }
  })
  const rule = n.rule as RagRule | undefined
  const labels = items.map((x) => label(ctx.doc, ic, x))
  // The key: every status drawn, in the word list's order (else as first met), so no cell is read by colour alone.
  const order = (v: unknown) => termOf(ctx.doc, terms, v)?.order ?? Number.MAX_SAFE_INTEGER
  const drawn = [...new Map(latest.map(({ v }) => [key(v), v])).values()].sort((a, c) => order(a) - order(c))
  const entries = drawn.map((v) => ({ name: termOf(ctx.doc, terms, v)?.label ?? key(v), colour: colourOf(v) }))
  if (rule) {
    // The Overall row: each period's composite across items, under the strip's rule.
    periods.forEach((p, pi) => {
      const r = compose(rule, latest.filter((c) => key(c.period) === key(p)).map((c) => ({ value: termOf(ctx.doc, terms, c.v)?.label ?? c.v })))
      data.push({ value: [pi, items.length, 1], name: `${ragLabel(r.status)}: ${r.reason.replace(/^[A-Za-z]+: /, '')}`, itemStyle: { color: tone(ctx, ragTone(r.status)) ?? ctx.colours.line, borderColor: ctx.colours.surface, borderWidth: 2 } })
    })
    labels.push('Overall')
  }
  const shown = s(n, 'legend') === 'none' ? [] : entries
  return {
    tooltip: { formatter: (p: { name?: string; value?: number[] }) => `${labels[p.value?.[1] ?? 0] ?? ''}, ${label(ctx.doc, pc, periods[p.value?.[0] ?? 0])}: ${p.name ?? ''}` },
    grid: grid(12, shown.length ? 56 : 28),
    xAxis: { type: 'category', data: periods.map((p) => label(ctx.doc, pc, p)), splitArea: { show: false } },
    yAxis: { type: 'category', data: labels, inverse: true },
    visualMap: quietVisualMap,
    series: [{ type: 'heatmap', data }, ...keySeries(shown)],
    ...(shown.length ? { legend: keyLegend(shown) } : {}),
  } as ChartOption
}

/** A colour key drawn by the chart's own legend: one empty series per entry, so choosing one does nothing. For charts
 *  whose marks are coloured one by one (a RAG strip's cells, bars coloured by a word list) rather than by series. */
export function keySeries(entries: { name: string; colour: string | undefined }[]) {
  return entries.map((x) => ({ type: 'scatter' as const, name: x.name, data: [], itemStyle: { color: x.colour } }))
}

export function keyLegend(entries: { name: string }[]) {
  return { show: true, bottom: 0, selectedMode: false, data: entries.map((x) => x.name) }
}

/**
 * ECharts 6.1 draws a heatmap series only with a visualMap aimed at it. These heatmaps colour each cell themselves
 * (itemStyle), so the map is hidden and maps nothing.
 */
export const quietVisualMap = { show: false, type: 'continuous', seriesIndex: 0, dimension: 2, min: 0, max: 1, inRange: {}, outOfRange: {} }

/** A whole-number year column on a value axis: label it 1960, not 1,960 (ECharts groups thousands by default). */
export function yearLabels(col: { name: string; type: string } | undefined) {
  return col && col.type === 'integer' && /year/i.test(col.name) ? { axisLabel: { formatter: (v: number) => String(v) } } : {}
}

export function riskMatrixOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const [lf, imf] = [s(n, 'likelihood')!, s(n, 'impact')!]
  const m = n.value ? parseMeasure(n.value as Measure) : parseMeasure({ count: '*' })
  const [li, ii] = [index(t, lf), index(t, imf)]
  // At most MAX_RISK_LEVELS levels (or the label count): a value outside the scale is not placed, so
  // out-of-scale data (made-up dummy values) cannot draw a grid of a million cells.
  const top = (i: number, given: unknown) => {
    const n = Array.isArray(given) ? given.length : 0
    return Math.min(Math.max(n, 5, ...t.rows.map((r) => num(r[i]) ?? 0)), Math.max(n, MAX_RISK_LEVELS))
  }
  const ll = (n.likelihood_labels as string[]) ?? []
  const il = (n.impact_labels as string[]) ?? []
  const [nl, ni] = [top(li, ll), top(ii, il)]
  const bands = (n.bands as string[][]) ?? []
  const bandTerms = s(n, 'band_terms')
  const keyed = bandKey(ctx, bandTerms)
  const data: object[] = []
  for (let l = 1; l <= nl; l++)
    for (let i = 1; i <= ni; i++) {
      const at = t.rows.flatMap((r, k) => (num(r[li]) === l && num(r[ii]) === i ? [k] : []))
      const rows = at.map((k) => t.rows[k])
      const v = rows.length ? apply(t, m, rows) ?? 0 : 0
      const band = bands[l - 1]?.[i - 1]
      const colour = (bandTerms && termColour(ctx, bandTerms, band)) ?? tone(ctx, band) ?? (l * i >= 15 ? tone(ctx, 'red') : l * i >= 6 ? tone(ctx, 'yellow') : tone(ctx, 'green'))
      // A click selects the rows behind the cell (rk.rows), so a link may match on likelihood and impact together, or
      // on any field of those rows (the risks in the cell).
      const on = rows.length > 0 && !!ctx.selected && rows.every((r) => ctx.selected!.has(r))
      data.push({
        name: `${title(column(t, lf), lf)} ${ll[l - 1] ?? l}, ${title(column(t, imf), imf)} ${il[i - 1] ?? i}`,
        value: [i - 1, l - 1, v],
        itemStyle: { color: colour, opacity: v ? 1 : 0.45, borderColor: on ? ctx.colours.fg : ctx.colours.surface, borderWidth: on ? 3 : 2 },
        rk: { rows: at },
      })
    }
  return {
    tooltip: { formatter: (p: { value?: number[] }) => `${title(column(t, lf), lf)} ${(p.value?.[1] ?? 0) + 1}, ${title(column(t, imf), imf)} ${(p.value?.[0] ?? 0) + 1}: ${p.value?.[2] ?? 0}` },
    grid: grid(12, keyed.length ? 64 : 40),
    xAxis: { type: 'category', name: title(column(t, imf), imf), nameLocation: 'middle', nameGap: 28, data: Array.from({ length: ni }, (_, k) => il[k] ?? String(k + 1)), splitArea: { show: false } },
    yAxis: { type: 'category', name: title(column(t, lf), lf), nameLocation: 'middle', nameGap: 36, data: Array.from({ length: nl }, (_, k) => ll[k] ?? String(k + 1)) },
    visualMap: quietVisualMap,
    series: [{ type: 'heatmap', data, label: { show: true, color: ctx.colours.fg, fontWeight: 600, formatter: (p: { value: number[] }) => (p.value[2] ? formatNumber(p.value[2], fmt(n)) : '') } }, ...keyed],
    ...(keyed.length ? { legend: { bottom: 0, selectedMode: false, data: keyed.map((k) => k.name) } } : {}),
  } as ChartOption
}

/** The key of a risk matrix: one entry per rating in the band word list, in its order, in the rating's colour. The
 *  entries are empty series so the chart's own legend draws them; choosing one does nothing. */
function bandKey(ctx: Ctx, list: string | undefined) {
  if (!list) return []
  const terms = [...(ctx.doc.terms?.[list] ?? [])].sort((a, c) => (a.order ?? 0) - (c.order ?? 0))
  return terms.map((x) => ({ type: 'scatter' as const, name: x.label ?? key(x.code), data: [], itemStyle: { color: termColour(ctx, list, x.code) } }))
}

// ------------------------------------------------------------------------------------- tree

type TreeItem = { name: string; value?: string; children: TreeItem[] }

export function treeChartOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const [idI, pI] = [index(t, s(n, 'node_id')!), index(t, s(n, 'parent')!)]
  const labI = s(n, 'label') ? index(t, s(n, 'label')!) : idI
  const byId = new Map<string, TreeItem>()
  for (const r of t.rows) byId.set(key(r[idI]), { name: key(r[labI]), value: key(r[idI]), children: [] })
  const roots: TreeItem[] = []
  for (const r of t.rows) {
    const me = byId.get(key(r[idI]))!
    const parent = r[pI] === null || key(r[pI]) === '' ? undefined : byId.get(key(r[pI]))
    if (parent && parent !== me) parent.children.push(me)
    else roots.push(me)
  }
  const root = roots.length === 1 ? roots[0] : { name: ctx.doc.title, children: roots }
  // Trees grow top to bottom (Noodle rule 13) unless the node asks for left_right or radial.
  const orient = s(n, 'orient') ?? 'top_bottom'
  const radial = orient === 'radial'
  // Leaves hang their names downwards: room for the longest, and a chart tall enough to keep its levels apart.
  const leafRoom = Math.min(240, 24 + 6 * [...byId.values()].filter((x) => !x.children.length).reduce((a, x) => Math.max(a, x.name.length), 8))
  const levels = (x: TreeItem): number => 1 + Math.max(0, ...x.children.map(levels))
  const option = {
    tooltip: { trigger: 'item' },
    series: [{
      type: 'tree', data: [root], layout: radial ? 'radial' : 'orthogonal', orient: orient === 'top_bottom' ? 'TB' : 'LR',
      top: orient === 'top_bottom' ? 32 : 16, bottom: orient === 'top_bottom' ? leafRoom : 16, left: radial ? 16 : orient === 'top_bottom' ? 16 : '12%', right: radial ? 16 : orient === 'top_bottom' ? 16 : '22%',
      symbolSize: 8, initialTreeDepth: -1, expandAndCollapse: true,
      itemStyle: { color: ctx.colours.categorical[0], borderColor: ctx.colours.categorical[0] },
      lineStyle: { color: ctx.colours.lineStrong },
      label: { position: orient === 'top_bottom' ? 'top' : 'left', verticalAlign: 'middle', align: orient === 'top_bottom' ? 'center' : 'right' },
      leaves: { label: orient === 'top_bottom' ? { position: 'bottom', rotate: -90, verticalAlign: 'middle', align: 'left' } : { position: 'right', align: 'left' } },
    }],
  } as ChartOption
  return orient === 'top_bottom' ? needsHeight(option, 32 + 56 * (levels(root) - 1) + leafRoom) : option
}

// -------------------------------------------------------------------------- small multiples

/** The least height of one small chart's plot, and about how wide a report draws them side by side, in px. */
const PANEL_HEIGHT = 128
const PANELS_WIDTH = 640

export function smallMultiplesOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const c = ctx.colours
  const [xf, ff] = [s(n, 'x')!, s(n, 'facet')!]
  const ms_ = parseMeasures(n.y as Measure | Measure[])
  const sf = s(n, 'series')
  const facets = ordered(ctx, t, ff, s(n, 'terms'))
  const cols = Math.max(1, f(n, 'columns') ?? Math.min(3, facets.length))
  const rowsN = Math.ceil(facets.length / cols)
  const kind = s(n, 'kind') ?? 'line'
  const xc = column(t, xf)
  const xType = s(n, 'x_type') ?? (xc?.type === 'date' || xc?.type === 'datetime' ? 'time' : xc && ['integer', 'number'].includes(xc.type) ? 'value' : 'category')
  const allX = xType === 'category' ? groupBy(t, xf).map((g) => g.keys[0]) : []
  const shared = n.shared_y !== false
  let lo = Infinity
  let hi = -Infinity
  type S = { name: string; data: unknown[]; facet: number; colour: string }
  const series: S[] = []
  const names: string[] = []
  facets.forEach((fg, fi) => {
    const sub: Table = { ...t, rows: fg.rows }
    const groups = sf ? groupBy(sub, sf) : [{ keys: [null], rows: fg.rows }]
    for (const [gi, g] of groups.entries())
      for (const [mi, m] of ms_.entries()) {
        const byX = groupBy({ ...t, rows: g.rows }, xf)
        const pts = xType === 'category'
          ? allX.map((x) => { const hit = byX.find((h) => key(h.keys[0]) === key(x)); return hit ? apply(t, m, hit.rows) ?? null : null })
          : byX.map((h) => [xType === 'time' ? key(h.keys[0]) : num(h.keys[0]), apply(t, m, h.rows) ?? null])
        for (const p of pts) {
          const v = Array.isArray(p) ? (p[1] as number | null) : p
          if (typeof v === 'number') (lo = Math.min(lo, v)), (hi = Math.max(hi, v))
        }
        const name = sf ? label(ctx.doc, column(t, sf), g.keys[0]) : ms_.length > 1 ? measureLabel(t, m) : measureLabel(t, m)
        if (!names.includes(name)) names.push(name)
        const k = names.indexOf(name)
        series.push({ name, data: pts, facet: fi, colour: (sf && termColour(ctx, column(t, sf)?.terms, g.keys[0])) ?? c.categorical[(sf ? k : mi + gi) % c.categorical.length] })
      }
  })
  // Each small chart has its own title above its plot, and the key a line above them all. Placed in px at the height
  // the chart is drawn at, then given as shares of it, so a taller chart keeps the same order.
  const titles = facets.map((g) => label(ctx.doc, column(t, ff), g.keys[0]))
  const chars = Math.floor(PANELS_WIDTH / cols / 6.5)
  const titleH = titles.some((x) => x.length > chars) ? 42 : 28
  const keyH = names.length > 1 ? 32 : 4
  const tall = Math.max(f(n, 'height') ?? 320, keyH + rowsN * (titleH + PANEL_HEIGHT))
  const panel = (tall - keyH) / rowsN
  const at = (px: number) => `${(100 * px) / tall}%`
  const w = 100 / cols
  const topOf = (i: number) => keyH + Math.floor(i / cols) * panel
  const grids = facets.map((_, i) => ({ left: `${(i % cols) * w + 1}%`, width: `${w - 3}%`, top: at(topOf(i) + titleH), height: at(panel - titleH - 12), containLabel: true }))
  return needsHeight({
    legend: names.length > 1 ? { show: true, top: 0, data: names } : { show: false },
    tooltip: { trigger: 'axis' },
    title: titles.map((text, i) => ({ text, left: grids[i].left, top: at(topOf(i)), padding: [4, 0], textStyle: { fontWeight: 600, fontSize: chartFontSize('xs'), lineHeight: 15, width: Math.floor(PANELS_WIDTH / cols) - 16, overflow: 'break' as const } })),
    grid: grids,
    xAxis: facets.map((_, i) => ({ gridIndex: i, type: xType === 'log' ? 'log' : xType, ...(xType === 'category' && { data: allX.map((x) => label(ctx.doc, xc, x)) }), boundaryGap: kind === 'bar' || kind === 'column', scale: xType === 'value', ...(xType === 'value' && yearLabels(xc)) })),
    yAxis: facets.map((_, i) => ({
      gridIndex: i, type: s(n, 'y_type') === 'log' ? 'log' : 'value',
      ...(shared && Number.isFinite(lo) && { min: f(n, 'y_min') ?? Math.min(0, lo), max: f(n, 'y_max') ?? hi }),
      axisLabel: { formatter: (v: number) => formatNumber(v, { ...fmt(n), unit: undefined, compact: true }) },
    })),
    series: series.map((se) => ({
      type: kind === 'bar' || kind === 'column' ? 'bar' : 'line', name: se.name, xAxisIndex: se.facet, yAxisIndex: se.facet, data: se.data, color: se.colour,
      showSymbol: false, ...(kind === 'area' && { areaStyle: { opacity: 0.18 } }),
    })),
  } as ChartOption, tall)
}

// ------------------------------------------------------------------------------- box plot

function quantile(sorted: number[], q: number) {
  if (!sorted.length) return NaN
  const p = (sorted.length - 1) * q
  const lo = Math.floor(p)
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (p - lo)
}

/** Quartiles, whiskers (1.5 IQR) and outliers of each group, as the prototype's box plots drew them. */
export function boxStats(xs: number[]) {
  const v = [...xs].sort((a, c) => a - c)
  const [q1, q2, q3] = [quantile(v, 0.25), quantile(v, 0.5), quantile(v, 0.75)]
  const iqr = q3 - q1
  const inside = v.filter((x) => x >= q1 - 1.5 * iqr && x <= q3 + 1.5 * iqr)
  return { box: [inside[0] ?? q1, q1, q2, q3, inside[inside.length - 1] ?? q3], outliers: v.filter((x) => x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr) }
}

function density(xs: number[], at: number[]) {
  const n = xs.length
  if (!n) return at.map(() => 0)
  const mean = xs.reduce((a, x) => a + x, 0) / n
  const sd = Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / Math.max(1, n - 1)) || 1
  const h = 1.06 * sd * n ** -0.2 // Silverman's rule
  return at.map((y) => xs.reduce((a, x) => a + Math.exp(-0.5 * ((y - x) / h) ** 2), 0) / (n * h * Math.sqrt(2 * Math.PI)))
}

export function boxPlotOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const c = ctx.colours
  const vi = index(t, s(n, 'value')!)
  const gf = s(n, 'group')
  const groups = gf ? ordered(ctx, t, gf, s(n, 'terms')) : [{ keys: [null], rows: t.rows }]
  const gc = gf ? column(t, gf) : undefined
  const names = groups.map((g) => (gf ? label(ctx.doc, gc, g.keys[0]) : title(t.columns[vi])))
  const values = groups.map((g) => g.rows.map((r) => num(r[vi])).filter((x): x is number => x !== undefined))
  const horizontal = b(n, 'horizontal')
  const variant = s(n, 'variant') ?? 'box'
  const boxed = variant === 'box' || variant === 'violin'
  const li = s(n, 'label') ? index(t, s(n, 'label')!) : -1
  const colour = (gi: number) => (gf && termColour(ctx, s(n, 'terms') ?? gc?.terms, groups[gi].keys[0])) ?? c.categorical[gi % c.categorical.length]
  const pt = (gi: number, v: number, jitter = 0) => (horizontal ? [v, gi + jitter] : [gi + jitter, v])
  const series: object[] = []
  if (boxed) {
    const stats = values.map(boxStats)
    if (variant === 'violin') {
      const all = values.flat()
      let [lo, hi] = [all[0] ?? 0, all[0] ?? 1]
      for (const x of all) (lo = Math.min(lo, x)), (hi = Math.max(hi, x))
      const at = Array.from({ length: 48 }, (_, k) => lo + ((hi - lo) * k) / 47)
      const ds = values.map((xs) => density(xs, at))
      const peak = Math.max(1e-12, ...ds.flat())
      series.push({
        type: 'custom', name: 'Spread', silent: true, encode: horizontal ? { y: 0 } : { x: 0 },
        renderItem: (_p: unknown, api: { coord: (v: number[]) => number[]; size: (v: number[]) => number[]; value: (i: number) => number }) => {
          const gi = api.value(0)
          const band = horizontal ? api.size([0, 1])[1] : api.size([1, 0])[0]
          const side = (sign: number) => at.map((y, k) => {
            const [x0, y0] = api.coord(pt(gi, y))
            const d = (sign * 0.42 * band * ds[gi][k]) / peak
            return horizontal ? [x0, y0 + d] : [x0 + d, y0]
          })
          return { type: 'polygon', shape: { points: [...side(1), ...side(-1).reverse()] }, style: { fill: colour(gi), opacity: 0.3 } }
        },
        data: groups.map((_, gi) => [gi]),
      })
    }
    series.push({ type: 'boxplot', name: 'Quartiles', data: stats.map((st, gi) => ({ value: st.box, itemStyle: { color: c.surface, borderColor: colour(gi) } })), boxWidth: variant === 'violin' ? [4, 14] : [8, 40] })
    series.push({ type: 'scatter', name: 'Outliers', color: c.fgMuted, symbolSize: 5, data: stats.flatMap((st, gi) => st.outliers.map((v) => pt(gi, v))) })
  }
  if (!boxed || b(n, 'points')) {
    const barcode = variant === 'barcode'
    series.push({
      type: 'scatter', name: title(t.columns[vi]),
      symbol: barcode ? 'rect' : 'circle', symbolSize: barcode ? (horizontal ? [1.5, 22] : [22, 1.5]) : 6,
      itemStyle: { opacity: barcode ? 0.5 : 0.6 },
      data: groups.flatMap((g, gi) =>
        g.rows.filter((r) => num(r[vi]) !== undefined).map((r, k) => ({
          // a fixed spread (no random numbers), so the same data always draws the same picture; none over a box
          value: pt(gi, num(r[vi])!, barcode || boxed ? 0 : (((k * 0.618034) % 1) - 0.5) * 0.5),
          name: li >= 0 ? key(r[li]) : undefined,
          itemStyle: { color: colour(gi) },
        })),
      ),
    })
  }
  const nameCat = s(n, 'x_name') ?? (gf ? title(gc, gf) : undefined)
  // A boxplot series needs a category axis; spread points need a number axis with the groups at 0, 1, 2 ...
  const catAxis = boxed
    ? { type: 'category' as const, data: names, name: nameCat, nameLocation: 'middle' as const, nameGap: 28 }
    : { type: 'value' as const, min: -0.5, max: names.length - 0.5, interval: 1, splitLine: { show: false }, axisLabel: { formatter: (v: number) => names[Math.round(v)] ?? '' }, name: nameCat, nameLocation: 'middle' as const, nameGap: 28 }
  const valAxis = { type: s(n, 'y_type') === 'log' ? ('log' as const) : ('value' as const), scale: true, name: s(n, 'y_name') ?? title(t.columns[vi]), nameLocation: 'middle' as const, nameGap: 44, axisLabel: { formatter: (v: number) => formatNumber(v, { ...fmt(n), unit: undefined }) } }
  return {
    tooltip: { trigger: 'item' },
    grid: grid(12, 36),
    xAxis: horizontal ? valAxis : catAxis,
    yAxis: horizontal ? { ...catAxis, inverse: true } : valAxis,
    series,
  } as ChartOption
}

// -------------------------------------------------------------------------------------- bump

export function bumpOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const [xf, itf, rf] = [s(n, 'x')!, s(n, 'item')!, s(n, 'rank')!]
  const ri = index(t, rf)
  const xs = inTime(groupBy(t, xf), (g) => g.keys[0]).map((g) => g.keys[0])
  const xc = column(t, xf)
  const xi = index(t, xf)
  const items = groupBy(t, itf)
  const maxRank = Math.max(1, ...t.rows.map((r) => num(r[ri]) ?? 0))
  const cat = ctx.colours.categorical
  return {
    tooltip: { trigger: 'item' },
    legend: { show: false },
    grid: { containLabel: true, left: 8, right: 120, top: 12, bottom: 28 },
    xAxis: { type: 'category', boundaryGap: false, data: xs.map((x) => label(ctx.doc, xc, x)) },
    yAxis: { type: 'value', inverse: true, min: 1, max: maxRank, interval: 1, name: title(column(t, rf), rf), nameLocation: 'middle', nameGap: 28 },
    series: items.map((g, i) => ({
      type: 'line', name: label(ctx.doc, column(t, itf), g.keys[0]), color: cat[i % cat.length], symbolSize: 8,
      data: xs.map((x) => { const r = g.rows.find((row) => key(row[xi]) === key(x)); return r ? num(r[ri]) ?? null : null }),
      endLabel: { show: true, formatter: '{a}' }, labelLayout: { moveOverlap: 'shiftY' }, emphasis: { focus: 'series' },
    })),
  } as ChartOption
}

// ----------------------------------------------------------------------------- control chart

/** Mean and limits: sigma from the standard deviation, or from the mean moving range over 1.128 (an XmR chart). */
export function controlLimits(ys: number[], sigma = 3, limits = 'sd') {
  const mean = ys.reduce((a, y) => a + y, 0) / Math.max(1, ys.length)
  let sd: number
  if (limits === 'moving_range') {
    const mr = ys.slice(1).map((y, k) => Math.abs(y - ys[k]))
    sd = mr.reduce((a, x) => a + x, 0) / Math.max(1, mr.length) / 1.128
  } else sd = Math.sqrt(ys.reduce((a, y) => a + (y - mean) ** 2, 0) / Math.max(1, ys.length - 1))
  return { mean, upper: mean + sigma * sd, lower: mean - sigma * sd }
}

export function controlChartOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const c = ctx.colours
  const [xi, yi] = [index(t, s(n, 'x')!), index(t, s(n, 'y')!)]
  const rows = inTime(t.rows.filter((r) => num(r[yi]) !== undefined), (r) => r[xi])
  const ys = rows.map((r) => num(r[yi])!)
  const { mean, upper, lower } = controlLimits(ys, f(n, 'sigma') ?? 3, s(n, 'limits') ?? 'sd')
  const r1 = (v: number) => Math.round(v * 10) / 10
  const line = (v: number, name: string, colour: string) => ({ yAxis: r1(v), name, lineStyle: { color: colour, type: 'dashed' }, label: { formatter: `${name} ${formatNumber(r1(v), fmt(n))}`, position: 'insideEndTop', color: colour } })
  return {
    tooltip: { trigger: 'axis' },
    grid: { containLabel: true, left: 8, right: 24, top: 16, bottom: 28 },
    xAxis: { type: 'category', data: rows.map((r) => label(ctx.doc, t.columns[xi], r[xi])), name: s(n, 'x_name') ?? title(t.columns[xi]), nameLocation: 'middle', nameGap: 28 },
    yAxis: { type: 'value', scale: true, name: s(n, 'y_name') ?? title(t.columns[yi]), nameLocation: 'middle', nameGap: 44 },
    series: [{
      type: 'line', name: title(t.columns[yi]), color: c.categorical[0], showSymbol: true, symbolSize: 6,
      data: ys.map((y) => ({ value: y, itemStyle: { color: y > upper || y < lower ? c.tone.red : c.categorical[0] }, symbolSize: y > upper || y < lower ? 9 : 6 })),
      markLine: { symbol: 'none', silent: true, data: [line(mean, 'Mean', c.reference), line(upper, 'Upper limit', c.tone.red), line(lower, 'Lower limit', c.tone.red)] },
    }],
  } as ChartOption
}

// ---------------------------------------------------------------------- Gantt and milestones

export function ganttOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const c = ctx.colours
  const [ii, si, ei] = [index(t, s(n, 'item')!), index(t, s(n, 'start')!), index(t, s(n, 'end')!)]
  const gf = s(n, 'group')
  const gi = gf ? index(t, gf) : -1
  const sti = s(n, 'status') ? index(t, s(n, 'status')!) : -1
  const pi = s(n, 'progress') ? index(t, s(n, 'progress')!) : -1
  const terms = s(n, 'terms') ?? (sti >= 0 ? t.columns[sti].terms : gi >= 0 ? t.columns[gi].terms : undefined)
  const rows = t.rows.filter((r) => ms(r[si]) !== undefined && ms(r[ei]) !== undefined)
  if (gi >= 0) {
    const order = groupBy({ ...t, rows }, gf!).map((g) => key(g.keys[0]))
    rows.sort((a, z) => order.indexOf(key(a[gi])) - order.indexOf(key(z[gi])))
  }
  const groups = gi >= 0 ? groupBy({ ...t, rows }, gf!).map((g) => key(g.keys[0])) : []
  const names = rows.map((r) => (gi >= 0 ? `${label(ctx.doc, t.columns[gi], r[gi])}: ` : '') + label(ctx.doc, t.columns[ii], r[ii]))
  const colourOf = (r: unknown[]) =>
    (sti >= 0 && termColour(ctx, terms, r[sti])) || (gi >= 0 && (termColour(ctx, terms, r[gi]) ?? c.categorical[groups.indexOf(key(r[gi])) % c.categorical.length])) || c.categorical[0]
  const today = n.today === true ? Date.now() : n.today ? ms(n.today) : undefined
  const rowsColour = rows.map(colourOf)
  const rowsStart = Math.min(...rows.map((r) => ms(r[si])!))
  const rowsEnd = Math.max(...rows.map((r) => ms(r[ei])!))
  return {
    tooltip: { formatter: (p: { name?: string; value?: unknown[] }) => `${p.name}<br>${new Date(p.value?.[1] as number).toISOString().slice(0, 10)} to ${new Date(p.value?.[2] as number).toISOString().slice(0, 10)}` },
    grid: { containLabel: true, left: 8, right: 24, top: 16, bottom: 28 },
    xAxis: { type: 'time', position: 'top', splitLine: { show: true, lineStyle: { color: c.line } } },
    yAxis: { type: 'category', data: names, inverse: true, axisTick: { show: false } },
    series: [{
      type: 'custom',
      encode: { x: [1, 2], y: 0 },
      renderItem: (_p: unknown, api: { value: (i: number) => number; coord: (v: number[]) => number[]; size: (v: number[]) => number[]; style: (o: object) => object }) => {
        const y = api.value(0)
        const [x0, yc] = api.coord([api.value(1), y])
        const [x1] = api.coord([api.value(2), y])
        const h = api.size([0, 1])[1] * 0.6
        const done = api.value(3)
        const colour = rowsColour[y]
        const w = Math.max(2, x1 - x0)
        const children: object[] = [{ type: 'rect', shape: { x: x0, y: yc - h / 2, width: w, height: h, r: 2 }, style: { fill: colour, opacity: Number.isFinite(done) ? 0.35 : 1 } }]
        if (Number.isFinite(done)) children.push({ type: 'rect', shape: { x: x0, y: yc - h / 2, width: (w * Math.max(0, Math.min(100, done))) / 100, height: h, r: 2 }, style: { fill: colour } })
        return { type: 'group', children }
      },
      data: rows.map((r, k) => ({ name: names[k], value: [k, ms(r[si]), ms(r[ei]), pi >= 0 ? num(r[pi]) ?? NaN : NaN] })),
      ...(today !== undefined && {
        markLine: { symbol: 'none', silent: true, data: [{ xAxis: today, lineStyle: { color: c.reference, type: 'dashed' }, label: { formatter: s(n, 'today_label') ?? 'Today', color: c.reference, align: endAlign(today, rowsStart, rowsEnd) } }] },
      }),
    }],
  } as ChartOption
}

/** Words centred on their date, but kept inside the chart at either end of the line. */
export function endAlign(at: number, first: number, last: number): 'left' | 'center' | 'right' {
  const share = last > first ? (at - first) / (last - first) : 0.5
  return share < 0.04 ? 'left' : share > 0.96 ? 'right' : 'center'
}

export function milestonesOption(ctx: Ctx, n: Node, t: Table): ChartOption {
  const c = ctx.colours
  const [di, li] = [index(t, s(n, 'date')!), index(t, s(n, 'label')!)]
  const gi = s(n, 'group') ? index(t, s(n, 'group')!) : -1
  const sti = s(n, 'status') ? index(t, s(n, 'status')!) : -1
  const bi = s(n, 'baseline') ? index(t, s(n, 'baseline')!) : -1
  const terms = s(n, 'terms') ?? (sti >= 0 ? t.columns[sti].terms : undefined)
  const rows = t.rows.filter((r) => ms(r[di]) !== undefined).sort((a, z) => ms(a[di])! - ms(z[di])!)
  const nameOf = (r: unknown[]) => (gi >= 0 ? `${label(ctx.doc, t.columns[gi], r[gi])}: ` : '') + label(ctx.doc, t.columns[li], r[li])
  const colourOf = (r: unknown[]) => (sti >= 0 && termColour(ctx, terms, r[sti])) || c.categorical[0]
  const variant = s(n, 'variant') ?? (bi >= 0 ? 'chart' : 'strip')
  if (variant === 'chart') {
    // One row per milestone: a line from its planned date to its date, red when late.
    const names = rows.map(nameOf)
    const late = (r: unknown[]) => bi >= 0 && ms(r[bi]) !== undefined && ms(r[di])! > ms(r[bi])!
    return {
      legend: { show: bi >= 0, top: 0, data: [s(n, 'baseline_name') ?? 'Planned', s(n, 'date_name') ?? title(t.columns[di])] },
      tooltip: { trigger: 'item' },
      grid: { containLabel: true, left: 8, right: 24, top: 32, bottom: 28 },
      xAxis: { type: 'time' },
      yAxis: { type: 'category', data: names, inverse: true, axisTick: { show: false } },
      series: [
        ...(bi >= 0 ? [{
          type: 'custom', name: 'Slip', silent: true, encode: { x: [1, 2], y: 0 },
          renderItem: (_p: unknown, api: { value: (i: number) => number; coord: (v: number[]) => number[] }) => {
            const [x0, y] = api.coord([api.value(1), api.value(0)])
            const [x1] = api.coord([api.value(2), api.value(0)])
            return { type: 'line', shape: { x1: x0, y1: y, x2: x1, y2: y }, style: { stroke: api.value(3) ? c.tone.red : c.lineStrong, lineWidth: 2 } }
          },
          data: rows.map((r, k) => [k, ms(r[bi]) ?? ms(r[di]), ms(r[di]), late(r) ? 1 : 0]),
        }, {
          type: 'scatter', name: s(n, 'baseline_name') ?? 'Planned', symbol: 'diamond', symbolSize: 9, itemStyle: { color: c.surface, borderColor: c.fgMuted, borderWidth: 1.5 },
          data: rows.map((r, k) => [key(r[bi]), k]),
        }] : []),
        { type: 'scatter', name: s(n, 'date_name') ?? title(t.columns[di]), symbol: 'diamond', symbolSize: 12, data: rows.map((r, k) => ({ value: [key(r[di]), k], itemStyle: { color: late(r) ? c.tone.red : colourOf(r) } })) },
      ],
    } as ChartOption
  }
  const [first, last] = [ms(rows[0]?.[di]) ?? 0, ms(rows[rows.length - 1]?.[di]) ?? 0]
  // A strip or timeline: every milestone on one line, labelled, alternating above and below.
  return {
    tooltip: { trigger: 'item', formatter: (p: { name?: string; value?: unknown[] }) => `${p.name}<br>${key(p.value?.[0]).slice(0, 10)}` },
    grid: { containLabel: true, left: 24, right: 24, top: 24, bottom: 28 },
    xAxis: { type: 'time' },
    yAxis: { type: 'value', show: false, min: -2, max: 2 },
    series: [{
      type: 'scatter', symbol: 'diamond', symbolSize: 12,
      data: rows.map((r, k) => ({
        // The mark's own name only: its group goes in the tip, or a year of milestones overprints itself.
        name: nameOf(r), value: [key(r[di]), 0], itemStyle: { color: colourOf(r) },
        label: { show: true, formatter: label(ctx.doc, t.columns[li], r[li]), position: k % 2 ? 'bottom' : 'top', distance: 10 + 14 * (Math.floor(k / 2) % 3), align: endAlign(ms(r[di])!, first, last) },
      })),
      markLine: { symbol: 'none', silent: true, label: { show: false }, lineStyle: { color: c.lineStrong, type: 'solid' }, data: [{ yAxis: 0 }] },
      labelLayout: { hideOverlap: true },
    }],
  } as ChartOption
}

/** The chart types this file draws. */
export const MORE_TYPES: Record<string, (ctx: Ctx, n: Node, t: Table) => ChartOption> = {
  pareto_chart: paretoOption,
  bullet_chart: bulletOption,
  burn_down: burnDownOption,
  chord: chordOption,
  network: networkOption,
  rag_strip: ragStripOption,
  risk_matrix: riskMatrixOption,
  tree: treeChartOption,
  small_multiples: smallMultiplesOption,
  box_plot: boxPlotOption,
  bump_chart: bumpOption,
  control_chart: controlChartOption,
  gantt: ganttOption,
  milestones: milestonesOption,
}
