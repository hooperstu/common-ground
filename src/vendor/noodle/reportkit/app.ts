/**
 * App charts outside reports (ops dashboards, run histories): the same chart kinds and colours
 * as a report, from rows an app already holds, without writing a reportkit/1 document by hand.
 *
 *   const option = reportkit.appChart(useChartColors(), {
 *     columns: [{ name: 'at', type: 'datetime' }, { name: 'seconds', type: 'number', format: { seconds: true } }],
 *     rows: runs.map((r) => [r.at, r.seconds]),
 *   }, { type: 'line_chart', x: 'at', y: 'seconds', number_format: { seconds: true } })
 *   <Chart option={option} label="…" />
 *
 * The node is any report chart node (bar_chart, line_chart, area_chart, stacked_chart …) without
 * its dataset; every option it takes in a report works here (series, colour_by, secondary_y …).
 *
 * On a page with a time window, give a line or area chart the window's ends as `x_min` and
 * `x_max` (ISO times): its axis then covers the whole window, not only the points it has.
 */
import type { ChartColors } from '../chartTheme.ts'
import type { EChartsOption as ChartOption } from 'echarts'
import { table } from './data.ts'
import { chartOption } from './options.ts'
import type { Column, Doc, Node, Scalar, Term } from './types.ts'

export type AppData = {
  columns: Column[]
  rows: Scalar[][]
  /** Word lists the columns' or node's terms, or colour_by, name: codes shown as their labels, in their order (a status list with tones, say). */
  terms?: Record<string, Term[]>
}

export function appChart(colours: ChartColors, data: AppData, node: Omit<Node, 'dataset'>): ChartOption | undefined {
  // A column that names a word list shows its words, whatever type it was given (FB-376).
  const columns = data.columns.map((c) => (c.terms && data.terms?.[c.terms] ? { ...c, type: 'term' } : c))
  const dataset = { columns, rows: data.rows.length, inline: data.rows }
  const doc: Doc = { schema: 'reportkit/1', kit: 'app', title: '', terms: data.terms, datasets: { app: dataset }, pages: [] }
  return chartOption({ doc, colours, data: (name) => (name === 'app' ? table('app', dataset) : undefined) }, { ...node, dataset: 'app' } as unknown as Node)
}
