import { useEffect, useReducer, type ReactNode } from 'react'
import { CircleX, History, RotateCcw, Square } from 'lucide-react'
import clsx from 'clsx'
import { Table, type TableColumn } from './Table'
import { Button } from './Button'
import { NonIdealState } from './Callout'
import { StatusTag } from './status'
import { formatDuration } from './format'
import { formatDateTime, formatWhen, useNow } from './time'
import type { RunStatus } from './record/types'

/** One run of a job: a pipeline, a source sync, a scheduled report. */
export type RunEntry = {
  id: string
  status: RunStatus
  /** What started it. Known words read "Manual", "Schedule", "API"; anything else shows as given. */
  trigger: 'manual' | 'schedule' | 'api' | (string & {})
  startedAt: Date | number
  /** Missing while queued or running: the duration counts to now. */
  finishedAt?: Date | number
  /** Who started it. */
  by?: string
  /** What it did, short: "12 of 12 cells", "3,201 rows". */
  summary?: string
  /** Why it failed: one line, shown under the summary. */
  error?: string
  /** The inputs it ran with (a date range, a region), shown under the summary. */
  parameters?: Record<string, unknown>
  /** 0–1 while running. */
  progress?: number
}

const ms = (t: Date | number) => (typeof t === 'number' ? t : t.getTime())
const FINISHED: RunStatus[] = ['succeeded', 'failed', 'cancelled']
const TRIGGER: Record<string, string> = { manual: 'Manual', schedule: 'Schedule', api: 'API' }
const triggerText = (t: string) => TRIGGER[t] ?? t.charAt(0).toUpperCase() + t.slice(1)

/** Seconds a run took, or has taken so far; undefined while queued. */
function took(run: RunEntry, now: number) {
  if (run.status === 'queued') return undefined
  const end = run.finishedAt !== undefined ? ms(run.finishedAt) : run.status === 'running' ? now : undefined
  return end === undefined ? undefined : Math.max(0, (end - ms(run.startedAt)) / 1000)
}

