import type { ReactNode } from 'react'
import clsx from 'clsx'

/*
 * Small drawings of each kind of report visual on a 64 by 40 grid. Shapes only, in the theme's own
 * chart and status colours: the name always sits beside the picture, so the drawing carries no words.
 */

const C = (n: number) => `var(--chart-${n})`
const GOOD = 'var(--success)'
const WATCH = 'var(--warning)'
const BAD = 'var(--danger)'
const FRAME = 'var(--line-strong)'
const WORDS = 'var(--fg-subtle)'
const SOFT = 0.35

/** A bar: x, y, width, height, fill, opacity. */
type Bar = [number, number, number, number, string?, number?]
const bars = (list: Bar[]) => list.map(([x, y, w, h, fill = C(1), opacity], i) => <rect key={i} x={x} y={y} width={w} height={h} rx={1} fill={fill} opacity={opacity} />)
const dots = (list: [number, number, number?, string?, number?][]) => list.map(([x, y, r = 2, fill = C(1), opacity], i) => <circle key={i} cx={x} cy={y} r={r} fill={fill} opacity={opacity} />)
const line = (points: string, stroke = C(1), dash?: string) => <polyline points={points} fill="none" stroke={stroke} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} />
const thin = (d: string, stroke = FRAME) => <path d={d} fill="none" stroke={stroke} strokeWidth={1} />
const axes = thin('M6 4V35H60')
/** A grid of cells: each number is a strength from 0 to 1, or a fill. */
const cells = (rows: (number | string)[][], x0 = 8, y0 = 5, w = 48, h = 30) =>
  rows.flatMap((row, r) => row.map((v, c) => (
    <rect
      key={`${r}-${c}`} x={x0 + (c * w) / row.length} y={y0 + (r * h) / rows.length} width={w / row.length - 1} height={h / rows.length - 1} rx={0.5}
      fill={typeof v === 'string' ? v : C(1)} opacity={typeof v === 'string' ? undefined : 0.15 + 0.85 * v}
    />
  )))

