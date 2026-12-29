/**
 * TimeRangePicker (FB-165): the one time window a page of charts and lists
 * shares. Relative presets ("Last 1 hour") or typed from and to points,
 * a time zone, Earlier / Later by the window's own length, and an optional
 * refresh button with an auto-refresh rate. useTimeWindow keeps the window in
 * the URL; useAutoRefresh runs the refresh. The helpers are in timeWindow.ts.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ChevronLeft, ChevronRight, Clock, RefreshCw } from 'lucide-react'
import clsx from 'clsx'
import { Button, IconButton } from './Button'
import { Field, TextInput, type ControlSize } from './Input'
import { Popover, Select } from './Overlays'
import { Truncated } from './Tooltip'
import {
  REFRESH_INTERVALS, TIME_RANGE_PRESETS, formatTimePoint, localTimeZone, parseTimePoint, resolveTimeRange, shiftTimeRange,
  timeRangeLabel, timeWindowFromParams, timeWindowToParams,
  type RefreshInterval, type TimeRange, type TimeRangePreset, type TimeWindow,
} from './timeWindow'

export type TimeRangePickerProps = {
  value: TimeRange
  onValueChange: (range: TimeRange) => void
  /** IANA zone that typed times are read in and the label is shown in. Default 'UTC'. */
  timeZone?: string
  /** Shows a time zone choice in the popup. */
  onTimeZoneChange?: (timeZone: string) => void
  /** Zones offered. Default: UTC and the browser's zone. */
  timeZones?: string[]
  presets?: TimeRangePreset[]
  /** Auto-refresh rate in ms (0 = off). Shown with onRefreshChange. */
  refresh?: number
  onRefreshChange?: (ms: number) => void
  refreshIntervals?: RefreshInterval[]
  /** Fetch again now. Shows a Refresh button. */
  onRefresh?: () => void
  /** A fetch is in flight: the Refresh button shows it is busy. */
  refreshing?: boolean
  /** Earlier / Later buttons that move the window by its own length. Default true. */
  shift?: boolean
  /** Accessible name of the group. Default 'Time range'. */
  label?: string
  /** Fix the clock (tests, demos). Default: the real clock. */
  now?: Date
  size?: ControlSize
  className?: string
}

const zoneLabel = (z: string, local: string) => (z === 'UTC' ? 'UTC' : z === local ? `Browser time (${z})` : z)
const FORMAT_HINT = 'A time like 2026-11-08 09:30, or now-1h.'

