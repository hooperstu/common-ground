/**
 * SourceCollection: Collection's server-driven list (FB-028 item 2, FB-029
 * items 4, 5, 7). Many records of one schema from a RecordSource: the search,
 * filters, sort and page go out as a ListQuery; rows, the total and facet
 * counts come back. Catalogues run to thousands of tables and runs to
 * millions, so nothing is filtered or counted in the page.
 *
 *   toolbar   search · compartment filter (always) · a filter per facet · clear · export
 *   status    "2,340 tables" · live state with Check again
 *   list      DataGrid of the page: j/k move, Enter opens, / searches
 *   pager     Previous · "1–50 of 2,340" · Next
 *
 * Exports carry the highest marking of what they hold (the list's `marking`
 * and each record's) as their first and last line and in the file name
 * (FB-027). `savedViews` adds named views of the search, filters,
 * compartments, sort and columns, stored by the app.
 */
import { widestText } from '../textWidth'
import { Truncated } from '../Tooltip'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Download, Ellipsis, Filter, Search, TableProperties, X, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { Button, IconButton } from '../Button'
import { Callout, NonIdealState } from '../Callout'
import { DataGrid, type DataGridColumn, type DataGridProps } from '../DataGrid'
import { useDownload } from '../download'
import { Field, TextArea, TextInput } from '../Input'
import type { ActionIntent } from '../intent'
import { ConfirmDialog, Menu, MenuCheckboxItem, MenuItem, MenuLabel, MenuSeparator, Popover } from '../Overlays'
import { Checkbox } from '../Toggles'
import { Spinner } from '../Spinner'
import { Kbd } from '../Tag'
import { FieldValue, fieldText, isFilterable, placementOf } from '../record/fields'
import type { FieldDef, FieldKind, FieldOption, RecordSchema } from '../record/types'
import { useCollection } from '../data/hooks'
import { can, type ListQuery, type RecordSource } from '../data/source'
import type { ListFilters, ListFiltersChange } from '../data/address'
import type { VerifyHooks } from '../data/descriptor'
import { iconByName } from '../ontology/icons'
import type { RecordDescriptor } from '../ontology/types'
import { recordCount } from '../record/Collection'
import { EXPORT_LIMIT, fetchAllRows, markedCsvFile, recordMarkingOf } from '../record/markedExport'
import { SavedViews, useSavedViews, type SavedView, type SavedViewsConfig, type ViewState } from '../record/views'
import { compartmentFilterText, CompartmentFilter } from './CompartmentFilter'
import { LiveStatus } from './LiveStatus'

type AnyField = FieldDef<never>
const Grid = DataGrid as unknown as <T>(props: DataGridProps<T>) => ReactNode

const WIDTH: Partial<Record<FieldKind, number>> = { option: 130, person: 150, reference: 160, references: 200, labels: 160, number: 100, bytes: 100, duration: 100, timestamp: 230, date: 150, marking: 200, run: 150, identifier: 220 }
/** Room a cell needs beside its text: a tag's icon and padding, a person's picture, a status icon. A run also shows the time it took ("12m 30s") after its tag. */
const EXTRA: Partial<Record<FieldKind, number>> = { option: 32, person: 32, marking: 36, run: 92, labels: 32, references: 32 }
const MONO: ReadonlySet<FieldKind> = new Set(['identifier'])
const PER_MONO_CHAR = 8.5
const TITLE_WIDTH = 240
const WIDEST_TITLE = 460
/** Kinds drawn as whole tags, dates or ids, which can't be cut: they take the room they need. */
const WHOLE: ReadonlySet<FieldKind> = new Set(['option', 'person', 'identifier', 'marking', 'run', 'timestamp', 'date', 'labels', 'references'])
const WIDEST = 320
/** Room for one more tag in a cell of several, instead of the comma its text has. */
const NEXT_TAG = 34

/** Several tags in a cell: with less room it shows those that fit and how many more there are. */
const SEVERAL: ReadonlySet<FieldKind> = new Set(['labels', 'references'])
const MORE_TAGS = 32
const MOST_WANTED = 720
const LEAST = 96

/**
 * A column's widths: where it starts, what it `wants` when there is room to spare and what it `gives`
 * when there is not (DataGrid's names). It starts as wide as the longest value on the page and its
 * heading, so names are not cut and short columns leave them the room (FB-375). The title may start at
 * up to 460px; tags, dates and ids at up to 320px; any other column at up to its kind's usual width.
 * An empty page, or cells the app draws itself, start at the usual width.
 */
