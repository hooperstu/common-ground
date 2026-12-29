/**
 * Snapshots and time travel for one table (FB-030 item 4).
 *
 * - SnapshotList: the table's snapshots, newest first: id, when, which run
 *   made it, rows added and removed, and whether the schema changed. "View"
 *   picks one to see the table as at that snapshot; ticking two and
 *   "Compare" asks the app to compare them.
 * - SnapshotNotice: the header notice while an older snapshot is on screen,
 *   with the way back to current.
 * - schemaDiffText: a column list as lines, so two snapshots' schemas can be
 *   fed to DiffView.
 */
import { useState, type ReactElement, type ReactNode } from 'react'
import { ArrowLeft, Eye, GitCompareArrows, History, Columns3 } from 'lucide-react'
import clsx from 'clsx'
import { Table, type TableColumn } from '../Table'
import { Button } from '../Button'
import { Checkbox } from '../Toggles'
import { Tag } from '../Tag'
import { Callout } from '../Callout'
import { Link, type LinkRenderProps } from '../Link'
import { formatUtc } from '../time'
import type { SchemaColumn } from '../record/types'

/** One snapshot of a table. */
export type Snapshot = {
  /** The snapshot id ("4812"). */
  id: string
  /** When it was taken. */
  at: Date | number
  /** The run that wrote it ("run-1047"), or who, for a manual load. */
  run?: string
  /** Link to that run. */
  runHref?: string
  /** Rows added by this snapshot. */
  added?: number
  /** Rows removed by this snapshot. */
  removed?: number
  /** Rows in the table at this snapshot. */
  rows?: number
  /** The schema changed in this snapshot (a column added, removed or retyped). */
  schemaChanged?: boolean
  /** What changed in the schema, in words ("column region added"). Shown under the flag. */
  schemaNote?: string
}

export type SnapshotListProps = {
  /** Newest first. The first is the current snapshot. */
  snapshots: Snapshot[]
  /** Accessible name. Default "Snapshots". */
  label?: string
  /** The snapshot being viewed "as at", or null for current. */
  selected?: string | null
  /** Called with the snapshot to view. Shows a View button on each row. */
  onSelect?: (snapshot: Snapshot) => void
  /** Called with two ticked snapshots, older first. Shows the tick column and Compare. */
  onCompare?: (older: Snapshot, newer: Snapshot) => void
  /** Route run links without a reload: as Link's `render`. */
  renderLink?: (props: LinkRenderProps) => ReactElement
  /** Shown when there are no snapshots. */
  empty?: ReactNode
  /** Container width in px below which rows become cards. Default 760. */
  stackBelow?: number
  className?: string
}

const n = (v: number) => v.toLocaleString('en-GB')
const time = (at: Date | number) => {
  const d = new Date(at)
  return <time dateTime={d.toISOString()} data-numeric>{formatUtc(d, { time: true })}</time>
}

