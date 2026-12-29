/**
 * Time ranges (FB-165): one window of time for a whole page, as the
 * TimeRangePicker sets it, a chart brush narrows it and the URL keeps it.
 *
 * A range is two points, each either relative ('now', 'now-1h', 'now/d') or an
 * absolute instant (ISO 8601, stored in UTC). Relative points are resolved
 * against a clock each time data is fetched, so "Last 1 hour" stays the last
 * hour as the page refreshes; absolute points never move.
 *
 * Relative syntax: `now`, then optional offsets `-<n><unit>` or `+<n><unit>`,
 * then an optional rounding `/<unit>` (to the start of that unit, in the
 * range's time zone). Units: s, m, h, d, w. 'now/d' is midnight today;
 * 'now-1d/d' is midnight yesterday.
 */

export type TimeRange = { from: string; to: string }
export type TimeRangePreset = { label: string; from: string; to?: string }
export type RefreshInterval = { value: number; label: string }
/** Everything the page's time controls hold: the range, its time zone and the auto-refresh rate (ms, 0 = off). */
export type TimeWindow = { range: TimeRange; timeZone: string; refresh: number }

export const TIME_RANGE_PRESETS: TimeRangePreset[] = [
  { label: 'Last 5 minutes', from: 'now-5m' },
  { label: 'Last 15 minutes', from: 'now-15m' },
  { label: 'Last 1 hour', from: 'now-1h' },
  { label: 'Last 6 hours', from: 'now-6h' },
  { label: 'Last 24 hours', from: 'now-24h' },
  { label: 'Last 7 days', from: 'now-7d' },
  { label: 'Last 30 days', from: 'now-30d' },
  { label: 'Today so far', from: 'now/d' },
  { label: 'Yesterday', from: 'now-1d/d', to: 'now/d' },
]

export const REFRESH_INTERVALS: RefreshInterval[] = [
  { value: 0, label: 'Off' },
  { value: 10_000, label: '10s' },
  { value: 30_000, label: '30s' },
  { value: 60_000, label: '1m' },
  { value: 300_000, label: '5m' },
  { value: 900_000, label: '15m' },
  { value: 3_600_000, label: '1h' },
]

const UNIT_MS: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 }
const UNIT_WORD: Record<string, string> = { s: 'second', m: 'minute', h: 'hour', d: 'day', w: 'week' }
const RELATIVE = /^now((?:[+-]\d+[smhdw])*)(?:\/([smhdw]))?$/
/** A typed local time: 2026-11-08, 2026-11-08 09:30 or 2026-11-08T09:30:15. */
const LOCAL = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/

export const isRelativeTime = (point: string) => RELATIVE.test(point.trim())
export const isRelativeRange = (range: TimeRange) => isRelativeTime(range.from) || isRelativeTime(range.to)

/** The browser's own time zone (an IANA name such as 'Europe/London'), or 'UTC'. */
export const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

/* Calendar work in a named time zone, with the platform's Intl and no packages
   (FB-313): apps vendoring Noodle allow-list every runtime package. */
type Wall = { y: number; mo: number; d: number; h: number; mi: number; s: number }
const wallFormats = new Map<string, Intl.DateTimeFormat>()
/** The wall-clock time in `timeZone` at instant `t` (month 1-12). */
function wallAt(t: number, timeZone: string): Wall {
  let f = wallFormats.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    wallFormats.set(timeZone, f)
  }
  const n: Record<string, number> = {}
  for (const part of f.formatToParts(new Date(t))) if (part.type !== 'literal') n[part.type] = Number(part.value)
  return { y: n.year, mo: n.month, d: n.day, h: n.hour % 24, mi: n.minute, s: n.second }
}
/** How far `timeZone` is ahead of UTC at instant `t`, in ms. */
const offsetAt = (t: number, timeZone: string) => {
  const w = wallAt(t, timeZone)
  return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - Math.floor(t / 1000) * 1000
}
/** The instant a wall-clock time in `timeZone` names (month 0-11; days and hours may roll over, as in Date.UTC). */
function instantOf(y: number, mo: number, d: number, h: number, mi: number, s: number, timeZone: string): number {
  const guess = Date.UTC(y, mo, d, h, mi, s)
  const first = guess - offsetAt(guess, timeZone)
  return guess - offsetAt(first, timeZone)
}

