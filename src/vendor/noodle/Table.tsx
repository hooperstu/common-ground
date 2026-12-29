import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import clsx from 'clsx'
import { Checkbox } from './Toggles'
import { Select } from './Overlays'
import { Button } from './Button'
import { Pagination } from './Pagination'
import { ListToolbar } from './ListToolbar'
import { Link } from './Link'

/**
 * Width of an element, kept current. Layouts that change shape with their
 * container (not the window) use this, so a component behaves the same in a
 * narrow panel on a desktop as on a phone.
 */
export function useContainerWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState<number | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setWidth(el.getBoundingClientRect().width)
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

export type TableColumn<T> = {
  key: string
  header: ReactNode
  cell: (row: T) => ReactNode
  align?: 'left' | 'right'
  /**
   * Numbers (counts, sizes, money): right-aligned so digits line up, never
   * wrapped, header aligned to match. Figures are already tabular in every
   * Table cell. Same as align 'right' plus no wrapping; an explicit align wins.
   */
  numeric?: boolean
  /**
   * How the column takes width when shown as a table (FB-192):
   * - 'hug': exactly as wide as its widest cell, never wrapped. For short,
   *   bounded values: tags and statuses, kinds, dates and times, counts,
   *   short names from a known list (a pipeline, a compartment, a person),
   *   row actions, checkboxes.
   * - 'fill': shares the width the hugging columns leave and wraps. Text
   *   wraps between words; in a mono column (ids, table names, paths) long
   *   unbroken values break anywhere, so they never push the table past its
   *   container. For names, titles, identifiers, descriptions, free text.
   * Default: 'hug' for numeric columns and for 'leading' or 'trailing'
   * stacked slots (checkboxes, statuses, actions); 'fill' for the rest.
   */
  fit?: 'hug' | 'fill'
  /** Fixed width when shown as a table, e.g. '8rem'; wins over fit. Also the minimum: past the container, the table scrolls sideways. */
  width?: string
  /** Ids, codes: monospace. */
  mono?: boolean
  /**
   * When stacked, where the cell goes. 'title' leads the card (the row's name);
   * 'leading' sits before it (a checkbox); 'trailing' sits top-right (a status
   * or row actions); 'hidden' is dropped. Default: a label/value line.
   */
  stacked?: 'title' | 'leading' | 'trailing' | 'hidden'
  /** Makes the column sortable: the value to sort by. */
  sort?: (row: T) => string | number | null | undefined
  /** Plain-text name for the column, where `header` isn't text (used by the stacked sort picker). */
  name?: string
}

const isRight = <T,>(c: TableColumn<T>) => c.align ? c.align === 'right' : !!c.numeric

/** The column's fit, after defaults: see TableColumn.fit. */
function columnFit<T>(c: TableColumn<T>): 'hug' | 'fill' {
  if (c.fit) return c.fit
  return c.numeric || c.stacked === 'leading' || c.stacked === 'trailing' ? 'hug' : 'fill'
}
/* Hug: width 1px with no wrapping makes an auto-layout column exactly as wide as its widest cell.
   Fill: takes the rest. Prose wraps between words (break-word keeps words whole); a mono column's ids and paths
   break anywhere (overflow-wrap anywhere also lowers the column's minimum width), so they can't widen the table. */
const fitClass = <T,>(c: TableColumn<T>) => c.width ? undefined : columnFit(c) === 'hug' ? 'w-px whitespace-nowrap' : c.mono ? 'wrap-anywhere' : 'wrap-break-word'

export type TableSort = { key: string; desc: boolean }

export type TableSelection = {
  /** Keys of the ticked rows. */
  selected: ReadonlySet<string>
  onChange: (next: Set<string>) => void
}

function compare(a: unknown, b: unknown) {
  if (a == null) return b == null ? 0 : 1 // empty values last, whichever way
  if (b == null) return -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a).localeCompare(String(b), undefined, { numeric: true })
}

