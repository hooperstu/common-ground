/**
 * DataPicker: the Soup side panel for Studio and the report editor (FB-036
 * item 1). A tree of the compartments the person can see, with their layers
 * (raw, staging, marts) and tables; a search box; and for the chosen table
 * its marking first, its columns, a 20-row preview and "Insert query" in SQL,
 * Python or R, which hands the query text to the app for the active cell or
 * editor. Tables and columns can also be dragged (as text) into an editor;
 * the keyboard path is the Insert button.
 *
 * Compartments the person is denied show a lock and "No access" and can't be
 * opened. Compartments hidden from them are simply not in the data the app
 * passes, so nothing here hints at them.
 *
 * Built on the ds Tree. (SchemaBrowser was the first choice, but it has no
 * denied state, markings or drag text, so this composes Tree with the same
 * search and preview conventions.)
 */
import { Truncated } from '../Tooltip'
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { Columns3, Database, FolderLock, GripVertical, Layers, Lock, Search, Table2, TextCursorInput, X } from 'lucide-react'
import clsx from 'clsx'
import { Tree, type TreeNode } from '../Tree'
import { Table, type TableColumn } from '../Table'
import { Tabs, TabPanel, Select } from '../Overlays'
import { TextInput } from '../Input'
import { Button, IconButton } from '../Button'
import { Checkbox } from '../Toggles'
import { Spinner } from '../Spinner'
import { MarkingTag } from '../MarkingBanner'
import type { MarkingValue, SchemaColumn } from '../record/types'

/* ---- Types ------------------------------------------------------------------------ */

/** The languages "Insert query" writes. */
export type QueryLanguage = 'sql' | 'python' | 'r'

/** One table the person may read. */
export type PickerTable = {
  /** Unique across the picker. */
  id: string
  /** The table's name ("port_calls"). */
  name: string
  /** The layer it sits in: raw, staging, marts (or your own). Tables without one sit under the compartment. */
  layer?: string
  /** What queries use. Default `<compartment.schema>.<name>` ("maritime.port_calls"). */
  qualified?: string
  /** The table's marking: shown first when it is chosen. */
  marking: MarkingValue | string
  description?: string
  rowCount?: number
  columns: SchemaColumn[]
}

/** A compartment the person can see: granted (with its tables) or denied (a lock, no tables). */
export type PickerCompartment = {
  id: string
  /** As people say it ("Maritime"). */
  name: string
  /** The name queries use ("maritime"). */
  schema: string
  access: 'granted' | 'denied'
  /** Granted only. Ignored when denied. */
  tables?: PickerTable[]
}

/* ---- Query text --------------------------------------------------------------------- */

