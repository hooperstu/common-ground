import type { EChartsOption } from 'echarts'

/**
 * Room for a chart's key. ECharts wraps a long legend onto more lines but leaves the plot where it was,
 * so the lines are drawn over the marks and the axis (FB-367). These count the lines a legend takes at a
 * width, and move the plot clear of them; Chart grows by the same amount, so the plot keeps its size.
 */

/** From one line of a legend to the next, in px: the text's line and the theme's itemGap (14). */
const LINE = 26
const ICON = 10 + 5 // the theme's itemWidth, and ECharts' space before the text
const GAP = 14
const PADDING = 5

type Loose = Record<string, unknown>
const list = (x: unknown): Loose[] => (Array.isArray(x) ? x : x ? [x] : []) as Loose[]

/** The one legend this works on: shown, across, at the top (the default) or the bottom. */
function across(option: EChartsOption): Loose | undefined {
  const all = list(option.legend)
  const l = all.length === 1 ? all[0] : undefined
  return l && l.show !== false && l.orient !== 'vertical' && l.type !== 'scroll' ? l : undefined
}

function names(option: EChartsOption, legend: Loose): string[] {
  const data = Array.isArray(legend.data) ? legend.data : list(option.series).flatMap((s) => (s.type === 'pie' || s.type === 'funnel' ? list(s.data).map((d) => d.name) : [s.name]))
  const format = typeof legend.formatter === 'function' ? (legend.formatter as (name: string) => string) : (n: string) => n
  const out = data.map((d) => (typeof d === 'object' && d !== null ? (d as Loose).name : d)).filter((n): n is string => typeof n === 'string' && n !== '')
  return [...new Set(out)].map(format)
}

/** How many lines the legend takes in a chart this wide. 1 when there is none, or it is down the side. */
export function legendLines(option: EChartsOption, width: number, measure: (text: string) => number): number {
  const legend = across(option)
  if (!legend || width <= 0) return 1
  const room = width - 2 * PADDING
  let lines = 1
  let x = 0
  for (const n of names(option, legend)) {
    const w = ICON + measure(n)
    if (x > 0 && x + w > room) {
      lines += 1
      x = 0
    }
    x += w + GAP
  }
  return lines
}

/** The px that lines after the first need. */
export const legendExtra = (lines: number): number => (lines - 1) * LINE

/**
 * The option with its plot moved clear of a legend that takes `extra` px more than one line. `height` is the chart's
 * before it grew: boxes placed in per cent (small multiples) are put where they were, and then moved.
 */
export function clearOfLegend(option: EChartsOption, extra: number, height?: number): EChartsOption {
  const legend = across(option)
  if (!legend || extra <= 0) return option
  const side = legend.bottom !== undefined && legend.top === undefined ? 'bottom' : 'top'
  const px = (v: unknown): unknown => (typeof v === 'string' && v.endsWith('%') && height !== undefined ? (parseFloat(v) / 100) * height : v)
  const move = (box: Loose): Loose => {
    const at = px(box[side])
    if (typeof at !== 'number') return box
    const bounds = box.outerBounds as Loose | undefined
    return {
      ...box, [side]: at + extra,
      ...(box.height !== undefined && { height: px(box.height) }),
      ...(side === 'bottom' && bounds && typeof bounds.bottom === 'number' && { outerBounds: { ...bounds, bottom: bounds.bottom + extra } }),
    }
  }
  const grid = Array.isArray(option.grid) ? option.grid.map((g) => move(g as Loose)) : option.grid && move(option.grid as Loose)
  // Marks with a box of their own (a network, a pie) say where it starts; the rest follow the grid.
  const series = Array.isArray(option.series) ? option.series.map((s) => move(s as Loose)) : option.series && move(option.series as Loose)
  // the names over small multiples move with their plots
  const title = Array.isArray(option.title) ? option.title.map((t) => move(t as Loose)) : undefined
  return { ...option, ...(grid && { grid }), ...(title && { title }), ...(series && { series }) } as EChartsOption
}
