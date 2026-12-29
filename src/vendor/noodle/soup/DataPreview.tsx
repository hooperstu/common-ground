/**
 * DataPreview (FB-030 item 2): the first rows of a table at a chosen
 * snapshot, on the ds DataGrid. The marking leads; the column type is in
 * every header; a null reads "null" (never empty); long text and JSON are
 * cut short with a button that opens the full value; binary shows as its
 * size; numbers are right-aligned; dates are in UTC. Columns from a stricter
 * compartment stay in the grid and read "Withheld", so nobody mistakes a
 * hidden column for a missing one.
 */
import { Truncated } from '../Tooltip'
import { useMemo, type ReactNode } from 'react'
import { Lock, Maximize2 } from 'lucide-react'
import clsx from 'clsx'
import { DataGrid, type DataGridColumn, type DataGridValue } from '../DataGrid'
import { Popover } from '../Overlays'
import { Button } from '../Button'
import { CodeEditor } from '../CodeEditor'
import { MarkingTag } from '../MarkingBanner'
import { formatBytes } from '../format'
import { formatUtc } from '../time'
import { isWithheld } from '../record/fields'
import type { MarkingValue, SchemaColumn } from '../record/types'
import { kindOfType } from './ColumnProfiles'

export type DataPreviewProps = {
  /** The table's columns, in order: name, type (shown in the header) and description (its tooltip). */
  columns: SchemaColumn[]
  /** The first rows, by column name. */
  rows: Record<string, unknown>[]
  /** Accessible name of the grid: "Preview of marts.port_calls". */
  label: string
  /** The table's marking: shown first, above the grid. */
  marking?: MarkingValue | string
  /** Rows in the whole table, for "First 20 of 1,284,330 rows". */
  total?: number
  /** Columns from a stricter compartment: shown as a column whose cells read "Withheld", never dropped. */
  withheld?: { column: string; reason?: string }[]
  /** The snapshot the rows are from: "as at snapshot 4812, 6 December 2026, 09:00 UTC". */
  asAt?: { snapshot: string; at: Date | number }
  /** Text longer than this is cut short, with a button to see it all. Default 80. */
  truncateAt?: number
  /** Height of the grid (px or CSS length). Default 320. */
  height?: number | string
  /** Controls beside the caption (snapshot picker, Export). */
  toolbar?: ReactNode
  className?: string
}

type Row = { __i: string; data: Record<string, unknown> }

const binarySize = (v: unknown): number | undefined => {
  if (v instanceof Uint8Array) return v.byteLength
  if (v instanceof ArrayBuffer) return v.byteLength
  if (typeof v === 'object' && v !== null && '$binary' in v && typeof (v as { $binary: unknown }).$binary === 'number') return (v as { $binary: number }).$binary
  return undefined
}
const isNull = (v: unknown) => v === null || v === undefined
const toDate = (v: unknown, type: string): Date | null => {
  if (v instanceof Date) return v
  if (kindOfType(type) === 'date' && (typeof v === 'string' || typeof v === 'number')) {
    const d = new Date(v)
    return Number.isNaN(d.getTime()) ? null : d
  }
  return null
}
const dateText = (d: Date, type: string) => {
  const dayOnly = /^date$/i.test(type) || (d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && !/time/i.test(type))
  return formatUtc(d, { time: !dayOnly, seconds: !dayOnly && d.getUTCSeconds() !== 0 })
}

/** The plain value DataGrid copies and writes to CSV. */
function plain(v: unknown, type: string, withheldCol: boolean): DataGridValue {
  if (withheldCol || isWithheld(v)) return 'Withheld'
  if (isNull(v)) return null
  const size = binarySize(v)
  if (size !== undefined) return `${size} bytes`
  const d = toDate(v, type)
  if (d) return d
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v
  return JSON.stringify(v)
}

function Expand({ column, row, value, json }: { column: string; row: number; value: string; json: boolean }) {
  return (
    <Popover
      label={`Full value of ${column}, row ${row}`}
      className="w-[min(32rem,90vw)]"
      trigger={<Button variant="minimal" size="sm" icon={Maximize2} aria-label={`Show all of ${column}, row ${row}`} className="ml-1 shrink-0" />}
    >
      <div className="flex flex-col gap-1.5">
        <span className="text-2xs font-semibold text-fg-muted">
          <span className="font-mono">{column}</span>, row {row}{json ? ' (JSON)' : ''}
        </span>
        {json ? (
          <CodeEditor value={value} readOnly aria-label={`${column}, row ${row}`} language="plain" lineNumbers maxHeight="60vh" />
        ) : (
          <p className="max-h-[60vh] overflow-y-auto font-mono text-xs break-words whitespace-pre-wrap text-fg">{value}</p>
        )}
      </div>
    </Popover>
  )
}