/**
 * Tabular data that works at any width. With room, a table; when its container
 * is narrower than `stackBelow`, every row becomes a single-column card of
 * label/value lines, so nothing is cut off or scrolled sideways.
 *
 * Optional: sortable columns (`sort` on a column), ticked rows with select-all
 * (`selection`), rows that lead to their own page (`rowHref`), and an open row
 * (`selectedKey`, `onRowClick`).
 *
 * For thousands of rows, filters or keyboard row navigation, use DataGrid (virtualised).
 */
export function Table<T>({
  columns: given, rows, rowKey, label, rowHref, onRowClick, selectedKey, stackBelow = 560, dropColumns = false, empty, className, scroll = false,
  defaultSort, sort: sortProp, onSortChange, selection, rowLabel, limit, pageSize, page: pageProp, onPageChange, total, search, toolbar, onClearFilters,
}: {
  columns: TableColumn<T>[]
  rows: T[]
  rowKey: (row: T) => string
  /** Accessible name for the table. */
  label: string
  /**
   * The page each row leads to (FB-273). The row's title cell (the column with `stacked: 'title'`,
   * else the first) becomes a Link to it, so the row has one focus stop, an address and a new-tab
   * click; a click elsewhere on the row follows the same link. Give that cell its name as text,
   * with no link or button of its own. A row with no href (undefined) stays plain.
   */
  rowHref?: (row: T) => string | undefined
  /** Selects a row, or opens it in place (a panel, a drawer): click, Enter. Never to change page: that is `rowHref`. */
  onRowClick?: (row: T) => void
  /** The open row: highlighted. */
  selectedKey?: string
  /** Container width in px below which rows stack. */
  stackBelow?: number
  /**
   * When the columns don't fit, leave out the last ones, one at a time, before anything wraps or turns into cards.
   * For lists whose rows lead to a page with every value. Put the columns people need most first.
   */
  dropColumns?: boolean
  /**
   * Shown instead of rows when there are none. Text is set in the table's own padding, small and
   * muted; pass an element (such as `NonIdealState`) to lay it out yourself.
   */
  empty?: ReactNode
  className?: string
  /** Initial sort (uncontrolled). */
  defaultSort?: TableSort
  /** Controlled sort. Pair with onSortChange. */
  sort?: TableSort | null
  onSortChange?: (sort: TableSort | null) => void
  /** Ticked rows: adds a checkbox per row and select-all. */
  selection?: TableSelection
  /** A row's name for its checkbox ("Select WO-1041"). Defaults to its key. */
  rowLabel?: (row: T) => string
  /** Show only the first N rows (after sorting) with a "Show all" button below. */
  limit?: number
  /**
   * Pages of this many rows, with "1–25 of 340" and Previous / Next below.
   * Use instead of `limit` when people work through every row.
   */
  pageSize?: number
  /** Controlled page (0-based). Pair with onPageChange. */
  page?: number
  onPageChange?: (page: number) => void
  /**
   * Server-driven: the count of all rows. `rows` is then the current page
   * only, already sorted and filtered by the server; the table doesn't slice,
   * sort or search it, it reports page and sort changes.
   */
  total?: number
  /**
   * A search box above the table. Give `text(row)` to filter here; for a
   * server-driven table give `value` and `onChange` and filter there.
   */
  search?: { label?: string; placeholder?: string; text?: (row: T) => string; value?: string; onChange?: (q: string) => void }
  /** Filters and list actions (Export, Columns): on the right of the strip, the search box on its left. */
  toolbar?: ReactNode
  /**
   * Clears the filters in `toolbar`. Pass it only while one is set: when nothing matches, the
   * table offers "Clear filters", which clears the search too. A search alone offers "Clear search" by itself.
   */
  onClearFilters?: () => void
  /**
   * Raw data previews only (every column of a lake table): never stacks or relaxes; the table
   * scrolls sideways inside its own box. Every other table always fits its container.
   */
  scroll?: boolean
}) {
  const [ref, width] = useContainerWidth<HTMLDivElement>()
  // A table never runs past its container (FB-241). If the columns don't fit, the table first lets
  // its hugging columns wrap ('relaxed'), then becomes cards ('cards'), and goes back as soon as the
  // container is wider than it was when it gave way.
  const tableRef = useRef<HTMLTableElement>(null)
  // With `dropColumns` the first steps leave out a column each, from the end, down to the title and two more.
  const [give, setGive] = useState<{ level: number; at: number[] }>({ level: 0, at: [] })
  const spare = given.filter((c, i) => !c.stacked && i > 0)
  const drops = dropColumns && !scroll ? Math.max(0, spare.length - 2) : 0
  const cardsAt = drops + 2
  const stacked = !scroll && ((width !== null && width < stackBelow) || give.level >= cardsAt)
  const relaxed = !scroll && give.level > drops
  const dropped = stacked || !drops ? 0 : Math.min(give.level, drops)
  const columns = dropped ? given.filter((c) => !spare.slice(-dropped).includes(c)) : given
  // Other columns (someone chose them): measure again from the start.
  const shape = given.map((c) => c.key).join()
  const [measured, setMeasured] = useState(shape)
  if (measured !== shape) {
    setMeasured(shape)
    setGive({ level: 0, at: [] })
  }
  const [ownSort, setOwnSort] = useState<TableSort | null>(defaultSort ?? null)
  const sort = sortProp !== undefined ? sortProp : ownSort
  const setSort = (s: TableSort | null) => {
    if (sortProp === undefined) setOwnSort(s)
    onSortChange?.(s)
    setPage(0)
  }

  const server = total !== undefined
  const [ownQuery, setOwnQuery] = useState('')
  const query = search?.value ?? ownQuery
  const setQuery = (q: string) => {
    if (search?.value === undefined) setOwnQuery(q)
    search?.onChange?.(q)
    setPage(0)
  }
  const searched = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (server || !q || !search?.text) return rows
    return rows.filter((r) => search.text!(r).toLowerCase().includes(q))
  }, [rows, query, search, server])

  const sorted = useMemo(() => {
    const col = sort && given.find((c) => c.key === sort.key)
    if (server || !col?.sort) return searched
    const by = col.sort
    return [...searched].sort((a, b) => {
      const va = by(a)
      const vb = by(b)
      if (va == null || vb == null) return compare(va, vb)
      return sort!.desc ? compare(vb, va) : compare(va, vb)
    })
  }, [searched, given, sort, server])

  const [expanded, setExpanded] = useState(false)
  const [ownPage, setOwnPage] = useState(0)
  const count = server ? total! : sorted.length
  const pages = pageSize ? Math.max(1, Math.ceil(count / pageSize)) : 1
  const page = Math.min(pageProp ?? ownPage, pages - 1)
  function setPage(p: number) {
    if (pageProp === undefined) setOwnPage(p)
    onPageChange?.(p)
  }
  const folded = !pageSize && !!limit && !expanded && sorted.length > limit
  const shown = pageSize && !server ? sorted.slice(page * pageSize, (page + 1) * pageSize) : folded ? sorted.slice(0, limit) : sorted

  const sortable = columns.filter((c) => c.sort)
  const textOf = (c: TableColumn<T>) => c.name ?? (typeof c.header === 'string' ? c.header : c.key)
  // Click a header: ascending, then descending, then back to unsorted. Numbers start descending (biggest first).
  const cycle = (c: TableColumn<T>) => {
    const firstDesc = typeof c.sort!(rows[0] as T) === 'number'
    if (sort?.key !== c.key) return setSort({ key: c.key, desc: firstDesc })
    if (sort.desc === firstDesc) return setSort({ key: c.key, desc: !firstDesc })
    setSort(null)
  }

  const keyOf = rowKey
  const allKeys = sorted.map(keyOf)
  const ticked = selection ? allKeys.filter((k) => selection.selected.has(k)).length : 0
  const toggle = (key: string) => {
    if (!selection) return
    const next = new Set(selection.selected)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    selection.onChange(next)
  }
  const toggleAll = () => {
    if (!selection) return
    const next = new Set(selection.selected)
    if (ticked === allKeys.length) allKeys.forEach((k) => next.delete(k))
    else allKeys.forEach((k) => next.add(k))
    selection.onChange(next)
  }
  const selectAll = selection && (
    <Checkbox
      aria-label={ticked === allKeys.length ? 'Clear selection' : 'Select all rows'}
      checked={ticked > 0 && ticked === allKeys.length}
      indeterminate={ticked > 0 && ticked < allKeys.length}
      onCheckedChange={toggleAll}
    />
  )
  const pickColumn: TableColumn<T> | null = selection
    ? {
        key: '__select',
        header: selectAll,
        width: '2.25rem',
        fit: 'hug',
        stacked: 'leading',
        cell: (row) => (
          // The checkbox never opens the row.
          <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} className="inline-flex">
            <Checkbox aria-label={`Select ${rowLabel?.(row) ?? keyOf(row)}`} checked={selection.selected.has(keyOf(row))} onCheckedChange={() => toggle(keyOf(row))} />
          </span>
        ),
      }
    : null
  const cols = pickColumn ? [pickColumn, ...columns] : columns
  const titleKey = (columns.find((c) => c.stacked === 'title') ?? columns[0])?.key
  const hrefOf = (row: T) => rowHref?.(row)
  const cellOf = (c: TableColumn<T>, row: T) => {
    const href = c.key === titleKey ? hrefOf(row) : undefined
    return href ? <Link href={href} data-row-link="">{c.cell(row)}</Link> : c.cell(row)
  }
  /** Selecting and opening in place is for rows that don't lead to a page. */
  const opens = (row: T) => !!onRowClick && !hrefOf(row)

  // A click on a link, button or box inside the row is that control's own (a title link opening in a new tab, a tick),
  // as is one in a menu the row opened (a portal: outside the row on the page); the rest of the row opens it.
  const rowClick = (e: MouseEvent, row: T) => {
    const el = e.target as Element
    if (!e.currentTarget.contains(el)) return
    const inner = el.closest('a[href], button, input, select, textarea, label, [role="checkbox"]')
    if (inner && inner !== e.currentTarget && e.currentTarget.contains(inner)) return
    if (!hrefOf(row)) return onRowClick?.(row)
    // The rest of a row that leads to a page follows its title link, held keys included (Ctrl or ⌘: a new tab).
    e.currentTarget.querySelector('[data-row-link]')?.dispatchEvent(
      new window.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey }),
    )
  }
  const onKey = (row: T) => (e: KeyboardEvent) => {
    // Arrow keys move between rows; Home and End jump to the ends.
    if (opens(row) && e.target === e.currentTarget && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      const all = Array.from(e.currentTarget.closest('[data-rows]')?.querySelectorAll<HTMLElement>('[data-row]') ?? [])
      const i = all.indexOf(e.currentTarget as HTMLElement)
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : i + (e.key === 'ArrowDown' ? 1 : -1)
      if (all[next]) {
        e.preventDefault()
        all[next].focus()
      }
      return
    }
    if (opens(row) && (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
      e.preventDefault()
      onRowClick!(row)
    }
  }
  const rowTone = (key: string) =>
    key === selectedKey ? 'bg-primary-soft forced-colors:outline-2 forced-colors:-outline-offset-2 forced-colors:outline-primary' : selection?.selected.has(key) ? 'bg-surface-active' : undefined

  useLayoutEffect(() => {
    if (scroll || width === null) return
    const t = tableRef.current
    if (give.level < cardsAt && t && t.parentElement && t.scrollWidth > t.parentElement.clientWidth + 1) {
      setGive({ level: give.level + 1, at: [...give.at, width] })
    } else if (give.level > 0 && width > give.at[give.level - 1]) {
      setGive({ level: give.level - 1, at: give.at.slice(0, -1) })
    }
  })

  // Nothing matches is not nothing there: keep the way back beside the words.
  const narrowed = !!onClearFilters || (!!search && !!query.trim())
  const none = empty ?? (narrowed ? `No ${label.charAt(0).toLowerCase()}${label.slice(1)} match.` : undefined)
  return (
    <div ref={ref} className={clsx('w-full min-w-0', className)} data-stacked={stacked || undefined} data-gave-way={give.level >= cardsAt ? 'cards' : relaxed ? 'wrap' : dropped ? 'columns' : undefined}>
      {(search || toolbar) && (
        <ListToolbar search={search ? { label: search.label ?? `Search ${label.toLowerCase()}`, placeholder: search.placeholder, value: query, onChange: setQuery } : undefined}>
          {toolbar}
        </ListToolbar>
      )}
      {/* Always there, so a screen reader is already listening when the words arrive. */}
      {(search || toolbar) && (
        <span role="status" className="sr-only">
          {search && !server && query.trim() ? `${sorted.length} of ${rows.length} rows match` : narrowed && sorted.length === 0 ? 'No rows match' : ''}
        </span>
      )}
      {sorted.length === 0 && (none || narrowed) ? (
        <>
          {typeof none === 'string' || typeof none === 'number' ? <p className="px-3 py-4 text-xs text-fg-muted">{none}</p> : none}
          {narrowed && (
            <div className="px-3 pb-4">
              <Button size="sm" variant="secondary" onClick={() => { if (query) setQuery(''); onClearFilters?.() }}>{onClearFilters ? 'Clear filters' : 'Clear search'}</Button>
            </div>
          )}
        </>
      ) : stacked ? (
        <>
          {(selection || sortable.length > 0) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-3 py-2 text-2xs text-fg-muted">
              {selection && (
                <span className="flex items-center gap-2">
                  {selectAll}
                  <span data-numeric>{ticked > 0 ? `${ticked} selected` : 'Select all'}</span>
                </span>
              )}
              {sortable.length > 0 && (
                <span className="ml-auto flex items-center gap-1.5">
                  Sort
                  <Select
                    size="sm"
                    label="Sort by"
                    value={sort ? `${sort.key}:${sort.desc ? 'desc' : 'asc'}` : ''}
                    onValueChange={(v) => {
                      if (!v) return setSort(null)
                      const [key, dir] = v.split(':')
                      setSort({ key, desc: dir === 'desc' })
                    }}
                    items={[
                      { value: '', label: 'Default order' },
                      ...sortable.flatMap((c) => [
                        { value: `${c.key}:asc`, label: `${textOf(c)}, ascending` },
                        { value: `${c.key}:desc`, label: `${textOf(c)}, descending` },
                      ]),
                    ]}
                  />
                </span>
              )}
            </div>
          )}
          <ul aria-label={label} data-rows="" className="flex flex-col divide-y divide-line">
            {shown.map((row) => {
              const key = keyOf(row)
              const at = (slot: TableColumn<T>['stacked']) => cols.filter((c) => c.stacked === slot)
              const lines = cols.filter((c) => !c.stacked)
              return (
                <li
                  key={key}
                  data-row=""
                  aria-current={opens(row) && key === selectedKey ? 'true' : undefined}
                  tabIndex={opens(row) ? 0 : undefined}
                  onClick={opens(row) || hrefOf(row) ? (e) => rowClick(e, row) : undefined}
                  onKeyDown={onKey(row)}
                  className={clsx('flex gap-3 px-3 py-2.5 text-xs', (opens(row) || hrefOf(row) || selection) && 'hover:bg-surface-hover', opens(row) && 'cursor-default', hrefOf(row) && 'cursor-pointer', rowTone(key))}
                >
                  {at('leading').map((c) => <div key={c.key} className="shrink-0 pt-0.5">{cellOf(c, row)}</div>)}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1 font-semibold break-words text-fg">
                        {at('title').map((c) => <div key={c.key} className={c.mono ? 'font-mono text-2xs' : undefined}>{cellOf(c, row)}</div>)}
                      </div>
                      {at('trailing').map((c) => <div key={c.key} className="shrink-0">{cellOf(c, row)}</div>)}
                    </div>
                    {lines.length > 0 && (
                      <dl data-numeric className="mt-1.5 grid grid-cols-[minmax(5.5rem,auto)_minmax(0,1fr)] gap-x-3 gap-y-1">
                        {lines.map((c) => (
                          <div key={c.key} className="contents">
                            <dt className="text-2xs text-fg-muted">{c.header}</dt>
                            <dd className={clsx('min-w-0 break-words text-fg', c.mono && 'font-mono text-2xs')}>{cellOf(c, row)}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        <div className={scroll ? 'overflow-x-auto' : 'overflow-x-hidden'}>
          <table ref={tableRef} aria-label={label} className="w-full border-collapse text-left text-xs">
            <thead className="bg-surface-2 text-2xs text-fg-muted">
              <tr>
                {cols.map((c) => {
                  const active = sort?.key === c.key
                  const Icon = active ? (sort!.desc ? ArrowDown : ArrowUp) : ArrowUpDown
                  return (
                    <th
                      key={c.key}
                      scope="col"
                      aria-sort={c.sort ? (active ? (sort!.desc ? 'descending' : 'ascending') : 'none') : undefined}
                      style={c.width ? { width: c.width, minWidth: c.width } : undefined}
                      data-fit={c.width ? undefined : columnFit(c)}
                      className={clsx('h-header border-b border-line-strong px-3 font-semibold whitespace-nowrap', !c.width && columnFit(c) === 'hug' && !relaxed && 'w-px', isRight(c) && 'text-right')}
                    >
                      {c.sort ? (
                        <button
                          type="button"
                          onClick={() => cycle(c)}
                          className={clsx('-mx-1 inline-flex min-h-0 items-center gap-1 rounded-sm border-0 bg-transparent px-1 font-semibold hover:bg-transparent hover:text-fg', active && 'text-fg', isRight(c) && 'flex-row-reverse')}
                        >
                          {c.header}
                          <Icon size={11} aria-hidden className={active ? undefined : 'text-fg-subtle'} />
                        </button>
                      ) : (
                        c.header
                      )}
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody data-numeric data-rows="">
              {shown.map((row) => {
                const key = keyOf(row)
                return (
                  <tr
                    key={key}
                    data-row=""
                    aria-selected={opens(row) ? key === selectedKey : undefined}
                    tabIndex={opens(row) ? 0 : undefined}
                    onClick={opens(row) || hrefOf(row) ? (e) => rowClick(e, row) : undefined}
                    onKeyDown={onKey(row)}
                    className={clsx('border-b border-line align-top last:border-0', (opens(row) || hrefOf(row) || selection) && 'hover:bg-surface-hover', opens(row) && 'cursor-default', hrefOf(row) && 'cursor-pointer', rowTone(key))}
                  >
                    {cols.map((c, j) => (
                      <td
                        key={c.key}
                        className={clsx(
                          'px-3 py-2',
                          relaxed && !c.width && columnFit(c) === 'hug' ? 'wrap-break-word' : fitClass(c),
                          j === (pickColumn ? 1 : 0) ? 'text-fg' : 'text-fg-muted',
                          isRight(c) && 'text-right',
                          c.numeric && 'whitespace-nowrap',
                          c.mono && 'font-mono text-2xs',
                        )}
                      >
                        {cellOf(c, row)}
                      </td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {!pageSize && limit && sorted.length > limit && (
        <Button size="sm" className="mt-2" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
          {expanded ? `Show first ${limit}` : `Show all ${sorted.length}`}
        </Button>
      )}
      {pageSize && <Pagination className="mt-2" label={label} page={page} onPageChange={setPage} pageSize={pageSize} total={count} />}
    </div>
  )
}
