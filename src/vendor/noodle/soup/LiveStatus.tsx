/**
 * LiveStatus: the one line that says how current a live list or record is
 * (FB-029 item 6). "Updated 20s ago", a "Live" indicator while subscribed,
 * "Connection lost. What you see may be out of date." when the subscription
 * drops, the count of changes waiting ("3 changes since you loaded this") and
 * a "Check again" button.
 *
 * It takes the LiveInfo / CollectionState fields from useCollection and
 * useRecord as they are (`<LiveStatus {...collection} />`). It never fetches
 * by itself: only "Check again" calls `refresh`. The elapsed time ticks; only
 * changes of state are announced.
 */
import { RefreshCw, WifiOff } from 'lucide-react'
import clsx from 'clsx'
import { Button } from '../Button'
import { formatUtc, useNow } from '../time'
import { agoText, useTick } from './Freshness'

export type LiveStatusProps = {
  /** When the data on screen was fetched or last updated live (LiveInfo.updatedAt). Null before the first answer. */
  updatedAt: Date | null
  /** The live connection dropped (LiveInfo.stale): what's on screen may be out of date. */
  stale?: boolean
  /** Subscribed to live updates: shows "Live". Default true when the source can subscribe; pass false for a plain fetch. */
  live?: boolean
  /** Records added or removed elsewhere since the last fetch (CollectionState.waiting). */
  waiting?: number
  /** A fetch is in flight (CollectionState.loading): "Check again" shows it is busy. */
  loading?: boolean
  /** Fetch again (LiveInfo.refresh). Shows "Check again". */
  refresh?: () => void
  /** Same as `refresh`, when you call it yourself; wins over `refresh`. */
  onRefresh?: () => void
  /** Fix the clock (tests). Default: the ClockContext clock. */
  now?: Date
  className?: string
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`

export function LiveStatus({ updatedAt, stale = false, live = true, waiting = 0, loading, refresh, onRefresh, now: nowProp, className }: LiveStatusProps) {
  const clock = useNow()
  const now = nowProp ?? clock
  useTick(10_000, !nowProp && !!updatedAt)
  const check = onRefresh ?? refresh

  return (
    <div className={clsx('flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-2xs text-fg-muted', className)} data-live-status={stale ? 'stale' : live ? 'live' : 'idle'}>
      {updatedAt ? (
        <span data-numeric>
          Updated{' '}
          <time dateTime={updatedAt.toISOString()} title={formatUtc(updatedAt, { time: true, seconds: true })}>
            {agoText(updatedAt, now)}
          </time>
        </span>
      ) : (
        <span>{loading ? 'Loading…' : 'Not loaded yet'}</span>
      )}
      {/* Announced: the state, not the clock. */}
      <span role="status" aria-live="polite" className="inline-flex min-w-0 items-center gap-2">
        {stale ? (
          <span className="inline-flex items-center gap-1 font-medium text-warning-text">
            <WifiOff size={12} aria-hidden className="shrink-0" />
            Connection lost. What you see may be out of date.
          </span>
        ) : (
          live && updatedAt && (
            <span className="inline-flex items-center gap-1.5 text-success-text">
              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-success" />
              <span className="font-medium">Live</span>
            </span>
          )
        )}
        {!stale && waiting > 0 && <span className="font-medium text-fg">{plural(waiting, 'change')} since you loaded this</span>}
      </span>
      {check && (stale || waiting > 0 || !live) && (
        <Button variant="secondary" size="sm" icon={RefreshCw} loading={loading} onClick={check}>
          Check again
        </Button>
      )}
    </div>
  )
}
