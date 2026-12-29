import { Truncated } from './Tooltip'
import { useMemo, useState, type ReactNode } from 'react'
import { CircleAlert, Download, EyeOff, ListCollapse, ListTree } from 'lucide-react'
import clsx from 'clsx'
import { Markdown } from './Markdown'
import { Table } from './Table'
import { Button } from './Button'
import { useDownload } from './download'
import { Chart, ChartFigure, useChartColors, chartTable, type ChartOption } from './Chart'
import { chartOption, describeChart, type ChartSpec } from './chartSpec'
import { SafeHtml } from './SafeHtml'
import { AnsiLine, ansiLines, stripAnsi, type AnsiSpan } from './ansi'
import { PLOTLY_MIME, plotlyToChart, type PlotlyChart } from './plotly'

/* ---- Types ------------------------------------------------------------------ */

/**
 * One output of a code cell, in Jupyter's shapes: a stream (print), an error
 * with its traceback, or rich data keyed by MIME type. `result` marks the
 * value of the cell's last expression (execute_result) rather than a display.
 * `displayId` is Jupyter's display_id: applyUpdate replaces the output's data
 * when the kernel sends update_display_data for it.
 */
export type NotebookOutput =
  | { type: 'stream'; name: 'stdout' | 'stderr'; text: string }
  | { type: 'error'; ename: string; evalue: string; traceback?: string[] }
  | { type: 'data'; data: Record<string, unknown>; metadata?: Record<string, unknown>; result?: boolean; displayId?: string }

/** A table result: column names and rows of values. `total` when rows were cut (a preview). */
export type NotebookTable = { columns: (string | { name: string; type?: string })[]; rows: unknown[][]; total?: number }

/** The MIME type of a table result. */
export const TABLE_MIME = 'application/vnd.noodle.table+json'

/** The MIME type of a chart: a Noodle chart spec with its rows, or a ready ECharts option. */
export const CHART_MIME = 'application/vnd.noodle.chart+json'

/** What CHART_MIME carries: `{ spec, rows }` (see ChartBuilder's ChartSpec) or a ChartOption. */
export type NotebookChart = { spec: ChartSpec; rows: Record<string, unknown>[] } | ChartOption

/**
 * Draws one MIME type's data. Gets the data, its metadata, a name for the
 * output ("Output 2 of cell 4"), the whole MIME bundle (for a fallback) and
 * the line cap. Return `undefined` to pass to the next MIME type.
 */
export type OutputRenderer = (data: unknown, context: { metadata?: Record<string, unknown>; label: string; cellId?: string; bundle?: Record<string, unknown>; maxLines?: number }) => ReactNode | undefined

/** Lines of text shown before an output is cut to its first and last lines. */
export const MAX_OUTPUT_LINES = 200

/* ---- Long text ---------------------------------------------------------------- */

const pre = 'px-3 py-2 font-mono text-2xs leading-5 whitespace-pre-wrap break-words'
const text = (d: unknown) => (Array.isArray(d) ? d.join('') : typeof d === 'string' ? d : JSON.stringify(d, null, 2))
const count = (n: number) => n.toLocaleString('en-GB')

