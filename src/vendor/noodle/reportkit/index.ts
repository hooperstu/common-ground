/**
 * The report kit's browser chart engine (reportkit/1, FB-116): the data engine (rows, filters,
 * grouping, the seven aggregates, chart frames), RAG rules, and every report chart kind as an
 * ECharts option for Chart, in the theme's (or the report's) chart colours. Pure: a node, its
 * rows and the colours in, an option out, so a chart redraws from filtered rows and the same
 * numbers can be checked against the print renderer.
 *
 *   import { reportkit, Chart, useChartColors } from '@noodle'
 *   const option = reportkit.chartOption({ doc, colours: useChartColors(), data }, node)
 *   <Chart option={option} ... />
 *
 * Apps never build report chart options themselves: a kind missing here goes in FEEDBACK.md.
 */
export * from './types.ts'
export * from './data.ts'
export * from './rag.ts'
export * from './safeOption.ts'
export * from './options.ts'
export * from './more.ts'
export * from './app.ts'
