/**
 * The collection template: many records of one schema, as a list or a board,
 * with one search box, a filter per filterable field, sort, selection with
 * bulk changes, and create. Everything comes from the schema: which fields are
 * columns, card lines, filters and bulk-editable is declared on the fields.
 *
 *   header    crumbs · title · description · New <record>
 *   toolbar   search · filters · display (swimlanes, checklist) · view switch
 *   summary   optional: one line or panel about the whole set (a sprint's progress)
 *   view      list (Table: sortable, stacks on phones), board (columns by a field, drag or "Move to…")
 *             or gallery (picture cards: CardGrid, with `thumbnail`)
 *   bulk bar  when rows are ticked: set a field on all of them, with one undo
 *
 * Records come from `records` (in memory: searched, filtered and sorted here)
 * or from a `source` (server-driven, FB-027: the search, filters, sort and
 * page go out as a ListQuery; the page of rows and the total come back, and
 * the filters show the server's counts). `savedViews` adds named views of the
 * search, filters, sort and columns; Export CSV carries the highest marking of
 * what it exports.
 */
import { useShortcuts } from '../shortcuts'
import { Truncated } from '../Tooltip'
import { useEffect, useId, useMemo, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from 'react'
import { ArrowRightLeft, ArrowUpRight, ChevronDown, ChevronRight, CircleCheck, Ellipsis, LayoutGrid, Paintbrush, Columns3, Download, Inbox, List, Plus, Rows3, Search, SlidersHorizontal, TableProperties, TriangleAlert, X, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { Button, IconButton } from '../Button'
import { Callout, NonIdealState } from '../Callout'
import { Spinner } from '../Spinner'
import { useCollection } from '../data/hooks'
import type { Facet, ListQuery, RecordSource } from '../data/source'
import { LiveStatus } from '../soup/LiveStatus'
import { EXPORT_LIMIT, fetchAllRows, markedCsvFile, recordMarkingOf } from './markedExport'
import { SavedViews, useSavedViews, type SavedView, type SavedViewsConfig, type ViewState } from './views'
import { Field, TextInput } from '../Input'
import { DataGrid, type DataGridColumn, type DataGridProps } from '../DataGrid'
import { useDownload } from '../download'
import { isRoutableClick, useNavigateFn, type NavigateFn } from '../navigate'
import { Kbd } from '../Tag'
import { Checkbox } from '../Toggles'
import { SegmentedControl } from '../ToggleGroup'
import { FilterChips, FilterMenu, filtersShareMenu, type FilterField } from '../FilterMenu'
import { Dialog, Drawer, Menu, MenuCheckboxItem, MenuItem, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuSeparator, Submenu, TabPanel, Tabs } from '../Overlays'
import { Avatar } from '../Avatar'
import { CardGrid, type CardGridAspect, type CardGridItem } from '../CardGrid'
import { Table, type TableColumn, type TableSort } from '../Table'
import { Tag } from '../Tag'
import { useToast } from '../Toast'
import {
  FieldIcon, FieldInput, FieldValue, fieldCompare, isEmpty, fieldMatches, fieldText, filterChoices, isBulk, isEditable, isFilterable, isSearchable, placementOf, validateField,
  optionMark,
} from './fields'
import { PageHeader } from './PageHeader'
import { TransitionButtons, transitionsFrom, useTransitions } from './transitions'
import type { ChangeResult, ChecklistItem, FieldDef, FieldKind, FieldOption, RecordAction, RecordPatch, RecordSchema, Transition } from './types'
import { useActionRunner } from './RecordPage'
import { Background, BackgroundChoices } from '../Background'
import { TEXT as INTENT_TEXT } from '../intent'
import { useSaveBackground, type ChosenBackground } from './backgrounds'

export type CollectionView = 'list' | 'board' | 'queue' | 'gallery'

/** Past this many records the list is a virtualised DataGrid: only the rows on screen are drawn. */
export const LARGE_COLLECTION = 200

/** Records are always objects; DataGrid's row constraint, without spreading it through every record type. */
const Grid = DataGrid as unknown as <T>(props: DataGridProps<T>) => ReactNode

/** List columns are sized by kind, so every collection's table reads the same. */
const COLUMN_WIDTH: Partial<Record<FieldKind, string>> = { labels: '10rem', timestamp: '13rem', reference: '10rem', checklist: '5.5rem' }
/** The large-list grid draws only the rows in view, so its columns need set widths. */
const GRID_WIDTH: Partial<Record<FieldKind, string>> = { option: '8.5rem', person: '10rem', date: '9rem', number: '5.5rem' }

/** How a field's column takes width: short values stay on one line; an option with long names keeps to a set width. */
const columnSize = (f: Pick<FieldDef<never>, 'kind' | 'options'>): { width?: string; fit?: 'hug' } => {
  if (f.kind === 'date' || f.kind === 'timestamp' || f.kind === 'person' || f.kind === 'number') return { fit: 'hug' }
  if ((f.kind === 'option' || f.kind === 'reference') && f.options?.length && f.options.every((o) => o.label.length <= 20)) return { fit: 'hug' }
  if (f.kind === 'option') return { width: '8.5rem' }
  return { width: COLUMN_WIDTH[f.kind] }
}

/** A grid's row is one line high, so its marking column is as wide as its longest marking: about 8px a letter, with the icon and padding. */
const markingWidth = (texts: string[]) => `${Math.max(9, 3 + Math.max(0, ...texts.map((t) => t.length)) * 0.5)}rem`
export type CollectionFilters = { query: string; fields: Record<string, string[]> }
export const NO_FILTERS: CollectionFilters = { query: '', fields: {} }

const NO_QUICK: CollectionQuickFilter<never>[] = []

/** One swimlane the app names, in order: a value of the lane field and how it reads. */
export type CollectionLane = { value: string; label: string; icon?: LucideIcon }
/**
 * A one-click filter in the toolbar ("Only my issues", "Incidents"). Active
 * ones combine with AND, on top of search and filters. `match` tests a record
 * in memory; `filters` (field key → values) says the same as a query, so it
 * also works with a `source`. Give `filters` for a server-driven Collection
 * (one with only `match` isn't offered there).
 */
export type CollectionQuickFilter<R> = { id: string; label: string; match?: (record: R) => boolean; filters?: Record<string, string[]> }
/** A board column the app chose: a value of the groupBy field, optionally relabelled. */
export type CollectionColumn = { value: string; label?: string }

export type CollectionProps<R> = {
  schema: RecordSchema<R>
  /** The records, in memory: searched, filtered and sorted in the page. Leave out with `source`. */
  records?: R[]
  /**
   * Server-driven (FB-027): ask this source instead. The search (after a
   * 250 ms pause), filters, quick filters' `filters`, sort and page go out as
   * a ListQuery; the page of rows, the total and facet counts come back.
   * Nothing is filtered or counted in the page. The list is the only view
   * (a board needs every record), with Previous and Next, and the status
   * line offers Check again rather than refreshing by itself.
   */
  source?: RecordSource<R>
  /** Rows per page with a source. Default 50. */
  pageSize?: number
  /**
   * The list's own marking (the system's, or the highest of the compartments
   * shown). Export CSV writes the highest of it and the exported records'
   * markings (their marking field, else the server's `_marking`) as its first
   * and last lines, and in the file name.
   */
  marking?: string
  /**
   * Saved views: named sets of search, filters, quick filters, sort and
   * columns, stored by the app through the callbacks. Adds the view menu and
   * a Columns menu to the toolbar, and opens with the default view.
   */
  savedViews?: SavedViewsConfig
  title: ReactNode
  description?: ReactNode
  crumbs?: [string, string][]
  /** Change one record (board moves, bulk changes). Same contract as RecordPage.onChange. */
  onChange?: (record: R, patch: RecordPatch) => ChangeResult
  /** Create a record from the fields marked `create`. Return its href to offer opening it, or { error }. */
  onCreate?: (values: RecordPatch) => { href?: string } | { error: string } | void
  /** Starting values for the create form (the board's sprint). */
  createDefaults?: RecordPatch
  /**
   * The views offered, in order: list, board, queue, gallery. A collection
   * with a `source` is a list only.
   */
  views?: CollectionView[]
  view?: CollectionView
  onViewChange?: (view: CollectionView) => void
  /** Board columns come from this option field. Default: the schema's status. */
  groupBy?: string
  /** Work-in-progress limits per board column value. */
  limits?: Record<string, number>
  /** Controlled filters, so a route or another view can share them. */
  filters?: CollectionFilters
  onFiltersChange?: (f: CollectionFilters) => void
  /** One element about the whole set, between toolbar and view (counts, a sprint's progress). Placed on a card for you. */
  summary?: ReactNode
  /** Extra header buttons, before New. */
  actions?: ReactNode
  /** false: no New button in the header, for an app whose top bar already creates these. `creating` still opens the dialog. */
  newButton?: boolean
  /** false: no search and filter strip, for a page whose `summary` holds its own query bar over the same records. */
  toolbar?: boolean
  /** Open the create dialog on load (a …/new route). */
  creating?: boolean
  onCreatingChange?: (open: boolean) => void
  /**
   * Offer Export CSV, named `<exportName>-<count>.csv`: the records shown
   * (after search, filters and quick filters) in the list's sort order. When
   * that is fewer than all, a menu offers "Export these N" or "Export all".
   * Cells go through exportCsv, so formula-like text is defused, and the file
   * through useDownload, so a DownloadProvider sees it first. When anything
   * exported is marked (or `marking` is given) the highest marking is the
   * file's first and last line and is in its name:
   * `<exportName>-<MARKING>-<count>.csv`. With a source, every matching
   * record is read from it, a page at a time, up to 10,000.
   */
  exportName?: string
  /**
   * Open a record: a row click, Enter on a row, or a plain click on its title
   * link or board card. Without it, records open through the app's router
   * (NavigateProvider) at `schema.href`, else the browser follows the link.
   * Titles stay real links when the schema has `href`, so Ctrl/⌘-click,
   * middle-click and "Open in new tab" still work.
   */
  onOpen?: (record: R) => void
  /** For the queue view: which status tab is open. */
  stage?: string
  onStageChange?: (stage: string) => void
  /** For the queue view: what each empty tab says. */
  emptyStage?: (stage: string) => { title: string; description?: string }
  /**
   * A background behind the page body (under the header): a team's board.
   * Every section of the body is on its own card, so no text sits on it. With
   * onChange, "Background…" in the header's ⋯ menu changes it.
   */
  background?: ChosenBackground
  /** Items for the header's ⋯ menu (MenuItem, MenuSeparator…), above Background… when that shows. */
  menu?: ReactNode
  /**
   * Commands on one record, in each board card's ⋯ menu under Move to
   * ("Clone", "Assign to me"). Run the system's way: confirm, ask, verify,
   * and a toast with Undo when `run` returns one.
   */
  recordActions?: (record: R) => RecordAction[]
  /**
   * Board swimlanes: a field key (option, person or reference) whose values each get a row of the
   * columns. null or unset: no lanes. Controlled when onLanesByChange is given.
   */
  lanesBy?: string | null
  onLanesByChange?: (key: string | null) => void
  /** The lanes, in order, for the lane field in use. Listed lanes show even when empty; records whose value isn't listed go in a last "Other" lane. */
  lanes?: CollectionLane[]
  /** Field keys offered as swimlanes in the board toolbar's Display menu (with None). */
  laneChoices?: string[]
  /** One-click filters that narrow every view; active ones combine with AND. With more than three filters in all they sit in the Filter menu. */
  quickFilters?: CollectionQuickFilter<R>[]
  /** Controlled: the ids of the active quick filters. */
  activeQuickFilters?: string[]
  onQuickFiltersChange?: (ids: string[]) => void
  /**
   * For the gallery view (FB-066): each record's picture, a same-origin URL
   * (CardGrid refuses anything else and shows a placeholder). Cards show the
   * title, the `card` fields (options and labels as tags, the rest as the
   * meta line) and the record's marking, and open the record.
   */
  thumbnail?: (record: R) => string | undefined
  /** Gallery thumbnail shape: video 16:9 (default), photo 4:3, square 1:1. */
  thumbnailAspect?: CardGridAspect
  /** Board columns: a subset or order of the groupBy field's options. Records in other columns are counted in the toolbar. */
  columns?: CollectionColumn[]
}

/** Same order as Table: empty values last, numbers as numbers, text in natural order. */
function compareValues(a: unknown, b: unknown) {
  if (a == null) return b == null ? 0 : 1
  if (b == null) return -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a).localeCompare(String(b), undefined, { numeric: true })
}

/**
 * How one record opens: its href (for a real link), the anchor's click (only
 * a plain left click is taken; new-tab clicks stay with the browser), and
 * `open` when the record can be opened at all.
 */
type RecordLinkProps = { href?: string; onClick: (e: MouseEvent<HTMLAnchorElement>) => void; open?: () => void }
type RecordLink<R> = (r: R) => RecordLinkProps

/**
 * How a Collection opens a record: the app's onOpen, else its router at the
 * record's href, else the browser.
 */
function useOpener<R>(schema: RecordSchema<R>, onOpen: ((record: R) => void) | undefined) {
  const navigate = useNavigateFn()
  const go = (href: string, nav: NavigateFn | undefined) => (nav ? nav(href) : window.location.assign(href))
  const open = (r: R) => {
    if (onOpen) return onOpen(r)
    const href = schema.href?.(r)
    if (href) go(href, navigate)
  }
  const link: RecordLink<R> = (r) => {
    const href = schema.href?.(r)
    return {
      href,
      onClick: (e: MouseEvent<HTMLAnchorElement>) => {
        if (!isRoutableClick(e) || (!onOpen && !navigate)) return
        e.preventDefault()
        open(r)
      },
      open: onOpen || href ? () => open(r) : undefined,
    }
  }
  /** An href with no record to hand (a toast's Open after create). */
  const openHref = (href: string) => go(href, navigate)
  return { open, link, openHref, can: !!(onOpen || schema.href), routed: !!(onOpen || navigate) }
}

/**
 * A record's own link: a real <a href> when it has an address, a button when
 * only onOpen can open it, else plain text.
 */
function RecordAnchor({ link, className, labelledBy, children }: { link: RecordLinkProps; className?: string; labelledBy?: string; children: ReactNode }) {
  if (link.href) return <a href={link.href} onClick={link.onClick} aria-labelledby={labelledBy} className={className}>{children}</a>
  if (link.open) return <button type="button" onClick={link.open} aria-labelledby={labelledBy} className={clsx('text-left', className)}>{children}</button>
  return <span className={className}>{children}</span>
}

const PLURAL_RULES = new Intl.PluralRules('en-GB')

/** A field's value for a grid's sort: options by declared order, numbers and times as themselves. */
function sortValue(f: FieldDef<never>, v: unknown): string | number | Date | null {
  if (v === null || v === undefined || v === '') return null
  if (f.kind === 'option') return f.options?.findIndex((o) => o.value === v) ?? 0
  if (f.kind === 'number' || f.kind === 'timestamp') return v as number | Date
  if (f.kind === 'date') return String(v)
  return fieldText(f, v)
}

/** A record at a glance, from a queue: status, transitions, properties, body, and the way to its full page. */
function Peek<R>({ schema, record, onStart, link }: { schema: RecordSchema<R>; record: R; onStart: (t: Transition<R>) => void; link: RecordLinkProps }) {
  const status = schema.fields.find((f) => f.key === schema.status)
  const moves = transitionsFrom(schema, status?.value(record), record)
  const props = schema.fields.filter((f) => f !== status && ['header', 'properties'].includes(placementOf(f)))
  const body = schema.fields.filter((f) => placementOf(f) === 'body')
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-3">
        <div className="flex flex-col gap-1.5">
          {status && <span><FieldValue field={status as FieldDef<never>} value={status.value(record)} /></span>}
          <h3 className="text-sm font-semibold text-fg">{String(schema.title.value(record))}</h3>
        </div>
        <dl className="flex flex-col divide-y divide-line rounded-md border border-line bg-surface-1 px-3 py-1">
          {props.map((f) => (
            <div key={f.key} className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-x-3 py-1.5 text-xs">
              <dt className="text-2xs font-medium text-fg-muted">{f.label}</dt>
              <dd className="min-w-0 text-fg"><FieldValue field={f as FieldDef<never>} value={f.value(record)} /></dd>
            </div>
          ))}
        </dl>
        {body.map((f) => (
          <section key={f.key} aria-label={f.label} className="flex flex-col gap-1">
            <h4 className="text-2xs font-medium text-fg-muted">{f.label}</h4>
            <div className="text-xs text-fg"><FieldValue field={f as FieldDef<never>} value={f.value(record)} /></div>
          </section>
        ))}
        {link.open && <RecordAnchor link={link} className="inline-flex items-center gap-1 self-start text-xs font-medium text-primary-text hover:underline">Open the full page <ArrowUpRight size={12} aria-hidden /></RecordAnchor>}
      </div>
      {moves.length > 0 && (
        <div className="flex flex-wrap gap-2 border-t border-line px-3 py-2.5">
          <TransitionButtons transitions={moves} record={record} onStart={onStart} />
        </div>
      )}
    </div>
  )
}

