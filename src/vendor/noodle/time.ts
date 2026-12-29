/**
 * Times as people read them in a working tool: relative when recent
 * ("3h ago"), a date when not, the exact moment on hover. One implementation
 * so every record, comment and activity entry says time the same way.
 */

import { createContext, useContext } from 'react'

/**
 * The clock records read time against. Defaults to the real clock; a demo or a
 * test provides a fixed one (<ClockContext.Provider value={() => FIXED}>) so
 * "3h ago" doesn't drift.
 */
export const ClockContext = createContext<() => Date>(() => new Date())
export const useNow = () => useContext(ClockContext)()

/** "just now", "12m ago", "3h ago", "2d ago", then "5 November" (with the year from a year away). `now` defaults to the clock. */
export function relativeTime(at: Date, now: Date = new Date()) {
  const s = Math.max(0, (now.getTime() - at.getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  if (s < 86400 * 14) return `${Math.floor(s / 86400)}d ago`
  return formatDay(at.toISOString().slice(0, 10), now)
}

/**
 * "8 November 2026", in UTC: every reader sees the same day wherever they
 * are. (Before 0.11 this was "8 Nov 2026" in the browser's time zone.)
 */
export function formatDate(at: Date) {
  return formatUtc(at)
}

/** "8 November 2026, 09:30 UTC": the exact moment, for tooltips and <time title>. */
export function formatDateTime(at: Date) {
  return formatUtc(at, { time: true })
}

/** Is this moment a year or more from now, either way? Only then does a day need its year. */
export function needsYear(at: Date, now: Date = new Date()) {
  const [early, late] = at < now ? [at, now] : [now, at]
  const anniversary = new Date(early)
  anniversary.setUTCFullYear(early.getUTCFullYear() + 1)
  return late >= anniversary
}

/**
 * A calendar day 'YYYY-MM-DD' as "8 November", without time-zone drift. The
 * year shows only when the day is a year or more away, past or future:
 * "8 November 2024". For a record that must stand alone (an export, a log)
 * use formatUtc, which always has the year.
 */
export function formatDay(iso: string, now: Date = new Date()) {
  const at = new Date(`${iso}T00:00:00Z`)
  return needsYear(at, now) ? formatUtc(at) : at.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })
}

/** A moment on screen: "8 November, 09:30 UTC". The year shows on the same rule as formatDay. */
export function formatWhen(at: Date, now: Date = new Date()) {
  const day = formatDay(at.toISOString().slice(0, 10), now)
  return `${day}, ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' })} UTC`
}

/**
 * Noodle's one date style: "8 November 2026", in UTC, with the time when
 * `time` is set ("8 November 2026, 09:00 UTC"). formatDate and
 * formatDateTime use it, so every reader sees the same moment wherever they
 * are; formatDay is the short form for a day on screen.
 */
export function formatUtc(at: Date | number, opts: { time?: boolean; seconds?: boolean } = {}) {
  const d = typeof at === 'number' ? new Date(at) : at
  const day = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  if (!opts.time) return day
  const t = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: opts.seconds ? '2-digit' : undefined, hour12: false, timeZone: 'UTC' })
  return `${day}, ${t} UTC`
}
