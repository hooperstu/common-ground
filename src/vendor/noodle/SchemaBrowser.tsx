import { Truncated } from './Tooltip'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, Columns3, Copy, Database, Eye, KeyRound, Layers, Link2, Lock, Search, Table2, X } from 'lucide-react'
import clsx from 'clsx'
import { Tree, type TreeNode } from './Tree'
import { Table, type TableColumn } from './Table'
import { Tabs, TabPanel } from './Overlays'
import { TextInput } from './Input'
import { IconButton } from './Button'
import { Tag } from './Tag'
import { StatusTag } from './status'
import { Spinner } from './Spinner'
import { formatDateTime, relativeTime, useNow } from './time'

/* ---- Types ---------------------------------------------------------------- */

export type SchemaBrowserColumn = {
  name: string
  /** As your engine names it: string, integer, timestamp, varchar(32). */
  type: string
  description?: string
  nullable?: boolean
  key?: 'primary' | 'foreign'
}

export type SchemaBrowserTable = {
  /** Unique across the whole browser. */
  id: string
  name: string
  /** "marts.dim_assets": what Copy name copies and the detail heading shows. Defaults to `name`. */
  qualified?: string
  kind?: 'table' | 'view'
  description?: string
  rowCount?: number
  /** Last load. */
  updatedAt?: number | Date
  /** Older than it should be. Said in words, not colour alone. */
  stale?: boolean
  columns: SchemaBrowserColumn[]
}

export type SchemaBrowserGroup = {
  /** Unique across the whole browser. */
  id: string
  name: string
  description?: string
  /** 'source' (a warehouse, a database) or 'schema'. Sets the icon. */
  kind?: 'source' | 'schema'
  children: (SchemaBrowserGroup | SchemaBrowserTable)[]
  /**
   * 'denied': the person can see it exists but not open it (a compartment).
   * It shows a lock and "No access", can't be expanded, and its children are
   * never drawn or counted. Things they may not see at all are left out.
   */
  access?: 'granted' | 'denied'
}

export type ColumnProfile = { name: string; nulls: number; distinct: number; min?: unknown; max?: unknown; mean?: number }

const isGroup = (x: SchemaBrowserGroup | SchemaBrowserTable): x is SchemaBrowserGroup => 'children' in x

/* ---- Profiling --------------------------------------------------------------- */

const comparable = (v: unknown): number | string | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : v instanceof Date ? v.getTime() : typeof v === 'string' ? v : undefined

/**
 * A quick profile of some rows, per column: nulls (null or missing), distinct
 * non-null values, min and max (numbers, dates and text), and the mean when
 * every value is a number. `columns` defaults to every key seen.
 */
export function profileColumns(rows: Record<string, unknown>[], columns?: string[]): ColumnProfile[] {
  const names = columns ?? [...new Set(rows.flatMap((r) => Object.keys(r)))]
  return names.map((name) => {
    let nulls = 0
    let sum = 0
    let numbers = 0
    let others = 0
    let min: unknown
    let max: unknown
    let minK: number | string | undefined
    let maxK: number | string | undefined
    const seen = new Set<unknown>()
    for (const r of rows) {
      const v = r[name]
      if (v === null || v === undefined) { nulls++; continue }
      const k = comparable(v)
      seen.add(v instanceof Date ? `d:${v.getTime()}` : typeof v === 'object' ? JSON.stringify(v) : v)
      if (typeof v === 'number' && Number.isFinite(v)) { sum += v; numbers++ } else others++
      if (k === undefined) continue
      if (minK === undefined || (typeof k === typeof minK && k < minK)) { minK = k; min = v }
      if (maxK === undefined || (typeof k === typeof maxK && k > maxK)) { maxK = k; max = v }
    }
    const out: ColumnProfile = { name, nulls, distinct: seen.size }
    if (min !== undefined) { out.min = min; out.max = max }
    if (numbers > 0 && others === 0) out.mean = sum / numbers
    return out
  })
}

/* ---- Formatting ------------------------------------------------------------- */

const compact = new Intl.NumberFormat('en-GB', { notation: 'compact', maximumFractionDigits: 1 })
const plural = (n: number, one: string) => `${n.toLocaleString('en-GB')} ${one}${n === 1 ? '' : 's'}`

/** A cell value as text: dates as ISO (midnight as the day only), numbers grouped. */
function show(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) {
    const iso = v.toISOString()
    return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso.slice(0, 19).replace('T', ' ')
  }
  if (typeof v === 'number') return Number.isInteger(v) ? v.toLocaleString('en-GB') : v.toLocaleString('en-GB', { maximumFractionDigits: 4 })
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}
const Null = () => <span className="text-fg-subtle italic">null</span>