function useApply<R>(schema: RecordSchema<R>, onChange: CollectionProps<R>['onChange']) {
  const toast = useToast()
  return (records: R[], patch: RecordPatch, summary: string) => {
    if (!onChange) return
    if (!records.length) return toast({ title: 'Nothing changed', description: "You can't change any of these.", intent: 'warning' })
    const undos: (() => void)[] = []
    for (const r of records) {
      const res = onChange(r, patch)
      if (res && typeof res === 'object' && 'error' in res) {
        toast({ title: 'Not saved', description: `${schema.code?.(r) ?? schema.name}: ${res.error}`, intent: 'danger' })
        undos.reverse().forEach((u) => u())
        return
      }
      if (typeof res === 'function') undos.push(res)
    }
    toast({ title: summary, intent: 'success', action: undos.length ? { label: 'Undo', onClick: () => undos.reverse().forEach((u) => u()) } : undefined })
  }
}

const VIEWS: { value: CollectionView; label: string; icon: LucideIcon }[] = [
  { value: 'list', label: 'List', icon: List }, { value: 'board', label: 'Board', icon: Columns3 }, { value: 'queue', label: 'Queue', icon: Inbox }, { value: 'gallery', label: 'Gallery', icon: LayoutGrid },
]

/**
 * One field as a filter. In memory the choices come from the records; with a
 * source, from the server's facet counts (shown beside each choice), keeping
 * the field's declared order and any value already chosen.
 */