export function columnWidths(kind: FieldKind, heading: string, values: string[], opts: { title?: boolean; custom?: boolean; sorts?: boolean } = {}): { width: number; wants?: number; gives?: number } {
  const usual = opts.title ? TITLE_WIDTH : (WIDTH[kind] ?? 140)
  if (!values.length) return { width: usual }
  const head = Math.ceil(widestText([heading.toUpperCase()], '2xs', 600) + heading.length * 0.3 + 17 + (opts.sorts ? 16 : 0))
  const several = SEVERAL.has(kind)
  const cell = (v: string) => (MONO.has(kind) ? v.length * PER_MONO_CHAR : widestText([v], 'xs')) + (several ? (v.split(', ').length - 1) * NEXT_TAG : 0)
  const beside = 20 + (EXTRA[kind] ?? 0)
  const text = Math.ceil(Math.max(...values.map(cell)) + beside)
  const most = opts.title ? WIDEST_TITLE : WHOLE.has(kind) ? WIDEST : Math.max(usual, head)
  const width = opts.custom ? Math.max(usual, head) : Math.max(head, Math.min(text, most))
  // A title is what people read a row by, and a tag or date is no use in part: they keep what their words need.
  const least = several && !opts.custom ? Math.max(...values.flatMap((v) => v.split(', ').map(cell))) + beside + MORE_TAGS : opts.title || WHOLE.has(kind) ? text : LEAST
  return { width, wants: Math.max(width, Math.min(text, MOST_WANTED)), gives: Math.min(width, Math.max(head, Math.ceil(least))) }
}

/**
 * A command on one row of a SourceCollection (FB-056): "Close", "Restart",
 * "Disable". It runs one of the source's transitions or actions by id, or the
 * app's own `run`. While it runs the row's actions are busy; the list is read
 * again when it finishes, and a refusal is shown with the server's words.
 */
export type SourceRowAction<R> = {
  id: string
  /** The button or menu item text ("Close"). Its accessible name adds the record: "Close: Weekly spend". */
  label: string
  icon?: LucideIcon
  intent?: ActionIntent
  /** Run this transition of the source (source.transition(id, transition)). */
  transition?: string
  /** Run this action of the source (source.action(id, action, { reason })). */
  action?: string
  /** Or run your own call. Return a promise to keep the row busy until it settles; reject (or throw) to show why it wasn't done. */
  run?: (record: R, input: { reason?: string }) => unknown
  /**
   * Ask first, in a dialog naming the action on its button. With `reason`, it
   * also asks why (recorded words of at least `min` characters, default 10).
   */
  confirm?: { title: string; body?: ReactNode; action: string; reason?: { label?: string; min?: number } }
  /** A check after any confirm and before it runs (step-up sign-in). True to go ahead; false or a message stops it. */
  verify?: () => boolean | string | Promise<boolean | string>
  disabled?: boolean
}

export type SourceCollectionProps<R> = {
  schema: RecordSchema<R>
  source: RecordSource<R>
  /** Accessible name of the list ("Tables"). */
  label: string
  /** The compartments this person may see, with their access. The filter is always shown. */
  compartments: FieldOption[]
  /** The field holding the record's compartment, to show its counts. Default 'compartment'. */
  compartmentKey?: string
  /** Field keys shown as columns, in order. Default: the title, then the schema's header and properties fields. */
  columns?: string[]
  /** Field keys offered as filters (with facet counts). Default: the filterable fields among the columns. */
  filters?: string[]
  /** Starting sort. Default: the schema's. */
  sort?: { key: string; desc?: boolean }
  pageSize?: number
  /** Open a record (click, tap or Enter). */
  /** Opens a record in place (a panel, a drawer). Leave it out when records have a page: with the schema's `href`, each title is a link to it. */
  onOpen?: (record: R) => void
  /**
   * Offer Export CSV: the page shown, or (from its menu) every record that
   * matches, read from the source a page at a time up to 10,000. Named
   * `<exportName>-<MARKING>-<count>.csv`.
   */
  exportName?: string
  /**
   * The list's own marking (the app computes it, normally the highest marking
   * of the compartments shown). The export's first and last lines carry the
   * highest of it and the exported records' markings (a marking field, else
   * the server's `_marking`).
   */
  marking?: string
  /** Saved views: named searches, filters, compartments, sort and columns, stored by the app. Adds the view and Columns menus. */
  savedViews?: SavedViewsConfig
  /** Buttons after the toolbar's own (New, Upload). */
  actions?: ReactNode
  /**
   * What the list is narrowed to and how it is sorted, held by the app, so a
   * link or button outside the list can change it. Use it with onQueryChange;
   * useListFilters keeps both in the page's address.
   */
  query?: ListFilters
  /** The person searched, filtered, sorted, cleared or opened a view. `replace` marks a step Back shouldn't stop at (typing). */
  onQueryChange?: (query: ListFilters, change: ListFiltersChange) => void
  /** Starting query parts, read once. When they can change after the list is on the page, use `query`. */
  initial?: Pick<ListQuery, 'search' | 'filters' | 'compartments'>
  /** What the empty list says, beyond "No <plural> match". */
  empty?: ReactNode
  /** A cell of your own for a field's column, by field key (a marking Tag, a count that links). Export and sort still use the field's text. */
  cells?: { [field: string]: (record: R) => ReactNode }
  /** Commands on each row: one or two show as buttons, more as a ⋯ menu ("Actions: <title>"). */
  rowActions?: (record: R) => SourceRowAction<R>[]
  /**
   * The kind's descriptor: its transitions and actions marked `list: true`
   * are offered on each row (after rowActions) where the record's `_can`
   * allows them and, for a transition, its status is one the move starts
   * from. Ones that `ask` for values stay on the record's page.
   */
  descriptor?: Pick<RecordDescriptor, 'transitions' | 'actions' | 'status'>
  /** Checks named by a listed transition's or action's `verify` (as schemaFromDescriptor). */
  verify?: VerifyHooks
  className?: string
}