export function SnapshotList({ snapshots, label = 'Snapshots', selected = null, onSelect, onCompare, renderLink, empty, stackBelow = 760, className }: SnapshotListProps) {
  const [ticked, setTicked] = useState<string[]>([])
  const current = snapshots[0]?.id
  const toggle = (id: string, on: boolean) => setTicked((t) => (on ? [...t.filter((x) => x !== id), id].slice(-2) : t.filter((x) => x !== id)))
  const pair = ticked.map((id) => snapshots.find((s) => s.id === id)).filter((s): s is Snapshot => !!s)
  const compare = () => {
    if (pair.length !== 2 || !onCompare) return
    const [a, b] = [...pair].sort((x, y) => +new Date(x.at) - +new Date(y.at))
    onCompare(a, b)
  }

  const columns: TableColumn<Snapshot>[] = [
    ...(onCompare
      ? [{
          key: 'tick', header: 'Compare', name: 'Compare', width: '2.5rem', stacked: 'leading' as const,
          cell: (s: Snapshot) => (
            <Checkbox
              aria-label={`Compare snapshot ${s.id}`}
              checked={ticked.includes(s.id)}
              onCheckedChange={(on) => toggle(s.id, !!on)}
            />
          ),
        }]
      : []),
    {
      key: 'id', header: 'Snapshot', stacked: 'title',
      cell: (s) => (
        <span className="inline-flex items-center gap-1.5">
          <span className="font-mono text-fg">{s.id}</span>
          {s.id === current && <Tag intent="primary">Current</Tag>}
          {s.id === selected && s.id !== current && <Tag intent="warning" icon={Eye}>Viewing</Tag>}
        </span>
      ),
    },
    {
      key: 'at', header: 'Taken', fit: 'hug',
      cell: (s) => {
        const d = new Date(s.at)
        // Day, then time on its own line: the column stays narrow without breaking the date.
        return (
          <time dateTime={d.toISOString()} data-numeric className="flex flex-col">
            <span className="whitespace-nowrap">{formatUtc(d)}, </span>
            <span className="whitespace-nowrap text-fg-muted">{formatUtc(d, { time: true }).split(', ').pop()}</span>
          </time>
        )
      },
    },
    {
      key: 'run', header: 'By', fit: 'hug',
      cell: (s) => (s.run ? <span className="whitespace-nowrap">{s.runHref ? <Link href={s.runHref} render={renderLink}>{s.run}</Link> : s.run}</span> : <span className="text-fg-subtle">—</span>),
    },
    {
      key: 'change', header: 'Rows', numeric: true,
      cell: (s) => (
        <span className="inline-flex flex-col items-end" data-numeric>
          <span>
            {s.added !== undefined && <span className="text-success-text">+{n(s.added)}<span className="sr-only"> added</span></span>}
            {s.added !== undefined && s.removed !== undefined && ' '}
            {s.removed !== undefined && <span className="text-danger-text">−{n(s.removed)}<span className="sr-only"> removed</span></span>}
          </span>
          {s.rows !== undefined && <span className="text-2xs text-fg-muted">{n(s.rows)} in all</span>}
        </span>
      ),
    },
    {
      key: 'schema', header: 'Schema', fit: 'hug',
      cell: (s) =>
        s.schemaChanged ? (
          <span className="inline-flex flex-col gap-0.5">
            <Tag intent="warning" icon={Columns3}>Changed</Tag>
            {s.schemaNote && <span className="text-2xs text-fg-muted">{s.schemaNote}</span>}
          </span>
        ) : (
          <span className="text-fg-muted">Same</span>
        ),
    },
    ...(onSelect
      ? [{
          key: 'view', header: 'View', name: 'View', stacked: 'trailing' as const, align: 'right' as const,
          cell: (s: Snapshot) => {
            const viewing = s.id === selected || (selected === null && s.id === current)
            return (
              <Button
                size="sm"
                variant="secondary"
                icon={Eye}
                active={viewing}
                aria-label={viewing ? `Viewing snapshot ${s.id}` : `View as at snapshot ${s.id}`}
                onClick={() => !viewing && onSelect(s)}
              >
                {viewing ? 'Viewing' : 'View'}
              </Button>
            )
          },
        }]
      : []),
  ]

  return (
    <div className={clsx('flex min-w-0 flex-col gap-2', className)}>
      {onCompare && snapshots.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-2xs text-fg-muted">
          <span role="status" aria-live="polite" data-numeric>
            {pair.length === 2 ? `Snapshots ${pair.map((s) => s.id).join(' and ')} ticked` : `Tick two snapshots to compare (${pair.length} of 2)`}
          </span>
          <Button size="sm" variant="secondary" icon={GitCompareArrows} disabled={pair.length !== 2} onClick={compare}>
            Compare
          </Button>
        </div>
      )}
      <Table
        label={label}
        columns={columns}
        rows={snapshots}
        rowKey={(s) => s.id}
        selectedKey={selected ?? undefined}
        empty={empty ?? 'No snapshots yet.'}
        stackBelow={stackBelow}
      />
    </div>
  )
}

export type SnapshotNoticeProps = {
  /** The snapshot on screen. */
  snapshot: Pick<Snapshot, 'id' | 'at'>
  /** Back to current. Shows the "Back to current" button. */
  onBack?: () => void
  /** Or a link back to current. */
  backHref?: string
  /** Route the link without a reload: as Link's `render`. */
  renderLink?: (props: LinkRenderProps) => ReactElement
  className?: string
}

/** "You're viewing snapshot 4812 from 6 December 2026, 09:00 UTC. Back to current": the header notice while an older snapshot is on screen. */
export function SnapshotNotice({ snapshot, onBack, backHref, renderLink, className }: SnapshotNoticeProps) {
  return (
    <Callout
      intent="warning"
      icon={History}
      className={className}
      title={<>You’re viewing snapshot <span className="font-mono">{snapshot.id}</span> from {time(snapshot.at)}.</>}
      action={
        onBack ? (
          <Button size="sm" variant="secondary" icon={ArrowLeft} onClick={onBack}>Back to current</Button>
        ) : backHref ? (
          <Link href={backHref} render={renderLink}>Back to current</Link>
        ) : undefined
      }
    >
      This is the table as it was then. Newer changes are not shown.
    </Callout>
  )
}

/**
 * A column list as lines ("region  varchar  not null  — Port region"), one
 * per column in order, so two snapshots' schemas can go to DiffView:
 * `{ path: 'schema', before: schemaDiffText(a), after: schemaDiffText(b) }`.
 */
export function schemaDiffText(columns: SchemaColumn[]): string {
  return columns
    .map((c) => [c.name, c.type, c.nullable === false ? 'not null' : c.nullable ? 'nullable' : '', c.description ? `— ${c.description}` : ''].filter(Boolean).join('  '))
    .join('\n') + (columns.length ? '\n' : '')
}
