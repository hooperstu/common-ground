import { Truncated } from './Tooltip'
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import {
  columnFilteringFeature,
  columnResizingFeature,
  columnSizingFeature,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  filterFn_includesString,
  globalFilteringFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnFiltersState,
  type SortingState,
  type RowData,
} from '@tanstack/react-table'
import { useVirtualizer } from '@tanstack/react-virtual'
import { ArrowDown, ArrowDownWideNarrow, ArrowUp, ArrowUpNarrowWide, ListFilter } from 'lucide-react'
import clsx from 'clsx'
import { Button, IconButton } from './Button'
import { TextInput } from './Input'
import { Checkbox } from './Toggles'
import { Tag } from './Tag'
import { Menu, MenuLabel, MenuRadioGroup, MenuRadioItem, Popover } from './Overlays'
import { useContainerWidth, type TableSelection, type TableSort } from './Table'
import { useSize } from './theme'
import { Link } from './Link'
import { useNavigateFn } from './navigate'

/* ---- Types ------------------------------------------------------------- */

/** A cell's plain value: what filters test, sorting compares, and copy and CSV write out. */
export type DataGridValue = string | number | Date | boolean | null | undefined

/** A typed column filter. `enum` offers the column's distinct values (or `options`) as checkboxes. */
export type DataGridFilter = 'text' | 'number' | 'enum'

/** The value of one column filter: text to find, a [min, max] range, or the ticked enum values. */
export type DataGridFilterValue = string | [number | undefined, number | undefined] | string[]

/**
 * One column. The same shape as the ds `Table` column (key, header, cell,
 * align, mono, stacked, sort, name), plus what a grid needs: a plain `value`
 * for filtering, copy and CSV, a pixel `width` that people can resize, and a
 * typed `filter`.
 */
export type DataGridColumn<T> = {
  key: string
  header: ReactNode
  /** What the cell shows. Default: the column's value as text. */
  cell?: (row: T) => ReactNode
  /** Plain value for the text filter, column filters, copy and CSV. Default: the sort value. */
  value?: (row: T) => DataGridValue
  /** Makes the column sortable: the value to sort by. Numbers and dates sort biggest first on the first click. */
  sort?: (row: T) => DataGridValue
  align?: 'left' | 'right'
  /** Starting width: px, or a string in px or rem ('8rem'). People can drag it wider or narrower. Default 140px. */
  width?: number | string
  /** The width that would show every value whole, px. The column grows towards it while the grid has room to spare. */
  wants?: number
  /** The least width that still reads, px. The column shrinks towards it if that saves the grid from scrolling sideways. */
  gives?: number
  /** Smallest width a drag can reach, px. Default 48. */
  minWidth?: number
  /** Ids, codes: monospace. */
  mono?: boolean
  /** As in Table: where the cell goes in a card when the grid is narrow. */
  stacked?: 'title' | 'leading' | 'trailing' | 'hidden'
  /** Plain-text name, where `header` isn't text (sort picker, filter labels, copy and CSV headings). */
  name?: string
  /** A filter in the column header's menu. */
  filter?: DataGridFilter
  /** For `enum` filters: the choices. Default: the distinct values in the data (up to 50). */
  filterOptions?: { value: string; label?: string }[]
  /** Whether the grid's `filter` text searches this column. Default: true when it has a value. */
  searchable?: boolean
}

export type DataGridProps<T> = {
  columns: DataGridColumn<T>[]
  rows: T[]
  rowKey: (row: T) => string
  /** Accessible name for the grid. */
  label: string
  /** Text filter over every searchable column (case-insensitive "contains"). */
  filter?: string
  /** Called with the number of rows left after filtering. */
  onRowCount?: (count: number) => void
  /** The active row (keyboard cursor and the row linked views follow). */
  selectedKey?: string
  /** Called with the row to make active, or undefined when it is cleared (Escape). */
  onSelect?: (row: T | undefined) => void
  /**
   * The page each row leads to, as in Table (FB-296). The title cell (`stacked: 'title'`, else the
   * first column) becomes a Link to it; Enter on the active row, or a click elsewhere on it, goes
   * there too, and Ctrl or ⌘ opens a new tab. Give that cell its name as text. A row with no href
   * (undefined) stays plain.
   */
  rowHref?: (row: T) => string | undefined
  /** Opens a row in place (a panel, a drawer): a click or tap anywhere on it, or Enter. Never to change page: that is `rowHref`. */
  onActivate?: (row: T) => void
  /** Ticked rows: a checkbox column, select-all, Space to tick, Ctrl/Cmd+A to tick all. */
  selection?: TableSelection
  /** A row's name for its checkbox ("Select WO-1041"). Default: its key. */
  rowLabel?: (row: T) => string
  /** Initial sort (uncontrolled). */
  defaultSort?: TableSort
  /** Controlled sort. Pair with onSortChange. */
  sort?: TableSort | null
  onSortChange?: (sort: TableSort | null) => void
  /** Initial column filters, by column key. */
  defaultFilters?: Record<string, DataGridFilterValue>
  /** Called when the column filters change, by column key. */
  onFiltersChange?: (filters: Record<string, DataGridFilterValue>) => void
  /** Number of leading columns that stay in view when scrolling sideways (the checkbox column is pinned with them). */
  pinned?: number
  /** Called after Ctrl/Cmd+C copies rows, with the rows and the TSV text. */
  onCopyRows?: (rows: T[], tsv: string) => void
  /**
   * Lets people choose a block of cells (drag, Shift+click, Shift+arrows) and copy just those
   * (FB-393). The arrow keys then move a cell at a time, and a click chooses a cell instead of
   * opening its row: a double click, Enter or the title's link opens it. Not used as cards.
   */
  cellSelection?: boolean
  /** Called after Ctrl/Cmd+C copies chosen cells, with their rows and columns and the TSV text (no headings). */
  onCopyCells?: (cells: { rows: T[]; columns: DataGridColumn<T>[] }, tsv: string) => void
  /** Container width in px below which rows become cards. 0 keeps the column grid. */
  stackBelow?: number
  /** The surface the grid sits on, so pinned columns paint over scrolled cells in the right colour. */
  surface?: 0 | 1
  /** Shown instead of rows when nothing matches. */
  empty?: ReactNode
  className?: string
}

/* ---- Helpers ----------------------------------------------------------- */

