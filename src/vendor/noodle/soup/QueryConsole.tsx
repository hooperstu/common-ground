/**
 * QueryConsole: the SQL console people use to ask the lake questions (FB-032).
 * A ds CodeEditor (SQL, completion of compartments, tables and columns), Run,
 * Run selection and Cancel with a ticking elapsed time, and the result on a
 * DataGrid under its marking: row count, "First 1,000 of 48,213 rows" when the
 * server capped it, column types in the headers, copy a row or a value, and
 * CSV export whose first line is the marking. Errors read as a danger Callout
 * in plain words. History and saved queries sit in tabs beside the result, a
 * bar or line quick view draws two columns with Chart, and Explain shows the
 * plan as a Tree.
 *
 * The console never runs SQL itself: the app passes `onRun(sql, { signal })`
 * and the console owns the states (running, cancelled, failed, done). The
 * marking of a result (the highest of the tables it read) is the server's to
 * compute and comes back on the result.
 */
import { Truncated } from '../Tooltip'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ChartColumn, ChartLine, CircleAlert, Copy, Download, History, ListTree, NotebookPen, Play, Save, Square, Star, Table2,
} from 'lucide-react'
import clsx from 'clsx'
import type { EditorView } from '@codemirror/view'
import { Button, ButtonGroup } from '../Button'
import { Callout } from '../Callout'
import { Chart } from '../Chart'
import { chartOption, describeChart, inferFields, type ChartField, type ChartSpec } from '../chartSpec'
import { CodeEditor, type CodeCompletion, type CodeCompletionContext, type CodeToken, type CodeTokenizer } from '../CodeEditor'
import { DataGrid, exportCsv, pasteCell, type DataGridColumn, type DataGridValue } from '../DataGrid'
import { useDownload } from '../download'
import { Field, TextInput } from '../Input'
import { MarkingTag } from '../MarkingBanner'
import { Menu, MenuItem, Popover, Select, TabPanel, Tabs } from '../Overlays'
import { Kbd } from '../Tag'
import { Tree, type TreeNode } from '../Tree'
import { formatDuration } from '../format'
import { formatUtc } from '../time'

/* ---- Types --------------------------------------------------------------- */

/** One result column: its name and the engine's type ("VARCHAR", "BIGINT", "TIMESTAMP"). */
export type QueryColumn = { name: string; type?: string }

/** One result row, by column name. */
export type QueryRow = Record<string, DataGridValue>

/** What `onRun` resolves with. */
export type QueryResult = {
  /** The result's label: the highest marking of the tables read, worked out by the server. Shown first. */
  marking: string
  columns: QueryColumn[]
  rows: QueryRow[]
  /** The server stopped at a row limit: there are more rows than `rows`. */
  capped?: boolean
  /** All the rows the query matched, when the server counted them (shown as "First 1,000 of 48,213 rows"). */
  total?: number
  /** How long the engine took. Default: the time the console waited. */
  durationMs?: number
  /** Tables the query read ("marts.port_calls"), as the server reports them. */
  tables?: string[]
}

/**
 * What `onRun` rejects with, or an Error. `reason` 'not-found' and 'no-access'
 * read the same fixed words, so a table someone may not see reads exactly like
 * one that does not exist.
 */
export type QueryConsoleError = {
  /** Plain words from the statement guard or engine: "Only SELECT is allowed here". */
  message: string
  /** A code: 'not-found' | 'no-access' | 'not-select' | 'syntax' | any string. */
  reason?: string
  /** Where in the SQL the problem is, 1-based. */
  position?: { line: number; column: number }
}

/** A query that was run, for the History tab. */
export type QueryHistoryEntry = {
  id: string
  sql: string
  /** When it ran. */
  at: Date | number
  durationMs?: number
  /** Rows it returned. */
  rows?: number
  /** Compartments it ran in ("Maritime"). */
  scope?: string[]
  /** It ended in an error. */
  failed?: boolean
}

/** A named query someone kept, for the Saved tab. */
export type SavedQuery = { id: string; name: string; sql: string; scope?: string[] }

/** A node of the static catalogue completion reads: compartments › layers › tables › columns. */
export type QueryCatalogueEntry = {
  name: string
  kind: 'compartment' | 'schema' | 'table' | 'column'
  /** A column's type, shown beside it in the completion list. */
  type?: string
  /** One line shown beside the selected completion. */
  description?: string
  children?: QueryCatalogueEntry[]
}