/** The descriptor's transitions and actions marked `list: true`, for one record, as row commands. */
export function listActionsFromDescriptor<R>(d: Pick<RecordDescriptor, 'transitions' | 'actions' | 'status'>, record: R, verify?: VerifyHooks): SourceRowAction<R>[] {
  const rec = record as Record<string, unknown>
  const status = d.status ? rec[d.status.field] : undefined
  const check = (kind: string | undefined) => {
    if (!kind || kind === 'policy') return undefined
    return async () => {
      const hook = verify?.[kind as keyof VerifyHooks]
      return hook ? hook() : 'This needs a check this page can’t do.'
    }
  }
  const intent = (i: string | undefined) => (i && i !== 'none' ? (i as ActionIntent) : undefined)
  return [
    ...(d.transitions ?? [])
      .filter((t) => t.list && !t.ask?.length && can(record as never, t.id) && (status === undefined || t.from.includes(String(status))))
      .map((t): SourceRowAction<R> => ({
        id: t.id, label: t.label, icon: t.icon ? iconByName(t.icon) : undefined, intent: intent(t.intent), transition: t.id, verify: check(t.verify),
        confirm: t.confirm || t.approval ? { title: `${t.label}?`, body: [t.confirm, t.approval && 'A second person must approve this before it happens.'].filter(Boolean).join(' '), action: t.label } : undefined,
      })),
    ...(d.actions ?? [])
      .filter((a) => a.list && !a.ask?.length && can(record as never, a.id))
      .map((a): SourceRowAction<R> => ({
        id: a.id, label: a.label, icon: a.icon ? iconByName(a.icon) : undefined, intent: intent(a.intent), action: a.id, verify: check(a.verify),
        confirm: a.confirm?.reason ? { title: `${a.label}?`, body: a.note ?? 'Say why. Your words are recorded with the change.', action: a.label, reason: { min: a.confirm.reason.min } } : undefined,
      })),
  ]
}