const features = tableFeatures({
  rowSortingFeature,
  columnFilteringFeature,
  globalFilteringFeature,
  columnSizingFeature,
  columnResizingFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  filterFns: { includesString: filterFn_includesString },
})

const SELECT = '__select'
const EDGE = 12
const SELECT_WIDTH = 36
/** First guess at a card's height before it is measured. */
const CARD_ESTIMATE = 176
const REM = 16

/**
 * Each column's width in a grid `room` px wide: spare room goes to the columns that `wants` more, and
 * a shortage comes out of those that `gives` some, each by its share, if that makes them all fit. A column
 * with neither keeps its width.
 */
export function fitWidths(columns: { width?: number | string; wants?: number; gives?: number }[], room: number | null): number[] {
  const start = columns.map((c) => toPx(c.width))
  const spare = room === null ? 0 : room - start.reduce((a, b) => a + b, 0)
  const slack = columns.map((c, i) => Math.max(0, spare > 0 ? (c.wants ?? 0) - start[i] : start[i] - (c.gives ?? start[i])))
  const all = slack.reduce((a, b) => a + b, 0)
  if (all < -spare) return start // it scrolls either way, so nothing is cut for it
  const share = all ? Math.min(1, Math.abs(spare) / all) : 0
  return start.map((w, i) => (spare > 0 ? w + Math.floor(slack[i] * share) : w - Math.ceil(slack[i] * share)))
}

function toPx(w: number | string | undefined) {
  if (w == null) return 140
  if (typeof w === 'number') return w
  const n = parseFloat(w)
  return w.endsWith('rem') ? n * REM : n
}

/** One cell, by row and column key, so it stays put when the data updates. */
type CellRef = { row: string; col: string }
/** A block of cells: where it started (the cursor) and the opposite corner, stretched to whole rows, whole columns or every cell by `all`. */
type CellBlock = { from: CellRef; to: CellRef; all?: 'rows' | 'columns' | 'cells' }

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

const comparable = (v: DataGridValue) => (v instanceof Date ? v.getTime() : typeof v === 'boolean' ? Number(v) : v)

function compare(a: DataGridValue, b: DataGridValue) {
  const x = comparable(a)
  const y = comparable(b)
  if (x == null) return y == null ? 0 : 1 // empty values last when ascending
  if (y == null) return -1
  if (typeof x === 'number' && typeof y === 'number') return x - y
  return String(x).localeCompare(String(y), undefined, { numeric: true })
}

/** Plain-text name of a column: `name`, else a text header, else its key. */
export function columnName<T>(c: DataGridColumn<T>) {
  return c.name ?? (typeof c.header === 'string' ? c.header : c.key)
}

const valueOf = <T,>(c: DataGridColumn<T>, row: T): DataGridValue => (c.value ?? c.sort)?.(row)

function asText(v: DataGridValue) {
  if (v == null) return ''
  if (v instanceof Date) return v.toISOString()
  return String(v)
}

/**
 * Spreadsheets run a cell that starts with = + - @ (or a tab or carriage
 * return) as a formula, some after dropping spaces and control characters in
 * front of it. Prefix such text with an apostrophe so it stays text. Numbers
 * are written as they are, so -5 is still a number.
 */
export function defuseCell(v: DataGridValue) {
  if (typeof v === 'number') return String(v)
  const s = asText(v)
  return FORMULA.test(s) ? `'${s}` : s
}
// eslint-disable-next-line no-control-regex
const FORMULA = /^(?:[\t\r]|[\s\u0000-\u001f]*[=+\-@＝＋－＠])/

/** One value as text to paste into a spreadsheet: formulas defused, and tabs and line breaks as spaces so it stays in its cell. */
export const pasteCell = (v: DataGridValue) => defuseCell(v).replace(/[\t\r\n]+/g, ' ')

/**
 * A spreadsheet set to split on ';' or tabs ignores a quote that isn't first in
 * its cell, so text after one of those (or after a line break) starts a new
 * cell there. Defuse a formula at each of those places too. A line that starts
 * "- " or "+ " is a bullet and is left alone.
 */
const defuseInside = (s: string) => s.replace(/([;\t]\s*(?=[=+\-@])|[\r\n]\s*(?=[=@]|[+-]\S))/g, "$1'")

const exportable = <T,>(columns: DataGridColumn<T>[]) => columns.filter((c) => c.value || c.sort)

/**
 * Rows as CSV (RFC 4180, CRLF line ends) with a heading row, using each
 * column's `value` (or `sort`) and `name`. Formula-like text is defused.
 * Columns with neither value nor sort are left out.
 */