function plainLines(s: string): string[] {
  const lines = s.split('\n')
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

function drawLines(lines: (string | AnsiSpan[])[]): ReactNode {
  if (lines.every((l) => typeof l === 'string')) return (lines as string[]).join('\n')
  return lines.map((l, i) => (
    <span key={i}>
      {i > 0 && '\n'}
      {typeof l === 'string' ? l : <AnsiLine spans={l} />}
    </span>
  ))
}

/**
 * Text that may be very long (a loop printing 100,000 lines): past `maxLines`
 * it shows the first and last lines, with Show all and Download output. ANSI
 * colours and \r and \b are drawn as a terminal would.
 */
function LongText({ value, maxLines = MAX_OUTPUT_LINES, ansi = true, className, before, label }: {
  value: string
  maxLines?: number
  ansi?: boolean
  className?: string
  /** Drawn first, inside the <pre> (a screen-reader prefix). */
  before?: ReactNode
  /** Names the download ("Output 2 of cell 4" → output-2-of-cell-4.txt). */
  label: string
}) {
  const lines = useMemo<(string | AnsiSpan[])[]>(() => (ansi && /[\x1b\r\x08]/.test(value) ? ansiLines(value) : plainLines(value)), [value, ansi])
  const [all, setAll] = useState(false)
  const long = maxLines > 0 && lines.length > maxLines
  const cut = long && !all
  const head = Math.ceil(maxLines / 2)
  const tail = maxLines - head
  const { save, alert, off } = useDownload()
  const download = () => {
    const plain = lines.map((l) => (typeof l === 'string' ? l : l.map((s) => s.text).join(''))).join('\n')
    void save(`${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'output'}.txt`, ansi ? stripAnsi(plain) : plain)
  }
  return (
    <>
      <pre className={clsx(pre, className)}>
        {before}
        {cut ? (
          <>
            {drawLines(lines.slice(0, head))}
            {'\n'}
            <span className="my-1 block border-y border-dashed border-line py-0.5 font-sans text-fg-muted">
              {count(lines.length - maxLines)} lines not shown
            </span>
            {drawLines(lines.slice(lines.length - tail))}
          </>
        ) : drawLines(lines)}
      </pre>
      {long && (
        <div className="flex flex-wrap gap-1 px-3 pb-2">
          <Button size="sm" variant="secondary" icon={all ? ListCollapse : ListTree} onClick={() => setAll((a) => !a)}>
            {all ? `Show the first and last ${count(maxLines)} lines` : `Show all ${count(lines.length)} lines`}
          </Button>
          {!off && <Button size="sm" variant="secondary" icon={Download} onClick={download}>Download output</Button>}
          {alert && <div className="w-full">{alert}</div>}
        </div>
      )}
    </>
  )
}

/* ---- Output renderers ------------------------------------------------------- */

function TableOutput({ table, label }: { table: NotebookTable; label: string }) {
  const cols = table.columns.map((c) => (typeof c === 'string' ? { name: c } : c))
  const numeric = (i: number) => table.rows.length > 0 && table.rows.every((r) => r[i] === null || r[i] === undefined || typeof r[i] === 'number')
  return (
    <div className="flex flex-col gap-1 px-3 py-2">
      <div className="max-h-96 overflow-auto rounded-sm border border-line bg-surface-1">
        <Table
          label={label}
          rows={table.rows.map((r, i) => ({ i, r }))}
          rowKey={(x) => String(x.i)}
          stackBelow={0}
          columns={cols.map((c, j) => ({
            key: String(j),
            header: <span className="whitespace-nowrap">{c.name}</span>,
            align: numeric(j) ? 'right' : 'left',
            cell: (x: { r: unknown[] }) => {
              const v = x.r[j]
              if (v === null || v === undefined) return <span className="text-fg-subtle">null</span>
              const shown = typeof v === 'number' ? v.toLocaleString() : typeof v === 'object' ? JSON.stringify(v) : String(v)
              return <Truncated><span className="block max-w-80 truncate whitespace-nowrap">{shown}</span></Truncated>
            },
          }))}
        />
      </div>
      <p data-numeric className="text-2xs text-fg-muted">
        {table.total !== undefined && table.total > table.rows.length
          ? `Showing ${table.rows.length.toLocaleString()} of ${table.total.toLocaleString()} rows (a preview).`
          : `${table.rows.length.toLocaleString()} ${table.rows.length === 1 ? 'row' : 'rows'} × ${cols.length} ${cols.length === 1 ? 'column' : 'columns'}`}
      </p>
    </div>
  )
}

const size = (v: unknown) => (typeof v === 'number' && v > 0 ? v : typeof v === 'string' && /^\d+(\.\d+)?$/.test(v) ? Number(v) : undefined)

/** An image's width and height from Jupyter's metadata: `metadata[mime].width`, or `metadata.width`. */
function imageSize(metadata: Record<string, unknown> | undefined, mime: string) {
  const own = metadata?.[mime]
  const m = (own && typeof own === 'object' ? own : metadata ?? {}) as Record<string, unknown>
  return { width: size(m.width) ?? size(metadata?.width), height: size(m.height) ?? size(metadata?.height), unconfined: m.unconfined === true }
}

const image = (mime: string): OutputRenderer => (d, { metadata, label }) => {
  const { width, height, unconfined } = imageSize(metadata, mime)
  const src = mime === 'image/svg+xml' ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text(d))}` : `data:${mime};base64,${text(d).replace(/\s+/g, '')}`
  return <img alt={String(metadata?.alt ?? label)} src={src} width={width} height={height} className={clsx('m-3 h-auto', !unconfined && 'max-w-full')} />
}

const chartHeight = (metadata: Record<string, unknown> | undefined, fallback = 320) => Math.min(Math.max(size(metadata?.height) ?? fallback, 160), 900)

const isSpec = (d: unknown): d is { spec: ChartSpec; rows: Record<string, unknown>[] } =>
  !!d && typeof d === 'object' && 'spec' in d && 'rows' in d && Array.isArray((d as { rows: unknown }).rows)

function ChartOutput({ chart, label, metadata, fallback }: { chart: NotebookChart; label: string; metadata?: Record<string, unknown>; fallback?: string }) {
  const { sequential } = useChartColors()
  const drawn = useMemo(() => {
    if (!isSpec(chart)) {
      const title = (chart as { title?: { text?: unknown } | { text?: unknown }[] }).title
      const t = Array.isArray(title) ? title[0]?.text : title?.text
      return { option: chart as ChartOption, name: typeof t === 'string' && t ? t : label }
    }
    try {
      return { option: chartOption(chart.rows, chart.spec, { sequential }) as ChartOption, name: describeChart(chart.spec, chart.rows) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }, [chart, sequential, label])
  if ('error' in drawn) {
    return (
      <div className="px-3 py-2">
        <p className="flex items-center gap-1.5 text-2xs text-danger-text"><CircleAlert size={13} aria-hidden /> This chart can't be drawn: {drawn.error}</p>
        {fallback && <pre className={clsx(pre, 'px-0 text-fg')}>{fallback}</pre>}
      </div>
    )
  }
  return (
    <div className="px-3 py-2">
      <Chart option={drawn.option} label={drawn.name} height={chartHeight(metadata)} table={chartTable(drawn.option) ? 'auto' : undefined} />
    </div>
  )
}

/** A figure too malformed to convert counts as one Chart can't draw, so the output shows its next MIME type (FB-306). */
function tryPlotly(figure: unknown, colors?: { sequential?: string[] }): PlotlyChart | null {
  try {
    return plotlyToChart(figure, colors)
  } catch {
    return null
  }
}

// One conversion per figure object, so the option keeps its identity between renders.
const plotlyCache = new WeakMap<object, { seq: string; chart: PlotlyChart | null }>()
function plotly(figure: unknown, sequential: string[]): PlotlyChart | null {
  if (!figure || typeof figure !== 'object') return null
  const seq = sequential.join()
  const hit = plotlyCache.get(figure)
  if (hit && hit.seq === seq) return hit.chart
  const chart = tryPlotly(figure, { sequential })
  plotlyCache.set(figure, { seq, chart })
  return chart
}

const drawable = new WeakMap<object, boolean>()
/** Whether a figure has anything Chart can draw (cached per figure object). */
function canDraw(figure: unknown): boolean {
  if (!figure || typeof figure !== 'object') return false
  let ok = drawable.get(figure)
  if (ok === undefined) drawable.set(figure, (ok = tryPlotly(figure) !== null))
  return ok
}

function PlotlyOutput({ figure, label, metadata }: { figure: unknown; label: string; metadata?: Record<string, unknown> }) {
  const { sequential } = useChartColors()
  const chart = plotly(figure, sequential)
  if (!chart) return null
  return (
    <div className="px-3 py-2">
      <ChartFigure title={chart.title} source={chart.skipped.length ? `Not drawn: ${chart.skipped.join(', ')} traces.` : undefined}>
        <Chart option={chart.option as ChartOption} label={chart.title ?? label} height={chartHeight(metadata, chart.height ?? 360)} table={chart.table} />
      </ChartFigure>
    </div>
  )
}

/**
 * The built-in renderers. text/html is sanitised and drawn in the page
 * (SafeHtml), so it works under a strict CSP; HTML that runs scripts shows
 * its text/plain instead. Plotly figures are drawn by Chart (plotlyToChart);
 * one it can't draw falls through to the next MIME type.
 */
export const DEFAULT_RENDERERS: Record<string, OutputRenderer> = {
  [TABLE_MIME]: (d, { label }) => <TableOutput table={d as NotebookTable} label={label} />,
  [CHART_MIME]: (d, { label, metadata, bundle }) =>
    d && typeof d === 'object' ? <ChartOutput chart={d as NotebookChart} label={label} metadata={metadata} fallback={bundle?.['text/plain'] !== undefined ? text(bundle['text/plain']) : undefined} /> : undefined,
  // A figure with nothing Chart can draw falls through (to its text/html, which says it runs scripts, and its text/plain).
  [PLOTLY_MIME]: (d, { label, metadata }) => (canDraw(d) ? <PlotlyOutput figure={d} label={label} metadata={metadata} /> : undefined),
  'text/html': (d, { label, bundle }) => (
    <SafeHtml html={text(d)} fallback={bundle?.['text/plain'] !== undefined ? text(bundle['text/plain']) : undefined} label={label} className="px-3 py-2" />
  ),
  'image/svg+xml': image('image/svg+xml'),
  'image/png': image('image/png'),
  'image/jpeg': image('image/jpeg'),
  'image/gif': image('image/gif'),
  'image/webp': image('image/webp'),
  'text/markdown': (d) => <div className="px-3 py-2"><Markdown source={text(d)} /></div>,
  'application/json': (d, { label, maxLines }) => <LongText value={text(d)} ansi={false} maxLines={maxLines} label={label} className="text-fg" />,
  'text/plain': (d, { label, maxLines }) => <LongText value={text(d)} maxLines={maxLines} label={label} className="text-fg" />,
}

/** Richest first: the first MIME type present that has a renderer is shown. */
export const MIME_ORDER = [
  TABLE_MIME, CHART_MIME, PLOTLY_MIME, 'text/html', 'image/svg+xml', 'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'text/markdown', 'application/json', 'text/plain',
]

/** One output, drawn by the richest renderer it has. */
export function OutputView({ output, label, renderers, mimeOrder = MIME_ORDER, cellId, maxLines = MAX_OUTPUT_LINES }: {
  output: NotebookOutput
  /** The cell it belongs to, passed on to renderers. */
  cellId?: string
  /** Accessible name for frames, images and tables ("Output 2 of cell 4"). */
  label: string
  /** Yours, merged over DEFAULT_RENDERERS (add a MIME type, or replace one). */
  renderers?: Record<string, OutputRenderer>
  /** Preference order after your renderers' types (which always come first); types in neither come last. */
  mimeOrder?: string[]
  /** Streams, tracebacks and text longer than this show their first and last lines, with Show all and Download. 0 for no limit. */
  maxLines?: number
}) {
  if (output.type === 'stream') {
    return (
      <LongText
        value={output.text}
        maxLines={maxLines}
        label={label}
        className={output.name === 'stderr' ? 'bg-warning-soft text-fg' : 'text-fg'}
        before={output.name === 'stderr' && <span className="sr-only">Standard error: </span>}
      />
    )
  }
  if (output.type === 'error') {
    return (
      <div role="group" aria-label={`Error: ${output.ename}`} className="bg-danger-soft">
        <p className="flex items-center gap-1.5 px-3 pt-2 font-mono text-2xs font-semibold text-danger-text">
          <CircleAlert size={13} aria-hidden /> {output.ename}: {stripAnsi(output.evalue)}
        </p>
        {output.traceback?.length ? <LongText value={output.traceback.join('\n')} maxLines={maxLines} label={label} className="text-fg" /> : <div className="h-2" />}
      </div>
    )
  }
  const all = { ...DEFAULT_RENDERERS, ...renderers }
  // Your renderers are for richer types than the built-ins: they come first.
  const order = [...new Set([...Object.keys(renderers ?? {}), ...mimeOrder, ...Object.keys(output.data)])]
  const context = { metadata: output.metadata, label, cellId, bundle: output.data, maxLines }
  for (const mime of order) {
    if (!(mime in output.data) || !all[mime]) continue
    const drawn = all[mime](output.data[mime], context)
    if (drawn !== undefined) return <>{drawn}</>
  }
  return <p className="px-3 py-2 text-2xs text-fg-muted">No way to show {Object.keys(output.data).join(', ') || 'this output'}.</p>
}

/**
 * In place of a cell's outputs when the reader may no longer see them (their
 * access ended, the data is restricted). The app says why.
 */
export function OutputsWithheld({ reason, count: n, className }: {
  /** Why, in words: "Your access to the Finance lake ended on 8 November 2026." */
  reason?: ReactNode
  /** How many outputs are withheld, if the app may say. */
  count?: number
  className?: string
}) {
  return (
    <div role="note" data-withheld="" className={clsx('flex items-start gap-2 px-3 py-2 text-2xs text-fg-muted', className)}>
      <EyeOff size={13} aria-hidden className="mt-0.5 shrink-0" />
      <p>
        <span className="font-medium text-fg">{n === undefined ? 'Outputs withheld' : `${count(n)} ${n === 1 ? 'output' : 'outputs'} withheld`}</span>
        {reason ? <> · {reason}</> : null}
      </p>
    </div>
  )
}