export function SourceCollection<R>({
  schema, source, label, compartments, compartmentKey = 'compartment', columns, filters, sort: startSort, pageSize = 50, onOpen, exportName, marking, actions, initial, query: given, onQueryChange, empty, cells, rowActions, descriptor, verify, savedViews, className,
}: SourceCollectionProps<R>) {
  const all = useMemo(() => [schema.title, ...schema.fields] as AnyField[], [schema])
  const defaultShown = useMemo(
    () => (columns ? columns.map((k) => all.find((f) => f.key === k)).filter((f): f is AnyField => !!f) : [schema.title as AnyField, ...all.slice(1).filter((f) => f.column ?? ['header', 'properties'].includes(placementOf(f)))]),
    [all, columns, schema.title],
  )
  const filterFields = useMemo(
    () => (filters ? filters.map((k) => all.find((f) => f.key === k)).filter((f): f is AnyField => !!f) : defaultShown.filter((f) => f.key !== compartmentKey && isFilterable(f))),
    [all, filters, defaultShown, compartmentKey],
  )

  // Saved views: the open one (the default on load) seeds the starting state.
  const views = useSavedViews(savedViews)
  const opening: ViewState | undefined = views.initial
  const seed: ListFilters = {
    search: opening?.search ?? initial?.search,
    filters: opening?.filters ?? initial?.filters,
    compartments: opening?.compartments ?? initial?.compartments,
    sort: opening?.sort ?? undefined,
  }
  // The search, filters, compartments and sort: the app's when it gives `query`, else the list's own.
  const [own, setOwn] = useState<ListFilters>(seed)
  const now = given ?? own
  const nowRef = useRef(now)
  nowRef.current = now
  const change = (part: ListFilters, how: ListFiltersChange = {}) => {
    const next = { ...nowRef.current, ...part }
    nowRef.current = next
    if (!given) setOwn(next)
    onQueryChange?.(next, how)
  }
  const search = now.search ?? ''
  const chosen = now.filters ?? {}
  const comps = now.compartments ?? []
  const sort = now.sort === undefined ? (startSort ?? schema.sort) : (now.sort ?? undefined)
  const [typed, setTyped] = useState(search)
  // Columns the person chose (Columns menu, saved views); null: the defaults. The title always shows.
  const [chosenColumns, setChosenColumns] = useState<string[] | null>(opening?.columns ?? null)
  const columnChoices = useMemo(() => all.filter((f) => f !== schema.title && placementOf(f) !== 'body' && !['secret', 'code', 'json', 'schema', 'markdown', 'checklist'].includes(f.kind)), [all, schema.title])
  const shown = chosenColumns ? [schema.title as AnyField, ...chosenColumns.map((k) => columnChoices.find((f) => f.key === k)).filter((f): f is AnyField => !!f)] : defaultShown
  const toggleColumn = (key: string, on: boolean) => {
    const keys = shown.map((f) => f.key)
    const next = columnChoices.map((f) => f.key).filter((k) => (k === key ? on : keys.includes(k)))
    const defaults = defaultShown.filter((f) => f !== schema.title).map((f) => f.key)
    setChosenColumns(next.join('\u0000') === defaults.join('\u0000') ? null : next)
  }
  const [page, setPage] = useState(0)
  const [active, setActive] = useState<string | undefined>()
  const searchRef = useRef<HTMLInputElement>(null)

  // A new query starts at its first page, whoever changed it.
  const asked = JSON.stringify([search, chosen, comps, sort])
  const [pagedFor, setPagedFor] = useState(asked)
  if (pagedFor !== asked) {
    setPagedFor(asked)
    setPage(0)
  }

  // Search goes out once typing pauses, not on every key.
  const sent = useRef(search)
  useEffect(() => {
    if (typed === sent.current) return
    const t = setTimeout(() => {
      sent.current = typed
      change({ search: typed || undefined }, { replace: true })
    }, 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- change reads the latest state from a ref
  }, [typed])
  // A search set from outside (a link, Back) shows in the box; the box's own search coming back does not disturb typing.
  useEffect(() => {
    if (search === sent.current.trim() || search === sent.current) return
    sent.current = search
    setTyped(search)
  }, [search])
  const setSearchNow = (text: string) => {
    sent.current = text
    setTyped(text)
  }

  // With `query`, a default view opens only when the app asks for nothing in particular.
  useEffect(() => {
    if (!given || !opening) return
    const plain = !given.search && !given.compartments?.length && !Object.values(given.filters ?? {}).some((v) => v.length) && given.sort === undefined
    if (plain) {
      setSearchNow(seed.search ?? '')
      change(seed, { replace: true })
    } else {
      setChosenColumns(null)
      views.setActive(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the list opens
  }, [])

  const query: ListQuery = {
    search: search || undefined,
    filters: Object.fromEntries(Object.entries(chosen).filter(([, v]) => v.length)),
    compartments: comps.length ? comps : undefined,
    sort,
    page,
    pageSize,
    facets: [...filterFields.map((f) => f.key), compartmentKey],
  }
  const data = useCollection(source, query)
  const { rows, total, more, facets, loading, error } = data
  const lacks = (what: 'search' | 'sort' | 'count') => !!source.lacks?.includes(what)
  /** "2,340 tables", or "More than 50 events" while the source can't say how many. */
  const counted = `${more ? 'More than ' : ''}${recordCount(schema, total)}`
  const pages = Math.max(1, Math.ceil(total / pageSize)) + (more ? 1 : 0)
  const filtered = !!search || Object.values(chosen).some((v) => v.length) || comps.length > 0
  const viewNow: ViewState = { search: typed, filters: chosen, compartments: comps, sort: sort ?? null, columns: chosenColumns ?? undefined }
  const openView = (v: SavedView | null) => {
    setSearchNow(v?.search ?? '')
    change({ search: v?.search, filters: v?.filters, compartments: v?.compartments, sort: v?.sort ?? undefined })
    setChosenColumns(v?.columns ?? null)
    views.setActive(v?.id ?? null)
  }
  const clear = () => {
    setSearchNow('')
    change({ search: undefined, filters: {}, compartments: [] })
  }

  const gridColumns: DataGridColumn<R>[] = shown.map((f) => ({
    key: f.key,
    header: f.label,
    name: f.label,
    ...columnWidths(f.kind, f.label, rows.map((r) => fieldText(f, f.value(r as never))), { title: f === schema.title, custom: !!cells?.[f.key], sorts: !lacks('sort') }),
    align: ['number', 'bytes', 'duration'].includes(f.kind) ? 'right' : 'left',
    cell: (r) => (cells?.[f.key] ? cells[f.key](r) : <FieldValue field={f} value={f.value(r as never)} compact />),
    value: (r) => fieldText(f, f.value(r as never)),
    // The server sorts; the column's own value keeps the grid's order matching the page.
    sort: lacks('sort') ? undefined : (r) => fieldText(f, f.value(r as never)),
    stacked: f === schema.title ? 'title' : undefined,
  }))

  // Row commands: the app's, then the descriptor's listed ones. Busy per row; the outcome is announced, a refusal shown.
  const titleOf = (r: R) => fieldText(schema.title as AnyField, schema.title.value(r as never))
  const actionsOf = (r: R) => [...(rowActions?.(r) ?? []), ...(descriptor ? listActionsFromDescriptor(descriptor, r, verify) : [])]
  const [busy, setBusy] = useState<Record<string, string>>({})
  const [asking, setAsking] = useState<{ record: R; action: SourceRowAction<R> } | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [said, setSaid] = useState('')
  const perform = async (r: R, a: SourceRowAction<R>, reason?: string) => {
    const id = source.id(r)
    const what = `${a.label}: ${titleOf(r)}`
    setActionError(null)
    setBusy((b) => ({ ...b, [id]: a.id }))
    try {
      if (a.verify) {
        const ok = await a.verify()
        if (ok !== true) throw new Error(typeof ok === 'string' ? ok : 'The check didn’t pass.')
      }
      if (a.run) await a.run(r, { reason })
      else if (a.transition) {
        if (!source.transition) throw new Error('This can’t be done here.')
        await source.transition(id, a.transition)
      } else if (a.action) {
        if (!source.action) throw new Error('This can’t be done here.')
        await source.action(id, a.action, { reason })
      }
      setSaid(`${what}, done.`)
      data.refresh()
    } catch (e) {
      setActionError(`${what}, not done. ${e instanceof Error && e.message ? e.message : 'Try again.'}`)
    } finally {
      setBusy((b) => {
        const next = { ...b }
        delete next[id]
        return next
      })
    }
  }
  const start = (r: R, a: SourceRowAction<R>) => (a.confirm ? setAsking({ record: r, action: a }) : void perform(r, a))
  // A kind whose descriptor lists no action on rows has no Actions column, not an empty one.
  if (rowActions || descriptor?.transitions?.some((t) => t.list && !t.ask?.length) || descriptor?.actions?.some((a) => a.list && !a.ask?.length)) {
    gridColumns.push({
      key: '__actions',
      header: 'Actions',
      name: 'Actions',
      width: 180,
      cell: (r) => <RowActions actions={actionsOf(r)} title={titleOf(r)} busy={busy[source.id(r)]} onRun={(a) => start(r, a)} />,
    })
  }

  const counts = Object.fromEntries((facets[compartmentKey] ?? []).map((x) => [x.value, x.count]))
  const ids = rows.map((r) => source.id(r))
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    if (target.closest('input, textarea, [contenteditable="true"], [role="menu"]')) return
    if (e.key === '/' && !lacks('search')) {
      e.preventDefault()
      searchRef.current?.focus()
      return
    }
    if (e.key !== 'j' && e.key !== 'k') return
    e.preventDefault()
    const i = active ? ids.indexOf(active) : -1
    const next = e.key === 'j' ? Math.min(ids.length - 1, i + 1) : Math.max(0, i - 1)
    setActive(ids[next])
  }

  const plural = schema.plural.toLowerCase()
  const downloads = useDownload()
  // Export: marked with the highest of the list's marking and the rows'; the page shown, or every match from the source.
  const [exporting, setExporting] = useState(false)
  const [exportNote, setExportNote] = useState<string | null>(null)
  const exportRows = (rows: R[]) => {
    const file = markedCsvFile({ name: exportName!, rows, columns: gridColumns, marking, markingOf: (r) => recordMarkingOf(schema.fields as FieldDef<R>[], r) })
    return downloads.save(file.name, file.text, 'text/csv;charset=utf-8')
  }
  const exportAll = async () => {
    setExporting(true)
    setExportNote(null)
    try {
      const res = await fetchAllRows(source, { ...query, page: 0 })
      await exportRows(res.rows)
      if (res.truncated) setExportNote(`Exported the first ${EXPORT_LIMIT.toLocaleString('en-GB')}${more ? '' : ` of ${recordCount(schema, res.total)}`}. Narrow the filters to export the rest.`)
    } catch (e) {
      setExportNote(`Nothing was exported. ${e instanceof Error && e.message ? e.message : 'Try again.'}`)
    } finally {
      setExporting(false)
    }
  }
  const viewName = views.active ? savedViews?.views.find((v) => v.id === views.active)?.name : undefined
  const statement = [
    ...(search ? [`search “${search}”`] : []),
    ...(comps.length ? [`Compartments: ${compartmentFilterText(compartments, comps)}`] : []),
    ...filterFields.filter((f) => chosen[f.key]?.length).map((f) => `${f.label}: ${chosen[f.key].map((v) => f.options?.find((o) => o.value === v)?.label ?? v).join(', ')}`),
  ]
  return (
    <div className={clsx('flex min-h-0 flex-col gap-2', className)} onKeyDown={onKey}>
      {/* On paper the toolbar is replaced by one line saying what the list is narrowed to. */}
      <p data-print="only" className="text-xs text-fg">
        {statement.length ? `${viewName ? `View “${viewName}”` : 'Filtered view'}: ${statement.join('; ')}. ` : viewName ? `View “${viewName}”. ` : ''}
        {counted}{pages > 1 ? `, page ${page + 1}${more ? '' : ` of ${pages}`}` : ''}.
      </p>
      <div role="toolbar" data-print="hide" aria-label={`${label}: search and filters`} className="flex flex-wrap items-center gap-1.5">
        {savedViews && (
          <SavedViews plural={plural} views={savedViews.views} active={views.active} current={viewNow} onSelect={openView} onSave={savedViews.onSave} onDelete={savedViews.onDelete} onDefault={savedViews.onDefault} />
        )}
        {!lacks('search') && <div className="relative min-w-40 flex-1 sm:max-w-xs">
          <Search size={13} aria-hidden className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-fg-subtle" />
          <TextInput ref={searchRef} aria-label={`Search ${plural}`} placeholder={`Search ${plural}`} value={typed} onChange={(e) => setTyped(e.target.value)} className="w-full pl-7" />
          <span className="pointer-events-none absolute top-1/2 right-1.5 hidden -translate-y-1/2 sm:block"><Kbd>/</Kbd></span>
        </div>}
        <CompartmentFilter compartments={compartments} value={comps} counts={lacks('count') ? undefined : counts} onChange={(v) => change({ compartments: v })} />
        {filterFields.map((f) => (
          <FacetFilter key={f.key} field={f} counts={lacks('count') ? undefined : (facets[f.key] ?? [])} value={chosen[f.key] ?? []} onChange={(v) => change({ filters: { ...nowRef.current.filters, [f.key]: v } })} />
        ))}
        {filtered && <Button size="sm" variant="minimal" icon={X} onClick={clear}>Clear</Button>}
        <span className="flex-1" />
        {savedViews && (
          <Menu align="end" trigger={<Button size="sm" variant="secondary" icon={TableProperties}>Columns</Button>}>
            <MenuLabel>Columns</MenuLabel>
            {columnChoices.map((f) => (
              <MenuCheckboxItem key={f.key} checked={shown.includes(f)} onCheckedChange={(on) => toggleColumn(f.key, on)} closeOnClick={false}>{f.label}</MenuCheckboxItem>
            ))}
            {chosenColumns && (
              <>
                <MenuSeparator />
                <MenuItem onClick={() => setChosenColumns(null)}>Reset columns</MenuItem>
              </>
            )}
          </Menu>
        )}
        {exportName && !downloads.off && (more || total > rows.length ? (
          <Menu align="end" trigger={<Button size="sm" variant="secondary" icon={Download} rightIcon={ChevronDown} loading={exporting}>Export CSV</Button>}>
            <MenuItem onClick={() => void exportRows(rows)}>Export this page ({rows.length.toLocaleString('en-GB')})</MenuItem>
            <MenuItem onClick={() => void exportAll()}>Export all {more ? plural : recordCount(schema, total)}{filtered ? ' that match' : ''}</MenuItem>
          </Menu>
        ) : (
          <Button size="sm" variant="secondary" icon={Download} disabled={!rows.length} onClick={() => void exportRows(rows)}>
            Export CSV
          </Button>
        ))}
        {actions}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-fg-muted">
        <span data-numeric aria-live="polite">
          {loading && !rows.length ? `Loading ${plural}…` : `${counted}${filtered ? ' match' : ''}`}
        </span>
        {loading && rows.length > 0 && <Spinner size={12} label="Updating" />}
        <LiveStatus updatedAt={data.updatedAt} stale={data.stale} live={!!source.subscribe} waiting={data.waiting} loading={loading} onRefresh={data.refresh} />
      </div>

      {downloads.alert}
      {exportNote && (
        <div role="alert" className="flex items-start gap-2 rounded-sm border border-warning bg-warning-soft px-2 py-1.5 text-xs text-fg">
          <CircleAlert size={14} aria-hidden className="mt-0.5 shrink-0 text-warning-text" />
          <span className="min-w-0 flex-1">{exportNote}</span>
          <IconButton size="sm" icon={X} label="Dismiss" tooltip={false} onClick={() => setExportNote(null)} />
        </div>
      )}
      <p role="status" className="sr-only">{said}</p>
      {actionError && (
        <div role="alert" className="flex items-start gap-2 rounded-sm border border-danger bg-danger-soft px-2 py-1.5 text-xs text-fg">
          <CircleAlert size={14} aria-hidden className="mt-0.5 shrink-0 text-danger-text" />
          <span className="min-w-0 flex-1">{actionError}</span>
          <IconButton size="sm" icon={X} label="Dismiss" tooltip={false} onClick={() => setActionError(null)} />
        </div>
      )}
      {asking && (
        <RowConfirm
          action={asking.action}
          title={titleOf(asking.record)}
          onClose={() => setAsking(null)}
          onConfirm={(reason) => {
            const { record, action } = asking
            setAsking(null)
            void perform(record, action, reason)
          }}
        />
      )}

      {error ? (
        <Callout intent="danger" title={error.kind === 'not_found' ? 'Page not found' : `Couldn’t load ${plural}`} action={<Button size="sm" variant="secondary" onClick={data.refresh}>Check again</Button>}>
          {error.message}
        </Callout>
      ) : (
        <Grid<R>
          label={label}
          columns={gridColumns}
          rows={rows}
          rowKey={(r) => source.id(r)}
          selectedKey={active}
          onSelect={(r) => setActive(r ? source.id(r) : undefined)}
          rowHref={onOpen ? undefined : schema.href}
          onActivate={onOpen}
          sort={sort ? { key: sort.key, desc: !!sort.desc } : null}
          onSortChange={(s) => change({ sort: s ? { key: s.key, desc: s.desc } : null })}
          empty={
            loading ? <div className="flex justify-center p-6"><Spinner label={`Loading ${plural}`} /></div> : (
              <NonIdealState title={filtered ? `No ${plural} match` : `No ${plural} yet`} description={empty} action={filtered ? <Button size="sm" variant="secondary" onClick={clear}>Clear filters</Button> : undefined} />
            )
          }
          className="min-h-0 flex-1"
        />
      )}

      {pages > 1 && (
        <nav aria-label={`${label} pages`} data-print="hide" className="flex items-center justify-end gap-2 text-2xs text-fg-muted">
          <Button size="sm" variant="secondary" icon={ChevronLeft} disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <span data-numeric>
            {(page * pageSize + 1).toLocaleString('en-GB')}–{Math.min(total, (page + 1) * pageSize).toLocaleString('en-GB')}{more ? '' : ` of ${total.toLocaleString('en-GB')}`}
          </span>
          <Button size="sm" variant="secondary" icon={ChevronRight} disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </nav>
      )}
    </div>
  )
}

/** A row's commands: one or two as buttons, more as a ⋯ menu. Clicks stay here (they don't open the row). */
function RowActions<R>({ actions, title, busy, onRun }: { actions: SourceRowAction<R>[]; title: string; busy?: string; onRun: (a: SourceRowAction<R>) => void }) {
  if (!actions.length) return null
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation()
  return (
    <span onClick={stop} onDoubleClick={stop} className="inline-flex items-center gap-1" aria-busy={busy ? true : undefined}>
      {actions.length <= 2 ? (
        actions.map((a) => (
          <Button
            key={a.id}
            size="sm"
            variant="secondary"
            icon={a.icon}
            intent={a.intent === 'danger' ? 'danger' : 'none'}
            disabled={a.disabled || (!!busy && busy !== a.id)}
            loading={busy === a.id}
            aria-label={`${a.label}: ${title}`}
            onClick={() => onRun(a)}
          >
            {a.label}
          </Button>
        ))
      ) : (
        <Menu align="end" trigger={<IconButton size="sm" icon={Ellipsis} label={`Actions: ${title}`} loading={!!busy} />}>
          {actions.map((a) => <MenuItem key={a.id} icon={a.icon} intent={a.intent} disabled={a.disabled || !!busy} onClick={() => onRun(a)}>{a.label}</MenuItem>)}
        </Menu>
      )}
    </span>
  )
}

/** Asks before a row command runs; with `reason`, asks why too. */
function RowConfirm<R>({ action: a, title, onClose, onConfirm }: { action: SourceRowAction<R>; title: string; onClose: () => void; onConfirm: (reason?: string) => void }) {
  const [reason, setReason] = useState('')
  const [err, setErr] = useState<string | undefined>()
  const ask = a.confirm!
  const min = ask.reason?.min ?? 10
  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={ask.title}
      description={ask.body ?? title}
      confirmLabel={ask.action}
      intent={a.intent === 'danger' ? 'danger' : 'primary'}
      onConfirm={() => {
        if (ask.reason && reason.trim().length < min) return setErr(`Say why in at least ${min} characters.`)
        onConfirm(ask.reason ? reason.trim() : undefined)
      }}
    >
      {ask.reason && (
        <Field label={ask.reason.label ?? 'Reason'} error={err} description="Recorded with the change.">
          <TextArea rows={3} value={reason} onChange={(e) => { setReason(e.target.value); setErr(undefined) }} />
        </Field>
      )}
    </ConfirmDialog>
  )
}

/** Past this many values a filter is a searchable list, not a menu to scroll. */
const MENU_MAX = 12

/** One field's filter: its values with the server's counts, or every declared value when the source can't count. */
function FacetFilter({ field: f, counts, value, onChange }: { field: AnyField; counts?: { value: string; count: number }[]; value: string[]; onChange: (v: string[]) => void }) {
  const labelOf = (v: string) => f.options?.find((o) => o.value === v)?.label ?? v
  // Declared options first, in their order, then anything else the server counted.
  const ordered = [...(f.options ?? []).map((o) => o.value), ...(counts ?? []).map((c) => c.value), ...value].filter((v, i, a) => a.indexOf(v) === i)
  const countOf = (v: string) => counts?.find((c) => c.value === v)?.count ?? 0
  const choices = ordered.filter((v) => !counts || countOf(v) > 0 || value.includes(v))
  const text = value.length === 0 ? f.label : value.length === 1 ? `${f.label}: ${labelOf(value[0])}` : `${f.label}: ${value.length}`
  const name = f.label.toLowerCase()
  const trigger = <Button size="sm" variant="secondary" active={value.length > 0} icon={Filter} aria-label={`Filter by ${name}${value.length ? `, ${value.length} chosen` : ''}`}>{text}</Button>
  const toggle = (v: string, on: boolean) => onChange(on ? [...value, v] : value.filter((x) => x !== v))
  if (choices.length > MENU_MAX) {
    return (
      <Popover label={`Filter by ${name}`} width="xs" trigger={trigger}>
        <LongFacet name={name} choices={choices.map((v) => ({ value: v, label: labelOf(v), count: counts && countOf(v) }))} value={value} onToggle={toggle} onClear={() => onChange([])} />
      </Popover>
    )
  }
  return (
    <Menu trigger={trigger}>
      <MenuLabel>{f.label}</MenuLabel>
      {choices.map((v) => (
        <MenuCheckboxItem key={v} checked={value.includes(v)} onCheckedChange={(on) => toggle(v, on)}>
          <span className="flex w-full items-center justify-between gap-3">
            <Truncated><span className="truncate">{labelOf(v)}</span></Truncated>
            {counts && <span data-numeric className="text-fg-muted">{countOf(v).toLocaleString('en-GB')}</span>}
          </span>
        </MenuCheckboxItem>
      ))}
      {!choices.length && <MenuItem disabled>Nothing to filter by</MenuItem>}
      {value.length > 0 && (
        <>
          <MenuSeparator />
          <MenuItem icon={X} onClick={() => onChange([])}>Clear {f.label.toLowerCase()}</MenuItem>
        </>
      )}
    </Menu>
  )
}

/** A filter's many values: a search over them, then a tick box each. Focus starts in the search. */
function LongFacet({ name, choices, value, onToggle, onClear }: {
  name: string
  choices: { value: string; label: string; count?: number }[]
  value: string[]
  onToggle: (v: string, on: boolean) => void
  onClear: () => void
}) {
  const [find, setFind] = useState('')
  const words = find.trim().toLowerCase()
  const shown = choices.filter((c) => c.label.toLowerCase().includes(words))
  return (
    <div className="flex flex-col gap-2">
      <TextInput aria-label={`Search ${name}`} placeholder={`Search ${name}`} value={find} onChange={(e) => setFind(e.target.value)} className="w-full" />
      <div role="group" aria-label={name} className="flex max-h-72 flex-col gap-1.5 overflow-y-auto p-1">
        {shown.map((c) => (
          <div key={c.value} className="flex items-center justify-between gap-3 text-xs">
            <Checkbox checked={value.includes(c.value)} onCheckedChange={(on) => onToggle(c.value, on)}>{c.label}</Checkbox>
            {c.count !== undefined && <span data-numeric className="text-fg-muted">{c.count.toLocaleString('en-GB')}</span>}
          </div>
        ))}
        {!shown.length && <p role="status" className="m-0 text-xs text-fg-muted">No {name} matches</p>}
      </div>
      {value.length > 0 && <Button size="sm" variant="secondary" icon={X} onClick={onClear}>Clear {name}</Button>}
    </div>
  )
}