export function exportCsv<T>(rows: T[], columns: DataGridColumn<T>[]) {
  const cols = exportable(columns)
  const quote = (s: string) => (/[",;\t\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  const line = (cells: string[]) => cells.map(quote).join(',')
  const cell = (v: DataGridValue) => (typeof v === 'number' ? String(v) : defuseInside(defuseCell(v)))
  return [line(cols.map((c) => cell(columnName(c)))), ...rows.map((r) => line(cols.map((c) => cell(valueOf(c, r)))))].join('\r\n')
}

/** Rows as tab-separated text with a heading row, as Ctrl/Cmd+C copies them. Tabs and line breaks inside values become spaces. */
export function toTsv<T>(rows: T[], columns: DataGridColumn<T>[]) {
  const cols = exportable(columns)
  const line = (cells: DataGridValue[]) => cells.map(pasteCell).join('\t')
  return [line(cols.map((c) => columnName(c))), ...rows.map((r) => line(cols.map((c) => valueOf(c, r))))].join('\n')
}

// Kept here too, where apps have imported it from; it lives with the download hook.
export { downloadText } from './download'

function writeClipboard(text: string) {
  const fallback = () => {
    const onCopy = (e: ClipboardEvent) => {
      e.clipboardData?.setData('text/plain', text)
      e.preventDefault()
    }
    document.addEventListener('copy', onCopy, { once: true })
    document.execCommand('copy')
    document.removeEventListener('copy', onCopy)
  }
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).catch(fallback)
  else fallback()
}

/* ---- Column filters ---------------------------------------------------- */

const textFilter = Object.assign(
  (row: { getValue: (id: string) => unknown }, id: string, q: string) => asText(row.getValue(id) as DataGridValue).toLowerCase().includes(q.toLowerCase()),
  { autoRemove: (q: unknown) => !q },
)
const numberFilter = Object.assign(
  (row: { getValue: (id: string) => unknown }, id: string, [min, max]: [number | undefined, number | undefined]) => {
    const v = comparable(row.getValue(id) as DataGridValue)
    if (typeof v !== 'number' || Number.isNaN(v)) return false
    return (min == null || v >= min) && (max == null || v <= max)
  },
  { autoRemove: (r: unknown) => !Array.isArray(r) || (r[0] == null && r[1] == null) },
)
const enumFilter = Object.assign(
  (row: { getValue: (id: string) => unknown }, id: string, picked: string[]) => picked.includes(asText(row.getValue(id) as DataGridValue)),
  { autoRemove: (p: unknown) => !Array.isArray(p) || p.length === 0 },
)

function describeFilter(v: DataGridFilterValue, options?: { value: string; label?: string }[]) {
  if (typeof v === 'string') return `contains “${v}”`
  if (v.length === 2 && (typeof v[0] === 'number' || typeof v[1] === 'number' || v[0] === undefined)) {
    const [min, max] = v as [number | undefined, number | undefined]
    if (min != null && max != null) return `${min} to ${max}`
    return min != null ? `≥ ${min}` : `≤ ${max}`
  }
  const picked = v as string[]
  const label = (x: string) => options?.find((o) => o.value === x)?.label ?? x
  return picked.length <= 2 ? picked.map(label).join(', ') : `${picked.length} values`
}

function FilterEditor<T>({ column, value, onChange, options }: {
  column: DataGridColumn<T>
  value: DataGridFilterValue | undefined
  onChange: (v: DataGridFilterValue | undefined) => void
  options: { value: string; label?: string }[]
}) {
  const name = columnName(column)
  if (column.filter === 'text') {
    return (
      <TextInput
        size="sm"
        autoFocus
        aria-label={`${name} contains`}
        placeholder="Contains…"
        value={(value as string | undefined) ?? ''}
        onValueChange={(v) => onChange(v || undefined)}
      />
    )
  }
  if (column.filter === 'number') {
    const [min, max] = (value as [number | undefined, number | undefined] | undefined) ?? [undefined, undefined]
    const set = (i: 0 | 1, raw: string) => {
      const n = raw.trim() === '' ? undefined : Number(raw)
      const next: [number | undefined, number | undefined] = i === 0 ? [n, max] : [min, n]
      onChange(next[0] == null && next[1] == null ? undefined : next)
    }
    return (
      <div className="flex items-center gap-1.5 text-2xs text-fg-muted">
        <TextInput size="sm" autoFocus inputMode="decimal" aria-label={`${name} from`} placeholder="Min" className="w-20" defaultValue={min ?? ''} onValueChange={(v) => set(0, v)} />
        <span aria-hidden>to</span>
        <TextInput size="sm" inputMode="decimal" aria-label={`${name} to`} placeholder="Max" className="w-20" defaultValue={max ?? ''} onValueChange={(v) => set(1, v)} />
      </div>
    )
  }
  const picked = (value as string[] | undefined) ?? []
  return (
    <fieldset className="flex max-h-56 flex-col gap-1.5 overflow-y-auto">
      <legend className="sr-only">{name}</legend>
      {options.map((o) => (
        <Checkbox
          key={o.value}
          checked={picked.includes(o.value)}
          onCheckedChange={(on) => {
            const next = on ? [...picked, o.value] : picked.filter((p) => p !== o.value)
            onChange(next.length ? next : undefined)
          }}
        >
          {o.label ?? o.value}
        </Checkbox>
      ))}
    </fieldset>
  )
}

/* ---- DataGrid ---------------------------------------------------------- */

/**
 * Virtualised grid for thousands of rows. With room: a column grid with
 * sortable, resizable and (optionally) pinned columns, typed column filters in
 * each header's menu, keyboard row navigation, ticked rows and copy. When its
 * container is narrower than `stackBelow`, each row becomes a card (as the ds
 * `Table` does when stacked); selection and keyboard work the same.
 *
 * Pass stable `columns` (module scope or useMemo): a new array rebuilds the grid's columns.
 */
export function DataGrid<T extends RowData>({
  columns, rows: data, rowKey, label, filter = '', onRowCount, selectedKey, onSelect, rowHref, onActivate, selection, rowLabel,
  defaultSort, sort: sortProp, onSortChange, defaultFilters, onFiltersChange, pinned = 0, onCopyRows, cellSelection, onCopyCells,
  stackBelow = 560, surface = 0, empty, className,
}: DataGridProps<T>) {
  const domId = useId()
  const rowDomId = (key: string) => `${domId}-row-${key}`
  const scrollRef = useRef<HTMLDivElement>(null)
  const [boxRef, width] = useContainerWidth<HTMLDivElement>()
  const cards = width !== null && width < stackBelow
  // Row height is a density token; the virtualiser needs it in pixels.
  const rowHeight = useSize('row')
  const itemSize = cards ? CARD_ESTIMATE : rowHeight

  /* Sort: TanStack state, cycled like Table (first direction by type, then the other, then none). */
  const [ownSort, setOwnSort] = useState<TableSort | null>(defaultSort ?? null)
  const sort = sortProp !== undefined ? sortProp : ownSort
  const setSort = (s: TableSort | null) => {
    if (sortProp === undefined) setOwnSort(s)
    onSortChange?.(s)
  }
  const sorting: SortingState = sort ? [{ id: sort.key, desc: sort.desc }] : []

  /* Column filters, by key. */
  const [filters, setFiltersState] = useState<Record<string, DataGridFilterValue>>(defaultFilters ?? {})
  // Read and write through a ref so quick successive edits (typing, two popovers) never use a stale copy.
  const filtersRef = useRef(filters)
  filtersRef.current = filters
  const setFilter = (key: string, v: DataGridFilterValue | undefined) => {
    const next = { ...filtersRef.current }
    if (v === undefined) delete next[key]
    else next[key] = v
    filtersRef.current = next
    setFiltersState(next)
    onFiltersChange?.(next)
  }
  const columnFilters: ColumnFiltersState = Object.entries(filters).map(([id, value]) => ({ id, value }))

  const byKey = useMemo(() => new Map(columns.map((c) => [c.key, c])), [columns])

  // The border and a scrollbar's track are not the columns'.
  const room = width === null ? null : width - (selection ? SELECT_WIDTH : 0) - EDGE
  const tableColumns = useMemo(() => {
    const sizes = fitWidths(columns, room)
    const helper = createColumnHelper<typeof features, T>()
    return helper.columns(
      columns.map((c, i) =>
        helper.accessor((row: T) => valueOf(c, row) as string | number | null | undefined, {
          id: c.key,
          header: columnName(c),
          size: sizes[i],
          minSize: c.minWidth ?? 48,
          enableSorting: !!c.sort,
          sortFn: c.sort ? (a, b) => compare(c.sort!(a.original), c.sort!(b.original)) : undefined,
          enableColumnFilter: !!c.filter,
          filterFn: c.filter === 'number' ? numberFilter : c.filter === 'enum' ? enumFilter : textFilter,
          enableGlobalFilter: c.searchable ?? !!(c.value || c.sort),
        }),
      ),
    )
  }, [columns, room])

  const table = useTable({
    features,
    columns: tableColumns,
    data,
    state: { sorting, globalFilter: filter, columnFilters },
    globalFilterFn: 'includesString',
    columnResizeMode: 'onChange',
    getRowId: (row) => rowKey(row),
  })

  const rows = table.getRowModel().rows
  useEffect(() => {
    onRowCount?.(rows.length)
  }, [rows.length, onRowCount])

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => itemSize,
    getItemKey: (i) => rows[i].id,
    overscan: cards ? 4 : 12,
    // The sticky header covers the first row's worth of the viewport (cards have no header).
    scrollPaddingStart: cards ? 0 : rowHeight,
  })

  // Re-measure when density or the layout (grid / cards) changes.
  useEffect(() => {
    virtualizer.measure()
  }, [itemSize, virtualizer])

  const selectedIndex = selectedKey ? rows.findIndex((r) => r.id === selectedKey) : -1

  // Keep the active row in view, whichever view selected it.
  useEffect(() => {
    if (selectedIndex >= 0) virtualizer.scrollToIndex(selectedIndex, { align: 'auto' })
  }, [selectedIndex, virtualizer])

  /* Chosen cells. */
  const cellsOn = !!cellSelection && !cards
  const [block, setBlock] = useState<CellBlock | null>(null)
  const blockRef = useRef(block)
  blockRef.current = block
  const rowIndex = useMemo(() => new Map(cellSelection ? rows.map((r, i) => [r.id, i]) : []), [rows, cellSelection])
  const spot = (c: CellRef) => ({ row: rowIndex.get(c.row) ?? -1, col: columns.findIndex((x) => x.key === c.col) })
  const area = (() => {
    if (!cellsOn || !block) return null
    const a = spot(block.from)
    const b = spot(block.to)
    if (Math.min(a.row, a.col, b.row, b.col) < 0) return null // filtered out, or its column has gone
    const wide = block.all === 'rows' || block.all === 'cells'
    const tall = block.all === 'columns' || block.all === 'cells'
    return {
      from: a,
      to: b,
      top: tall ? 0 : Math.min(a.row, b.row),
      bottom: tall ? rows.length - 1 : Math.max(a.row, b.row),
      left: wide ? 0 : Math.min(a.col, b.col),
      right: wide ? columns.length - 1 : Math.max(a.col, b.col),
    }
  })()
  const many = !!area && (area.top !== area.bottom || area.left !== area.right)
  const cellDomId = (key: string, col: number) => `${domId}-cell-${key}-${col}`

  const showCell = (row: number, col: number) => {
    virtualizer.scrollToIndex(row, { align: 'auto' })
    const box = scrollRef.current
    if (!box) return
    const sizes = table.getFlatHeaders().map((h) => h.getSize())
    const lead = selection ? SELECT_WIDTH : 0
    const sum = (n: number) => sizes.slice(0, n).reduce((a, b) => a + b, lead)
    if (col < pinned) return // always in view
    const left = sum(col)
    const covered = pinned > 0 ? sum(pinned) : 0
    if (left < box.scrollLeft + covered) box.scrollLeft = left - covered
    else if (left + sizes[col] > box.scrollLeft + box.clientWidth) box.scrollLeft = left + sizes[col] - box.clientWidth
  }
  /** Moves the cursor (and the active row with it), or stretches the block to a cell. */
  const goToCell = (row: number, col: number, extend = false) => {
    const to = { row: rows[row].id, col: columns[col].key }
    // Whole rows or columns stay whole as more are added.
    setBlock((b) => (extend && b ? { from: b.from, to, all: b.all === 'cells' ? undefined : b.all } : { from: to, to }))
    if (!extend && to.row !== selectedKey) onSelect?.(rows[row].original)
  }

  // Sorted or filtered: the rows between the two corners are no longer the ones chosen.
  const order = JSON.stringify([sort, filter, filters])
  useEffect(() => setBlock((b) => b && { from: b.from, to: b.from }), [order])
  // Another view moved the active row: the cursor goes with it.
  useEffect(() => {
    if (selectedKey) setBlock((b) => (b && b.from.row !== selectedKey ? { from: { ...b.from, row: selectedKey }, to: { ...b.from, row: selectedKey } } : b))
  }, [selectedKey])

  /* Dragging: cells report the pointer passing over them; past an edge, the grid scrolls and the block follows. */
  const stopDrag = useRef<(() => void) | null>(null)
  useEffect(() => () => stopDrag.current?.(), [])
  const stretchTo = (el: Element | null) => {
    const at = el?.closest<HTMLElement>('[data-grid-cell]')
    if (!at || !scrollRef.current?.contains(at)) return
    const to = { row: at.dataset.gridRow!, col: at.dataset.gridCell! }
    setBlock((b) => (b && (b.to.row !== to.row || b.to.col !== to.col) ? { ...b, to } : b))
  }
  const startDrag = () => {
    stopDrag.current?.()
    let x = 0
    let y = 0
    let frame = 0
    const past = (v: number, lo: number, hi: number) => (v < lo ? v - lo : v > hi ? v - hi : 0)
    const step = () => {
      frame = 0
      const box = scrollRef.current
      if (!box) return
      const r = box.getBoundingClientRect()
      const dx = past(x, r.left, r.right)
      const dy = past(y, r.top, r.bottom)
      if (!dx && !dy) return
      const speed = (d: number) => Math.sign(d) * Math.min(24, Math.ceil(Math.abs(d) / 4))
      box.scrollBy(speed(dx), speed(dy))
      // The nearest cell inside the box: clear of the header, the pinned columns and the scrollbars.
      const inside = (v: number, lo: number, hi: number) => Math.min(hi - 4, Math.max(lo + 4, v))
      stretchTo(document.elementFromPoint(inside(x, r.left, r.left + box.clientWidth), inside(y, r.top + rowHeight, r.top + box.clientHeight)))
      frame = requestAnimationFrame(step)
    }
    const move = (e: globalThis.MouseEvent) => {
      if (!e.buttons) return stop() // let go outside the window
      x = e.clientX
      y = e.clientY
      if (!frame) frame = requestAnimationFrame(step)
    }
    const stop = () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', stop)
      stopDrag.current = null
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', stop)
    stopDrag.current = stop
  }
  const onCellDown = (e: MouseEvent, row: number, col: number) => {
    if (e.button !== 0 || (e.target as Element).closest('button, input, label, [role="checkbox"]')) return
    e.preventDefault() // no text selection while dragging, so take focus by hand
    window.getSelection()?.removeAllRanges()
    scrollRef.current?.focus({ preventScroll: true })
    goToCell(row, col, e.shiftKey)
    startDrag()
  }

  /* Ticked rows. */
  const visibleKeys = useMemo(() => rows.map((r) => r.id), [rows])
  const ticked = selection ? visibleKeys.filter((k) => selection.selected.has(k)).length : 0
  const toggle = (key: string) => {
    if (!selection) return
    const next = new Set(selection.selected)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    selection.onChange(next)
  }
  const toggleAll = (on = ticked !== visibleKeys.length) => {
    if (!selection) return
    const next = new Set(selection.selected)
    visibleKeys.forEach((k) => (on ? next.add(k) : next.delete(k)))
    selection.onChange(next)
  }
  const selectAll = selection && (
    <Checkbox
      aria-label={ticked > 0 && ticked === visibleKeys.length ? 'Clear selection' : 'Select all rows'}
      checked={ticked > 0 && ticked === visibleKeys.length}
      indeterminate={ticked > 0 && ticked < visibleKeys.length}
      onCheckedChange={() => toggleAll()}
    />
  )
  const rowCheckbox = (row: T, key: string) => (
    // The checkbox never moves the active row or opens it.
    <span onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} className="inline-flex">
      <Checkbox aria-label={`Select ${rowLabel?.(row) ?? key}`} checked={selection!.selected.has(key)} onCheckedChange={() => toggle(key)} />
    </span>
  )

  /* Copy: a block of cells, else ticked rows, else the one cell, else the active row. */
  const copyCells = () => {
    if (!area) return false
    const picked = rows.slice(area.top, area.bottom + 1).map((r) => r.original)
    const cols = columns.slice(area.left, area.right + 1)
    // A column with no value leaves a gap, so the ones after it stay in line.
    const tsv = picked.map((r) => cols.map((c) => pasteCell(valueOf(c, r))).join('\t')).join('\n')
    writeClipboard(tsv)
    onCopyCells?.({ rows: picked, columns: cols }, tsv)
    return true
  }
  const copyRows = () => {
    const picked = selection && ticked > 0 ? rows.filter((r) => selection.selected.has(r.id)) : selectedIndex >= 0 ? [rows[selectedIndex]] : []
    if (!picked.length) return false
    const originals = picked.map((r) => r.original)
    const tsv = toTsv(originals, columns)
    writeClipboard(tsv)
    onCopyRows?.(originals, tsv)
    return true
  }

  const navigateTo = useNavigateFn()
  /** Goes to the row's page (a new tab with Ctrl or ⌘), or opens it in place. */
  const openRow = (row: T, newTab: boolean) => {
    const href = rowHref?.(row)
    if (!href) return onActivate?.(row)
    if (newTab) window.open(href, '_blank', 'noopener')
    else if (navigateTo) navigateTo(href)
    else window.location.assign(href)
  }

  /** Keys that move or stretch the chosen cells. True when it used the key. */
  const onCellKey = (e: KeyboardEvent, mod: boolean, page: number) => {
    const first = { row: rows[Math.max(0, selectedIndex)].id, col: columns[0].key }
    if (mod && e.key.toLowerCase() === 'a') {
      setBlock((b) => ({ from: b?.from ?? first, to: b?.from ?? first, all: 'cells' }))
      return true
    }
    if (e.key === ' ' && (e.shiftKey || e.ctrlKey)) {
      const all = e.ctrlKey ? (e.shiftKey ? 'cells' : 'columns') : 'rows'
      setBlock((b) => ({ from: b?.from ?? first, to: b?.to ?? first, all }))
      return true
    }
    if (e.key === 'Escape' && many) {
      setBlock((b) => b && { from: b.from, to: b.from })
      return true
    }
    if (e.key === 'Escape') {
      setBlock(null)
      return !!block && !selectedKey // else the active row clears with it
    }
    const at = area ? (e.shiftKey ? area.to : area.from) : null
    const last = { row: rows.length - 1, col: columns.length - 1 }
    const to = (() => {
      if (e.altKey) return null
      // Cmd and Ctrl with an arrow belong to the browser (Back) and the system.
      if (e.key === 'Home') return { row: mod ? 0 : (at?.row ?? 0), col: 0 }
      if (e.key === 'End') return { row: mod ? last.row : (at?.row ?? 0), col: last.col }
      if (mod) return null
      const by = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], PageUp: [-page, 0], PageDown: [page, 0] }[e.key]
      if (!by) return null
      if (!at) return { row: Math.max(0, selectedIndex), col: 0 }
      return { row: Math.min(last.row, Math.max(0, at.row + by[0])), col: Math.min(last.col, Math.max(0, at.col + by[1])) }
    })()
    if (!to) return false
    goToCell(to.row, to.col, e.shiftKey)
    showCell(to.row, to.col)
    return true
  }

  /**
   * Keyboard. The grid is one tab stop; arrows move the active row, which
   * linked views follow. Keys from controls inside (headers, checkboxes) are
   * left alone.
   */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || !rows.length) return
    const mod = e.metaKey || e.ctrlKey
    if (mod && e.key.toLowerCase() === 'c') {
      if (window.getSelection()?.toString()) return // copying selected text: leave it to the browser
      if (area && (many || ticked === 0) ? copyCells() : copyRows()) e.preventDefault()
      return
    }
    const page = Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? itemSize * 10) / itemSize) - 1)
    if (cellsOn) {
      if (onCellKey(e, mod, page)) return e.preventDefault()
      if (e.key.startsWith('Arrow') || e.key.startsWith('Page')) return // with Ctrl, Cmd or Alt: the browser's
    }
    if (mod && e.key.toLowerCase() === 'a' && selection) {
      e.preventDefault()
      toggleAll(true)
      return
    }
    if (e.key === ' ' && selection && selectedIndex >= 0) {
      e.preventDefault()
      toggle(rows[selectedIndex].id)
      return
    }
    const from = selectedIndex
    const to = (() => {
      switch (e.key) {
        case 'ArrowDown': return from < 0 ? 0 : from + 1
        case 'ArrowUp': return from < 0 ? 0 : from - 1
        case 'PageDown': return from + page
        case 'PageUp': return from - page
        case 'Home': return 0
        case 'End': return rows.length - 1
        default: return null
      }
    })()
    if (e.key === 'Enter' && selectedIndex >= 0) {
      if (rowHref) e.preventDefault()
      openRow(rows[selectedIndex].original, mod)
      return
    }
    if (e.key === 'Escape' && selectedKey) {
      e.preventDefault()
      onSelect?.(undefined)
      return
    }
    if (to === null) return
    e.preventDefault()
    onSelect?.(rows[Math.min(rows.length - 1, Math.max(0, to))].original)
  }

  // Shift+click stretches the block, also from the title's link (the browser would open a window).
  const onClickCapture = (e: MouseEvent) => {
    if (e.shiftKey && (e.target as Element).closest('[data-grid-cell] a')) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  // A click anywhere on a row opens it (with onActivate), as in Table: the whole row is the target,
  // not only its name. Links, buttons and checkboxes in the row do their own thing. The arrow keys
  // move the active row without opening; Enter opens it.
  const select = (row: T, e?: { target: EventTarget | null; metaKey?: boolean; ctrlKey?: boolean }) => {
    onSelect?.(row)
    const el = e?.target instanceof Element ? e.target : null
    if (el?.closest('a, button, input, label, [role="checkbox"]')) return
    openRow(row, !!(e?.metaKey || e?.ctrlKey))
  }

  /* Enum choices: given, or the distinct values in the data. */
  const optionsFor = (c: DataGridColumn<T>) => {
    if (c.filterOptions) return c.filterOptions
    if (c.filter !== 'enum') return []
    const seen = new Set<string>()
    for (const r of data) {
      seen.add(asText(valueOf(c, r)))
      if (seen.size >= 50) break
    }
    return [...seen].filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((value) => ({ value }))
  }

  const sortable = columns.filter((c) => c.sort)
  const filterable = columns.filter((c) => c.filter)
  const firstDesc = (c: DataGridColumn<T>) => {
    const v = data.length ? c.sort!(data[0]) : undefined
    return typeof v === 'number' || v instanceof Date
  }
  const cycle = (c: DataGridColumn<T>) => {
    const fd = firstDesc(c)
    if (sort?.key !== c.key) return setSort({ key: c.key, desc: fd })
    if (sort.desc === fd) return setSort({ key: c.key, desc: !fd })
    setSort(null)
  }

  /* Pinned columns: the checkbox column and the first `pinned` columns stick to the left. */
  const flatHeaders = table.getFlatHeaders()
  const pinOffsets = new Map<string, number>()
  if (pinned > 0) {
    let left = selection ? SELECT_WIDTH : 0
    if (selection) pinOffsets.set(SELECT, 0)
    flatHeaders.slice(0, pinned).forEach((h) => {
      pinOffsets.set(h.column.id, left)
      left += h.getSize()
    })
  }
  const lastPinned = pinned > 0 ? flatHeaders[Math.min(pinned, flatHeaders.length) - 1]?.column.id : undefined
  const pinStyle = (id: string): CSSProperties | undefined => (pinOffsets.has(id) ? { position: 'sticky', left: pinOffsets.get(id) } : undefined)
  const pinClass = (id: string) => pinOffsets.has(id) && clsx('z-(--layer-sticky)', id === lastPinned && 'border-r border-line-strong')
  const underlay = surface === 0 ? 'bg-surface-0' : 'bg-surface-1'

  const totalWidth = table.getTotalSize() + (selection ? SELECT_WIDTH : 0)
  const activeFilters = Object.entries(filters)
  const filterTags = activeFilters.length > 0 && (
    <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-line bg-surface-1 px-2 py-1 text-2xs text-fg-muted">
      <span className="mr-1">Filtered by</span>
      {activeFilters.map(([key, v]) => {
        const c = byKey.get(key)
        if (!c) return null
        return (
          <Tag key={key} onRemove={() => setFilter(key, undefined)} removeLabel={`Remove ${columnName(c)} filter`}>
            {columnName(c)}: {describeFilter(v, c.filterOptions ?? optionsFor(c))}
          </Tag>
        )
      })}
      <Button variant="secondary" size="sm" onClick={() => {
        setFiltersState({})
        onFiltersChange?.({})
      }}>Clear</Button>
    </div>
  )

  const filterButton = (c: DataGridColumn<T>, align: 'start' | 'end' = 'start') => {
    const active = filters[c.key] !== undefined
    return (
      <Popover
        align={align}
        className="w-60"
        trigger={
          <IconButton
            size="sm"
            tooltip={false}
            label={active ? `${columnName(c)} filter: ${describeFilter(filters[c.key], c.filterOptions ?? optionsFor(c))}` : `Filter ${columnName(c)}`}
            icon={ListFilter}
            active={active}
            className={clsx('shrink-0', active ? 'text-primary-text' : 'text-fg-subtle')}
          />
        }
      >
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-2xs font-semibold text-fg-muted">
            <span>{columnName(c)}</span>
            {active && <Button variant="secondary" size="sm" onClick={() => setFilter(c.key, undefined)}>Clear</Button>}
          </div>
          <FilterEditor column={c} value={filters[c.key]} onChange={(v) => setFilter(c.key, v)} options={optionsFor(c)} />
        </div>
      </Popover>
    )
  }

  const rowTone = (key: string, index: number, group: boolean) => {
    const hover = group ? 'group-hover:bg-surface-hover' : 'hover:bg-surface-hover'
    // With a cell cursor in it, the row steps back so the chosen cells stand out.
    if (key === selectedKey && area) return 'bg-surface-active'
    if (key === selectedKey) return 'bg-primary-soft forced-colors:outline-2 forced-colors:-outline-offset-2 forced-colors:outline-primary'
    if (selection?.selected.has(key)) return 'bg-surface-active'
    return index % 2 && !cards ? clsx('bg-surface-1/60', hover) : hover
  }

  const titleKey = (columns.find((c) => c.stacked === 'title') ?? columns[0])?.key
  const cellText = (c: DataGridColumn<T>, row: T) => {
    const content = c.cell ? c.cell(row) : asText(valueOf(c, row))
    const href = c.key === titleKey ? rowHref?.(row) : undefined
    // The grid is one tab stop (arrows, then Enter), so the link is for the pointer and screen readers.
    return href ? <Link href={href} tabIndex={-1}>{content}</Link> : content
  }

  return (
    <div ref={boxRef} className={clsx('flex h-full min-h-0 flex-col', className)}>
      {cards && (selection || sortable.length > 0 || filterable.length > 0) && (
        // Cards have no column headers, so select-all, sorting and filters move to a bar above them.
        <div className="flex h-header shrink-0 items-center gap-1 border-b border-line bg-surface-2 px-2 text-2xs text-fg-muted">
          {selection && (
            <span className="mr-2 flex items-center gap-2 pl-1">
              {selectAll}
              <span data-numeric>{ticked > 0 ? `${ticked} selected` : 'Select all'}</span>
            </span>
          )}
          <div className="flex-1" />
          {sortable.length > 0 && (
            <>
              <span>Sort by</span>
              <Menu
                trigger={
                  <Button variant="secondary" size="sm">
                    {sort ? columnName(byKey.get(sort.key) ?? sortable[0]) : 'None'}
                  </Button>
                }
              >
                <MenuLabel>Sort by</MenuLabel>
                <MenuRadioGroup value={sort?.key ?? ''} onValueChange={(key) => setSort({ key, desc: sort?.desc ?? firstDesc(byKey.get(key)!) })}>
                  {sortable.map((c) => <MenuRadioItem key={c.key} value={c.key}>{columnName(c)}</MenuRadioItem>)}
                </MenuRadioGroup>
              </Menu>
              {sort && (
                <IconButton
                  size="sm"
                  label={sort.desc ? 'Sorted descending, sort ascending' : 'Sorted ascending, sort descending'}
                  icon={sort.desc ? ArrowDownWideNarrow : ArrowUpNarrowWide}
                  onClick={() => setSort({ ...sort, desc: !sort.desc })}
                />
              )}
            </>
          )}
          {filterable.length > 0 && (
            <Popover
              align="end"
              className="w-64"
              trigger={<IconButton size="sm" tooltip={false} label={activeFilters.length ? `Filters (${activeFilters.length} on)` : 'Filters'} icon={ListFilter} active={activeFilters.length > 0} />}
            >
              <div className="flex flex-col gap-3">
                {filterable.map((c) => (
                  <div key={c.key} className="flex flex-col gap-1.5">
                    <span className="text-2xs font-semibold text-fg-muted">{columnName(c)}</span>
                    <FilterEditor column={c} value={filters[c.key]} onChange={(v) => setFilter(c.key, v)} options={optionsFor(c)} />
                  </div>
                ))}
              </div>
            </Popover>
          )}
        </div>
      )}
      {filterTags}
      {cellsOn && (
        <span role="status" className="sr-only">
          {many && `${count(area.bottom - area.top + 1, 'row')} by ${count(area.right - area.left + 1, 'column')} selected`}
        </span>
      )}
      {rows.length === 0 && empty ? (
        <div className="min-h-0 flex-1">{empty}</div>
      ) : (
        <div
          ref={scrollRef}
          role="grid"
          aria-label={label}
          aria-rowcount={cards ? rows.length : rows.length + 1}
          aria-colcount={cards ? 1 : columns.length + (selection ? 1 : 0)}
          aria-multiselectable={selection || cellsOn ? true : undefined}
          aria-activedescendant={area ? cellDomId(rows[area.to.row].id, area.to.col) : selectedIndex >= 0 ? rowDomId(selectedKey!) : undefined}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onClickCapture={cellsOn ? onClickCapture : undefined}
          onMouseOver={cellsOn ? (e) => stopDrag.current && stretchTo(e.target as Element) : undefined}
          className="relative min-h-0 flex-1 overflow-auto"
        >
          {cards ? (
            <div style={{ height: virtualizer.getTotalSize() }} className="relative w-full">
              {virtualizer.getVirtualItems().map((item) => {
                const row = rows[item.index]
                const key = row.id
                const at = (slot: DataGridColumn<T>['stacked']) => columns.filter((c) => c.stacked === slot)
                const lines = columns.filter((c) => !c.stacked)
                return (
                  <div
                    key={key}
                    id={rowDomId(key)}
                    ref={virtualizer.measureElement}
                    data-index={item.index}
                    role="row"
                    aria-rowindex={item.index + 1}
                    aria-selected={selection ? selection.selected.has(key) : key === selectedKey}
                    onClick={(e) => select(row.original, e)}
                    style={{ transform: `translateY(${item.start}px)` }}
                    className={clsx('absolute top-0 left-0 w-full cursor-default border-b border-line px-3 py-2.5 text-xs', rowTone(key, item.index, false))}
                  >
                    <div role="gridcell" className="flex min-w-0 gap-3">
                      {selection && <div className="shrink-0 pt-0.5">{rowCheckbox(row.original, key)}</div>}
                      {at('leading').map((c) => <div key={c.key} className="shrink-0 pt-0.5">{cellText(c, row.original)}</div>)}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start gap-2">
                          <div className="min-w-0 flex-1 font-semibold break-words text-fg">
                            {at('title').map((c) => <div key={c.key} className={c.mono ? 'font-mono text-2xs' : undefined}>{cellText(c, row.original)}</div>)}
                          </div>
                          {at('trailing').map((c) => <div key={c.key} className="shrink-0">{cellText(c, row.original)}</div>)}
                        </div>
                        {lines.length > 0 && (
                          <dl data-numeric className="mt-1.5 grid grid-cols-[minmax(5.5rem,auto)_1fr] gap-x-3 gap-y-1">
                            {lines.map((c) => (
                              <div key={c.key} className="contents">
                                <dt className="text-2xs text-fg-subtle">{c.header}</dt>
                                <dd className={clsx('min-w-0 break-words text-fg', c.mono && 'font-mono text-2xs')}>{cellText(c, row.original)}</dd>
                              </div>
                            ))}
                          </dl>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div style={{ width: totalWidth }} className="min-w-full">
              {/* Header */}
              <div className="sticky top-0 z-(--layer-sticky) flex h-row w-full border-b border-line-strong bg-surface-2" role="row" aria-rowindex={1}>
                {selection && (
                  <div role="columnheader" style={{ width: SELECT_WIDTH, ...pinStyle(SELECT) }} className={clsx('flex shrink-0 items-center justify-center border-r border-line bg-surface-2', pinClass(SELECT))}>
                    {selectAll}
                  </div>
                )}
                {flatHeaders.map((header) => {
                  const c = byKey.get(header.column.id)!
                  const sorted = sort?.key === c.key ? (sort.desc ? 'desc' : 'asc') : false
                  const headerContent = (
                    <>
                      <Truncated><span className="truncate">{c.header}</span></Truncated>
                      {sorted === 'asc' && <ArrowUp size={12} aria-hidden className="shrink-0" />}
                      {sorted === 'desc' && <ArrowDown size={12} aria-hidden className="shrink-0" />}
                    </>
                  )
                  const headClass = clsx(
                    'flex h-full min-w-0 flex-1 items-center gap-1 px-2 text-2xs font-semibold uppercase tracking-wide text-fg-muted',
                    c.align === 'right' && 'justify-end text-right',
                  )
                  return (
                    <div
                      key={header.id}
                      role="columnheader"
                      aria-sort={c.sort ? (sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : 'none') : undefined}
                      style={{ width: header.getSize(), ...pinStyle(c.key) }}
                      className={clsx('group relative flex shrink-0 items-center border-r border-line bg-surface-2', pinClass(c.key))}
                    >
                      {c.sort ? (
                        <button type="button" onClick={() => cycle(c)} className={clsx(headClass, 'hover:bg-surface-hover hover:text-fg')}>
                          {headerContent}
                        </button>
                      ) : (
                        <div className={headClass}>{headerContent}</div>
                      )}
                      {c.filter && <span className="pr-1.5">{filterButton(c, c.align === 'right' ? 'end' : 'start')}</span>}
                      <div
                        role="separator"
                        aria-orientation="vertical"
                        aria-label={`Resize ${columnName(c)} column`}
                        aria-valuenow={Math.round(header.getSize())}
                        aria-valuemin={c.minWidth ?? 48}
                        tabIndex={0}
                        onMouseDown={header.getResizeHandler()}
                        onTouchStart={header.getResizeHandler()}
                        onDoubleClick={() => header.column.resetSize()}
                        onKeyDown={(e) => {
                          const step = e.shiftKey ? 48 : 16
                          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                          e.preventDefault()
                          const size = Math.max(c.minWidth ?? 48, header.getSize() + (e.key === 'ArrowRight' ? step : -step))
                          table.setColumnSizing((old) => ({ ...old, [c.key]: size }))
                        }}
                        className={clsx(
                          // Focused: the handle itself turns focus colour; no outline over a filled handle (that ring would sit on the fill).
                          'absolute top-0 right-0 h-full w-1 cursor-col-resize touch-none select-none focus-visible:w-0.5 focus-visible:bg-focus focus-visible:outline-none',
                          header.column.getIsResizing() ? 'bg-primary' : 'group-hover:bg-line-strong',
                        )}
                      />
                    </div>
                  )
                })}
              </div>

              {/* Body */}
              <div style={{ height: virtualizer.getTotalSize() }} className="relative" data-numeric>
                {virtualizer.getVirtualItems().map((item) => {
                  const row = rows[item.index]
                  const key = row.id
                  const tone = rowTone(key, item.index, false)
                  const pinnedTone = rowTone(key, item.index, true)
                  const cell = (id: string, content: ReactNode, w: number, extra?: string, col = -1) => {
                    const isPinned = pinOffsets.has(id)
                    const pickable = cellsOn && col >= 0
                    const chosen = !!area && col >= area.left && col <= area.right && item.index >= area.top && item.index <= area.bottom
                    const cursor = chosen && col === area.from.col && item.index === area.from.row
                    return (
                      <div
                        key={id}
                        role="gridcell"
                        {...(pickable && {
                          id: cellDomId(key, col),
                          'aria-colindex': col + (selection ? 2 : 1),
                          'aria-selected': chosen,
                          'data-grid-cell': id,
                          'data-grid-row': key,
                          onMouseDown: (e: MouseEvent) => onCellDown(e, item.index, col),
                          // A click with no press before it: a screen reader, or a script.
                          onClick: (e: MouseEvent) => {
                            if (e.detail === 0 && !(e.target as Element).closest('a, button, input, label, [role="checkbox"]')) goToCell(item.index, col)
                          },
                        })}
                        style={{ width: w, ...pinStyle(id) }}
                        className={clsx('flex shrink-0 items-center overflow-hidden px-2', isPinned ? clsx(underlay, pinClass(id)) : chosen && 'bg-primary-soft', cursor && 'outline-2 -outline-offset-2 outline-solid outline-focus', extra)}
                      >
                        {isPinned && <span aria-hidden className={clsx('pointer-events-none absolute inset-0', pinnedTone)} />}
                        {isPinned && chosen && <span aria-hidden className="pointer-events-none absolute inset-0 bg-primary-soft" />}
                        <Truncated><span className={clsx(id === SELECT ? 'flex items-center' : 'min-w-0 truncate', isPinned && 'relative')}>{content}</span></Truncated>
                      </div>
                    )
                  }
                  return (
                    <div
                      key={key}
                      id={rowDomId(key)}
                      role="row"
                      aria-rowindex={item.index + 2}
                      aria-selected={selection ? selection.selected.has(key) : key === selectedKey}
                      onClick={cellsOn ? undefined : (e) => select(row.original, e)}
                      onDoubleClick={cellsOn ? (e) => select(row.original, e) : undefined}
                      style={{ transform: `translateY(${item.start}px)`, height: rowHeight, width: totalWidth }}
                      className={clsx('group absolute left-0 flex min-w-full cursor-default border-b border-line/60', tone)}
                    >
                      {selection && cell(SELECT, rowCheckbox(row.original, key), SELECT_WIDTH, 'justify-center px-0')}
                      {row.getAllCells().map((tc, col) => {
                        const c = byKey.get(tc.column.id)!
                        return cell(c.key, cellText(c, row.original), tc.column.getSize(), clsx(c.align === 'right' && 'justify-end text-right', c.mono && 'font-mono'), col)
                      })}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
