import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Check, Minus } from 'lucide-react'
import clsx from 'clsx'
import { markFocus } from './fieldFocus'
import { Tooltip } from './Tooltip'

export type MatrixRow = { id: string; label: string; description?: string }
export type MatrixColumn = { id: string; label: string }
export type CheckMatrixSize = 'sm' | 'md' | 'lg'

/** The key of one cell in a CheckMatrix value: "rowId:colId". Takes ids or the row and column objects. */
export function matrixKey(row: string | { id: string }, col: string | { id: string }) {
  return `${typeof row === 'string' ? row : row.id}:${typeof col === 'string' ? col : col.id}`
}

const ROW_H: Record<CheckMatrixSize, string> = { sm: 'h-control-sm', md: 'h-control', lg: 'h-control-lg' }
const BOX: Record<CheckMatrixSize, string> = { sm: 'size-3.5', md: 'size-3.5', lg: 'size-4' }
const TEXT_SIZE: Record<CheckMatrixSize, string> = { sm: 'text-2xs', md: 'text-xs', lg: 'text-sm' }

type CheckState = boolean | 'mixed'

/** One checkbox in the matrix. A real button with role="checkbox", so the matrix controls its roving tab stop. */
function Box({ checked, label, disabled, reason, readOnly, active, r, c, size, onToggle, describedBy }: {
  checked: CheckState
  label: string
  disabled: boolean
  reason?: string
  readOnly?: boolean
  active: boolean
  r: number
  c: number
  size: CheckMatrixSize
  onToggle: () => void
  describedBy?: string
}) {
  const on = checked === true
  const mixed = checked === 'mixed'
  const button = (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      aria-disabled={disabled || undefined}
      aria-readonly={readOnly || undefined}
      aria-describedby={describedBy}
      tabIndex={active ? 0 : -1}
      data-r={r}
      data-c={c}
      onClick={() => {
        if (!disabled && !readOnly) onToggle()
      }}
      className={clsx(
        'relative flex shrink-0 items-center justify-center rounded-sm border text-primary-fg',
        markFocus,
        "before:absolute before:-inset-[5px] before:content-[''] pointer-coarse:before:-inset-[15px]",
        BOX[size],
        on || mixed ? 'border-primary bg-primary' : 'border-line-field bg-field',
        disabled && 'cursor-not-allowed opacity-45',
        readOnly && 'cursor-default',
      )}
    >
      {on && <Check size={10} strokeWidth={3} aria-hidden />}
      {mixed && <Minus size={10} strokeWidth={3} aria-hidden />}
    </button>
  )
  return reason ? <Tooltip content={reason}>{button}</Tooltip> : button
}

/**
 * A grid of checkboxes, rows × columns: a workflow's allowed transitions (from
 * status × to status), role permissions (role × action), which sources feed
 * which marts. A semantic table: row and column headers, a caption, and every
 * checkbox named for its row and column ("From Triage to Resolved").
 *
 * The value is a set of `matrixKey(row, col)` keys. Cells can be disabled with
 * a reason ("A status can't move to itself"). Optional select-all per row and
 * column (`bulk`). One tab stop; arrow keys move between cells.
 */