/* ---- Tree data ---------------------------------------------------------------- */

type NodeData =
  | { kind: 'group'; group: SchemaBrowserGroup }
  | { kind: 'table'; table: SchemaBrowserTable }
  | { kind: 'column'; table: SchemaBrowserTable; column: SchemaBrowserColumn }

/** Column node ids: Tree falls back to the part before "::" when a collapsed parent hides the focused row. */
const columnId = (t: SchemaBrowserTable, c: SchemaBrowserColumn) => `${t.id}::${c.name}`

/** The sources with only what matches `q` (by name): a matching group or table keeps everything under it. */
function filterSources(groups: SchemaBrowserGroup[], q: string): SchemaBrowserGroup[] {
  if (!q) return groups
  const hit = (s: string) => s.toLowerCase().includes(q)
  const walk = (g: SchemaBrowserGroup): SchemaBrowserGroup | null => {
    if (hit(g.name)) return g
    const children = g.children.flatMap((c): (SchemaBrowserGroup | SchemaBrowserTable)[] => {
      if (isGroup(c)) { const x = walk(c); return x ? [x] : [] }
      if (hit(c.name) || (c.qualified && hit(c.qualified))) return [c]
      const cols = c.columns.filter((col) => hit(col.name))
      return cols.length ? [{ ...c, columns: cols }] : []
    })
    return children.length ? { ...g, children } : null
  }
  return groups.flatMap((g) => walk(g) ?? [])
}

function withoutDenied(groups: SchemaBrowserGroup[]): SchemaBrowserGroup[] {
  return groups.map((g) => (g.access === 'denied' ? { ...g, children: [] } : { ...g, children: g.children.map((c) => (isGroup(c) ? withoutDenied([c])[0] : c)) }))
}

function count(groups: SchemaBrowserGroup[]) {
  let tables = 0
  let columns = 0
  const walk = (g: SchemaBrowserGroup) => g.children.forEach((c) => { if (isGroup(c)) walk(c); else { tables++; columns += c.columns.length } })
  groups.forEach(walk)
  return { tables, columns }
}

/** Every table by id, from the unfiltered sources (so the detail shows all columns while searching). */
function indexTables(groups: SchemaBrowserGroup[]) {
  const map = new Map<string, SchemaBrowserTable>()
  const walk = (g: SchemaBrowserGroup) => g.children.forEach((c) => (isGroup(c) ? walk(c) : map.set(c.id, c)))
  groups.forEach(walk)
  return map
}

function toNodes(groups: SchemaBrowserGroup[], searching: boolean): TreeNode<NodeData>[] {
  const table = (t: SchemaBrowserTable): TreeNode<NodeData> => ({
    id: t.id,
    label: t.name,
    icon: t.kind === 'view' ? Eye : Table2,
    data: { kind: 'table', table: t },
    meta: (t.stale || t.rowCount !== undefined) && (
      <>
        <span className="sr-only">, </span>
        {t.stale && <span className="text-warning-text">stale{t.rowCount !== undefined ? ' · ' : ''}</span>}
        {t.rowCount !== undefined && <span title={`${plural(t.rowCount, 'row')}`}>{compact.format(t.rowCount)}</span>}
      </>
    ),
    children: t.columns.map((c) => ({
      id: columnId(t, c),
      label: c.name,
      icon: c.key === 'primary' ? KeyRound : c.key === 'foreign' ? Link2 : Columns3,
      data: { kind: 'column', table: t, column: c },
      meta: <><span className="sr-only">, </span><span className="font-mono">{c.type}</span></>,
    })),
  })
  const group = (g: SchemaBrowserGroup): TreeNode<NodeData> => g.access === 'denied' ? ({
    id: g.id,
    label: g.name,
    icon: Lock,
    data: { kind: 'group', group: g },
    meta: <><span className="sr-only">, </span>No access</>,
    hasChildren: false,
    disabled: true,
  }) : ({
    id: g.id,
    label: g.name,
    icon: g.kind === 'source' ? Database : Layers,
    data: { kind: 'group', group: g },
    meta: searching ? undefined : g.children.length.toLocaleString('en-GB'),
    children: g.children.map((c) => (isGroup(c) ? group(c) : table(c))),
  })
  return groups.map(group)
}