function filterField<R>(field: FieldDef<R>, records: R[], counts: Facet[] | undefined, value: string[], onChange: (v: string[]) => void): FilterField {
  let choices = filterChoices(field as FieldDef<never>, counts ? [] : records.map((r) => field.value(r)))
  const countOf = (v: string) => counts?.find((c) => c.value === v)?.count ?? 0
  if (counts) {
    const extra = counts.filter((c) => !choices.some((o) => o.value === c.value)).map((c): FieldOption => ({ value: c.value, label: c.value }))
    choices = [...choices, ...extra].filter((o) => countOf(o.value) > 0 || value.includes(o.value))
  }
  return { key: field.key, label: field.label, options: choices.map((o) => ({ value: o.value, label: o.label, count: counts ? countOf(o.value) : undefined })), value, onChange }
}

function CreateDialog<R>({ schema, open, onOpenChange, onCreate, defaults, openHref }: { schema: RecordSchema<R>; open: boolean; onOpenChange: (o: boolean) => void; onCreate: NonNullable<CollectionProps<R>['onCreate']>; defaults?: RecordPatch; openHref: (href: string) => void }) {
  const toast = useToast()
  const fields = useMemo(() => [schema.title, ...schema.fields.filter((f) => f.create)], [schema])
  const blank = (): RecordPatch => ({
    ...Object.fromEntries(fields.map((f) => [f.key, f.kind === 'labels' || f.kind === 'checklist' ? [] : f.kind === 'text' || f.kind === 'markdown' ? '' : f.required ? f.options?.[0]?.value ?? null : null])),
    ...defaults,
  })
  const [values, setValues] = useState<RecordPatch>(blank)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const submit = () => {
    const errs: Record<string, string> = {}
    for (const f of fields) {
      const msg = validateField(f, values[f.key], null)
      if (msg) errs[f.key] = msg
    }
    setErrors(errs)
    if (Object.keys(errs).length) return
    const res = onCreate(values)
    if (res && 'error' in res) return toast({ title: 'Not created', description: res.error, intent: 'danger' })
    toast({ title: `${schema.name} created`, intent: 'success', action: res?.href ? { label: 'Open', onClick: () => openHref(res.href!) } : undefined })
    setValues(blank())
    onOpenChange(false)
  }
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`New ${schema.name.toLowerCase()}`}
      icon={schema.icon}
      width={560}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button intent="primary" onClick={submit}>Create {schema.name.toLowerCase()}</Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        {fields.map((f) => (
          <Field key={f.key} label={`${f.label}${f.required ? '' : ' (optional)'}`} error={errors[f.key]} description={f.help}>
            <FieldInput field={f as FieldDef<never>} value={values[f.key]} invalid={!!errors[f.key]} onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} />
          </Field>
        ))}
        <button type="submit" hidden />
      </form>
    </Dialog>
  )
}

/** Records with no value in the lane field (or, with `lanes`, a value not listed) go in this lane. */
const NO_LANE = '__none__'

/** One swimlane of a board: a value of the lane field, or the catch-all lane (value null). */
type BoardLane<R> = { key: string; value: string | null; label: string; icon?: LucideIcon; listed: boolean; has: (r: R) => boolean }

/** A lane field's value as a lane key: option, person and reference values are strings; anything else (empty, withheld) is no value. */
const laneValue = <R,>(field: FieldDef<R>, r: R) => {
  const v = field.value(r)
  return typeof v === 'string' && v !== '' ? v : null
}

/**
 * The lanes for a field. Given lanes come in their order, all shown, then "Other" for the rest. Otherwise the
 * field's options in declared order, then values it doesn't list, then "No <field>" (its `empty`) for records
 * without one; lanes with nothing in them are hidden by the board.
 */
function boardLanes<R>(field: FieldDef<R>, records: R[], given?: CollectionLane[]): BoardLane<R>[] {
  const of = (r: R) => laneValue(field, r)
  if (given) {
    const listed = new Set(given.map((l) => l.value))
    return [
      ...given.map((l): BoardLane<R> => ({ key: l.value, value: l.value, label: l.label, icon: l.icon, listed: true, has: (r) => of(r) === l.value })),
      { key: NO_LANE, value: null, label: 'Other', listed: false, has: (r) => { const v = of(r); return v === null || !listed.has(v) } },
    ]
  }
  const options = field.options ?? []
  const known = new Set(options.map((o) => o.value))
  const extra = [...new Set(records.map(of).filter((v): v is string => v !== null && !known.has(v)))]
  return [
    ...options.map((o): BoardLane<R> => ({ key: o.value, value: o.value, label: o.label, icon: optionMark(o).icon, listed: false, has: (r) => of(r) === o.value })),
    ...extra.map((v): BoardLane<R> => ({ key: v, value: v, label: fieldText(field as FieldDef<never>, v), listed: false, has: (r) => of(r) === v })),
    { key: NO_LANE, value: null, label: field.empty ?? `No ${field.label.toLowerCase()}`, listed: false, has: (r) => of(r) === null },
  ]
}

/**
 * "1 issue", "4 issues", "2,340 tables": a count with the schema's name or
 * plural, chosen by the plural rules (Intl.PluralRules).
 */
export function recordCount(schema: { name: string; plural: string }, n: number) {
  return `${n.toLocaleString('en-GB')} ${(PLURAL_RULES.select(n) === 'one' ? schema.name : schema.plural).toLowerCase()}`
}