const SIMPLE = /^[A-Za-z_][A-Za-z0-9_]*$/
/** An identifier as SQL: bare when simple, else double-quoted with quotes doubled. */
const ident = (s: string) => (SIMPLE.test(s) ? s : `"${s.replace(/"/g, '""')}"`)
const qualify = (q: string) => q.split('.').map(ident).join('.')
/** SQL inside a double-quoted Python or R string. */
const quoted = (sql: string) => `"${sql.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

/**
 * The query "Insert query" writes for a table, in one language:
 * SQL `SELECT … FROM compartment.table LIMIT 100`, Python
 * `ladle.query("SELECT … FROM compartment.table")`, R
 * `ladle_query("SELECT … FROM compartment.table")`. `columns` picks the
 * columns (default `*`). Names that aren't plain identifiers are quoted.
 */
export function insertQueryText(table: string, language: QueryLanguage, columns?: string[]): string {
  const cols = columns?.length ? columns.map(ident).join(', ') : '*'
  const select = `SELECT ${cols} FROM ${qualify(table)}`
  if (language === 'python') return `ladle.query(${quoted(select)})`
  if (language === 'r') return `ladle_query(${quoted(select)})`
  return `${select} LIMIT 100`
}

export const QUERY_LANGUAGES: { value: QueryLanguage; label: string }[] = [
  { value: 'sql', label: 'SQL' },
  { value: 'python', label: 'Python' },
  { value: 'r', label: 'R' },
]

/* ---- Tree data ------------------------------------------------------------------------ */

type NodeData =
  | { kind: 'compartment'; compartment: PickerCompartment }
  | { kind: 'layer' }
  | { kind: 'table'; table: PickerTable; qualified: string }

const tableKey = (t: PickerTable) => `t:${t.id}`
const qualifiedOf = (c: PickerCompartment, t: PickerTable) => t.qualified ?? `${c.schema}.${t.name}`

function matchTable(t: PickerTable, q: string, qualified: string) {
  const hit = (s: string) => s.toLowerCase().includes(q)
  return hit(t.name) || hit(qualified) || t.columns.some((c) => hit(c.name))
}

/** Layers in order of first appearance. */
function byLayer(tables: PickerTable[]) {
  const out = new Map<string, PickerTable[]>()
  for (const t of tables) {
    const k = t.layer ?? ''
    out.set(k, [...(out.get(k) ?? []), t])
  }
  return out
}

const plural = (n: number, one: string) => `${n.toLocaleString('en-GB')} ${one}${n === 1 ? '' : 's'}`
const compact = new Intl.NumberFormat('en-GB', { notation: 'compact', maximumFractionDigits: 1 })

/* ---- Component ---------------------------------------------------------------------- */

type Preview = { id: string; state: 'loading' } | { id: string; state: 'done'; rows: Record<string, unknown>[] } | { id: string; state: 'error'; message: string }

export type DataPickerProps = {
  /** The compartments this person can see. Leave hidden ones out entirely. */
  compartments: PickerCompartment[]
  /** Called with the query text for the active cell or editor. */
  onInsert: (text: string, table: PickerTable, language: QueryLanguage) => void
  /** The first rows of a table for the Preview tab. Only the first 20 are shown. Without it there is no Preview tab. */
  loadPreview?: (table: PickerTable) => Promise<Record<string, unknown>[]>
  /** Language of the inserted query (controlled). */
  language?: QueryLanguage
  /** Starting language when uncontrolled. */
  defaultLanguage?: QueryLanguage
  onLanguageChange?: (language: QueryLanguage) => void
  /** The chosen table's id (controlled). */
  selected?: string | null
  onSelect?: (table: PickerTable) => void
  /** Accessible name of the tree. */
  label?: string
  /** Size (give it a height) and layout. */
  className?: string
}

const PREVIEW_ROWS = 20

/**
 * The Soup data panel. Arrow keys move in the tree, Enter on a table inserts
 * its query, and the Insert query button does the same from the detail.
 */
export function DataPicker({
  compartments, onInsert, loadPreview, language: languageProp, defaultLanguage = 'sql', onLanguageChange,
  selected: selectedProp, onSelect, label = 'Data', className,
}: DataPickerProps) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const [ownLanguage, setOwnLanguage] = useState<QueryLanguage>(defaultLanguage)
  const language = languageProp ?? ownLanguage
  const setLanguage = (l: QueryLanguage) => { if (languageProp === undefined) setOwnLanguage(l); onLanguageChange?.(l) }

  /* Every granted table, by tree id, with its compartment and qualified name. */
  const index = useMemo(() => {
    const map = new Map<string, { table: PickerTable; compartment: PickerCompartment; qualified: string }>()
    for (const c of compartments) if (c.access === 'granted') for (const t of c.tables ?? []) map.set(tableKey(t), { table: t, compartment: c, qualified: qualifiedOf(c, t) })
    return map
  }, [compartments])

  const { nodes, found } = useMemo(() => {
    let found = 0
    const nodes: TreeNode<NodeData>[] = compartments.flatMap((c): TreeNode<NodeData>[] => {
      if (c.access === 'denied') {
        if (q && !c.name.toLowerCase().includes(q)) return []
        return [{
          id: `c:${c.id}`, label: c.name, icon: FolderLock, hasChildren: false, data: { kind: 'compartment', compartment: c },
          meta: <span className="inline-flex items-center gap-1 text-fg-muted"><span className="sr-only">, </span><Lock size={11} aria-hidden />No access</span>,
        }]
      }
      const tables = (c.tables ?? []).filter((t) => !q || matchTable(t, q, qualifiedOf(c, t)) || c.name.toLowerCase().includes(q))
      found += tables.length
      if (q && !tables.length) return []
      const tableNode = (t: PickerTable): TreeNode<NodeData> => {
        const qualified = qualifiedOf(c, t)
        return {
          id: tableKey(t), label: t.name, icon: Table2, data: { kind: 'table', table: t, qualified },
          meta: (
            <span className="inline-flex items-center gap-1">
              {t.rowCount !== undefined && <><span className="sr-only">, </span><span title={plural(t.rowCount, 'row')}>{compact.format(t.rowCount)}</span></>}
              <DragGrip text={() => insertQueryText(qualified, language)} label={`Drag ${qualified}`} />
            </span>
          ),
        }
      }
      const groups = byLayer(tables)
      const children: TreeNode<NodeData>[] = [...groups].flatMap(([layer, ts]) =>
        layer ? [{ id: `l:${c.id}:${layer}`, label: layer, icon: Layers, data: { kind: 'layer' } as NodeData, meta: q ? undefined : <><span className="sr-only">, </span>{ts.length}<span className="sr-only">{ts.length === 1 ? ' table' : ' tables'}</span></>, children: ts.map(tableNode) }] : ts.map(tableNode),
      )
      return [{ id: `c:${c.id}`, label: c.name, icon: Database, data: { kind: 'compartment', compartment: c }, children, meta: q ? undefined : <><span className="sr-only">, </span>{plural((c.tables ?? []).length, 'table')}</> }]
    })
    return { nodes, found }
  }, [compartments, q, language])

  /* Expansion: compartments and layers open by default (tables are the leaves); while searching, everything that matched. */
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(compartments.filter((c) => c.access === 'granted').flatMap((c) => [`c:${c.id}`, ...[...byLayer(c.tables ?? []).keys()].filter(Boolean).map((l) => `l:${c.id}:${l}`)])))
  const [searchOpen, setSearchOpen] = useState<{ q: string; ids: ReadonlySet<string> } | null>(null)
  const allOpen = useMemo(() => {
    const ids = new Set<string>()
    const walk = (ns: TreeNode<NodeData>[]) => ns.forEach((n) => { if (n.children) { ids.add(n.id); walk(n.children) } })
    walk(nodes)
    return ids
  }, [nodes])
  const expanded = !q ? open : searchOpen?.q === q ? searchOpen.ids : allOpen

  /* Selection. */
  const [ownSel, setOwnSel] = useState<string | null>(null)
  const [focusNode, setFocusNode] = useState<string | null>(null)
  const selKey = selectedProp !== undefined ? (selectedProp === null ? null : `t:${selectedProp}`) : ownSel
  const chosen = selKey ? index.get(selKey) ?? null : null
  const deniedChosen = focusNode?.startsWith('c:') ? compartments.find((c) => `c:${c.id}` === focusNode && c.access === 'denied') : undefined

  const onSelectedChange = (next: Set<string>) => {
    const id = [...next][0] ?? null
    setFocusNode(id)
    if (id && selectedProp === undefined && compartments.some((c) => c.access === 'denied' && `c:${c.id}` === id)) setOwnSel(null)
    if (!id || !index.has(id)) return
    if (selectedProp === undefined) setOwnSel(id)
    onSelect?.(index.get(id)!.table)
  }

  /* Columns picked for the query (empty = all). Reset when the table changes. */
  const [picked, setPicked] = useState<{ id: string; cols: string[] }>({ id: '', cols: [] })
  const cols = chosen && picked.id === chosen.table.id ? picked.cols : []
  const togglePick = (name: string, on: boolean) => {
    if (!chosen) return
    const next = on ? [...cols, name] : cols.filter((c) => c !== name)
    setPicked({ id: chosen.table.id, cols: chosen.table.columns.map((c) => c.name).filter((n) => next.includes(n)) })
  }

  type Tab = 'columns' | 'preview'
  const [tab, setTab] = useState<Tab>('columns')
  const tabs: { value: Tab; label: string; count?: number }[] = [{ value: 'columns', label: 'Columns', count: chosen?.table.columns.length }]
  if (loadPreview) tabs.push({ value: 'preview', label: 'Preview' })
  const shownTab: Tab = loadPreview ? tab : 'columns'

  /* Preview rows: loaded when the Preview tab is shown; only the latest request lands. */
  const [rows, setRows] = useState<Preview | null>(null)
  const [attempt, setAttempt] = useState(0)
  const loadRef = useRef(loadPreview)
  loadRef.current = loadPreview
  const request = useRef<object | null>(null)
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const wantId = chosen && loadPreview && shownTab === 'preview' ? chosen.table.id : null
  useEffect(() => {
    const entry = wantId ? index.get(`t:${wantId}`) : undefined
    const load = loadRef.current
    if (!entry || !load) return
    const r = rowsRef.current
    if (r?.id === wantId && r.state !== 'error') return
    const token = {}
    request.current = token
    setRows({ id: entry.table.id, state: 'loading' })
    Promise.resolve()
      .then(() => load(entry.table))
      .then((rs) => { if (request.current === token) setRows({ id: entry.table.id, state: 'done', rows: rs.slice(0, PREVIEW_ROWS) }) })
      .catch((e: unknown) => { if (request.current === token) setRows({ id: entry.table.id, state: 'error', message: e instanceof Error ? e.message : 'Couldn’t load the preview' }) })
  }, [wantId, index, attempt])
  const current = rows && chosen && rows.id === chosen.table.id ? rows : null

  const [announce, setAnnounce] = useState('')
  const insert = (entry: { table: PickerTable; qualified: string }, columns?: string[]) => {
    const text = insertQueryText(entry.qualified, language, columns)
    onInsert(text, entry.table, language)
    setAnnounce(`Inserted a ${QUERY_LANGUAGES.find((l) => l.value === language)!.label} query on ${entry.qualified}`)
  }

  const marking = chosen ? (typeof chosen.table.marking === 'string' ? { marking: chosen.table.marking } : chosen.table.marking) : null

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
      <div role="status" aria-live="polite" className={clsx('shrink-0 px-2 text-2xs text-fg-muted', !q && 'sr-only')}>
        {q ? (found ? `${plural(found, 'table')} match` : 'Nothing matches') : announce}
      </div>
      <Tree<NodeData>
        label={label}
        nodes={nodes}
        expanded={expanded}
        onExpandedChange={(next) => (q ? setSearchOpen({ q, ids: next }) : setOpen(next))}
        selected={selKey ? new Set([selKey]) : new Set()}
        onSelectedChange={onSelectedChange}
        onActivate={(n) => { if (n.data?.kind === 'table') { const e = index.get(n.id); if (e) insert(e) } }}
        empty={<p className="px-3 py-2 text-fg-muted">{q ? `No table or column matches “${query.trim()}”.` : 'No compartments.'}</p>}
        className="min-h-24 flex-1 px-1"
      />
      {deniedChosen && !chosen && (
        <p className="shrink-0 border-t border-line px-3 py-2 text-fg-muted">
          <Lock size={12} aria-hidden className="mr-1 inline align-[-2px]" />
          No access to {deniedChosen.name}. Its tables are not shown.
        </p>
      )}
      {chosen && marking && (
        <section aria-label={`Table ${chosen.qualified}`} className="flex max-h-[65%] min-h-0 shrink-0 flex-col border-t border-line">
          <header className="flex shrink-0 flex-col gap-1 px-2 pt-2">
            <div><MarkingTag marking={marking.marking} caveats={marking.caveats} /></div>
            <div className="flex items-center gap-1">
              <Table2 size={14} aria-hidden className="shrink-0 text-fg-muted" />
              <Truncated><h3
                draggable
                onDragStart={(e) => setDrag(e, insertQueryText(chosen.qualified, language, cols))}
                className="min-w-0 flex-1 cursor-grab truncate font-mono text-xs font-semibold text-fg"
                title={chosen.qualified}
              >
                {chosen.qualified}
              </h3></Truncated>
            </div>
            <p className="flex flex-wrap gap-x-2 text-2xs text-fg-muted">
              <span>{chosen.compartment.name}</span>
              {chosen.table.layer && <span>{chosen.table.layer}</span>}
              {chosen.table.rowCount !== undefined && <span data-numeric>{plural(chosen.table.rowCount, 'row')}</span>}
            </p>
            {chosen.table.description && <p className="text-2xs text-fg-muted">{chosen.table.description}</p>}
          </header>
          <Tabs tabs={tabs} value={shownTab} onValueChange={setTab} className="min-h-0 flex-1">
            <TabPanel value="columns" className="overflow-auto">
              <p className="px-2 pt-1 text-2xs text-fg-muted">{cols.length ? `${plural(cols.length, 'column')} picked for the query.` : 'Tick columns to query only those; none ticked queries all.'}</p>
              <ul aria-label={`Columns of ${chosen.table.name}`} className="divide-y divide-line">
                {chosen.table.columns.map((c) => (
                  <li
                    key={c.name}
                    draggable
                    onDragStart={(e) => setDrag(e, insertQueryText(chosen.qualified, language, [c.name]))}
                    className="flex cursor-grab items-start gap-2 px-2 py-1.5"
                  >
                    <Checkbox checked={cols.includes(c.name)} onCheckedChange={(on) => togglePick(c.name, on)} className="mt-0.5">
                      <span className="sr-only">Query {c.name}</span>
                    </Checkbox>
                    <Columns3 size={13} aria-hidden className="mt-0.5 shrink-0 text-fg-muted" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1.5">
                        <span className="font-mono text-fg">{c.name}</span>
                        <span className="font-mono text-2xs text-fg-muted">{c.type}</span>
                        {c.nullable && <span className="text-2xs text-fg-muted">nullable</span>}
                      </div>
                      {c.description && <p className="text-2xs text-fg-muted">{c.description}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </TabPanel>
            {loadPreview && (
              <TabPanel value="preview" className="overflow-auto">
                <PreviewRows table={chosen.table} state={current} onRetry={() => { setRows(null); setAttempt((a) => a + 1) }} />
              </TabPanel>
            )}
          </Tabs>
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line p-2">
            <Select<QueryLanguage> size="sm" items={QUERY_LANGUAGES} value={language} onValueChange={setLanguage} label="Query language" className="min-w-24" />
            <Button size="sm" variant="solid" intent="primary" icon={TextCursorInput} onClick={() => insert(chosen, cols)}>
              Insert query
            </Button>
          </div>
        </section>
      )}
    </div>
  )
}

/** HTML drag with the query as plain text: an enhancement; Insert query is the keyboard path. */
function setDrag(e: DragEvent, text: string) {
  e.stopPropagation()
  e.dataTransfer.effectAllowed = 'copy'
  e.dataTransfer.setData('text/plain', text)
}

function DragGrip({ text, label }: { text: () => string; label: string }) {
  return (
    <span draggable title={label} aria-hidden onDragStart={(e) => setDrag(e, text())} className="inline-flex cursor-grab text-fg-muted hover:text-fg">
      <GripVertical size={12} />
    </span>
  )
}

function PreviewRows({ table, state, onRetry }: { table: PickerTable; state: Preview | null; onRetry: () => void }) {
  if (!state || state.state === 'loading') return <p className="flex items-center gap-2 p-2 text-fg-muted"><Spinner size={12} /> Loading rows…</p>
  if (state.state === 'error') {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 p-2 text-danger-text">
        <span>{state.message}</span>
        <Button size="sm" variant="secondary" onClick={onRetry}>Check again</Button>
      </div>
    )
  }
  const names = table.columns.length ? table.columns.map((c) => c.name) : Object.keys(state.rows[0] ?? {})
  const columns: TableColumn<{ i: number; row: Record<string, unknown> }>[] = names.map((n) => ({
    key: n,
    header: n,
    mono: true,
    numeric: state.rows.some((r) => typeof r[n] === 'number'),
    cell: ({ row }) => (row[n] === null || row[n] === undefined ? <span className="text-fg-muted italic">null</span> : show(row[n])),
  }))
  return (
    <div className="flex flex-col gap-1 p-2">
      <p className="text-2xs text-fg-muted">
        {state.rows.length ? `First ${plural(state.rows.length, 'row')}${table.rowCount !== undefined ? ` of ${table.rowCount.toLocaleString('en-GB')}` : ''}.` : 'No rows.'}
      </p>
      {state.rows.length > 0 && (
        <div className="overflow-x-auto">
          <Table label={`Preview of ${table.name}`} columns={columns} rows={state.rows.map((row, i) => ({ i, row }))} rowKey={(r) => String(r.i)} stackBelow={0} scroll className="w-max min-w-full whitespace-nowrap" />
        </div>
      )}
    </div>
  )
}

function show(v: unknown): string {
  if (v instanceof Date) {
    const iso = v.toISOString()
    return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : `${iso.slice(0, 16).replace('T', ' ')} UTC`
  }
  if (typeof v === 'number') return v.toLocaleString('en-GB', { maximumFractionDigits: 6 })
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}