/** Ids of every group and table: what search expands. */
function branchIds(groups: SchemaBrowserGroup[]) {
  const ids = new Set<string>()
  const walk = (g: SchemaBrowserGroup) => { ids.add(g.id); g.children.forEach((c) => (isGroup(c) ? walk(c) : ids.add(c.id))) }
  groups.forEach(walk)
  return ids
}
/** Sources and schemas open, tables closed: the default view. */
function groupIds(groups: SchemaBrowserGroup[]) {
  const ids = new Set<string>()
  const walk = (g: SchemaBrowserGroup) => { ids.add(g.id); g.children.forEach((c) => isGroup(c) && walk(c)) }
  groups.forEach(walk)
  return ids
}

/* ---- Component ------------------------------------------------------------------ */

type Tab = 'columns' | 'preview' | 'profile'
type Preview = { id: string; state: 'loading' } | { id: string; state: 'done'; rows: Record<string, unknown>[] } | { id: string; state: 'error'; message: string }

/**
 * A data catalogue in a side panel: sources › schemas › tables › columns, with
 * search over table and column names, row counts and freshness, and the
 * selected table's columns, a preview of its rows and a quick profile.
 * Built on Tree, so it keeps the tree keys; Enter (or double-click) on a table
 * calls `onActivate` ("query this").
 */