/** The scroll area runs to the body's edges (the padding is inside it), so columns scroll to the page edge instead of being cut off beside the background. */
function Board<R>({ schema, records, group, columns, limits, card, onMove, actions, expand, onTick, lanes, link }: {
  schema: RecordSchema<R>; records: R[]; group: FieldDef<R>
  /** The columns to show, in order: the group field's options, or the app's chosen subset. */
  columns: FieldOption[]
  limits?: Record<string, number>; card: FieldDef<R>[]
  /** Move a card to a column and, when `lane` is given, set the lane field too (null: no value). */
  onMove: (r: R, value: string, lane?: string | null) => void
  actions?: (record: R) => RecordAction[]
  /** How each card's title opens its record. */
  link: RecordLink<R>
  /** A checklist field to list on each card (sub-tasks), tickable where the record can be changed. */
  expand?: FieldDef<R>
  onTick?: (r: R, items: ChecklistItem[]) => void
  /** Swimlanes: one row of the columns per lane value. */
  lanes?: { field: FieldDef<R>; list: BoardLane<R>[] }
}) {
  const runner = useActionRunner()
  const idBase = useId()
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const drop = (value: string, lane?: BoardLane<R>) => (e: DragEvent) => {
    e.preventDefault()
    setOver(null)
    const r = records.find((x) => schema.id(x) === dragging)
    if (r) {
      const laneMoves = !!lane && !lane.has(r)
      if (group.value(r) !== value || laneMoves) onMove(r, value, laneMoves ? lane!.value : undefined)
    }
    setDragging(null)
  }
  const dropZone = (key: string, value: string, lane?: BoardLane<R>) => ({
    onDragOver: (e: DragEvent) => {
      e.preventDefault()
      setOver(key)
    },
    onDragLeave: () => setOver((o) => (o === key ? null : o)),
    onDrop: drop(value, lane),
  })
  // The lane field's choices for a card's menu: every lane value, and none when the field may be empty.
  const laneChoices = lanes ? [
    ...lanes.list.filter((l) => l.value !== null).map((l) => ({ value: l.value, label: l.label, icon: l.icon })),
    ...(lanes.field.required ? [] : [{ value: null, label: lanes.field.empty ?? 'None', icon: undefined }]),
  ] : []

  /** A column's header. Outside a column's section it is a div: a bare header element would be a page banner. */
  const header = (col: FieldOption, count: number, Tag_: 'header' | 'div' = 'header') => {
    const limit = limits?.[col.value]
    const overLimit = limit !== undefined && count > limit
    return (
      <Tag_ className={clsx('flex h-header items-center gap-2 border-b border-line px-3', col.intent === 'success' && 'rounded-t-md bg-success-soft')}>
        {col.icon && <col.icon size={13} aria-hidden className={col.intent && col.intent !== 'none' ? INTENT_TEXT[col.intent] : 'text-fg-muted'} />}
        <Truncated><h2 className="flex-1 truncate text-xs font-semibold text-fg">{col.label}</h2></Truncated>
        <span data-numeric className="text-2xs text-fg-muted">{count}{limit !== undefined && ` / ${limit}`}</span>
        {overLimit && <Tag intent="warning" icon={TriangleAlert}>Over limit</Tag>}
      </Tag_>
    )
  }

  const cardOf = (r: R, done: boolean) => {
    const id = schema.id(r)
    const code = schema.code?.(r)
    const name = code ?? schema.title.value(r)
    const codeId = `${idBase}-${id}-code`
    const titleId = `${idBase}-${id}-title`
    // One place for each kind, so every card scans the same: what it is, its title, then when, how big and who.
    const has = card.filter((f) => f.kind !== 'checklist' && !isEmpty(f as FieldDef<never>, f.value(r)))
    const icons = has.filter((f) => f.card === 'icon')
    const head = has.filter((f) => f.card !== 'icon' && f.kind === 'option')
    const sized = has.filter((f) => f.kind === 'number' || f.kind === 'duration')
    const end = [...sized, ...has.filter((f) => f.kind === 'person')]
    const foot = has.filter((f) => !icons.includes(f) && !head.includes(f) && !end.includes(f))
    const small = (f: FieldDef<R>) => <span key={f.key} className="inline-flex items-center"><span className="sr-only">{f.label}: </span><FieldValue field={f as FieldDef<never>} value={f.value(r)} compact /></span>
    return (
      <li
        key={id}
        draggable
        onDragStart={(e) => {
          setDragging(id)
          e.dataTransfer.effectAllowed = 'move'
        }}
        onDragEnd={() => setDragging(null)}
        className={clsx('relative flex flex-col gap-2 rounded-sm border border-line bg-surface-0 p-2 text-xs hover:border-line-strong', done && 'border-l-2 border-l-success hover:border-l-success', dragging === id && 'opacity-50')}
      >
        <div className="flex min-h-control-sm items-center gap-1.5">
          {code || head.length > 0 || icons.length > 0 ? (
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1">
              {done && <CircleCheck size={12} aria-hidden className="shrink-0 text-success-text" />}
              {icons.map((f) => <FieldIcon key={f.key} field={f as FieldDef<never>} value={f.value(r)} />)}
              {code && <span id={codeId} className="font-mono text-2xs whitespace-nowrap text-primary-text">{code}</span>}
              {head.map((f) => <span key={f.key} className="inline-flex min-w-0 text-2xs text-fg-muted"><span className="sr-only">{f.label}: </span><FieldValue field={f as FieldDef<never>} value={f.value(r)} compact /></span>)}
            </div>
          ) : <span className="flex-1" />}
          <Menu align="end" trigger={<IconButton size="sm" icon={Ellipsis} label={`Actions for ${name}`} className="relative" />}>
            <Submenu label="Move to" icon={ArrowRightLeft}>
              {columns.map((c) => <MenuItem key={c.value} icon={c.icon} disabled={c.value === group.value(r)} onClick={() => onMove(r, c.value)}>{c.label}</MenuItem>)}
            </Submenu>
            {lanes && isEditable(lanes.field as FieldDef<never>, r) && (
              <Submenu label={`Set ${lanes.field.label.toLowerCase()}`} icon={Rows3}>
                {laneChoices.map((l) => (
                  <MenuItem key={l.value ?? NO_LANE} icon={l.icon} disabled={l.value === laneValue(lanes.field, r)} onClick={() => onMove(r, group.value(r) as string, l.value)}>{l.label}</MenuItem>
                ))}
              </Submenu>
            )}
            {(() => {
              const more = actions?.(r) ?? []
              return more.length > 0 && (
                <>
                  <MenuSeparator />
                  {more.map((a) => <MenuItem key={a.id} icon={a.icon} intent={a.intent} disabled={a.disabled} onClick={() => runner.run(a)}>{a.label}</MenuItem>)}
                </>
              )
            })()}
          </Menu>
        </div>
        <RecordAnchor link={link(r)} labelledBy={code ? `${codeId} ${titleId}` : undefined} className="font-medium text-fg after:absolute after:inset-0 hover:underline"><span id={titleId}>{schema.title.value(r) as string}</span></RecordAnchor>
        {(foot.length > 0 || end.length > 0) && (
          <div className="flex items-center gap-3 text-2xs text-fg-muted">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">{foot.map(small)}</div>
            {end.length > 0 && <div className="flex shrink-0 items-center gap-2">{end.map(small)}</div>}
          </div>
        )}
        {expand && (() => {
          const items = (expand.value(r) as ChecklistItem[] | null) ?? []
          if (!items.length) return null
          const can = !!onTick && isEditable(expand as FieldDef<never>, r)
          return (
            <ul aria-label={`${expand.label} of ${name}`} className="relative flex flex-col gap-1 border-t border-line pt-2">
              {items.map((it) => (
                <li key={it.id} className="text-xs">
                  {can ? (
                    <Checkbox checked={it.done} onCheckedChange={(c) => onTick!(r, items.map((x) => (x.id === it.id ? { ...x, done: !!c } : x)))}>
                      <span className={it.done ? 'text-fg-muted line-through' : 'text-fg'}>{it.text}</span>
                    </Checkbox>
                  ) : (
                    <span className="flex items-center gap-1.5">
                      {it.done ? <CircleCheck size={12} aria-hidden className="text-success-text" /> : <span aria-hidden className="size-3 rounded-full border border-line-strong" />}
                      <span className={it.done ? 'text-fg-muted line-through' : 'text-fg'}>{it.text}<span className="sr-only">{it.done ? ' (done)' : ' (to do)'}</span></span>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )
        })()}
      </li>
    )
  }

  if (lanes) {
    const { field, list } = lanes
    // Empty lanes are hidden, unless the app listed them.
    const shownLanes = list.map((lane) => ({ lane, items: records.filter(lane.has) })).filter(({ lane, items }) => lane.listed || items.length > 0)
    return (
      <div className="-mx-4 flex min-h-0 flex-1 flex-col overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">
        <div className="flex min-w-fit flex-col gap-3">
          {/* Column headers once, with counts and limits across every lane. */}
          <div role="group" aria-label="Columns" className="flex gap-3 rounded-md border border-line bg-surface-1 px-2 pt-2">
            {columns.map((col) => (
              <div key={col.value} className="flex min-w-64 max-w-96 flex-1 flex-col">{header(col, records.filter((r) => group.value(r) === col.value).length, 'div')}</div>
            ))}
          </div>
          {shownLanes.map(({ lane, items }) => {
            const key = `${field.key}:${lane.key}`
            const open = !collapsed.has(key)
            const bodyId = `${idBase}-lane-${lane.key}`
            return (
              <section key={key} aria-label={`${field.label}: ${lane.label}, ${recordCount(schema, items.length)}`} className="flex flex-col gap-2 rounded-md border border-line bg-surface-1 p-2">
                <h3 className="flex">
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={open ? bodyId : undefined}
                    onClick={() => setCollapsed((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n })}
                    className="flex min-h-control-sm items-center gap-2 rounded-sm px-1 text-xs font-semibold text-fg hover:bg-surface-hover"
                  >
                    {open ? <ChevronDown size={14} aria-hidden className="text-fg-muted" /> : <ChevronRight size={14} aria-hidden className="text-fg-muted" />}
                    {field.kind === 'person' && lane.value !== null ? <span aria-hidden><Avatar name={lane.label} size="sm" /></span> : lane.icon && <lane.icon size={13} aria-hidden className="text-fg-muted" />}
                    <span>{lane.label}</span>
                    <span data-numeric className="text-2xs font-normal text-fg-muted">{items.length}</span>
                  </button>
                </h3>
                {open && (
                  <div id={bodyId} className="flex gap-3">
                    {columns.map((col) => {
                      const cell = items.filter((r) => group.value(r) === col.value)
                      const zone = `${lane.key}|${col.value}`
                      return (
                        <div
                          key={col.value}
                          role="group"
                          aria-label={`${col.label}, ${lane.label}: ${cell.length}`}
                          {...dropZone(zone, col.value, lane)}
                          className={clsx('flex min-w-64 max-w-96 flex-1 flex-col rounded-sm border', over === zone ? 'border-primary' : 'border-transparent')}
                        >
                          {cell.length > 0 ? <ol className="flex flex-col gap-2">{cell.map((r) => cardOf(r, col.intent === 'success'))}</ol> : <div className="min-h-12" />}
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            )
          })}
        </div>
        {runner.dialogs}
      </div>
    )
  }

  return (
    <div className="-mx-4 flex min-h-0 flex-1 gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">
      {columns.map((col) => {
        const items = records.filter((r) => group.value(r) === col.value)
        // A success column (Done) reads as done: green icon, and each card a green edge and tick.
        const done = col.intent === 'success'
        return (
          <section
            key={col.value}
            aria-label={`${col.label}: ${items.length}`}
            {...dropZone(col.value, col.value)}
            className={clsx('flex min-w-64 max-w-96 flex-1 flex-col rounded-md border bg-surface-1', over === col.value ? 'border-primary' : 'border-line')}
          >
            {header(col, items.length)}
            <ol className="flex flex-col gap-2 p-2">
              {items.map((r) => cardOf(r, done))}
              {items.length === 0 && <li className="px-1 py-3 text-center text-2xs text-fg-subtle">Nothing here</li>}
            </ol>
          </section>
        )
      })}
      {runner.dialogs}
    </div>
  )
}

/**
 * What a printed list is narrowed to, for the line that replaces the toolbar
 * on paper: "Filtered view “Stale marts”: search “orders”; Layer: Marts. 12 of 630 tables."
 */
function printStatement<R>(schema: RecordSchema<R>, { filters, filterable, quick, shown, total, view }: { filters: CollectionFilters; filterable: FieldDef<R>[]; quick: string[]; shown: number; total?: number; view?: string }) {
  const parts = [
    ...(filters.query.trim() ? [`search “${filters.query.trim()}”`] : []),
    ...filterable.filter((f) => filters.fields[f.key]?.length).map((f) => `${f.label}: ${filters.fields[f.key].map((v) => f.options?.find((o) => o.value === v)?.label ?? v).join(', ')}`),
    ...quick,
  ]
  const count = total !== undefined && total !== shown ? `${shown.toLocaleString('en-GB')} of ${recordCount(schema, total)}` : recordCount(schema, shown)
  const name = view ? `View “${view}”` : 'Filtered view'
  return parts.length ? `${name}: ${parts.join('; ')}. ${count}.` : `${view ? `${name}. ` : ''}All ${count}.`
}

const NO_ROWS: never[] = []

/** One record as a gallery card: title, card fields as meta and tags, its marking, its picture and link. */
function galleryItem<R>(schema: RecordSchema<R>, r: R, card: FieldDef<R>[], thumbnail: ((record: R) => string | undefined) | undefined, href: string | undefined): CardGridItem {
  const meta: string[] = []
  const tags: string[] = []
  for (const f of card) {
    if (f.kind === 'marking' || f.kind === 'checklist') continue
    const v = f.value(r)
    if (isEmpty(f as FieldDef<never>, v)) continue
    if (f.kind === 'labels') tags.push(...(v as string[]))
    else if (f.kind === 'option') tags.push(fieldText(f as FieldDef<never>, v))
    else meta.push(fieldText(f as FieldDef<never>, v))
  }
  const code = schema.code?.(r)
  return {
    id: schema.id(r),
    title: String(schema.title.value(r)),
    href,
    thumbnail: thumbnail?.(r),
    icon: schema.icon,
    meta: [code, ...meta].filter(Boolean).join(' · ') || undefined,
    tags,
    marking: recordMarkingOf(schema.fields, r),
  }
}
/** No value can match this: a filter whose quick and chosen values don't overlap. */
const NOTHING = '\u0000nothing'

export function Collection<R>(props: CollectionProps<R>) {
  const { schema, title, description, crumbs, onChange, onCreate, limits, summary, actions, background, source, pageSize = 50 } = props
  const server = !!source
  // A board or queue needs every record, so a server-driven collection is a list.
  const views: CollectionView[] = server ? ['list'] : props.views ?? ['list']
  const saveBackground = useSaveBackground('Background', background)
  const [choosingBackground, setChoosingBackground] = useState(false)
  const [ownView, setOwnView] = useState<CollectionView>(views[0])
  const view = server ? 'list' : props.view ?? ownView
  const setView = (v: CollectionView) => (props.onViewChange ? props.onViewChange(v) : setOwnView(v))
  // Saved views: the open one (the default on load) seeds the starting state.
  const saved = useSavedViews(props.savedViews)
  const startView = saved.initial
  const [ownFilters, setOwnFilters] = useState<CollectionFilters>(() => (startView ? { query: startView.search ?? '', fields: startView.filters ?? {} } : NO_FILTERS))
  const filters = props.filters ?? ownFilters
  const [page, setPage] = useState(0)
  const setFilters = (f: CollectionFilters) => {
    setPage(0)
    if (props.onFiltersChange) props.onFiltersChange(f)
    else setOwnFilters(f)
  }
  const [ownCreating, setOwnCreating] = useState(false)
  const creating = props.creating ?? ownCreating
  const setCreating = (o: boolean) => (props.onCreatingChange ? props.onCreatingChange(o) : setOwnCreating(o))
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const apply = useApply(schema, onChange)
  const toast = useToast()
  const opener = useOpener(schema, props.onOpen)
  const downloads = useDownload()
  // The list's sort, kept here so Export CSV writes rows in the order shown (and, with a source, so the server sorts).
  const schemaSort: TableSort | null = schema.sort ? { key: schema.sort.key, desc: !!schema.sort.desc } : null
  const [sort, setSortState] = useState<TableSort | null>(startView?.sort ? { key: startView.sort.key, desc: !!startView.sort.desc } : schemaSort)
  const setSort = (s: TableSort | null) => {
    setSortState(s)
    setPage(0)
  }
  // Columns the person chose (Columns menu, saved views); null: the schema's.
  const [chosenColumns, setChosenColumns] = useState<string[] | null>(startView?.columns ?? null)
  const [peekId, setPeekId] = useState<string | null>(null)
  // Done: the records have left this stage, so clear the ticks and close the peek.
  const transitions = useTransitions(schema, () => (setSelected(new Set()), setPeekId(null)))
  const searchRef = useRef<HTMLInputElement>(null)

  // "/" jumps to search from anywhere on the page, as on most list screens.
  useShortcuts([{ keys: '/', label: 'Search this list', onPress: () => searchRef.current?.focus() }])

  const all = [schema.title, ...schema.fields]
  const filterable = schema.fields.filter((f) => isFilterable(f as FieldDef<never>))
  const searchable = all.filter((f) => isSearchable(f as FieldDef<never>))
  const groupBy = schema.fields.find((f) => f.key === (props.groupBy ?? schema.status))
  const bulk = schema.fields.filter((f) => isBulk(f as FieldDef<never>))
  const card = schema.fields.filter((f) => f.card)
  // Sub-tasks on the board: the card's checklist field, listed in full when shown.
  const checklistOnCard = card.find((f) => f.kind === 'checklist')
  const [showSubtasks, setShowSubtasks] = useState(false)
  const defaultColumns = schema.fields.filter((f) => f.column ?? (placementOf(f) === 'header' || (placementOf(f) === 'properties' && f.kind !== 'reference')))
  // Fields the Columns menu offers: anything that reads on one line.
  const columnChoices = schema.fields.filter((f) => placementOf(f) !== 'body' && !['secret', 'code', 'json', 'schema', 'markdown', 'checklist'].includes(f.kind))
  const columnsOf = chosenColumns ? chosenColumns.map((k) => columnChoices.find((f) => f.key === k)).filter((f): f is FieldDef<R> => !!f) : defaultColumns
  const toggleColumn = (key: string, on: boolean) => {
    const keys = columnsOf.map((f) => f.key)
    const next = columnChoices.map((f) => f.key).filter((k) => (k === key ? on : keys.includes(k)))
    setChosenColumns(next.join('\u0000') === defaultColumns.map((f) => f.key).join('\u0000') ? null : next)
  }

  // Quick filters: controlled by activeQuickFilters, else kept here. With a source only those with `filters` can be asked for.
  const quickFilters = (props.quickFilters ?? (NO_QUICK as CollectionQuickFilter<R>[])).filter((q) => !server || q.filters)
  const [ownQuick, setOwnQuick] = useState<string[]>(startView?.quick ?? [])
  const activeQuick = (props.activeQuickFilters ?? ownQuick).filter((id) => quickFilters.some((q) => q.id === id))
  const setQuick = (ids: string[]) => {
    setPage(0)
    if (props.onQuickFiltersChange) props.onQuickFiltersChange(ids)
    else setOwnQuick(ids)
  }

  // Server-driven: the search goes out once typing pauses; everything else at once.
  const [sentSearch, setSentSearch] = useState(filters.query)
  useEffect(() => {
    if (!server || sentSearch === filters.query) return
    const t = setTimeout(() => {
      setSentSearch(filters.query)
      setPage(0)
    }, 250)
    return () => clearTimeout(t)
  }, [server, filters.query, sentSearch])
  /** The chosen values and active quick filters as one query filter set: values of one field intersect. */
  const queryFilters = (() => {
    const out: Record<string, string[]> = Object.fromEntries(Object.entries(filters.fields).filter(([, v]) => v.length))
    for (const q of quickFilters.filter((x) => activeQuick.includes(x.id))) {
      for (const [k, v] of Object.entries(q.filters ?? {})) {
        const both = out[k] ? out[k].filter((x) => v.includes(x)) : v
        out[k] = both.length ? both : [NOTHING]
      }
    }
    return out
  })()
  const query: ListQuery = {
    search: sentSearch.trim() || undefined,
    filters: queryFilters,
    sort: sort ?? undefined,
    page,
    pageSize,
    facets: filterable.map((f) => f.key),
  }
  const data = useCollection(source ?? null, query)
  const records = server ? data.rows : props.records ?? (NO_ROWS as R[])

  const shown = useMemo(() => {
    if (server) return records
    const q = filters.query.trim().toLowerCase()
    const quick = quickFilters.filter((x) => activeQuick.includes(x.id))
    const passesQuick = (x: CollectionQuickFilter<R>, r: R) =>
      x.match ? x.match(r) : Object.entries(x.filters ?? {}).every(([k, v]) => {
        const f = schema.fields.find((y) => y.key === k)
        return !f || fieldMatches(f as FieldDef<never>, f.value(r), v)
      })
    return records.filter((r) => {
      if (q && !(`${schema.code?.(r) ?? ''} ${searchable.map((f) => fieldText(f as FieldDef<never>, f.value(r))).join(' ')}`.toLowerCase().includes(q))) return false
      if (!quick.every((x) => passesQuick(x, r))) return false
      return filterable.every((f) => fieldMatches(f as FieldDef<never>, f.value(r), filters.fields[f.key] ?? []))
    })
    // activeQuick is derived each render; its contents are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server, records, filters, schema, searchable, filterable, quickFilters.length, activeQuick.join('\u0000')])

  // Saved views: the state a view holds, and opening one.
  const viewNow: ViewState = { search: filters.query, filters: filters.fields, quick: activeQuick, sort, columns: chosenColumns ?? undefined }
  const openView = (v: SavedView | null) => {
    setFilters(v ? { query: v.search ?? '', fields: v.filters ?? {} } : NO_FILTERS)
    setSentSearch(v?.search ?? '')
    setQuick(v?.quick ?? [])
    setSort(v?.sort ? { key: v.sort.key, desc: !!v.sort.desc } : schemaSort)
    setChosenColumns(v?.columns ?? null)
    saved.setActive(v?.id ?? null)
  }

  // Board columns: the app's subset and order of the group field's options, else all of them.
  const boardColumns: FieldOption[] = groupBy
    ? props.columns
      ? props.columns.map((c) => {
        const o = groupBy.options?.find((x) => x.value === c.value)
        return { ...(o ?? { value: c.value, label: c.value }), label: c.label ?? o?.label ?? c.value }
      })
      : groupBy.options ?? []
    : []
  const inColumns = groupBy && props.columns ? shown.filter((r) => boardColumns.some((c) => c.value === groupBy.value(r))) : shown
  const hiddenCount = shown.length - inColumns.length

  // Swimlanes: controlled by onLanesByChange; kept here when the toolbar can switch them; else the prop as given.
  const [ownLanesBy, setOwnLanesBy] = useState<string | null>(props.lanesBy ?? null)
  const lanesBy = props.onLanesByChange || !props.laneChoices ? props.lanesBy ?? null : ownLanesBy
  const setLanesBy = (key: string | null) => (props.onLanesByChange ? props.onLanesByChange(key) : setOwnLanesBy(key))
  const laneField = lanesBy && lanesBy !== groupBy?.key ? schema.fields.find((f) => f.key === lanesBy) : undefined
  const laneChoiceFields = (props.laneChoices ?? []).map((k) => schema.fields.find((f) => f.key === k)).filter((f): f is FieldDef<R> => !!f)
  const lanes = laneField ? { field: laneField, list: boardLanes(laneField, inColumns, props.lanes) } : undefined

  const statusField = schema.fields.find((f) => f.key === (props.groupBy ?? schema.status))
  const stages = statusField?.options ?? []
  const [ownStage, setOwnStage] = useState<string>(stages[0]?.value ?? '')
  const stage = props.stage ?? ownStage
  const setStage = (v: string) => {
    setSelected(new Set())
    setPeekId(null)
    if (props.onStageChange) props.onStageChange(v)
    else setOwnStage(v)
  }
  const inStage = view === 'queue' && statusField ? shown.filter((r) => statusField.value(r) === stage) : shown
  const peek = peekId ? records.find((r) => schema.id(r) === peekId) : undefined
  const stageMoves = transitionsFrom(schema, stage)

  // Export: the code, the title and the list's columns, as text; exportCsv defuses formula-like cells.
  const csvColumns: DataGridColumn<R>[] = [
    ...(schema.code ? [{ key: '__code', header: 'Code', value: (r: R) => schema.code!(r) }] : []),
    ...[schema.title, ...columnsOf].map((f): DataGridColumn<R> => ({ key: f.key, header: f.label, value: (r) => fieldText(f as FieldDef<never>, f.value(r)) })),
  ]
  // Marked: the highest of the list's marking and the rows' is the first and last line, and in the name.
  const exportRows = (rows: R[]) => {
    const file = markedCsvFile({ name: props.exportName!, rows, columns: csvColumns, marking: props.marking, markingOf: (r) => recordMarkingOf(schema.fields, r) })
    void downloads.save(file.name, file.text, 'text/csv;charset=utf-8').then((res) => {
      if (res.error) toast({ title: `${file.name} wasn't downloaded`, description: res.error, intent: 'danger' })
    })
  }
  // With a source, every matching record is read from it (a page at a time), in the server's order.
  const [exporting, setExporting] = useState(false)
  const exportFrom = async (q: ListQuery) => {
    if (!source) return
    setExporting(true)
    try {
      const { rows, total, truncated } = await fetchAllRows(source, q)
      exportRows(rows)
      if (truncated) toast({ title: `Exported the first ${EXPORT_LIMIT.toLocaleString('en-GB')} of ${recordCount(schema, total)}`, description: 'Narrow the filters to export the rest.', intent: 'warning' })
    } catch (e) {
      toast({ title: 'Nothing was exported', description: e instanceof Error && e.message ? e.message : 'Try again.', intent: 'danger' })
    } finally {
      setExporting(false)
    }
  }

  const active = filters.query.trim() !== '' || Object.values(filters.fields).some((v) => v.length) || activeQuick.length > 0
  const total = server ? data.total : records.length
  const clearFilters = () => {
    setFilters(NO_FILTERS)
    setSentSearch('')
    if (activeQuick.length) setQuick([])
  }
  const selectedRecords = inStage.filter((r) => selected.has(schema.id(r)))

  // Records with a page of their own: the table or grid makes each title a link to it. An app's onOpen opens them its own way.
  const pageHref = props.onOpen ? undefined : schema.href
  // A kind that shows as its icon (`card: 'icon'`) leads the title and needs no column, unless someone chose one.
  const titleIcons = chosenColumns ? [] : schema.fields.filter((f) => f.card === 'icon')
  const columns: TableColumn<R>[] = [
    {
      key: schema.title.key,
      header: schema.title.label,
      stacked: 'title',
      width: '20rem',
      sort: (r) => schema.title.value(r) as string,
      cell: (r) => {
        const name = (
          <>
            {titleIcons.filter((f) => !isEmpty(f as FieldDef<never>, f.value(r))).map((f) => <span key={f.key} className="mr-1.5 inline-flex align-text-bottom"><FieldIcon field={f as FieldDef<never>} value={f.value(r)} /></span>)}
            {schema.code && <span className="mr-2 font-mono text-2xs whitespace-nowrap text-primary-text">{schema.code(r)}</span>}
            {/* With a key, the key carries the link colour and the title stays plain, as on the Backlog and the board. */}
            {schema.code ? <span className="text-fg">{schema.title.value(r) as string}</span> : schema.title.value(r) as string}
          </>
        )
        return pageHref ? name : <RecordAnchor link={opener.link(r)} className="text-fg hover:underline">{name}</RecordAnchor>
      },
    },
    ...columnsOf.filter((f) => !titleIcons.includes(f)).map((f): TableColumn<R> => ({
      key: f.key,
      header: f.label,
      align: f.kind === 'number' ? 'right' : 'left',
      ...columnSize(f as FieldDef<never>),
      // Sort through the field's own order (options in declared order, empty last).
      sort: (() => {
        let rank: Map<R, number> | null = null
        return (r: R) => {
          rank ??= new Map([...records].sort((a, b) => fieldCompare(f as FieldDef<never>, f.value(a), f.value(b))).map((x, i) => [x, i]))
          return rank.get(r) ?? 0
        }
      })(),
      cell: (r) => <FieldValue field={f as FieldDef<never>} value={f.value(r)} compact={f.kind === 'person' ? false : undefined} />,
    })),
  ]

  const gridColumns: DataGridColumn<R>[] = [
    { key: schema.title.key, header: schema.title.label, width: '22rem', stacked: 'title', value: (r) => `${schema.code?.(r) ?? ''} ${schema.title.value(r)}`.trim(), sort: (r) => String(schema.title.value(r)), cell: columns[0].cell },
    ...columnsOf.map((f): DataGridColumn<R> => ({
      key: f.key,
      header: f.label,
      align: f.kind === 'number' ? 'right' : 'left',
      width: f.kind === 'marking' ? markingWidth(shown.map((r) => fieldText(f as FieldDef<never>, f.value(r)))) : GRID_WIDTH[f.kind] ?? COLUMN_WIDTH[f.kind] ?? '9rem',
      value: (r) => fieldText(f as FieldDef<never>, f.value(r)),
      sort: (r) => sortValue(f as FieldDef<never>, f.value(r)),
      cell: (r) => <FieldValue field={f as FieldDef<never>} value={f.value(r)} compact={f.kind === 'person' ? false : undefined} />,
    })),
  ]
  // The records shown, in the list's sort order: what "Export these" writes.
  const sortedShown = (() => {
    const by = sort && columns.find((c) => c.key === sort.key)?.sort
    if (!by) return shown
    return [...shown].sort((a, b) => {
      const va = by(a)
      const vb = by(b)
      if (va == null || vb == null) return compareValues(va, vb)
      return sort.desc ? compareValues(vb, va) : compareValues(va, vb)
    })
  })()
  const filterFields = filterable.map((f) => filterField(f, records, server ? data.facets[f.key] ?? [] : undefined, filters.fields[f.key] ?? [], (v) => setFilters({ ...filters, fields: { ...filters.fields, [f.key]: v } })))
  const filterToggles = quickFilters.map((q) => ({ id: q.id, label: q.label, on: activeQuick.includes(q.id), onChange: (on: boolean) => setQuick(on ? [...activeQuick, q.id] : activeQuick.filter((x) => x !== q.id)) }))
  const sharedMenu = filtersShareMenu(filterFields, filterToggles)
  const canSelect = !!(onChange && bulk.length && bulk.some((f) => isEditable(f as FieldDef<never>)))

  return (
    <div className="flex min-h-full flex-col" data-collection={schema.plural}>
      <PageHeader
        crumbs={crumbs}
        icon={schema.icon}
        title={title}
        description={description}
        actions={
          <>
            {actions}
            {(props.menu || background?.onChange) && (
              <Menu align="end" trigger={<IconButton icon={Ellipsis} label="More actions" variant="secondary" />}>
                {props.menu}
                {props.menu && background?.onChange && <MenuSeparator />}
                {background?.onChange && <MenuItem icon={Paintbrush} onClick={() => setChoosingBackground(true)}>Background…</MenuItem>}
              </Menu>
            )}
            {props.exportName && !downloads.off && server ? (
              !active ? (
                <Button variant="secondary" icon={Download} loading={exporting} disabled={!total} onClick={() => void exportFrom(query)}>Export CSV</Button>
              ) : (
                <Menu align="end" trigger={<Button variant="secondary" icon={Download} rightIcon={ChevronDown} loading={exporting}>Export CSV</Button>}>
                  <MenuItem disabled={!total} onClick={() => void exportFrom(query)}>Export these {recordCount(schema, total)}</MenuItem>
                  <MenuItem onClick={() => void exportFrom({ sort: query.sort })}>Export all {schema.plural.toLowerCase()}</MenuItem>
                </Menu>
              )
            ) : props.exportName && !downloads.off && (shown.length === records.length || !shown.length ? (
              <Button variant="secondary" icon={Download} disabled={!shown.length} onClick={() => exportRows(sortedShown)}>Export CSV</Button>
            ) : (
              <Menu align="end" trigger={<Button variant="secondary" icon={Download} rightIcon={ChevronDown}>Export CSV</Button>}>
                <MenuItem onClick={() => exportRows(sortedShown)}>Export these {recordCount(schema, shown.length)}</MenuItem>
                <MenuItem onClick={() => exportRows(records)}>Export all {recordCount(schema, records.length)}</MenuItem>
              </Menu>
            ))}
            {onCreate && props.newButton !== false && <Button intent="primary" icon={Plus} onClick={() => setCreating(true)}>New {schema.name.toLowerCase()}</Button>}
          </>
        }
      />
      <div data-background-host={background?.value ? '' : undefined} className="relative isolate flex min-w-0 flex-1 flex-col gap-3 overflow-hidden p-4 sm:p-6">
        <Background value={background?.value ?? null} fade="top-right" />
        {background?.onChange && (
          <Dialog open={choosingBackground} onOpenChange={setChoosingBackground} title="Background" width={360}>
            <BackgroundChoices value={background.value} onChange={saveBackground} label={`${typeof title === 'string' ? title : schema.plural} background`} />
          </Dialog>
        )}
        {/* On paper the toolbar is replaced by one line saying what the list is narrowed to. */}
        <p data-print="only" className="text-xs text-fg">{printStatement(schema, { filters, filterable, quick: quickFilters.filter((q) => activeQuick.includes(q.id)).map((q) => q.label), shown: server ? total : shown.length, total: server ? undefined : records.length, view: saved.active ? props.savedViews?.views.find((v) => v.id === saved.active)?.name : undefined })}</p>
        {props.toolbar !== false && <div role="search" data-print="hide" aria-label={`Filter ${schema.plural.toLowerCase()}`} className="relative flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface-1 p-2">
          {props.savedViews && (
            <SavedViews
              plural={schema.plural.toLowerCase()}
              views={props.savedViews.views}
              active={saved.active}
              current={viewNow}
              onSelect={openView}
              onSave={props.savedViews.onSave}
              onDelete={props.savedViews.onDelete}
              onDefault={props.savedViews.onDefault}
            />
          )}
          <TextInput
            ref={searchRef}
            size="sm"
            leftIcon={Search}
            rightElement={filters.query ? <IconButton size="sm" icon={X} label="Clear search" tooltip={false} onClick={() => setFilters({ ...filters, query: '' })} /> : <Kbd>/</Kbd>}
            aria-label={`Search ${schema.plural.toLowerCase()}`}
            placeholder={`Search ${schema.plural.toLowerCase()}`}
            value={filters.query}
            onChange={(e) => setFilters({ ...filters, query: e.target.value })}
            className="w-56 max-w-full"
          />
          {/* Said, not shown: the columns, the pager and the rows already show how many there are. */}
          <span className="sr-only" aria-live="polite">
            {server
              ? data.loading && !records.length ? `Loading ${schema.plural.toLowerCase()}…` : `${recordCount(schema, total)}${active ? ' match' : ''}`
              : shown.length === records.length ? recordCount(schema, records.length) : `${shown.length.toLocaleString('en-GB')} of ${recordCount(schema, records.length)}`}
          </span>
          {view === 'board' && hiddenCount > 0 && <span data-numeric className="text-2xs text-fg-muted">{recordCount(schema, hiddenCount)} in hidden columns</span>}
          {server && data.loading && records.length > 0 && <Spinner size={12} label="Updating" />}
          {server && <LiveStatus updatedAt={data.updatedAt} stale={data.stale} live={!!source?.subscribe} waiting={data.waiting} loading={data.loading} onRefresh={data.refresh} />}
          {/* Search on the left, filters and view controls on the right: the same strip as Table and ListToolbar (FB-205). */}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            <FilterMenu fields={filterFields} toggles={filterToggles} />
            {active && !sharedMenu && <Button size="sm" variant="secondary" icon={X} onClick={clearFilters}>Clear</Button>}
            {props.savedViews && view === 'list' && (
              <Menu
                align="end"
                trigger={<Button size="sm" variant="secondary" icon={TableProperties}>Columns</Button>}
              >
                <MenuLabel>Columns</MenuLabel>
                {columnChoices.map((f) => (
                  <MenuCheckboxItem key={f.key} checked={columnsOf.includes(f)} onCheckedChange={(on) => toggleColumn(f.key, on)} closeOnClick={false}>{f.label}</MenuCheckboxItem>
                ))}
                {chosenColumns && (
                  <>
                    <MenuSeparator />
                    <MenuItem onClick={() => setChosenColumns(null)}>Reset columns</MenuItem>
                  </>
                )}
              </Menu>
            )}
            {view === 'board' && (laneChoiceFields.length > 0 || checklistOnCard) && (
              <Menu align="end" trigger={<Button size="sm" variant="secondary" icon={SlidersHorizontal} active={!!laneField || showSubtasks}>Display</Button>}>
                {checklistOnCard && <MenuCheckboxItem checked={showSubtasks} onCheckedChange={setShowSubtasks} closeOnClick={false}>{checklistOnCard.label}</MenuCheckboxItem>}
                {checklistOnCard && laneChoiceFields.length > 0 && <MenuSeparator />}
                {laneChoiceFields.length > 0 && (
                  <>
                    <MenuLabel>Swimlanes</MenuLabel>
                    <MenuRadioGroup value={laneField?.key ?? NO_LANE} onValueChange={(v) => setLanesBy(v === NO_LANE ? null : v)}>
                      <MenuRadioItem value={NO_LANE}>None</MenuRadioItem>
                      {laneChoiceFields.map((f) => <MenuRadioItem key={f.key} value={f.key}>{f.label}</MenuRadioItem>)}
                    </MenuRadioGroup>
                  </>
                )}
              </Menu>
            )}
            {views.length > 1 && (
              <SegmentedControl label="View" options={VIEWS.filter((v) => views.includes(v.value))} value={view} onValueChange={setView} />
            )}
          </div>
          {sharedMenu && <FilterChips fields={filterFields} toggles={filterToggles} onClear={clearFilters} />}
        </div>}

        {/* On a card, like everything in the body: a background never has text on it. */}
        {summary && <div className="rounded-md border border-line bg-surface-1 px-3 py-2.5">{summary}</div>}

        {view === 'list' && selectedRecords.length > 0 && bulk.length > 0 && (
          <div role="region" data-print="hide" aria-label="Change selected" className="flex flex-wrap items-center gap-2 rounded-md border border-primary bg-primary-soft px-3 py-2 text-xs">
            <span className="font-medium text-fg">{selectedRecords.length} selected</span>
            {bulk.map((f) => (
              <Menu key={f.key} trigger={<Button size="sm" variant="secondary">Set {f.label.toLowerCase()}</Button>}>
                {[...(f.required ? [] : [{ value: '__none__', label: f.empty ?? 'None' }]), ...(f.options ?? [])].map((o) => (
                  <MenuItem
                    key={o.value}
                    onClick={() => {
                      // Records this person can't change (locked, withheld) are left as they are, and the toast says so.
                      const can = selectedRecords.filter((r) => isEditable(f as FieldDef<never>, r))
                      const skipped = selectedRecords.length - can.length
                      apply(can, { [f.key]: o.value === '__none__' ? null : o.value }, `${f.label} set to ${o.label} on ${can.length}${skipped ? ` (${skipped} you can't change left as they were)` : ''}`)
                    }}
                  >
                    {o.label}
                  </MenuItem>
                ))}
              </Menu>
            ))}
            <Button size="sm" variant="secondary" onClick={() => setSelected(new Set())} className="ml-auto">Clear selection</Button>
          </div>
        )}

        {view === 'queue' && statusField ? (
          <section aria-label={typeof title === 'string' ? title : schema.plural} className="overflow-hidden rounded-md border border-line bg-surface-1">
            <Tabs
              value={stage}
              onValueChange={setStage}
              tabs={stages.map((o) => ({ value: o.value, label: o.label, icon: optionMark(o).icon, count: shown.filter((r) => statusField.value(r) === o.value).length }))}
              className="[&>[role=tablist]]:overflow-x-auto [&>[role=tablist]]:[scrollbar-width:none] [&_[role=tab]]:shrink-0 [&_[role=tab]]:whitespace-nowrap"
            >
              <div className="flex min-h-header flex-wrap items-center gap-2 border-b border-line px-3 py-1">
                {selectedRecords.length > 0 ? (
                  <>
                    <span data-numeric className="text-xs font-medium text-fg">{selectedRecords.length} selected</span>
                    <TransitionButtons size="sm" transitions={stageMoves} onStart={(t) => transitions.start(t, selectedRecords)} />
                    <Button size="sm" variant="secondary" className="ml-auto" onClick={() => setSelected(new Set())}>Clear selection</Button>
                  </>
                ) : (
                  <span className="text-2xs text-fg-muted">
                    <span className="hidden md:inline"><Kbd>↑</Kbd> <Kbd>↓</Kbd> move · <Kbd>Enter</Kbd> open</span>
                  </span>
                )}
              </div>
              <TabPanel value={stage}>
                <Table
                  label={`${schema.plural}: ${stages.find((o) => o.value === stage)?.label ?? stage}`}
                  rows={inStage}
                  rowKey={schema.id}
                  rowLabel={(r) => String(schema.code?.(r) ?? schema.title.value(r))}
              defaultSort={schema.sort && { key: schema.sort.key, desc: !!schema.sort.desc }}
                  columns={columns.map((c, n) => (n === 0 ? { ...c, cell: (r: R) => <span className="text-fg">{schema.code && <span className="mr-2 font-mono text-2xs whitespace-nowrap text-fg-muted">{schema.code(r)}</span>}{String(schema.title.value(r))}</span> } : c)).filter((c) => c.key !== statusField.key)}
                  selection={stageMoves.length ? { selected, onChange: setSelected } : undefined}
                  selectedKey={peekId ?? undefined}
                  onRowClick={(r) => setPeekId(schema.id(r))}
                  empty={<NonIdealState icon={schema.icon} className="py-16" title={props.emptyStage?.(stage).title ?? `Nothing here`} description={props.emptyStage?.(stage).description} />}
                />
              </TabPanel>
            </Tabs>
          </section>
        ) : server && data.error ? (
          <Callout intent="danger" title={`Couldn’t load ${schema.plural.toLowerCase()}`} action={<Button size="sm" variant="secondary" onClick={data.refresh}>Check again</Button>}>
            {data.error.message}
          </Callout>
        ) : server && data.loading && !records.length ? (
          <div className="flex justify-center rounded-md border border-line bg-surface-1 p-8"><Spinner label={`Loading ${schema.plural.toLowerCase()}`} /></div>
        ) : server && shown.length > 0 ? (
          <div className="overflow-hidden rounded-md border border-line bg-surface-1">
            <Table
              label={typeof title === 'string' ? title : schema.plural}
              rows={shown}
              rowKey={schema.id}
              rowLabel={(r) => String(schema.code?.(r) ?? schema.title.value(r))}
              total={total}
              pageSize={pageSize}
              page={page}
              onPageChange={setPage}
              sort={sort}
              onSortChange={setSort}
              columns={columns}
              dropColumns
              selection={canSelect ? { selected, onChange: setSelected } : undefined}
              rowHref={pageHref}
              onRowClick={opener.can ? opener.open : undefined}
            />
          </div>
        ) : shown.length === 0 ? (
          <NonIdealState
            icon={schema.icon}
            title={records.length || (server && active) ? `No ${schema.plural.toLowerCase()} match` : `No ${schema.plural.toLowerCase()} yet`}
            description={records.length || (server && active) ? 'Change the search or clear the filters.' : undefined}
            action={active ? <Button variant="secondary" onClick={clearFilters}>Clear filters</Button> : onCreate ? <Button intent="primary" icon={Plus} onClick={() => setCreating(true)}>New {schema.name.toLowerCase()}</Button> : undefined}
          />
        ) : view === 'board' && groupBy ? (
          <Board
            schema={schema}
            records={inColumns}
            group={groupBy}
            columns={boardColumns}
            lanes={lanes}
            limits={limits}
            card={card}
            actions={props.recordActions}
            link={opener.link}
            expand={showSubtasks ? checklistOnCard : undefined}
            onTick={(r, items) => apply([r], { [checklistOnCard!.key]: items }, `${checklistOnCard!.label} of ${schema.code?.(r) ?? schema.name} updated`)}
            onMove={(r, v, lane) => {
              const name = schema.code?.(r) ?? schema.name
              const colLabel = boardColumns.find((o) => o.value === v)?.label ?? groupBy.options?.find((o) => o.value === v)?.label ?? v
              if (lane === undefined || !laneField) return apply([r], { [groupBy.key]: v }, `${name} moved to ${colLabel}`)
              if (!isEditable(laneField as FieldDef<never>, r)) return void toast({ title: 'Not moved', description: `You can't change the ${laneField.label.toLowerCase()} of ${name}.`, intent: 'warning' })
              const patch: RecordPatch = { [laneField.key]: lane }
              const moves = groupBy.value(r) !== v
              if (moves) patch[groupBy.key] = v
              const laneLabel = lane === null ? laneField.empty ?? 'None' : lanes?.list.find((l) => l.value === lane)?.label ?? fieldText(laneField as FieldDef<never>, lane)
              apply([r], moves ? { [groupBy.key]: v, ...patch } : patch, moves ? `${name} moved to ${colLabel}, ${laneField.label.toLowerCase()} ${laneLabel}` : `${laneField.label} of ${name} set to ${laneLabel}`)
            }}
          />
        ) : view === 'gallery' ? (
          <CardGrid
            label={typeof title === 'string' ? title : schema.plural}
            items={shown.map((r) => galleryItem(schema, r, card, props.thumbnail, opener.link(r).href))}
            aspect={props.thumbnailAspect}
            onOpen={opener.routed ? (item) => { const r = shown.find((x) => schema.id(x) === item.id); if (r) opener.open(r) } : undefined}
          />
        ) : shown.length > LARGE_COLLECTION ? (
          <div className="h-[max(24rem,calc(100vh-16rem))] overflow-hidden rounded-md border border-line bg-surface-1">
            <Grid
              label={typeof title === 'string' ? title : schema.plural}
              rows={shown}
              rowKey={schema.id}
              rowLabel={(r) => String(schema.code?.(r) ?? schema.title.value(r))}
              sort={sort}
              onSortChange={setSort}
              columns={gridColumns}
              selection={canSelect ? { selected, onChange: setSelected } : undefined}
              selectedKey={peekId ?? undefined}
              onSelect={(r) => setPeekId(r ? schema.id(r) : null)}
              rowHref={pageHref}
              onActivate={opener.can ? opener.open : undefined}
              pinned={1}
              surface={1}
              className="h-full"
            />
          </div>
        ) : (
          <div className="overflow-hidden rounded-md border border-line bg-surface-1">
            <Table
              label={typeof title === 'string' ? title : schema.plural}
              rows={shown}
              rowKey={schema.id}
              rowLabel={(r) => String(schema.code?.(r) ?? schema.title.value(r))}
              sort={sort}
              onSortChange={setSort}
              columns={columns}
              dropColumns
              selection={canSelect ? { selected, onChange: setSelected } : undefined}
              rowHref={pageHref}
              onRowClick={opener.can ? opener.open : undefined}
            />
          </div>
        )}
      </div>
      {view === 'queue' && (
        <Drawer side="right" width={380} open={!!peek} onOpenChange={(o) => !o && setPeekId(null)} title={peek ? <span className="font-mono">{schema.code?.(peek) ?? schema.name}</span> : schema.name}>
          {peek && <Peek<R> schema={schema} record={peek} link={opener.link(peek)} onStart={(t) => transitions.start(t, [peek])} />}
        </Drawer>
      )}
      {transitions.dialog}
      {onCreate && <CreateDialog schema={schema} open={creating} onOpenChange={setCreating} onCreate={onCreate} defaults={props.createDefaults} openHref={opener.openHref} />}
    </div>
  )
}