const PICTURES: Record<string, ReactNode> = {
  bar_chart: <>{thin('M8 4V36')}{bars([[8, 6, 46, 5], [8, 13, 36, 5], [8, 20, 26, 5], [8, 27, 14, 5]])}</>,
  column_chart: <>{axes}{bars([[10, 20, 8, 15], [22, 10, 8, 25], [34, 15, 8, 20], [46, 6, 8, 29]])}</>,
  stacked_chart: <>{axes}{bars([[10, 24, 8, 11], [10, 16, 8, 7, C(2)], [22, 20, 8, 15], [22, 9, 8, 10, C(2)], [34, 26, 8, 9], [34, 14, 8, 11, C(2)], [46, 18, 8, 17], [46, 6, 8, 11, C(2)]])}</>,
  line_chart: <>{axes}{line('9,27 20,19 31,22 42,11 57,7')}{line('9,31 20,28 31,29 42,22 57,24', C(2))}</>,
  area_chart: <>{axes}<path d="M7 28L20 18L32 22L44 10L59 14V34H7Z" fill={C(1)} opacity={SOFT} />{line('7,28 20,18 32,22 44,10 59,14')}</>,
  sparkline: line('4,28 14,22 24,25 34,14 44,18 60,8'),
  scatter_chart: <>{axes}{dots([[13, 28], [20, 22], [26, 26], [31, 17], [38, 20], [44, 12], [53, 9], [24, 14, 2, C(2)], [40, 28, 2, C(2)], [50, 22, 2, C(2)]])}</>,
  pie_chart: <><circle cx={32} cy={20} r={12} fill="none" stroke={C(1)} strokeWidth={8} /><path d="M32 8A12 12 0 0 1 42.4 26" fill="none" stroke={C(2)} strokeWidth={8} /><path d="M42.4 26A12 12 0 0 1 32 32" fill="none" stroke={C(3)} strokeWidth={8} /></>,
  histogram: <>{axes}{bars([[9, 29, 7, 6], [17, 21, 7, 14], [25, 9, 7, 26], [33, 6, 7, 29], [41, 16, 7, 19], [49, 27, 7, 8]])}</>,
  heatmap: cells([[0.1, 0.4, 0.8, 0.5, 0.2], [0.3, 0.9, 1, 0.6, 0.1], [0.2, 0.5, 0.7, 0.3, 0], [0, 0.2, 0.4, 0.8, 0.5]]),
  calendar_heatmap: cells([[0.1, 0.3, 0.2, 0.6, 0.8, 0.4, 0, 0.2, 0.5, 0.1], [0.4, 0.2, 0.9, 0.5, 0.3, 0.1, 0.6, 0.7, 0.2, 0], [0.2, 0.7, 0.4, 0, 0.5, 1, 0.3, 0.1, 0.4, 0.8], [0, 0.1, 0.3, 0.2, 0.7, 0.4, 0.2, 0.9, 0.6, 0.3], [0.5, 0.4, 0, 0.1, 0.2, 0.3, 0.8, 0.2, 0.1, 0.4]], 4, 6, 57, 29),
  treemap: bars([[5, 5, 30, 30], [36, 5, 23, 17, C(2)], [36, 23, 13, 12, C(3)], [50, 23, 9, 12, C(4)]]),
  sunburst: <><circle cx={32} cy={20} r={7.5} fill="none" stroke={C(1)} strokeWidth={6} /><path d="M32 12.5A7.5 7.5 0 0 1 32 27.5" fill="none" stroke={C(2)} strokeWidth={6} /><path d="M32 5A15 15 0 0 1 45 27.5" fill="none" stroke={C(2)} strokeWidth={6} opacity={0.6} /><path d="M19 27.5A15 15 0 0 1 32 5" fill="none" stroke={C(1)} strokeWidth={6} opacity={0.6} /></>,
  funnel: bars([[6, 5, 52, 6], [12, 13, 40, 6, C(1), 0.8], [19, 21, 26, 6, C(1), 0.6], [25, 29, 14, 6, C(1), 0.45]]),
  waterfall: <>{axes}{bars([[9, 15, 7, 20], [18, 8, 7, 7, GOOD], [27, 8, 7, 11, BAD], [36, 14, 7, 5, GOOD], [45, 14, 7, 21]])}</>,
  radar_chart: <>{thin('M32 4L48 15L42 34H22L16 15ZM32 12L41 18L37 28H27L23 18Z')}<path d="M32 7L44 17L36 28L23 32L22 17Z" fill={C(1)} fillOpacity={SOFT} stroke={C(1)} strokeWidth={1.5} strokeLinejoin="round" /></>,
  pyramid_chart: <>{bars([[21, 5, 10, 5], [14, 12, 17, 5], [8, 19, 23, 5], [12, 26, 19, 5]])}{bars([[33, 5, 12, 5, C(2)], [33, 12, 18, 5, C(2)], [33, 19, 21, 5, C(2)], [33, 26, 16, 5, C(2)]])}</>,
  sankey: <><path d="M9 5C32 5 32 5 55 5V15C32 15 32 17 9 17Z" fill={C(1)} opacity={SOFT} /><path d="M9 17C32 17 32 22 55 22V34C32 34 32 25 9 25Z" fill={C(1)} opacity={SOFT} /><path d="M9 29C32 29 32 15 55 15V19C32 19 32 35 9 35Z" fill={C(2)} opacity={SOFT} />{bars([[6, 5, 3, 20], [6, 28, 3, 8, C(2)], [55, 5, 3, 14, C(3)], [55, 22, 3, 13, C(4)]])}</>,
  slope_chart: <>{thin('M12 4V36M52 4V36')}{line('12,28 52,10')}{line('12,12 52,20', C(2))}{line('12,20 52,30', C(3))}</>,
  gauge: <><path d="M14 31A18 18 0 0 1 50 31" fill="none" stroke={FRAME} strokeWidth={6} /><path d="M14 31A18 18 0 0 1 41 15.4" fill="none" stroke={C(1)} strokeWidth={6} /></>,
  pareto_chart: <>{axes}{bars([[9, 12, 9, 23], [20, 20, 9, 15], [31, 26, 9, 9], [42, 30, 9, 5]])}{line('13,20 24,12 36,8 47,6 58,5', C(2))}</>,
  bullet_chart: <>{bars([[6, 6, 52, 7, FRAME, 0.5], [6, 8, 36, 3], [6, 17, 52, 7, FRAME, 0.5], [6, 19, 44, 3], [6, 28, 52, 7, FRAME, 0.5], [6, 30, 22, 3]])}{bars([[46, 5, 2, 9, WORDS], [40, 16, 2, 9, WORDS], [44, 27, 2, 9, WORDS]])}</>,
  burn_down: <>{axes}{line('8,7 58,33', WORDS, '2 4')}{line('8,7 18,10 28,18 38,20 46,26')}</>,
  chord: <><circle cx={32} cy={20} r={15} fill="none" stroke={C(1)} strokeWidth={3} /><path d="M32 5A15 15 0 0 1 45 27.5" fill="none" stroke={C(2)} strokeWidth={3} /><path d="M22 10Q32 20 43 12M20 26Q32 20 44 24M30 34Q32 20 36 7" fill="none" stroke={C(1)} strokeWidth={2.5} opacity={SOFT} /></>,
  network: <>{thin('M14 12L32 20L50 9M32 20L20 32M32 20L48 31M50 9L48 31')}{dots([[32, 20, 5], [14, 12, 3, C(2)], [50, 9, 3, C(2)], [20, 32, 3, C(3)], [48, 31, 3, C(3)]])}</>,
  rag_strip: cells([[GOOD, GOOD, WATCH, GOOD, GOOD], [WATCH, BAD, BAD, WATCH, GOOD], [GOOD, GOOD, GOOD, GOOD, WATCH]]),
  risk_matrix: <>{cells([[WATCH, BAD, BAD], [GOOD, WATCH, BAD], [GOOD, GOOD, WATCH]], 12, 4, 40, 32)}{dots([[45, 20, 3, 'var(--surface-1)'], [31, 20, 3, 'var(--surface-1)']])}</>,
  tree: <>{thin('M32 10V16M14 24V16H50V24M32 16V24')}{bars([[24, 4, 16, 7], [6, 24, 15, 7, C(2)], [24, 24, 15, 7, C(2)], [43, 24, 15, 7, C(2)]])}</>,
  small_multiples: <>{thin('M5 4V17H30M35 4V17H60M5 23V36H30M35 23V36H60')}{line('7,14 14,10 21,12 28,6')}{line('37,8 44,12 51,9 58,13')}{line('7,33 14,30 21,26 28,28')}{line('37,31 44,25 51,29 58,25')}</>,
  box_plot: <>{axes}{thin('M17 7V32M33 11V33M49 5V26', C(1))}{bars([[12, 14, 10, 11], [28, 18, 10, 9], [44, 9, 10, 10]])}{thin('M12 19H22M28 23H38M44 14H54', 'var(--surface-1)')}</>,
  bump_chart: <>{line('8,8 24,8 40,20 56,20')}{line('8,20 24,20 40,8 56,8', C(2))}{line('8,32 24,32 40,32 56,32', C(3))}{dots([[8, 8, 3], [56, 20, 3], [8, 20, 3, C(2)], [56, 8, 3, C(2)], [8, 32, 3, C(3)], [56, 32, 3, C(3)]])}</>,
  control_chart: <>{line('6,8 58,8', WORDS, '2 4')}{line('6,32 58,32', WORDS, '2 4')}{thin('M6 20H58')}{line('8,22 17,16 26,23 35,18 44,5 54,19')}{dots([[44, 5, 3, BAD]])}</>,
  gantt: bars([[6, 5, 22, 5], [16, 13, 20, 5, C(2)], [28, 21, 18, 5], [38, 29, 20, 5, C(3)]]),
  milestones: <>{thin('M5 20H59')}{[12, 30, 50].map((x, i) => <path key={x} d={`M${x} 14L${x + 6} 20L${x} 26L${x - 6} 20Z`} fill={C(i + 1)} />)}</>,
  table: <>{bars([[6, 5, 52, 6, FRAME]])}{thin('M6 18H58M6 25H58M6 32H58')}{bars([[8, 13, 14, 2, WORDS], [28, 13, 10, 2, WORDS], [44, 13, 12, 2, WORDS], [8, 20, 11, 2, WORDS], [28, 20, 12, 2, WORDS], [44, 20, 8, 2, WORDS], [8, 27, 15, 2, WORDS], [28, 27, 8, 2, WORDS], [44, 27, 11, 2, WORDS]])}</>,
  crosstab: <>{bars([[20, 5, 38, 5, FRAME], [6, 12, 12, 23, FRAME]])}{cells([[0.3, 0.8, 0.5], [0.6, 0.2, 0.9], [0.1, 0.5, 0.3]], 20, 12, 39, 24)}</>,
  kpi_tiles: <>{[5, 24, 43].map((x, i) => <g key={x}><rect x={x} y={9} width={16} height={22} rx={2} fill="none" stroke={FRAME} />{bars([[x + 3, 13, 8, 2, WORDS], [x + 3, 18, 10, 5, C(1)], [x + 3, 26, 6, 2, [GOOD, BAD, GOOD][i]]])}</g>)}</>,
  rag_summary: <>{bars([[6, 8, 28, 8, GOOD], [35, 8, 14, 8, WATCH], [50, 8, 8, 8, BAD]])}{dots([[9, 24, 2, GOOD], [9, 32, 2, BAD]])}{bars([[14, 23, 28, 2, WORDS], [14, 31, 22, 2, WORDS]])}</>,
  map: <><path d="M5 9L22 5L42 10L59 5V31L42 36L22 31L5 35Z" fill={C(3)} opacity={SOFT} />{thin('M22 5V31M42 10V36')}{dots([[16, 18, 3], [33, 16, 4], [50, 24, 3], [31, 27, 2]])}</>,
  text: bars([[6, 6, 28, 5, WORDS], [6, 16, 52, 2, WORDS], [6, 22, 48, 2, WORDS], [6, 28, 51, 2, WORDS], [6, 34, 30, 2, WORDS]]),
  code: <>{line('16,10 6,20 16,30', WORDS)}{line('48,10 58,20 48,30', WORDS)}{line('37,8 27,32')}</>,
}