export function SchemaBrowser({
  sources: given, label = 'Data', selected: selectedProp, onSelect, onActivate, tableActions, columnActions, preview, className,
}: {
  sources: SchemaBrowserGroup[]
  /** Accessible name of the tree. */
  label?: string
  /** The selected table's id (controlled). */
  selected?: string | null
  onSelect?: (table: SchemaBrowserTable) => void
  /** Enter or double-click on a table, e.g. open a query on it. */
  onActivate?: (table: SchemaBrowserTable) => void
  /** Buttons in the detail header for the selected table. */
  tableActions?: (table: SchemaBrowserTable) => ReactNode
  /** Buttons at the end of each row on the Columns tab. */
  columnActions?: (table: SchemaBrowserTable, column: SchemaBrowserColumn) => ReactNode
  /** The first rows of a table, for the Preview and Profile tabs. Without it, those tabs are hidden. */
  preview?: (table: SchemaBrowserTable) => Record<string, unknown>[] | Promise<Record<string, unknown>[]>
  /** Size (give it a height) and layout. */
  className?: string
}) {
  // A group the person can't open keeps no children: nothing inside it is searched, counted or drawn.
  const sources = useMemo(() => withoutDenied(given), [given])
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const filtered = useMemo(() => filterSources(sources, q), [sources, q])
  const nodes = useMemo(() => toNodes(filtered, !!q), [filtered, q])
  const tables = useMemo(() => indexTables(sources), [sources])
  const found = useMemo(() => (q ? count(filtered) : null), [filtered, q])

  /* Expansion: the user's own when not searching; everything that matched while searching. */
  const [open, setOpen] = useState<ReadonlySet<string>>(() => groupIds(sources))
  const [searchOpen, setSearchOpen] = useState<{ q: string; ids: ReadonlySet<string> } | null>(null)
  const autoOpen = useMemo(() => branchIds(filtered), [filtered])
  const expanded = !q ? open : searchOpen?.q === q ? searchOpen.ids : autoOpen

  /* Selection: a table, or a column (whose table then shows). */
  const [ownNode, setOwnNode] = useState<string | null>(null)
  const nodeTableId = (id: string | null) => (id === null ? null : tables.has(id) ? id : id.includes('::') ? id.slice(0, id.lastIndexOf('::')) : null)
  const tableId = selectedProp !== undefined ? selectedProp : nodeTableId(ownNode)
  const treeSelected = selectedProp !== undefined && nodeTableId(ownNode) !== selectedProp ? selectedProp : ownNode
  const table = tableId ? tables.get(tableId) ?? null : null

  const [tab, setTab] = useState<Tab>('columns')
  const tabs: { value: Tab; label: string; count?: number }[] = [{ value: 'columns', label: 'Columns', count: table?.columns.length }]
  if (preview) tabs.push({ value: 'preview', label: 'Preview' }, { value: 'profile', label: 'Profile' })
  const shownTab: Tab = tabs.some((t) => t.value === tab) ? tab : 'columns'

  /* Preview rows: loaded when Preview or Profile is first shown for a table. */
  const [rows, setRows] = useState<Preview | null>(null)
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const previewRef = useRef(preview)
  previewRef.current = preview
  const request = useRef<object | null>(null)
  const wantId = table && preview && shownTab !== 'columns' ? table.id : null
  useEffect(() => {
    const t = wantId ? tables.get(wantId) : undefined
    const load = previewRef.current
    if (!t || !load || rowsRef.current?.id === t.id) return
    // Only the latest request lands: an older, slower one is dropped.
    const token = {}
    request.current = token
    setRows({ id: t.id, state: 'loading' })
    Promise.resolve()
      .then(() => load(t))
      .then((r) => { if (request.current === token) setRows({ id: t.id, state: 'done', rows: r }) })
      .catch((e: unknown) => { if (request.current === token) setRows({ id: t.id, state: 'error', message: e instanceof Error ? e.message : 'Couldn’t load the preview' }) })
  }, [wantId, tables])
  const current = rows && table && rows.id === table.id ? rows : null

  const now = useNow()
  const [copied, setCopied] = useState(false)
  const [announce, setAnnounce] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = (t: SchemaBrowserTable) => {
    const text = t.qualified ?? t.name
    void navigator.clipboard?.writeText(text).catch(() => {})
    setCopied(true)
    setAnnounce(`Copied ${text}`)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), 1500)
  }

  const onSelectedChange = (next: Set<string>) => {
    const id = [...next][0] ?? null
    setOwnNode(id)
    const t = tables.get(nodeTableId(id) ?? '')
    if (t && t.id !== tableId) onSelect?.(t)
  }

  return (
    <div className={clsx('flex min-h-0 flex-col text-xs', className)}>
      <div className="shrink-0 p-2">
        <TextInput
          size="sm"
          leftIcon={Search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape' && query) { e.preventDefault(); e.stopPropagation(); setQuery('') } }}
          placeholder="Search tables and columns"
          aria-label={`Search ${label}`}
          rightElement={query ? <IconButton size="sm" label="Clear search" icon={X} tooltip={false} onClick={() => setQuery('')} /> : undefined}
        />
      </div>
      <div role="status" aria-live="polite" className={clsx('shrink-0 px-2 text-2xs text-fg-muted', !found && 'sr-only')}>
        {found ? (found.tables || found.columns ? `${plural(found.tables, 'table')}, ${plural(found.columns, 'column')} match` : 'Nothing matches') : announce}
      </div>
      <Tree<NodeData>
        label={label}
        nodes={nodes}
        expanded={expanded}
        onExpandedChange={(next) => (q ? setSearchOpen({ q, ids: next }) : setOpen(next))}
        selected={treeSelected ? new Set([treeSelected]) : new Set()}
        onSelectedChange={onSelectedChange}
        onActivate={(n) => { const t = n.data?.kind === 'table' ? n.data.table : n.data?.kind === 'column' ? n.data.table : null; if (t) onActivate?.(tables.get(t.id) ?? t) }}
        empty={<p className="px-3 py-2 text-fg-muted">{q ? `No table or column matches “${query.trim()}”.` : 'No sources.'}</p>}
        className="min-h-24 flex-1 px-1"
      />
      {table && (
        <section aria-label={`Table ${table.qualified ?? table.name}`} className="flex max-h-[60%] min-h-0 shrink-0 flex-col border-t border-line">
          <header className="flex shrink-0 flex-col gap-1 px-2 pt-2">
            <div className="flex items-center gap-1">
              {table.kind === 'view' ? <Eye size={14} aria-hidden className="shrink-0 text-fg-muted" /> : <Table2 size={14} aria-hidden className="shrink-0 text-fg-muted" />}
              <Truncated><h3 className="min-w-0 flex-1 truncate font-mono text-xs font-semibold text-fg">{table.qualified ?? table.name}</h3></Truncated>
              <IconButton size="sm" label={copied ? 'Copied' : 'Copy name'} icon={copied ? Check : Copy} onClick={() => copy(table)} />
              {tableActions?.(table)}
            </div>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-2xs text-fg-muted">
              {table.kind && <span>{table.kind === 'view' ? 'View' : 'Table'}</span>}
              {table.rowCount !== undefined && <span data-numeric>{plural(table.rowCount, 'row')}</span>}
              {table.updatedAt !== undefined && (() => {
                const at = new Date(table.updatedAt)
                return <span>Updated <time dateTime={at.toISOString()} title={formatDateTime(at)}>{relativeTime(at, now)}</time></span>
              })()}
              {table.stale && <StatusTag status="stale" />}
            </p>
            {table.description && <p className="text-2xs text-fg-muted">{table.description}</p>}
          </header>
          <Tabs tabs={tabs} value={shownTab} onValueChange={setTab} className="min-h-0 flex-1">
            <TabPanel value="columns" className="overflow-auto">
              <ul aria-label={`Columns of ${table.name}`} className="divide-y divide-line">
                {table.columns.map((c) => (
                  <li key={c.name} className="flex items-start gap-2 px-2 py-1.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="font-mono text-fg">{c.name}</span>
                        <span className="font-mono text-2xs text-fg-muted">{c.type}</span>
                        {c.key === 'primary' && <Tag icon={KeyRound}>Primary key</Tag>}
                        {c.key === 'foreign' && <Tag icon={Link2}>Foreign key</Tag>}
                        {c.nullable && <span className="text-2xs text-fg-subtle">nullable</span>}
                      </div>
                      {c.description && <p className="text-2xs text-fg-muted">{c.description}</p>}
                    </div>
                    {columnActions && <div className="flex shrink-0 items-center">{columnActions(table, c)}</div>}
                  </li>
                ))}
              </ul>
            </TabPanel>
            {preview && (
              <>
                <TabPanel value="preview" className="overflow-auto">
                  <PreviewRows table={table} state={current} />
                </TabPanel>
                <TabPanel value="profile" className="overflow-auto">
                  <ProfileRows table={table} state={current} />
                </TabPanel>
              </>
            )}
          </Tabs>
        </section>
      )}
    </div>
  )
}