export function TimeRangePicker({
  value, onValueChange, timeZone = 'UTC', onTimeZoneChange, timeZones, presets = TIME_RANGE_PRESETS,
  refresh = 0, onRefreshChange, refreshIntervals = REFRESH_INTERVALS, onRefresh, refreshing, shift = true,
  label = 'Time range', now, size = 'md', className,
}: TimeRangePickerProps) {
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [errors, setErrors] = useState<{ from?: string; to?: string }>({})
  const local = useMemo(() => localTimeZone(), [])
  const zones = useMemo(() => [...new Set([...(timeZones ?? ['UTC', local]), timeZone])], [timeZones, local, timeZone])
  const text = timeRangeLabel(value, { timeZone, presets })
  const clock = () => now ?? new Date()

  // The fields start from the current window each time the popup opens.
  useEffect(() => {
    if (!open) return
    setFrom(formatTimePoint(value.from, timeZone))
    setTo(formatTimePoint(value.to, timeZone))
    setErrors({})
  }, [open, value.from, value.to, timeZone])

  const choose = (range: TimeRange) => {
    onValueChange(range)
    setOpen(false)
  }

  const apply = (e: FormEvent) => {
    e.preventDefault()
    const opts = { now: clock(), timeZone }
    // Typed local times are stored as UTC instants; relative points stay relative.
    const store = (s: string) => {
      const t = s.trim()
      if (/^now/.test(t)) return t
      const d = parseTimePoint(t, opts)
      return d ? d.toISOString() : t
    }
    const next: { from?: string; to?: string } = {}
    const a = parseTimePoint(from, opts)
    const b = parseTimePoint(to, opts)
    if (!a) next.from = FORMAT_HINT
    if (!b) next.to = FORMAT_HINT
    if (a && b && a >= b) next.from = 'From must be before To.'
    setErrors(next)
    if (next.from || next.to) return
    choose({ from: store(from), to: store(to) })
  }

  const resolved = resolveTimeRange(value, { now: clock(), timeZone })
  const atNow = !resolved || resolved.to.getTime() >= clock().getTime() - 1000
  const step = (direction: -1 | 1) => {
    const next = shiftTimeRange(value, direction, { now: clock(), timeZone })
    if (next) onValueChange(next)
  }

  return (
    <div role="group" aria-label={label} className={clsx('flex min-w-0 flex-wrap items-center gap-1', className)}>
      {shift && <IconButton size={size} variant="secondary" icon={ChevronLeft} label="Earlier" onClick={() => step(-1)} disabled={!resolved} />}
      <Popover
        open={open}
        onOpenChange={setOpen}
        label={label}
        width="lg"
        align="start"
        className="max-h-(--available-height) overflow-y-auto"
        trigger={
          <Button size={size} variant="secondary" icon={Clock} aria-label={`${label}: ${text}`} className="min-w-0 max-w-full">
            <Truncated><span className="truncate" data-numeric>{text}</span></Truncated>
          </Button>
        }
      >
        <div className="grid gap-4 p-1 sm:grid-cols-[minmax(0,1fr)_auto]">
          <form onSubmit={apply} className="flex min-w-0 flex-col gap-3" aria-label="Custom range" noValidate>
            <div className="text-2xs font-semibold text-fg-muted">Custom range</div>
            <Field label="From" error={errors.from} description={errors.from ? undefined : 'now-1h, now/d, or 2026-11-08 09:30'}>
              <TextInput mono value={from} onChange={(e) => setFrom(e.target.value)} aria-invalid={!!errors.from || undefined} autoComplete="off" spellCheck={false} />
            </Field>
            <Field label="To" error={errors.to}>
              <TextInput mono value={to} onChange={(e) => setTo(e.target.value)} aria-invalid={!!errors.to || undefined} autoComplete="off" spellCheck={false} />
            </Field>
            {onTimeZoneChange && (
              <Field label="Time zone" description="Typed times are read in this zone.">
                <Select
                  label="Time zone"
                  items={zones.map((z) => ({ value: z, label: zoneLabel(z, local) }))}
                  value={timeZone}
                  onValueChange={onTimeZoneChange}
                  className="w-full"
                />
              </Field>
            )}
            <div>
              <Button type="submit" variant="solid" intent="primary" size="sm">Apply</Button>
            </div>
          </form>
          <div className="flex flex-col gap-0.5 sm:border-l sm:border-line sm:pl-3">
            <div className="mb-1 text-2xs font-semibold text-fg-muted">Quick ranges</div>
            {presets.map((p) => {
              const current = p.from === value.from && (p.to ?? 'now') === value.to
              return (
                // Rows of a choice list, as in a menu: the current one is pressed and filled.
                <button
                  key={p.label}
                  type="button"
                  aria-pressed={current}
                  onClick={() => choose({ from: p.from, to: p.to ?? 'now' })}
                  className={clsx(
                    'flex h-control-sm items-center rounded-sm px-2 text-left text-xs whitespace-nowrap outline-none',
                    'hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus',
                    current ? 'bg-primary-soft font-medium text-primary-text' : 'text-fg',
                  )}
                >
                  {p.label}
                </button>
              )
            })}
          </div>
        </div>
      </Popover>
      {shift && <IconButton size={size} variant="secondary" icon={ChevronRight} label="Later" onClick={() => step(1)} disabled={atNow} />}
      {onRefresh && <IconButton size={size} variant="secondary" icon={RefreshCw} label="Refresh" loading={refreshing} onClick={onRefresh} />}
      {onRefreshChange && (
        <Select
          size={size}
          label="Auto refresh"
          items={refreshIntervals.map((r) => ({ value: r.value, label: r.value ? `Every ${r.label}` : 'Auto refresh off' }))}
          value={refresh}
          onValueChange={onRefreshChange}
          className="min-w-0"
        />
      )}
    </div>
  )
}

/* ---- Hooks --------------------------------------------------------------- */

/**
 * Calls `onRefresh` every `interval` ms (0 = never). Waits while the tab is
 * hidden, and refreshes once on return if a refresh came due meanwhile.
 */
export function useAutoRefresh(interval: number, onRefresh: () => void) {
  const fn = useRef(onRefresh)
  fn.current = onRefresh
  useEffect(() => {
    if (!interval) return
    let due = false
    const id = window.setInterval(() => {
      if (document.hidden) due = true
      else fn.current()
    }, interval)
    const visible = () => {
      if (!document.hidden && due) {
        due = false
        fn.current()
      }
    }
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [interval])
}

const readUrl = (fallback: TimeWindow) => timeWindowFromParams(new URLSearchParams(window.location.search), fallback)

/**
 * The page's time window, kept in the URL's query string (?from=now-1h&to=now&tz=UTC),
 * so a link or a reload opens the same window and Back returns to the last one.
 * Only the query changes: a hash route (#/runs) is kept. `url: false` keeps it in state only.
 */
export function useTimeWindow(defaultValue: TimeWindow, { url = true }: { url?: boolean } = {}): [TimeWindow, (next: TimeWindow) => void] {
  const fallback = useRef(defaultValue).current
  const [win, setWin] = useState<TimeWindow>(() => (url ? readUrl(fallback) : fallback))
  useEffect(() => {
    if (!url) return
    const back = () => setWin(readUrl(fallback))
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [url, fallback])
  const set = (next: TimeWindow) => {
    setWin(next)
    if (!url) return
    const { pathname, search, hash } = window.location
    const params = timeWindowToParams(next, new URLSearchParams(search))
    window.history.pushState(window.history.state, '', `${pathname}?${params}${hash}`)
  }
  return [win, set]
}
