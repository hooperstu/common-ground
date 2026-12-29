/**
 * Freshness: how recently a table was updated, judged against its freshness
 * SLA (FB-031 item 3, FB-029 item 6). "Updated 4m ago" while fresh; late once
 * past the SLA (warning); stale past twice the SLA (danger); a live dot and
 * the word "Live" for streaming tables. Always an icon and a word, never
 * colour alone; the exact UTC time is on the `<time>` element.
 *
 * It only reads the time it is given. The words tick on (a re-render every
 * 30 seconds); nothing is fetched.
 */
import { Truncated } from '../Tooltip'
import { useEffect, useReducer } from 'react'
import { CircleAlert, CircleCheck, CircleDashed, TriangleAlert, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { TEXT, type Intent } from '../intent'
import { formatUtc, relativeTime, useNow } from '../time'
import { formatDuration } from '../format'

/** How fresh a table is: within its SLA, past it, past twice it, or no update time known. */
export type FreshnessState = 'fresh' | 'late' | 'stale' | 'unknown'

const toDate = (t: Date | number | string | null | undefined): Date | null => {
  if (t === null || t === undefined) return null
  const d = t instanceof Date ? t : new Date(t)
  return Number.isNaN(d.getTime()) ? null : d
}

/**
 * Pure: how fresh data updated at `updatedAt` is at `now`, against an SLA in
 * seconds. Late past the SLA, stale past twice it. With no SLA it is fresh
 * (there is nothing to be late for); with no update time it is unknown.
 */
export function freshnessState(
  updatedAt: Date | number | string | null | undefined,
  slaSeconds: number | null | undefined,
  now: Date | number = Date.now(),
): FreshnessState {
  const at = toDate(updatedAt)
  if (!at) return 'unknown'
  if (!slaSeconds || slaSeconds <= 0) return 'fresh'
  const age = ((typeof now === 'number' ? now : now.getTime()) - at.getTime()) / 1000
  if (age > slaSeconds * 2) return 'stale'
  if (age > slaSeconds) return 'late'
  return 'fresh'
}

/** Re-render every `ms` while `on`: for elapsed-time words only, never for data. */
export function useTick(ms: number, on = true) {
  const [, tick] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    if (!on) return
    const t = setInterval(tick, ms)
    return () => clearInterval(t)
  }, [ms, on])
}

/** "20s ago" under a minute (a live display wants the seconds), else relativeTime. */
export function agoText(at: Date, now: Date) {
  const s = Math.max(0, Math.floor((now.getTime() - at.getTime()) / 1000))
  if (s < 5) return 'just now'
  if (s < 60) return `${s}s ago`
  return relativeTime(at, now)
}

const META: Record<FreshnessState, { icon: LucideIcon; intent: Intent; word: string }> = {
  fresh: { icon: CircleCheck, intent: 'success', word: 'Fresh' },
  late: { icon: TriangleAlert, intent: 'warning', word: 'Late' },
  stale: { icon: CircleAlert, intent: 'danger', word: 'Stale' },
  unknown: { icon: CircleDashed, intent: 'none', word: 'Not known' },
}

export type FreshnessProps = {
  /** When the table last changed. Null or missing reads "Never updated". */
  updatedAt: Date | number | string | null | undefined
  /** The table's freshness SLA in seconds: late past it, stale past twice it. Without one it is never late. */
  sla?: number | null
  /** Where the SLA came from, after it: "set by you", "from its schedule". Not shown with `compact`. */
  source?: string
  /** A streaming table: a live dot and the word "Live" instead of the age. */
  live?: boolean
  /** For a Collection or DataGrid cell: icon and short words only ("Late · 2h ago"), no SLA. */
  compact?: boolean
  /** Fix the clock (tests, sealed views). Default: the ClockContext clock. */
  now?: Date
  className?: string
}

export function Freshness({ updatedAt, sla, source, live, compact, now: nowProp, className }: FreshnessProps) {
  const clock = useNow()
  const now = nowProp ?? clock
  useTick(30_000, !nowProp)
  const at = toDate(updatedAt)
  const exact = at ? formatUtc(at, { time: true }) : undefined
  const time = at && (
    <time dateTime={at.toISOString()} title={exact} data-numeric>
      {agoText(at, now)}
    </time>
  )

  if (live) {
    return (
      <span className={clsx('inline-flex min-w-0 items-center gap-1.5 text-2xs text-fg', className)} data-freshness="live">
        <span aria-hidden className="relative flex size-2 shrink-0">
          <span className="absolute inset-0 animate-ping rounded-full bg-success motion-reduce:animate-none" />
          <span className="relative size-2 rounded-full bg-success" />
        </span>
        <span className="font-medium text-success-text">Live</span>
        {time && !compact && <Truncated><span className="truncate text-fg-muted">· updated {time}</span></Truncated>}
      </span>
    )
  }

  const state = freshnessState(at, sla, now)
  const m = META[state]
  const Icon = m.icon
  const late = state === 'late' || state === 'stale'
  return (
    <span className={clsx('inline-flex min-w-0 items-center gap-1 text-2xs', className)} data-freshness={state}>
      <Icon size={12} aria-hidden className={clsx('shrink-0', state === 'unknown' ? 'text-fg-muted' : TEXT[m.intent])} />
      {!at ? (
        <span className="text-fg-muted">Never updated</span>
      ) : (
        <Truncated><span className="truncate text-fg-muted">
          {late && <span className={clsx('font-medium', TEXT[m.intent])}>{m.word} · </span>}
          {compact ? time : <>Updated {time}</>}
          {!late && <span className="sr-only">, fresh</span>}
          {!compact && sla ? <span> · SLA {formatDuration(sla)}{source && `, ${source}`}</span> : null}
        </span></Truncated>
      )}
    </span>
  )
}