function Pending({ state }: { state: Preview | null }) {
  if (!state || state.state === 'loading') return <p className="flex items-center gap-2 p-2 text-fg-muted"><Spinner size={12} /> Loading rows…</p>
  if (state.state === 'error') return <p role="alert" className="p-2 text-danger-text">{state.message}</p>
  return null
}

function PreviewRows({ table, state }: { table: SchemaBrowserTable; state: Preview | null }) {
  if (state?.state !== 'done') return <Pending state={state} />
  const names = table.columns.length ? table.columns.map((c) => c.name) : Object.keys(state.rows[0] ?? {})
  const columns: TableColumn<{ i: number; row: Record<string, unknown> }>[] = names.map((n) => ({
    key: n,
    header: n,
    mono: true,
    numeric: state.rows.some((r) => typeof r[n] === 'number'),
    cell: ({ row }) => (row[n] === null || row[n] === undefined ? <Null /> : show(row[n])),
  }))
  return (
    <div className="flex flex-col gap-1 p-2">
      <p className="text-2xs text-fg-muted">{state.rows.length ? `First ${plural(state.rows.length, 'row')}${table.rowCount !== undefined ? ` of ${table.rowCount.toLocaleString('en-GB')}` : ''}.` : 'No rows.'}</p>
      {state.rows.length > 0 && (
        <div className="overflow-x-auto">
          <Table label={`Preview of ${table.name}`} columns={columns} rows={state.rows.map((row, i) => ({ i, row }))} rowKey={(r) => String(r.i)} stackBelow={0} scroll className="w-max min-w-full whitespace-nowrap" />
        </div>
      )}
    </div>
  )
}

function ProfileRows({ table, state }: { table: SchemaBrowserTable; state: Preview | null }) {
  if (state?.state !== 'done') return <Pending state={state} />
  const profile = profileColumns(state.rows, table.columns.length ? table.columns.map((c) => c.name) : undefined)
  const n = state.rows.length
  const fmt = (v: unknown) => (v === undefined ? '' : show(v))
  return (
    <div className="flex flex-col gap-1 p-2">
      <p className="text-2xs text-fg-muted">Over the {plural(n, 'preview row')}, not the whole table.</p>
      <dl className="divide-y divide-line">
        {profile.map((p) => (
          <div key={p.name} className="py-1.5">
            <dt className="font-mono text-fg">{p.name}</dt>
            <dd className="grid grid-cols-[auto_1fr] gap-x-2 text-2xs text-fg-muted" data-numeric>
              <span>Nulls</span><span>{p.nulls.toLocaleString('en-GB')}{n ? ` (${Math.round((p.nulls / n) * 100)}%)` : ''}</span>
              <span>Distinct</span><span>{p.distinct.toLocaleString('en-GB')}</span>
              {p.min !== undefined && <><span>Min</span><Truncated><span className="truncate">{fmt(p.min)}</span></Truncated><span>Max</span><Truncated><span className="truncate">{fmt(p.max)}</span></Truncated></>}
              {p.mean !== undefined && <><span>Mean</span><span>{show(Math.round(p.mean * 100) / 100)}</span></>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