export function CheckMatrix({
  rows, columns, value, onChange, disabled, label, rowHeader, columnHeader, cellLabel, readOnly, size = 'md', bulk, className,
}: {
  rows: MatrixRow[]
  columns: MatrixColumn[]
  /** Ticked cells, as matrixKey(row, col) keys. */
  value: ReadonlySet<string> | readonly string[]
  /** The whole new set of ticked keys. */
  onChange?: (next: Set<string>) => void
  /** Cells that can't be changed. Return a string to say why: it is the cell's description and tooltip. */
  disabled?: (row: MatrixRow, col: MatrixColumn) => boolean | string
  /** The caption: what the matrix controls ("Allowed transitions"). */
  label: ReactNode
  /** What the rows are ("From"). Heads the row-label column and starts each cell's name. */
  rowHeader?: string
  /** What the columns are ("To"). Shown above the column labels and joins each cell's name. */
  columnHeader?: string
  /** A cell's accessible name. Default "From Triage to Resolved" with both headers, else "Triage, Resolved". */
  cellLabel?: (row: MatrixRow, col: MatrixColumn) => string
  /** Shows the value without letting it change. */
  readOnly?: boolean
  size?: CheckMatrixSize
  /** Adds a select-all checkbox to each row and each column. Disabled cells are left as they are. */
  bulk?: boolean
  className?: string
}) {
  const uid = useId()
  const set = useMemo(() => (value instanceof Set ? (value as ReadonlySet<string>) : new Set(value as readonly string[])), [value])
  const showBulk = !!bulk && !readOnly
  const minR = showBulk ? -1 : 0
  const minC = showBulk ? -1 : 0
  const [active, setActive] = useState<{ r: number; c: number }>({ r: 0, c: 0 })
  const tableRef = useRef<HTMLTableElement>(null)

  const why = (row: MatrixRow, col: MatrixColumn) => {
    const d = disabled?.(row, col)
    return { off: !!d, reason: typeof d === 'string' ? d : undefined }
  }
  const nameOf = (row: MatrixRow, col: MatrixColumn) =>
    cellLabel?.(row, col) ??
    (rowHeader && columnHeader ? `${rowHeader} ${row.label} ${columnHeader.toLowerCase()} ${col.label}` : `${row.label}, ${col.label}`)

  const toggle = (keys: string[], on: boolean) => {
    const next = new Set(set)
    for (const k of keys) {
      if (on) next.add(k)
      else next.delete(k)
    }
    onChange?.(next)
  }
  /** Bulk state over the enabled cells of a line. */
  const lineState = (cells: [MatrixRow, MatrixColumn][]) => {
    const live = cells.filter(([r, c]) => !why(r, c).off).map(([r, c]) => matrixKey(r, c))
    const n = live.filter((k) => set.has(k)).length
    const state: CheckState = n === 0 ? false : n === live.length ? true : 'mixed'
    return { live, state }
  }

  // Keep the roving position inside the grid if rows or columns shrink.
  const R = rows.length
  const C = columns.length
  const pos = {
    r: Math.min(Math.max(active.r, minR), R - 1),
    c: Math.min(Math.max(active.c, minC), C - 1),
  }
  if (pos.r === -1 && pos.c === -1) pos.c = 0

  const focusAt = (r: number, c: number) => {
    if (r === -1 && c === -1) return
    setActive({ r, c })
    tableRef.current?.querySelector<HTMLElement>(`[data-r="${r}"][data-c="${c}"]`)?.focus()
  }
  const onKeyDown = (e: KeyboardEvent<HTMLTableElement>) => {
    const t = e.target as HTMLElement
    if (t.dataset.r === undefined) return
    const r = Number(t.dataset.r)
    const c = Number(t.dataset.c)
    let nr = r
    let nc = c
    switch (e.key) {
      case 'ArrowRight': nc = Math.min(C - 1, c + 1); break
      case 'ArrowLeft': nc = Math.max(r === -1 ? 0 : minC, c - 1); break
      case 'ArrowDown': nr = Math.min(R - 1, r + 1); break
      case 'ArrowUp': nr = Math.max(c === -1 ? 0 : minR, r - 1); break
      case 'Home':
        if (e.ctrlKey || e.metaKey) { nr = 0; nc = 0 } else nc = r === -1 ? 0 : minC
        break
      case 'End':
        if (e.ctrlKey || e.metaKey) nr = R - 1
        nc = C - 1
        break
      default: return
    }
    e.preventDefault()
    focusAt(nr, nc)
  }

  const cell = clsx('px-2 text-center align-middle', ROW_H[size])
  const head = 'px-2 text-2xs font-semibold whitespace-nowrap text-fg-muted'
  const sticky = 'sticky left-0 z-(--layer-sticky) bg-surface-1'

  if (!R || !C) return null

  return (
    <div className={clsx('max-w-full overflow-x-auto', className)}>
      <table
        ref={tableRef}
        onKeyDown={onKeyDown}
        onFocus={(e) => {
          const t = e.target as HTMLElement
          if (t.dataset.r !== undefined) setActive({ r: Number(t.dataset.r), c: Number(t.dataset.c) })
        }}
        className={clsx('border-separate border-spacing-0 text-fg', TEXT_SIZE[size])}
      >
        <caption className="pb-2 text-left text-xs font-semibold text-fg">{label}</caption>
        <thead>
          {columnHeader && (
            <tr>
              <td className={sticky} />
              {showBulk && <td />}
              <th scope="colgroup" colSpan={C} className={clsx(head, 'pb-1 text-left')}>{columnHeader}</th>
            </tr>
          )}
          <tr>
            <th scope="col" className={clsx(head, sticky, 'border-b border-line py-1.5 text-left')}>
              {rowHeader ?? <span className="sr-only">Rows</span>}
            </th>
            {showBulk && (
              <th scope="col" className={clsx(head, 'border-b border-line py-1.5')}>
                <span className="sr-only">Select all</span>
              </th>
            )}
            {columns.map((col) => (
              <th key={col.id} scope="col" className={clsx(head, 'border-b border-line py-1.5 text-center')}>{col.label}</th>
            ))}
          </tr>
          {showBulk && (
            <tr>
              <th scope="row" className={clsx(head, sticky, 'border-b border-line text-left font-normal')}>All</th>
              <td className="border-b border-line" />
              {columns.map((col, c) => {
                const { live, state } = lineState(rows.map((r) => [r, col]))
                return (
                  <td key={col.id} className={clsx(cell, 'border-b border-line')}>
                    <span className="inline-flex">
                      <Box
                        checked={state}
                        label={`All ${columnHeader ? `${columnHeader.toLowerCase()} ` : ''}${col.label}`}
                        disabled={!live.length}
                        active={pos.r === -1 && pos.c === c}
                        r={-1}
                        c={c}
                        size={size}
                        onToggle={() => toggle(live, state !== true)}
                      />
                    </span>
                  </td>
                )
              })}
            </tr>
          )}
        </thead>
        <tbody>
          {rows.map((row, r) => {
            return (
              <tr key={row.id}>
                <th scope="row" className={clsx(sticky, 'border-b border-line px-2 py-1 text-left font-medium whitespace-nowrap')}>
                  <span className="block">{row.label}</span>
                  {row.description && <span className="block text-2xs font-normal text-fg-muted">{row.description}</span>}
                </th>
                {showBulk && (() => {
                  const { live, state } = lineState(columns.map((col) => [row, col]))
                  return (
                    <td className={clsx(cell, 'border-b border-line')}>
                      <span className="inline-flex">
                        <Box
                          checked={state}
                          label={`All ${rowHeader ? `${rowHeader.toLowerCase()} ` : ''}${row.label}`}
                          disabled={!live.length}
                          active={pos.r === r && pos.c === -1}
                          r={r}
                          c={-1}
                          size={size}
                          onToggle={() => toggle(live, state !== true)}
                        />
                      </span>
                    </td>
                  )
                })()}
                {columns.map((col, c) => {
                  const k = matrixKey(row, col)
                  const { off, reason } = why(row, col)
                  const reasonId = reason ? `${uid}-why-${r}-${c}` : undefined
                  return (
                    <td key={col.id} className={clsx(cell, 'border-b border-line')}>
                      <span className="inline-flex">
                        <Box
                          checked={set.has(k)}
                          label={nameOf(row, col)}
                          disabled={off}
                          reason={reason}
                          readOnly={readOnly}
                          active={pos.r === r && pos.c === c}
                          r={r}
                          c={c}
                          size={size}
                          describedBy={reasonId}
                          onToggle={() => toggle([k], !set.has(k))}
                        />
                      </span>
                      {reason && <span id={reasonId} className="sr-only">{reason}</span>}
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