export type QueryConsoleProps = {
  /** Runs the SQL. Reject with a QueryConsoleError (or an Error) to show it; the signal aborts on Cancel. */
  onRun: (sql: string, opts: { signal: AbortSignal }) => Promise<QueryResult>
  /** Accessible name of the console and its editor. Default "SQL query". */
  label?: string
  /** The SQL (controlled). Pair with onChange. */
  value?: string
  /** Starting SQL when uncontrolled. */
  defaultValue?: string
  onChange?: (sql: string) => void
  /** Async completion (the catalogue on the server). Merged with `catalogue`. */
  complete?: (context: CodeCompletionContext) => Promise<CodeCompletion[] | null>
  /** A static catalogue to complete from: compartments, layers, tables, columns. Dots walk down it. */
  catalogue?: QueryCatalogueEntry[]
  /** Past queries, newest first. Adds the History tab. */
  history?: QueryHistoryEntry[]
  /** Kept queries. Adds the Saved tab. */
  saved?: SavedQuery[]
  /** Called when a history entry or saved query is loaded into the editor. */
  onPick?: (entry: QueryHistoryEntry | SavedQuery) => void
  /** Adds Save: a name and the SQL. */
  onSave?: (name: string, sql: string) => void
  /** Adds "Open in Studio": start a notebook from this query. */
  onOpenInStudio?: (sql: string) => void
  /** Adds Explain: the plan as Tree nodes. */
  onExplain?: (sql: string, opts: { signal: AbortSignal }) => Promise<TreeNode[]>
  /** File name for Export CSV, without ".csv". Default "query-result". */
  csvName?: string
  /** Editor height. Default 160. */
  editorHeight?: number | string
  /** Height of the result area (grid, chart, plan, lists). Default 320. */
  resultHeight?: number | string
  className?: string
}

/* ---- Pure helpers -------------------------------------------------------- */

/**
 * CSV with the marking as its first line ("# OFFICIAL-SENSITIVE // MARITIME"),
 * then exportCsv's heading row and rows (RFC 4180, CRLF, formulas defused).
 * Line breaks in the marking become spaces, so it stays one line.
 */
export function markedCsv<T>(marking: string, rows: T[], columns: DataGridColumn<T>[]): string {
  return `# ${marking.replace(/[\r\n]+/g, ' ').trim().toUpperCase()}\r\n${exportCsv(rows, columns)}`
}

const NOT_FOUND = 'Table or column not found. Check the name, or pick it from the catalogue.'

/** Any rejection as a QueryConsoleError. 'not-found' and 'no-access' read the same. */
function toConsoleError(e: unknown): QueryConsoleError {
  const raw: QueryConsoleError =
    e instanceof Error ? { message: e.message } :
    e && typeof e === 'object' && typeof (e as QueryConsoleError).message === 'string' ? (e as QueryConsoleError) :
    { message: 'The query could not be run.' }
  if (raw.reason === 'not-found' || raw.reason === 'no-access') return { message: NOT_FOUND, position: raw.position }
  return raw
}

const NUMERIC = /^(TINYINT|SMALLINT|INT|INTEGER|BIGINT|HUGEINT|UTINYINT|USMALLINT|UINTEGER|UBIGINT|INT\d|FLOAT\d?|REAL|DOUBLE|DECIMAL|NUMERIC)\b/i
const TEMPORAL = /^(DATE|TIME|TIMESTAMP|TIMESTAMPTZ|DATETIME)\b/i

function fieldsOf(result: QueryResult): ChartField[] {
  const guessed = new Map(inferFields(result.rows as Record<string, unknown>[]).map((f) => [f.name, f.type]))
  return result.columns.map((c) => ({
    name: c.name,
    type: c.type ? (NUMERIC.test(c.type) ? 'number' : TEMPORAL.test(c.type) ? 'date' : 'string') : (guessed.get(c.name) ?? 'string'),
  }))
}

