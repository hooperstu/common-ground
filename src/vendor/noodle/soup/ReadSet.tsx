/**
 * ReadSet: "What this run read" (FB-036 item 3). The tables a run or a sealed
 * report version read, each with its compartment, the snapshot read, the
 * rows read and its marking, and above them the label the run produced,
 * which is always the highest marking of the rows (`highestMarking`), never
 * a label passed in. For a RecordPage tab on runs and report versions.
 *
 * Pass only the rows this person may see. Tables they may not see are not
 * drawn and not counted.
 */
import type { ReactElement, ReactNode } from 'react'
import clsx from 'clsx'
import { Table, type TableColumn } from '../Table'
import { Link, type LinkRenderProps } from '../Link'
import { MarkingTag, highestMarking } from '../MarkingBanner'
import type { MarkingValue } from '../record/types'
import { DataAsAt } from './DataAsAt'

/** One table a run read. */
export type ReadSetRow = {
  /** The table's path: "marts.port_calls". Unique in the set. */
  table: string
  /** Link into the Soup (the table, at that snapshot). */
  href?: string
  /** The compartment it lives in ("Maritime"). */
  compartment: string
  /** The snapshot read ("4812"). */
  snapshot: string
  /** When that snapshot was taken. */
  snapshotAt?: Date | number
  /** Rows read. */
  rows: number
  /** The table's marking. */
  marking: MarkingValue | string
}

export type ReadSetProps = {
  rows: ReadSetRow[]
  /** Heading. Default "What this run read". */
  title?: ReactNode
  /** Accessible name of the table. Default "Tables read". */
  label?: string
  /** The newest snapshot moment, for the "Data as at" line above the table. Default: the latest snapshotAt of the rows. */
  asAt?: Date | number
  /** Link the "Data as at" line to the read set or snapshot. */
  asAtHref?: string
  /** Route the table links without a reload: as Link's `render`. */
  renderLink?: (props: LinkRenderProps) => ReactElement
  /** Shown when the run read nothing. */
  empty?: ReactNode
  /** Container width in px below which rows become cards. Default 760. */
  stackBelow?: number
  className?: string
}

const markingText = (m: MarkingValue | string) => (typeof m === 'string' ? m : m.marking)
const markingTag = (m: MarkingValue | string) =>
  typeof m === 'string' ? <MarkingTag marking={m} /> : <MarkingTag marking={m.marking} caveats={m.caveats} />

/** The label a read set produces: the highest marking of its rows, with that row's caveats. */
export function readSetMarking(rows: ReadSetRow[]): MarkingValue | string | undefined {
  const top = highestMarking(...rows.map((r) => markingText(r.marking)))
  if (top === undefined) return undefined
  // Keep the caveats of every row at that level.
  const caveats = [...new Set(rows.filter((r) => markingText(r.marking) === top).flatMap((r) => (typeof r.marking === 'string' ? [] : r.marking.caveats ?? [])))]
  return caveats.length ? { marking: top, caveats } : top
}

export function ReadSet({ rows, title = 'What this run read', label = 'Tables read', asAt, asAtHref, renderLink, empty, stackBelow = 760, className }: ReadSetProps) {
  const produced = readSetMarking(rows)
  const latest = asAt ?? rows.reduce<number | undefined>((m, r) => (r.snapshotAt === undefined ? m : Math.max(m ?? -Infinity, +new Date(r.snapshotAt))), undefined)
  const totalRows = rows.reduce((n, r) => n + r.rows, 0)

  const columns: TableColumn<ReadSetRow>[] = [
    { key: 'marking', header: 'Marking', cell: (r) => markingTag(r.marking), stacked: 'leading' },
    {
      key: 'table', header: 'Table', mono: true, stacked: 'title', sort: (r) => r.table,
      cell: (r) => (r.href ? <Link href={r.href} render={renderLink}>{r.table}</Link> : r.table),
    },
    { key: 'compartment', header: 'Compartment', fit: 'hug', cell: (r) => r.compartment, sort: (r) => r.compartment },
    { key: 'snapshot', header: 'Snapshot', mono: true, fit: 'hug', cell: (r) => r.snapshot },
    { key: 'rows', header: 'Rows read', numeric: true, cell: (r) => r.rows.toLocaleString('en-GB'), sort: (r) => r.rows },
  ]

  return (
    <section className={clsx('flex min-w-0 flex-col gap-2', className)} aria-label={typeof title === 'string' ? title : undefined}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {produced && (
          <span className="inline-flex items-center gap-1.5 text-2xs text-fg-muted" data-read-set-label>
            {markingTag(produced)}
            <span>label produced</span>
          </span>
        )}
        <h3 className="text-sm font-semibold text-fg">{title}</h3>
      </div>
      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {latest !== undefined && <DataAsAt at={latest} tables={rows.length} href={asAtHref} renderLink={renderLink} />}
          <span className="text-2xs text-fg-muted" data-numeric>{totalRows.toLocaleString('en-GB')} rows read in all</span>
        </div>
      )}
      <Table
        label={label}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.table}
        empty={empty ?? 'This run read no tables.'}
        stackBelow={stackBelow}
      />
    </section>
  )
}