function Cell({ v, type, column, row, truncateAt, withheld }: { v: unknown; type: string; column: string; row: number; truncateAt: number; withheld?: { reason?: string } }) {
  if (withheld || isWithheld(v)) {
    const reason = withheld?.reason ?? (isWithheld(v) ? v.reason : undefined)
    return (
      <span className="inline-flex items-center gap-1 text-fg-muted" title={reason}>
        <Lock size={11} aria-hidden className="shrink-0" />
        Withheld
        {reason && <span className="sr-only">: {reason}</span>}
      </span>
    )
  }
  if (isNull(v)) {
    return (
      <span className="text-fg-subtle italic" data-null>
        null<span className="sr-only"> (no value)</span>
      </span>
    )
  }
  const size = binarySize(v)
  if (size !== undefined) {
    return (
      <span className="text-fg-muted" data-numeric>
        <span className="sr-only">Binary, </span>
        {formatBytes(size)}
        <span aria-hidden> binary</span>
      </span>
    )
  }
  const d = toDate(v, type)
  if (d) return <time dateTime={d.toISOString()} data-numeric>{dateText(d, type)}</time>
  // As stored: no grouping, so ids and codes read as they are.
  if (typeof v === 'number') return <span data-numeric>{String(v)}</span>
  if (typeof v === 'boolean') return <span className="font-mono">{String(v)}</span>
  if (typeof v === 'string') {
    if (v.length <= truncateAt && !v.includes('\n')) return <>{v}</>
    const short = v.replace(/\s+/g, ' ').slice(0, truncateAt)
    return (
      <span className="flex max-w-full min-w-0 items-center">
        <Truncated><span className="min-w-0 truncate">{short}…</span></Truncated>
        <Expand column={column} row={row} value={v} json={false} />
      </span>
    )
  }
  // Objects and arrays: JSON, short in the cell, pretty in the popover.
  const text = JSON.stringify(v)
  return (
    <span className="flex max-w-full min-w-0 items-center">
      <Truncated><span className="min-w-0 truncate font-mono">{text.length > truncateAt ? `${text.slice(0, truncateAt)}…` : text}</span></Truncated>
      <Expand column={column} row={row} value={JSON.stringify(v, null, 2)} json />
    </span>
  )
}

const NONE: { column: string; reason?: string }[] = []

export function DataPreview({ columns, rows, label, marking, total, withheld = NONE, asAt, truncateAt = 80, height = 320, toolbar, className }: DataPreviewProps) {
  const gridRows = useMemo<Row[]>(() => rows.map((data, i) => ({ __i: String(i), data })), [rows])
  const gridColumns = useMemo<DataGridColumn<Row>[]>(() => {
    const hidden = new Map(withheld.map((w) => [w.column, w]))
    const all: SchemaColumn[] = [...columns, ...withheld.filter((w) => !columns.some((c) => c.name === w.column)).map((w) => ({ name: w.column, type: '' }))]
    return all.map((c) => {
      const w = hidden.get(c.name)
      const numeric = !w && kindOfType(c.type) === 'number'
      return {
        key: c.name,
        name: c.name,
        header: (
          <span className="inline-flex min-w-0 items-baseline gap-1.5 normal-case" title={c.description}>
            {w && <Lock size={11} aria-hidden className="shrink-0 self-center" />}
            <Truncated><span className="truncate font-mono">{c.name}</span></Truncated>
            {c.type && <span className="font-mono font-normal text-fg-muted">{c.type}</span>}
            {w && <span className="font-normal text-fg-muted">withheld</span>}
          </span>
        ),
        align: numeric ? 'right' : 'left',
        width: Math.max(kindOfType(c.type) === 'date' ? 230 : /text|json|string|struct|map|array/i.test(c.type) ? 220 : 120, Math.min(320, (c.name.length + (c.type?.length ?? 0)) * 8 + 40)),
        value: (r) => plain(r.data[c.name], c.type, !!w),
        searchable: !w,
        cell: (r) => <Cell v={r.data[c.name]} type={c.type} column={c.name} row={Number(r.__i) + 1} truncateAt={truncateAt} withheld={w} />,
      }
    })
  }, [columns, withheld, truncateAt])

  const shown = rows.length
  const caption =
    total !== undefined && total > shown
      ? `First ${shown.toLocaleString('en-GB')} of ${total.toLocaleString('en-GB')} rows`
      : `${shown === 1 ? '1 row' : `All ${shown.toLocaleString('en-GB')} rows`}`

  return (
    <div className={clsx('flex min-w-0 flex-col gap-2', className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-fg-muted">
        {marking && (typeof marking === 'string' ? <MarkingTag marking={marking} /> : <MarkingTag marking={marking.marking} caveats={marking.caveats} />)}
        <span data-numeric data-preview-caption>
          {caption}
          {asAt && (
            <>
              {' '}as at snapshot <span className="font-mono">{asAt.snapshot}</span>,{' '}
              <time dateTime={new Date(asAt.at).toISOString()}>{formatUtc(asAt.at, { time: true })}</time>
            </>
          )}
        </span>
        {toolbar && <div className="ml-auto flex items-center gap-1">{toolbar}</div>}
      </div>
      <div style={{ height }} className="flex min-h-0 flex-col overflow-hidden rounded-sm border border-line">
        <DataGrid
          label={label}
          columns={gridColumns}
          rows={gridRows}
          rowKey={(r) => r.__i}
          stackBelow={0}
          cellSelection
          empty={<p className="p-3 text-xs text-fg-muted">This table has no rows at this snapshot.</p>}
        />
      </div>
    </div>
  )
}