const ROUND: Record<string, (t: number, timeZone: string) => number> = {
  s: (t) => Math.floor(t / 1000) * 1000,
  m: (t, z) => { const w = wallAt(t, z); return instantOf(w.y, w.mo - 1, w.d, w.h, w.mi, 0, z) },
  h: (t, z) => { const w = wallAt(t, z); return instantOf(w.y, w.mo - 1, w.d, w.h, 0, 0, z) },
  d: (t, z) => { const w = wallAt(t, z); return instantOf(w.y, w.mo - 1, w.d, 0, 0, 0, z) },
  // ISO weeks start on Monday.
  w: (t, z) => { const w = wallAt(t, z); const back = (new Date(Date.UTC(w.y, w.mo - 1, w.d)).getUTCDay() + 6) % 7; return instantOf(w.y, w.mo - 1, w.d - back, 0, 0, 0, z) },
}

/**
 * A point as a Date: relative points against `now`, typed local times
 * ('2026-11-08 09:30') in `timeZone`, ISO instants with Z or an offset as they
 * are. Null when it can't be read.
 */
export function parseTimePoint(point: string, { now = new Date(), timeZone = 'UTC' }: { now?: Date; timeZone?: string } = {}): Date | null {
  const s = point.trim()
  const rel = RELATIVE.exec(s)
  if (rel) {
    let t = now.getTime()
    for (const [, sign, n, unit] of rel[1].matchAll(/([+-])(\d+)([smhdw])/g)) t += (sign === '-' ? -1 : 1) * Number(n) * UNIT_MS[unit]
    if (!rel[2]) return new Date(t)
    // Rounding is calendar work: do it in the range's time zone, so "today" starts at that zone's midnight.
    return new Date(ROUND[rel[2]](t, timeZone))
  }
  const local = LOCAL.exec(s)
  if (local) {
    const [, y, mo, d, h = '0', mi = '0', sec = '0'] = local
    // Reject rollovers such as 2026-02-31.
    const day = new Date(Date.UTC(+y, +mo - 1, +d))
    if (day.getUTCMonth() !== +mo - 1 || day.getUTCDate() !== +d || +h > 23 || +mi > 59 || +sec > 59) return null
    return new Date(instantOf(+y, +mo - 1, +d, +h, +mi, +sec, timeZone))
  }
  if (/^\d{4}-\d{2}-\d{2}T.+(Z|[+-]\d{2}:?\d{2})$/.test(s)) {
    const date = new Date(s)
    return Number.isNaN(date.getTime()) ? null : date
  }
  return null
}

/** The range as two Dates, or null when a point can't be read or `from` isn't before `to`. */
export function resolveTimeRange(range: TimeRange, opts: { now?: Date; timeZone?: string } = {}): { from: Date; to: Date } | null {
  const now = opts.now ?? new Date()
  const from = parseTimePoint(range.from, { ...opts, now })
  const to = parseTimePoint(range.to, { ...opts, now })
  return from && to && from < to ? { from, to } : null
}

/** An absolute range from two instants (ms or Date), stored as ISO strings in UTC: what a chart brush gives. */
export function absoluteTimeRange(from: number | Date, to: number | Date): TimeRange {
  const [a, b] = [new Date(from), new Date(to)].sort((x, y) => x.getTime() - y.getTime())
  return { from: a.toISOString(), to: b.toISOString() }
}

/**
 * The same length of time, one length earlier (-1) or later (+1), as an
 * absolute range. -1 is the previous period, for "compare to previous".
 */
export function shiftTimeRange(range: TimeRange, direction: -1 | 1, opts: { now?: Date; timeZone?: string } = {}): TimeRange | null {
  const r = resolveTimeRange(range, opts)
  if (!r) return null
  const span = (r.to.getTime() - r.from.getTime()) * direction
  return absoluteTimeRange(r.from.getTime() + span, r.to.getTime() + span)
}

/** Twice as long, around the same middle, as an absolute range. */
export function zoomOutTimeRange(range: TimeRange, opts: { now?: Date; timeZone?: string } = {}): TimeRange | null {
  const r = resolveTimeRange(range, opts)
  if (!r) return null
  const half = (r.to.getTime() - r.from.getTime()) / 2
  return absoluteTimeRange(r.from.getTime() - half, r.to.getTime() + half)
}

