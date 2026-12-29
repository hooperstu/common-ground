/**
 * The last step of every report chart: its words stay inside it and clear of each other.
 *
 * - the plot gives way to axis names and labels, so neither is cut at an edge or drawn over the other;
 * - a chart with a row per category names every row, and says how tall it must be for that (chartRoom.ts);
 * - a reference line's words sit inside the plot.
 *
 * Builders say what the data is; none of them need to guess how wide a label comes out.
 */
import type { EChartsOption } from 'echarts'
import { needsHeight } from '../chartRoom.ts'

type Loose = Record<string, unknown>
const list = (x: unknown): Loose[] => (Array.isArray(x) ? x : x ? [x] : []) as Loose[]
const same = (was: unknown, now: Loose[]) => (Array.isArray(was) ? now : now[0])

/** The widest a row's name gets before it wraps, in px, and about how many characters that is. */
const NAME_WIDTH = 200
const NAME_CHARS = 34
/** The most rows a chart grows for. Past this ECharts names as many as fit. */
export const MAX_NAMED_ROWS = 80
/** A key or a colour scale under the plot. */
const FOOT = 40
const SCALE_FOOT = 64

const lines = (name: unknown) => Math.max(1, Math.ceil(String(name ?? '').length / NAME_CHARS))

/** The room under the plot for what is drawn there: a colour scale, a key, or nothing. */
const footOf = (o: Loose) => {
  if (list(o.visualMap).some((v) => v.show !== false && v.bottom !== undefined)) return SCALE_FOOT
  return list(o.legend).some((l) => l.show !== false && l.bottom !== undefined && l.top === undefined) ? FOOT : 0
}

/** Bars drawn side by side in one row: each bar series, or each stack of them. */
function barsPerRow(o: Loose) {
  const bars = list(o.series).filter((s) => s.type === 'bar')
  return new Set(bars.map((s, i) => (s.stack as string | undefined) ?? i)).size
}

/** The height of a chart with a row per category, or 0 when it has none (or too many). */
export function rowsHeight(o: Loose): number {
  const axis = list(o.yAxis).find((a) => a.type === 'category' && Array.isArray(a.data) && a.show !== false)
  const names = (axis?.data as unknown[] | undefined) ?? []
  if (!names.length || names.length > MAX_NAMED_ROWS) return 0
  const row = Math.max(20, 14 * Math.max(...names.map(lines)) + 4, 9 * barsPerRow(o) + 6)
  const legend = list(o.legend).some((l) => l.show !== false && l.bottom === undefined) ? 32 : 12
  return names.length * row + legend + footOf(o) + 48
}

const endsWide = (a: Loose) => Array.isArray(a.data) && a.data.length > 12 && String(a.data[a.data.length - 1] ?? '').length > 8

/** Words on a reference line or a shaded range, inside the plot: outside it they are cut at the edge. */
function markInside(s: Loose): Loose {
  const line = s.markLine as Loose | undefined
  const area = s.markArea as Loose | undefined
  const words = (d: unknown) => d && typeof d === 'object' && (d as Loose).label !== undefined && ((d as Loose).label as Loose).show !== false
  return {
    ...s,
    ...(line && Array.isArray(line.data) && {
      markLine: {
        ...line,
        data: line.data.map((d: Loose) => (words(d) && d.yAxis !== undefined ? { ...d, label: { position: 'insideEndTop', ...(d.label as Loose) } } : d)),
      },
    }),
    ...(area && Array.isArray(area.data) && {
      markArea: { ...area, data: area.data.map((pair: Loose[]) => (words(pair[0]) ? [{ ...pair[0], label: { position: 'insideTop', ...(pair[0].label as Loose) } }, pair[1]] : pair)) },
    }),
  }
}

export function fit(option: EChartsOption): EChartsOption {
  const o = option as Loose
  if (!o.grid) return option
  const foot = footOf(o)
  const height = rowsHeight(o)
  const axis = (a: Loose, side: 'x' | 'y'): Loose => {
    const out: Loose = { ...a }
    if (a.name) Object.assign(out, { nameGap: 6, nameMoveOverlap: true })
    // The last date or name ends at the plot's edge, not past the chart's.
    if (side === 'x' && a.type === 'category' && a.show !== false) out.axisLabel = { ...(endsWide(a) && { showMaxLabel: true, alignMaxLabel: 'right' }), ...(a.axisLabel as Loose | undefined) }
    if (side === 'y' && a.type === 'category') {
      const own = (a.axisLabel as Loose | undefined) ?? {}
      out.axisLabel = { width: NAME_WIDTH, overflow: 'break', ...(height > 0 && { interval: 0, hideOverlap: false }), ...own }
    }
    return out
  }
  // containLabel is switched off by name: the theme turns it on, and with it on ECharts neither moves a name off
  // the labels nor counts the end labels' width.
  const grids = list(o.grid).map(({ containLabel, ...g }) =>
    containLabel === true
      ? { ...g, containLabel: false, outerBoundsMode: 'same', outerBoundsContain: 'all', ...(typeof g.bottom === 'number' && { bottom: foot || 4 }) }
      : { ...g, ...(containLabel !== undefined && { containLabel }) },
  )
  const out = {
    ...o,
    grid: same(o.grid, grids),
    ...(!!o.xAxis && { xAxis: same(o.xAxis, list(o.xAxis).map((a) => axis(a, 'x'))) }),
    ...(!!o.yAxis && { yAxis: same(o.yAxis, list(o.yAxis).map((a) => axis(a, 'y'))) }),
    ...(!!o.series && { series: same(o.series, list(o.series).map(markInside)) }),
  } as EChartsOption
  return needsHeight(out, height)
}