/** Every kind ChartPicture draws, in the report kit's own names. Any other kind gets a plain frame. */
export const CHART_PICTURES: readonly string[] = Object.keys(PICTURES)

const Drawing = ({ kind }: { kind: string }) => <>{PICTURES[kind] ?? thin('M8 6H56V34H8ZM8 27L24 17L36 25L45 19L56 26')}</>

/**
 * A small picture of a kind of visual, for a tile people pick or drag (a Palette, a template). Pass one
 * `kind`, or a template's `kinds` to show up to four together. Decorative: put the name beside it.
 */
export function ChartPicture({ kind, kinds, className }: {
  /** A report kit node type: bar_chart, kpi_tiles, map. */
  kind?: string
  /** What a template holds, in order. The first four are drawn. */
  kinds?: string[]
  /** Size: it keeps its 8 by 5 shape at any width. Default w-16. */
  className?: string
}) {
  const all = (kinds ?? (kind ? [kind] : [])).slice(0, 4)
  return (
    <svg viewBox="0 0 64 40" aria-hidden focusable="false" data-chart-picture={all.join(' ')} className={clsx('block aspect-8/5 h-auto', className ?? 'w-16')}>
      {all.length > 1
        ? all.map((k, i) => <g key={i} transform={`translate(${(i % 2) * 33} ${all.length > 2 ? Math.floor(i / 2) * 21 : 10}) scale(0.485)`}><Drawing kind={k} /></g>)
        : <Drawing kind={all[0] ?? ''} />}
    </svg>
  )
}