function median(xs: number[]) {
  if (!xs.length) return undefined
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

const paramText = (p: Record<string, unknown>) => Object.entries(p).map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`).join(', ')

/**
 * The runs of one job, newest first as given: status in words, when it
 * started, how long it took (live while running), what started it, who, and
 * what it did, with the error under a failed run. A summary above gives the
 * last run, the success rate and the median duration. Rows select (click or
 * Enter); Retry sits on failed and cancelled runs, Cancel on queued and running ones.
 */
export function RunHistory({ runs, label, selected, onSelect, onRetry, onCancel, empty, className }: {
  runs: RunEntry[]
  /** Accessible name: "Runs of Asset value by region". */
  label: string
  /** The open run's id: highlighted. */
  selected?: string | null
  /** Makes rows selectable (click, Enter). */
  onSelect?: (run: RunEntry) => void
  /** Adds Retry to failed and cancelled runs. */
  onRetry?: (run: RunEntry) => void
  /** Adds Cancel to queued and running runs. */
  onCancel?: (run: RunEntry) => void
  /** Shown when there are no runs. */
  empty?: ReactNode
  className?: string
}) {
  const now = useNow().getTime()
  const live = runs.some((r) => r.status === 'running')
  // Durations of running runs count up once a second.
  const [, tick] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    if (!live) return
    const t = setInterval(tick, 1000)
    return () => clearInterval(t)
  }, [live])

  const finished = runs.filter((r) => FINISHED.includes(r.status))
  const ok = finished.filter((r) => r.status === 'succeeded').length
  const mid = median(finished.map((r) => took(r, now)).filter((s): s is number => s !== undefined))
  const last = runs[0]

  const actions = !!(onRetry || onCancel)

  const columns: TableColumn<RunEntry>[] = [
    {
      key: 'status',
      header: 'Status',
      width: '8.5rem',
      stacked: 'trailing',
      cell: (r) => (
        <StatusTag
          status={r.status}
          label={r.status === 'running' && r.progress !== undefined ? `Running ${Math.round(r.progress * 100)}%` : undefined}
        />
      ),
    },
    {
      key: 'started',
      header: 'Started',
      width: '13rem',
      stacked: 'title',
      cell: (r) => {
        const at = new Date(ms(r.startedAt))
        return <time dateTime={at.toISOString()} className="whitespace-nowrap" title={formatDateTime(at)}>{formatWhen(at, new Date(now))}</time>
      },
    },
    {
      key: 'duration',
      header: 'Duration',
      numeric: true,
      width: '5.5rem',
      cell: (r) => {
        const s = took(r, now)
        return s === undefined ? <span className="text-fg-subtle">—</span> : formatDuration(s)
      },
    },
    { key: 'trigger', header: 'Trigger', width: '6rem', cell: (r) => triggerText(r.trigger) },
    { key: 'by', header: 'By', width: '7rem', cell: (r) => r.by ?? <span className="text-fg-subtle">—</span> },
    {
      key: 'summary',
      header: 'Result',
      cell: (r) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          {r.summary && <span className="text-fg">{r.summary}</span>}
          {r.error && (
            <span className="flex items-start gap-1 break-words text-danger-text">
              <CircleX size={13} aria-hidden className="mt-px shrink-0" />
              <span><span className="sr-only">Error: </span>{r.error}</span>
            </span>
          )}
          {r.parameters && Object.keys(r.parameters).length > 0 && (
            <span className="font-mono text-2xs break-all text-fg-muted"><span className="sr-only">Parameters: </span>{paramText(r.parameters)}</span>
          )}
          {!r.summary && !r.error && !r.parameters && <span className="text-fg-subtle">—</span>}
        </div>
      ),
    },
  ]
  if (actions) {
    columns.push({
      key: 'actions',
      header: 'Actions',
      name: 'Actions',
      width: '5.5rem',
      align: 'right',
      stacked: 'trailing',
      cell: (r) => {
        const when = formatDateTime(new Date(ms(r.startedAt)))
        if (onRetry && (r.status === 'failed' || r.status === 'cancelled'))
          return <Button size="sm" variant="secondary" icon={RotateCcw} aria-label={`Retry run ${r.id}, started ${when}`} onClick={(e) => { e.stopPropagation(); onRetry(r) }}>Retry</Button>
        if (onCancel && (r.status === 'queued' || r.status === 'running'))
          return <Button size="sm" variant="secondary" icon={Square} aria-label={`Cancel run ${r.id}, started ${when}`} onClick={(e) => { e.stopPropagation(); onCancel(r) }}>Cancel</Button>
        return null
      },
    })
  }

  return (
    <div className={clsx('flex w-full min-w-0 flex-col gap-2', className)}>
      {runs.length > 0 && (
        <dl data-numeric className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-1 text-xs">
          <div className="flex items-center gap-1.5">
            <dt className="text-2xs text-fg-muted">Last run</dt>
            <dd><StatusTag status={last.status} /></dd>
          </div>
          <div className="flex items-center gap-1.5">
            <dt className="text-2xs text-fg-muted">Success rate</dt>
            <dd className="text-fg">
              {finished.length ? `${Math.round((ok / finished.length) * 100)}% (${ok} of ${finished.length})` : '—'}
            </dd>
          </div>
          <div className="flex items-center gap-1.5">
            <dt className="text-2xs text-fg-muted">Median duration</dt>
            <dd className="text-fg">{mid === undefined ? '—' : formatDuration(mid)}</dd>
          </div>
        </dl>
      )}
      <Table
        label={label}
        columns={columns}
        rows={runs}
        rowKey={(r) => r.id}
        onRowClick={onSelect}
        selectedKey={selected ?? undefined}
        stackBelow={520}
        empty={empty ?? <NonIdealState icon={History} title="No runs yet" description="Runs appear here when the job starts, by hand or on its schedule." />}
      />
    </div>
  )
}