const count = (n: number) => n.toLocaleString('en-GB')
const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`

/** "48,213 rows", "First 1,000 of 48,213 rows", "First 1,000 rows (more not counted)". */
function rowsText(r: QueryResult) {
  const n = r.rows.length
  if (!r.capped) return plural(n, 'row')
  return r.total != null ? `First ${count(n)} of ${plural(r.total, 'row')}` : `First ${plural(n, 'row')} (more not counted)`
}

const seconds = (ms: number) => (ms < 60000 ? `${(ms / 1000).toFixed(1)}s` : formatDuration(ms / 1000))

function cellText(v: DataGridValue): ReactNode {
  if (v == null) return <span className="text-fg-subtle italic">null</span>
  if (v instanceof Date) return formatUtc(v, { time: true, seconds: true })
  if (typeof v === 'number') return v.toLocaleString('en-GB', { maximumFractionDigits: 6 })
  return String(v)
}

/* ---- SQL highlighting ---------------------------------------------------- */

const KEYWORDS = new Set(
  ('select from where and or not in is null as on join left right inner outer full cross using group by order having limit offset ' +
    'distinct union all except intersect with case when then else end asc desc between like ilike exists cast true false ' +
    'insert update delete into values set create table view drop alter explain describe show over partition window qualify filter interval')
    .split(' '),
)

/** A small SQL tokenizer: keywords, strings, quoted names, numbers, -- and block comments, operators. */
const tokenizeSql: CodeTokenizer = (line, state) => {
  const tokens: CodeToken[] = []
  let i = 0
  let inBlock = state === 'block'
  while (i < line.length) {
    if (inBlock) {
      const end = line.indexOf('*/', i)
      const stop = end < 0 ? line.length : end + 2
      tokens.push({ start: i, end: stop, kind: 'comment' })
      i = stop
      if (end >= 0) inBlock = false
      continue
    }
    const rest = line.slice(i)
    let m: RegExpMatchArray | null
    if (rest.startsWith('--')) { tokens.push({ start: i, end: line.length, kind: 'comment' }); break }
    if (rest.startsWith('/*')) { inBlock = true; continue }
    if ((m = rest.match(/^'(?:[^']|'')*'?/))) tokens.push({ start: i, end: i + m[0].length, kind: 'string' })
    else if ((m = rest.match(/^"(?:[^"]|"")*"?/))) tokens.push({ start: i, end: i + m[0].length, kind: 'name' })
    else if ((m = rest.match(/^\d+(\.\d+)?([eE][+-]?\d+)?/))) tokens.push({ start: i, end: i + m[0].length, kind: 'number' })
    else if ((m = rest.match(/^[A-Za-z_][\w$]*/))) {
      const word = m[0].toLowerCase()
      const isCall = line[i + m[0].length] === '('
      if (KEYWORDS.has(word)) tokens.push({ start: i, end: i + m[0].length, kind: 'keyword' })
      else if (isCall) tokens.push({ start: i, end: i + m[0].length, kind: 'function' })
    } else if ((m = rest.match(/^(<>|<=|>=|!=|\|\||::|[-+*/%=<>])/))) tokens.push({ start: i, end: i + m[0].length, kind: 'operator' })
    else if ((m = rest.match(/^[(),;.]/))) tokens.push({ start: i, end: i + 1, kind: 'punctuation' })
    i += m ? m[0].length : 1
  }
  return { tokens, state: inBlock ? 'block' : null }
}

/* ---- Completion from a static catalogue ---------------------------------- */

const KIND_ICON: Record<QueryCatalogueEntry['kind'], string> = { compartment: 'module', schema: 'module', table: 'class', column: 'property' }
const KIND_WORD: Record<QueryCatalogueEntry['kind'], string> = { compartment: 'compartment', schema: 'layer', table: 'table', column: 'column' }

/** Completions for the dotted path before the cursor: "maritime.marts.p" offers the tables of maritime.marts. */
export function catalogueCompletions(catalogue: QueryCatalogueEntry[], ctx: Pick<CodeCompletionContext, 'text' | 'word'>): CodeCompletion[] {
  const before = ctx.text.slice(0, ctx.word.from)
  const path = (before.match(/(?:[A-Za-z_][\w$]*\.)+$/)?.[0] ?? '').split('.').filter(Boolean)
  let level: QueryCatalogueEntry[] | undefined = catalogue
  for (const seg of path) level = level?.find((e) => e.name.toLowerCase() === seg.toLowerCase())?.children
  if (!level) return []
  const typed = ctx.word.text.toLowerCase()
  return level
    .filter((e) => e.name.toLowerCase().startsWith(typed))
    .map((e) => ({ label: e.name, kind: KIND_ICON[e.kind], detail: e.type ?? KIND_WORD[e.kind], info: e.description }))
}

/* ---- Selection ----------------------------------------------------------- */

/*
 * CodeEditor exposes no selection or handle, so the console reads the
 * selection from CodeMirror's own state with EditorView.findFromDOM (public
 * CodeMirror API). The import is dynamic so CodeMirror stays in its lazy chunk.
 */
let viewClass: typeof EditorView | undefined
const loadViewClass = () => import('@codemirror/view').then((m) => (viewClass = m.EditorView))

function viewIn(host: HTMLElement | null): EditorView | null {
  const el = host?.querySelector<HTMLElement>('.cm-editor')
  return el && viewClass ? viewClass.findFromDOM(el) : null
}

function selectedText(host: HTMLElement | null) {
  const view = viewIn(host)
  if (!view) return ''
  const r = view.state.selection.main
  return r.empty ? '' : view.state.sliceDoc(r.from, r.to)
}

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

function writeClipboard(text: string) {
  return navigator.clipboard?.writeText ? navigator.clipboard.writeText(text).catch(() => undefined) : Promise.resolve()
}

/* ---- Component ----------------------------------------------------------- */

type View = 'table' | 'bar' | 'line'
type Outcome =
  | { kind: 'idle' }
  | { kind: 'running'; started: number; what: 'query' | 'selection' | 'plan' }
  | { kind: 'done'; result: QueryResult; ms: number }
  | { kind: 'plan'; nodes: TreeNode[] }
  | { kind: 'error'; error: QueryConsoleError }
  | { kind: 'cancelled'; ms: number }

type GridRow = { key: string; row: QueryRow }

/**
 * SQL editor and results: the pattern for asking the lake a question. See the
 * file comment for what it holds; the app supplies `onRun` and, if it has
 * them, completion, history, saved queries, Explain and Open in Studio.
 */
export function QueryConsole({
  onRun, label = 'SQL query', value, defaultValue = '', onChange, complete, catalogue, history, saved, onPick, onSave,
  onOpenInStudio, onExplain, csvName = 'query-result', editorHeight = 160, resultHeight = 320, className,
}: QueryConsoleProps) {
  const [own, setOwn] = useState(defaultValue)
  const sql = value ?? own
  const setSql = useCallback((next: string) => {
    if (value === undefined) setOwn(next)
    onChange?.(next)
  }, [value, onChange])

  const host = useRef<HTMLDivElement>(null)
  const [hasSelection, setHasSelection] = useState(false)
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'idle' })
  const [tab, setTab] = useState<'results' | 'history' | 'saved'>('results')
  const [view, setView] = useState<View>('table')
  const [active, setActive] = useState<GridRow | undefined>()
  const [announce, setAnnounce] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const abort = useRef<AbortController | null>(null)
  const seq = useRef(0)

  // Read the selection after CodeMirror has taken the browser's selection in.
  useEffect(() => {
    let alive = true
    loadViewClass().then(() => alive && setHasSelection(!!selectedText(host.current)))
    let timer: ReturnType<typeof setTimeout> | undefined
    const check = () => {
      clearTimeout(timer)
      timer = setTimeout(() => alive && setHasSelection(!!selectedText(host.current)), 0)
    }
    document.addEventListener('selectionchange', check)
    const el = host.current
    el?.addEventListener('keyup', check)
    el?.addEventListener('pointerup', check)
    return () => {
      alive = false
      clearTimeout(timer)
      document.removeEventListener('selectionchange', check)
      el?.removeEventListener('keyup', check)
      el?.removeEventListener('pointerup', check)
    }
  }, [])

  // The elapsed time ticks while running (a clock, not a refetch).
  const running = outcome.kind === 'running'
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(t)
  }, [running])

  useEffect(() => () => abort.current?.abort(), [])

  const start = useCallback(async (what: 'run' | 'plan', whole: string) => {
    if (abort.current) return
    const picked = selectedText(host.current)
    const text = (picked || whole).trim()
    if (!text) return
    const ac = new AbortController()
    abort.current = ac
    const token = ++seq.current
    const started = Date.now()
    setNow(started)
    setTab('results')
    setActive(undefined)
    setOutcome({ kind: 'running', started, what: what === 'plan' ? 'plan' : picked ? 'selection' : 'query' })
    setAnnounce(what === 'plan' ? 'Explaining query' : picked ? 'Running selection' : 'Running query')
    try {
      if (what === 'plan') {
        const nodes = await onExplain!(text, { signal: ac.signal })
        if (token !== seq.current) return
        setOutcome({ kind: 'plan', nodes })
        setAnnounce('Plan ready')
      } else {
        const result = await onRun(text, { signal: ac.signal })
        if (token !== seq.current) return
        setOutcome({ kind: 'done', result, ms: result.durationMs ?? Date.now() - started })
        setAnnounce(`${rowsText(result)}. Marked ${result.marking.toUpperCase()}`)
      }
    } catch (e) {
      if (token !== seq.current || ac.signal.aborted) return
      const error = toConsoleError(e)
      setOutcome({ kind: 'error', error })
      setAnnounce('')
    } finally {
      if (token === seq.current) abort.current = null
    }
  }, [onRun, onExplain])

  const run = useCallback((whole: string) => void start('run', whole), [start])

  const cancel = () => {
    if (!abort.current || outcome.kind !== 'running') return
    seq.current++
    abort.current.abort()
    abort.current = null
    setOutcome({ kind: 'cancelled', ms: Date.now() - outcome.started })
    setAnnounce('Query cancelled')
  }

  const completeAll = useMemo(() => {
    if (!complete && !catalogue) return undefined
    return async (ctx: CodeCompletionContext) => {
      const fromCatalogue = catalogue ? catalogueCompletions(catalogue, ctx) : []
      const fromApp = complete ? ((await complete(ctx)) ?? []) : []
      const seen = new Set<string>()
      const all = [...fromApp, ...fromCatalogue].filter((c) => !seen.has(c.label) && (seen.add(c.label), true))
      return all.length ? all : null
    }
  }, [complete, catalogue])

  const load = (entry: QueryHistoryEntry | SavedQuery) => {
    setSql(entry.sql)
    onPick?.(entry)
    setTab('results')
    setAnnounce('Query loaded into the editor')
    requestAnimationFrame(() => viewIn(host.current)?.focus())
  }

  const result = outcome.kind === 'done' ? outcome.result : undefined

  /* Grid columns: the name with its type in the header; value for copy and CSV. */
  const gridColumns = useMemo<DataGridColumn<GridRow>[]>(() => (result?.columns ?? []).map((c) => {
    const numeric = !!c.type && NUMERIC.test(c.type)
    return {
      key: c.name,
      name: c.name,
      header: (
        <span className="flex min-w-0 items-baseline gap-1.5">
          <Truncated><span className="truncate">{c.name}</span></Truncated>
          {c.type && <span className="font-mono text-2xs font-normal text-fg-subtle">{c.type.toLowerCase()}</span>}
        </span>
      ),
      value: (r) => r.row[c.name],
      sort: (r) => r.row[c.name],
      cell: (r) => cellText(r.row[c.name]),
      align: numeric ? 'right' : 'left',
      // Room for the name and its type, so neither is cut off at first; people can drag it.
      width: Math.max(numeric ? 120 : 160, Math.min(320, (c.name.length + (c.type?.length ?? 0)) * 8 + 56)),
    }
  }), [result])
  const gridRows = useMemo<GridRow[]>(() => (result?.rows ?? []).map((row, i) => ({ key: String(i), row })), [result])

  /* Chart quick view: a text or date column and a number column. */
  const fields = useMemo(() => (result ? fieldsOf(result) : []), [result])
  const xs = fields.filter((f) => f.type === 'string' || f.type === 'date')
  const ys = fields.filter((f) => f.type === 'number')
  const canChart = xs.length > 0 && ys.length > 0 && (result?.rows.length ?? 0) > 0
  const [xName, setXName] = useState<string | null>(null)
  const [yName, setYName] = useState<string | null>(null)
  useEffect(() => {
    setXName(null)
    setYName(null)
    setView('table')
  }, [result])
  const x = xs.find((f) => f.name === xName) ?? xs.find((f) => f.type === 'date') ?? xs[0]
  const y = ys.find((f) => f.name === yName) ?? ys[0]
  const chart = useMemo(() => {
    if (!result || !canChart || view === 'table' || !x || !y) return null
    const spec: ChartSpec = { kind: view, x: x.name, y: [y.name], aggregate: 'sum', sort: view === 'line' || x.type === 'date' ? 'x' : 'value-desc', limit: view === 'bar' ? 30 : undefined }
    const rows = result.rows as Record<string, unknown>[]
    try {
      return { option: chartOption(rows, spec), label: describeChart(spec, rows) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'This chart cannot be drawn from these columns.' }
    }
  }, [result, canChart, view, x, y])

  const downloads = useDownload()
  const exportResult = () => {
    if (!result) return
    const n = gridRows.length
    void downloads.save(`${csvName}.csv`, markedCsv(result.marking, gridRows, gridColumns), 'text/csv;charset=utf-8').then((r) => { if (!r.error) setAnnounce(`Exported ${plural(n, 'row')} as CSV`) })
  }
  const copy = (text: string, what: string) => {
    void writeClipboard(text)
    setAnnounce(`Copied ${what}`)
  }

  const runKeys = isMac() ? '⌘ Enter' : 'Ctrl Enter'
  const tabs = [
    { value: 'results' as const, label: 'Results', icon: Table2 },
    ...(history ? [{ value: 'history' as const, label: 'History', icon: History, count: history.length }] : []),
    ...(saved ? [{ value: 'saved' as const, label: 'Saved', icon: Star, count: saved.length }] : []),
  ]

  return (
    <section aria-label={label} className={clsx('flex min-w-0 flex-col gap-2', className)}>
      <div ref={host}>
        <CodeEditor
          aria-label={label}
          language="sql"
          tokenize={tokenizeSql}
          value={sql}
          onChange={setSql}
          onRunInPlace={run}
          onRun={run}
          onEscape={running ? cancel : undefined}
          complete={completeAll}
          placeholder="SELECT … FROM compartment.layer.table"
          height={editorHeight}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Query actions">
        {running ? (
          <Button variant="secondary" intent="danger" icon={Square} onClick={cancel}>Cancel</Button>
        ) : (
          <Button intent="primary" icon={Play} onClick={() => run(sql)} disabled={!sql.trim()} aria-keyshortcuts={isMac() ? 'Meta+Enter' : 'Control+Enter'}>
            {hasSelection ? 'Run selection' : 'Run'}
          </Button>
        )}
        {running ? (
          <span className="text-xs text-fg-muted tabular-nums" aria-hidden>
            {outcome.what === 'plan' ? 'Explaining…' : 'Running…'} {seconds(now - outcome.started)}
          </span>
        ) : (
          <span className="hidden text-2xs text-fg-subtle sm:inline"><Kbd>{runKeys}</Kbd> to run</span>
        )}
        <span className="flex-1" />
        {onExplain && <Button variant="minimal" icon={ListTree} disabled={running || !sql.trim()} onClick={() => void start('plan', sql)}>Explain</Button>}
        {onSave && <SaveButton sql={sql} onSave={(name) => { onSave(name, sql); setAnnounce(`Saved as ${name}`) }} />}
        {onOpenInStudio && <Button variant="minimal" icon={NotebookPen} disabled={!sql.trim()} onClick={() => onOpenInStudio(sql)}>Open in Studio</Button>}
      </div>

      <div role="status" aria-live="polite" className="sr-only">{announce}</div>
      {downloads.alert}

      <Tabs tabs={tabs} value={tab} onValueChange={setTab} className="rounded-sm border border-line bg-surface-1">
        <TabPanel value="results" className="flex flex-col">
          <ResultArea
            outcome={outcome}
            now={now}
            height={resultHeight}
            view={view}
            setView={setView}
            canChart={canChart}
            chart={chart}
            xs={xs}
            ys={ys}
            x={x?.name}
            y={y?.name}
            setX={setXName}
            setY={setYName}
            gridColumns={gridColumns}
            gridRows={gridRows}
            active={active}
            setActive={setActive}
            onExport={downloads.off ? undefined : exportResult}
            onCopy={copy}
            onCopied={(what) => setAnnounce(`Copied ${what}`)}
          />
        </TabPanel>
        {history && (
          <TabPanel value="history">
            <QueryList height={resultHeight} label="Query history" empty="No queries run yet.">
              {history.map((h) => (
                <QueryListItem key={h.id} sql={h.sql} onLoad={() => load(h)} loadLabel={`Load query run ${formatUtc(h.at, { time: true })}`}>
                  <time dateTime={new Date(h.at).toISOString()}>{formatUtc(h.at, { time: true })}</time>
                  {h.durationMs != null && <span>{seconds(h.durationMs)}</span>}
                  {h.rows != null && <span>{plural(h.rows, 'row')}</span>}
                  {h.scope?.length ? <span>{h.scope.join(', ')}</span> : null}
                  {h.failed && <span className="inline-flex items-center gap-1 text-danger-text"><CircleAlert size={12} aria-hidden />Failed</span>}
                </QueryListItem>
              ))}
            </QueryList>
          </TabPanel>
        )}
        {saved && (
          <TabPanel value="saved">
            <QueryList height={resultHeight} label="Saved queries" empty="No saved queries yet.">
              {saved.map((s) => (
                <QueryListItem key={s.id} name={s.name} sql={s.sql} onLoad={() => load(s)} loadLabel={`Load ${s.name}`}>
                  {s.scope?.length ? <span>{s.scope.join(', ')}</span> : null}
                </QueryListItem>
              ))}
            </QueryList>
          </TabPanel>
        )}
      </Tabs>
    </section>
  )
}

/* ---- Parts --------------------------------------------------------------- */

function ResultArea({
  outcome, now, height, view, setView, canChart, chart, xs, ys, x, y, setX, setY, gridColumns, gridRows, active, setActive, onExport, onCopy, onCopied,
}: {
  outcome: Outcome
  now: number
  height: number | string
  view: View
  setView: (v: View) => void
  canChart: boolean
  chart: { option: Record<string, unknown>; label: string } | { error: string } | null
  xs: ChartField[]
  ys: ChartField[]
  x?: string
  y?: string
  setX: (v: string) => void
  setY: (v: string) => void
  gridColumns: DataGridColumn<GridRow>[]
  gridRows: GridRow[]
  active?: GridRow
  setActive: (r: GridRow | undefined) => void
  onExport?: () => void
  onCopy: (text: string, what: string) => void
  onCopied: (what: string) => void
}) {
  const box = (children: ReactNode) => <div className="flex items-center justify-center p-4 text-xs text-fg-muted" style={{ minHeight: height }}>{children}</div>

  if (outcome.kind === 'idle') return box('Write a query and run it. Results show here.')
  if (outcome.kind === 'running') return box(<span className="tabular-nums">{outcome.what === 'plan' ? 'Explaining…' : 'Running…'} {seconds(now - outcome.started)}</span>)
  if (outcome.kind === 'cancelled') return box(`Query cancelled after ${seconds(outcome.ms)}.`)
  if (outcome.kind === 'error') {
    const { error } = outcome
    return (
      <div className="p-2">
        <Callout intent="danger" title="The query did not run">
          <p>{error.message}</p>
          {error.position && <p className="mt-1">Line {error.position.line}, column {error.position.column}.</p>}
        </Callout>
      </div>
    )
  }
  if (outcome.kind === 'plan') {
    return (
      <div className="flex flex-col">
        <div className="flex h-header items-center border-b border-line px-2 text-xs font-medium text-fg">Query plan</div>
        <Tree label="Query plan" nodes={outcome.nodes} selectionMode="none" defaultExpanded={allIds(outcome.nodes)} className="p-1" />
      </div>
    )
  }

  const { result, ms } = outcome
  const valueCols = gridColumns
  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-2 py-1.5 text-xs">
        <MarkingTag marking={result.marking} />
        <span className="font-medium text-fg">{rowsText(result)}</span>
        <span className="text-fg-muted">in {seconds(ms)}</span>
        {result.tables?.length ? <Truncated><span className="min-w-0 truncate text-fg-muted">Read <span className="font-mono">{result.tables.join(', ')}</span></span></Truncated> : null}
        <span className="flex-1" />
        {canChart && (
          <ButtonGroup>
            <Button size="sm" variant="secondary" icon={Table2} active={view === 'table'} onClick={() => setView('table')}>Table</Button>
            <Button size="sm" variant="secondary" icon={ChartColumn} active={view === 'bar'} onClick={() => setView('bar')}>Bar</Button>
            <Button size="sm" variant="secondary" icon={ChartLine} active={view === 'line'} onClick={() => setView('line')}>Line</Button>
          </ButtonGroup>
        )}
        {view === 'table' && active && (
          <>
            <Button size="sm" variant="secondary" icon={Copy} onClick={() => onCopy(valueCols.map((c) => pasteCell(active.row[c.key])).join('\t'), 'row')}>Copy row</Button>
            <Menu trigger={<Button size="sm" variant="secondary" icon={Copy}>Copy value</Button>}>
              {valueCols.map((c) => (
                <MenuItem key={c.key} onClick={() => onCopy(pasteCell(active.row[c.key]), `${c.key} value`)}>{c.key}</MenuItem>
              ))}
            </Menu>
          </>
        )}
        {onExport && <Button size="sm" variant="secondary" icon={Download} onClick={onExport} disabled={!gridRows.length}>Export CSV</Button>}
      </div>
      {view !== 'table' && chart ? (
        <div className="flex flex-col gap-2 p-2">
          <div className="flex flex-wrap items-center gap-2 text-2xs text-fg-muted">
            {xs.length > 1 && <Select label="Along the bottom" size="sm" items={xs.map((f) => ({ value: f.name, label: f.name }))} value={x ?? null} onValueChange={setX} />}
            {ys.length > 1 && <Select label="Measure" size="sm" items={ys.map((f) => ({ value: f.name, label: f.name }))} value={y ?? null} onValueChange={setY} />}
            <span>Sum of {y} by {x}. Table shows every row.</span>
          </div>
          {'error' in chart ? <Callout intent="warning">{chart.error}</Callout> : <Chart option={chart.option} label={chart.label} height={height} />}
        </div>
      ) : (
        <div style={{ height }}>
          <DataGrid
            label="Query result"
            columns={gridColumns}
            rows={gridRows}
            rowKey={(r) => r.key}
            selectedKey={active?.key}
            onSelect={setActive}
            cellSelection
            onCopyCells={({ rows, columns }) => onCopied(plural(rows.length * columns.length, 'cell'))}
            surface={1}
            empty={<div className="p-4 text-xs text-fg-muted">The query returned no rows.</div>}
          />
        </div>
      )}
    </div>
  )
}

const allIds = (nodes: TreeNode[]): string[] => nodes.flatMap((n) => [n.id, ...allIds(n.children ?? [])])

function QueryList({ label, empty, height, children }: { label: string; empty: string; height: number | string; children: ReactNode[] }) {
  if (!children.length) return <div className="flex items-center justify-center p-4 text-xs text-fg-muted" style={{ minHeight: height }}>{empty}</div>
  return <ul aria-label={label} className="divide-y divide-line overflow-auto" style={{ maxHeight: height }}>{children}</ul>
}

function QueryListItem({ name, sql, onLoad, loadLabel, children }: { name?: string; sql: string; onLoad: () => void; loadLabel: string; children?: ReactNode }) {
  return (
    <li className="flex items-start gap-2 px-2 py-1.5">
      <div className="min-w-0 flex-1">
        {name && <div className="text-xs font-medium text-fg">{name}</div>}
        <Truncated><code className="line-clamp-2 font-mono text-2xs break-all whitespace-pre-wrap text-fg">{sql}</code></Truncated>
        <div className="mt-0.5 flex flex-wrap gap-x-2 text-2xs text-fg-muted">{children}</div>
      </div>
      <Button size="sm" variant="secondary" onClick={onLoad} aria-label={loadLabel}>Load</Button>
    </li>
  )
}

function SaveButton({ sql, onSave }: { sql: string; onSave: (name: string) => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const submit = () => {
    if (!name.trim()) return
    onSave(name.trim())
    setName('')
    setOpen(false)
  }
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label="Save query"
      align="end"
      className="w-64"
      trigger={<Button variant="secondary" icon={Save} disabled={!sql.trim()}>Save</Button>}
    >
      <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <Field label="Name">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Port calls by week" autoFocus />
        </Field>
        <div className="flex justify-end gap-1">
          <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
          <Button type="submit" intent="primary" disabled={!name.trim()}>Save</Button>
        </div>
      </form>
    </Popover>
  )
}