/** A point as typed in the picker's fields: relative as it is, absolute as 'YYYY-MM-DD HH:mm' (with seconds when it has them) in `timeZone`. */
export function formatTimePoint(point: string, timeZone = 'UTC'): string {
  if (isRelativeTime(point)) return point
  const d = parseTimePoint(point, { timeZone })
  if (!d) return point
  const z = wallAt(d.getTime(), timeZone)
  const p = (n: number) => String(n).padStart(2, '0')
  const sec = z.s ? `:${p(z.s)}` : ''
  return `${z.y}-${p(z.mo)}-${p(z.d)} ${p(z.h)}:${p(z.mi)}${sec}`
}

const zoneName = (timeZone: string) => (timeZone === 'UTC' || timeZone === 'Etc/UTC' ? 'UTC' : timeZone)

/**
 * The range in words: a preset's label ("Last 1 hour"), "Last 3 hours" for
 * any now-n..now, otherwise the two moments in Noodle's date style, in
 * `timeZone`: "8 November 2026, 09:00 to 17:30 UTC", or with both days when
 * they differ.
 */
export function timeRangeLabel(range: TimeRange, { timeZone = 'UTC', presets = TIME_RANGE_PRESETS }: { timeZone?: string; presets?: TimeRangePreset[] } = {}): string {
  const preset = presets.find((p) => p.from === range.from && (p.to ?? 'now') === range.to)
  if (preset) return preset.label
  const last = /^now-(\d+)([smhdw])$/.exec(range.from)
  if (last && range.to === 'now') return `Last ${last[1]} ${UNIT_WORD[last[2]]}${last[1] === '1' ? '' : 's'}`
  const from = parseTimePoint(range.from, { timeZone })
  const to = parseTimePoint(range.to, { timeZone })
  if (!from || !to || isRelativeRange(range)) return `${range.from} to ${range.to}`
  const day = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone })
  // Seconds on both ends or neither, so the two times line up.
  const seconds = from.getUTCSeconds() || to.getUTCSeconds() ? '2-digit' : undefined
  const time = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: seconds, hour12: false, timeZone })
  const end = day(from) === day(to) ? time(to) : `${day(to)}, ${time(to)}`
  return `${day(from)}, ${time(from)} to ${end} ${zoneName(timeZone)}`
}

/* ---- URL state ---------------------------------------------------------- */

const refreshText = (ms: number) => (ms % 3_600_000 === 0 ? `${ms / 3_600_000}h` : ms % 60_000 === 0 ? `${ms / 60_000}m` : `${Math.round(ms / 1000)}s`)
const refreshMs = (s: string | null) => {
  const m = s ? /^(\d+)([smh])$/.exec(s) : null
  return m ? Number(m[1]) * UNIT_MS[m[2]] : null
}

/**
 * The window as URL parameters: from, to, tz and refresh (left out when off).
 * Writes into a copy of `params`, so other parameters stay.
 */
export function timeWindowToParams(win: TimeWindow, params: URLSearchParams = new URLSearchParams()): URLSearchParams {
  const out = new URLSearchParams(params)
  out.set('from', win.range.from)
  out.set('to', win.range.to)
  out.set('tz', win.timeZone)
  if (win.refresh > 0) out.set('refresh', refreshText(win.refresh))
  else out.delete('refresh')
  return out
}

/** The window from URL parameters; any part that is missing or can't be read comes from `fallback`. */
export function timeWindowFromParams(params: URLSearchParams, fallback: TimeWindow): TimeWindow {
  const from = params.get('from')
  const to = params.get('to')
  const tz = params.get('tz')
  const range = from && to && resolveTimeRange({ from, to }, { timeZone: tz ?? fallback.timeZone }) ? { from, to } : fallback.range
  let timeZone = fallback.timeZone
  if (tz) {
    try {
      new Intl.DateTimeFormat('en-GB', { timeZone: tz })
      timeZone = tz
    } catch {
      // An unknown zone: keep the fallback.
    }
  }
  return { range, timeZone, refresh: refreshMs(params.get('refresh')) ?? fallback.refresh }
}
