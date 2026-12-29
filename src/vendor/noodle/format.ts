/**
 * Formatting for values the field kinds show: sizes, durations and schedules.
 * One way to write each, so "1.2 GB" and "2h 15m" read the same on every screen.
 * Plain functions with no DOM: servers and tests use them too.
 */

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'] as const

/**
 * A size in bytes, in decimal units (1 KB = 1000 B, as file managers and
 * storage bills show): "0 B", "812 B", "1.2 MB", "34 GB". One decimal under 10,
 * none from 10 up.
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes)) return '—'
  const sign = bytes < 0 ? '-' : ''
  let v = Math.abs(bytes)
  let i = 0
  while (v >= 1000 && i < BYTE_UNITS.length - 1) {
    v /= 1000
    i++
  }
  if (i === 0) return `${sign}${Math.round(v)} B`
  // Rounding can carry to 1000 ("999.96 KB" → "1000 KB"): step up a unit instead.
  if (Math.round(v) >= 1000 && i < BYTE_UNITS.length - 1) {
    v /= 1000
    i++
  }
  const text = v < 10 ? (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '') : String(Math.round(v))
  return `${sign}${text} ${BYTE_UNITS[i]}`
}

const DURATION_UNITS: [string, number][] = [['d', 86400], ['h', 3600], ['m', 60], ['s', 1]]

/**
 * A duration in seconds, as its two largest units: "45s", "3m 20s", "2h 15m",
 * "3d 4h". Under a second: "0s" (or "120ms" with `ms`).
 */
export function formatDuration(seconds: number, opts: { ms?: boolean } = {}): string {
  if (!Number.isFinite(seconds)) return '—'
  const sign = seconds < 0 ? '-' : ''
  const abs = Math.abs(seconds)
  if (abs < 1) return opts.ms && abs > 0 ? `${sign}${Math.round(abs * 1000)}ms` : '0s'
  let rest = Math.round(abs)
  const counts = DURATION_UNITS.map(([unit, size]) => {
    const n = Math.floor(rest / size)
    rest -= n * size
    return { n, unit }
  })
  const first = counts.findIndex((c) => c.n > 0)
  const next = counts[first + 1]
  const parts = [`${counts[first].n}${counts[first].unit}`]
  if (next && next.n > 0) parts.push(`${next.n}${next.unit}`)
  return sign + parts.join(' ')
}

/**
 * Reads a duration a person typed: "2h 15m", "1d", "90m", "1.5h", "45" (minutes,
 * the way time is logged). Returns seconds, or null when it can't be read.
 */
export function parseDuration(text: string): number | null {
  const t = text.trim().toLowerCase()
  if (!t) return null
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(Number(t) * 60)
  const re = /(\d+(?:\.\d+)?)\s*(d|h|m|s)\b/g
  let total = 0
  let matched = ''
  for (let m = re.exec(t); m; m = re.exec(t)) {
    total += Number(m[1]) * DURATION_UNITS.find(([u]) => u === m![2])![1]
    matched += m[0]
  }
  // Every character must be part of a unit (or a space): "2h banana" is not a duration.
  if (!matched || t.replace(/\s+/g, '') !== matched.replace(/\s+/g, '')) return null
  return Math.round(total)
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}
const pad = (n: number) => String(n).padStart(2, '0')

/** A cron field's numbers ("1-5", "1,3,5", "*\/15"), or null for "every". Throws on nonsense. */
function cronField(field: string, min: number, max: number): number[] | null {
  if (field === '*' || field === '?') return null
  const out = new Set<number>()
  for (const part of field.split(',')) {
    const m = /^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/.exec(part)
    if (!m) throw new Error(`Can't read "${part}"`)
    const from = m[1] === '*' ? min : Number(m[1])
    const to = m[2] !== undefined ? Number(m[2]) : m[1] === '*' || m[3] ? max : from
    const step = m[3] ? Number(m[3]) : 1
    if (from < min || to > max || from > to || step < 1) throw new Error(`"${part}" is out of range ${min}–${max}`)
    for (let v = from; v <= to; v += step) out.add(v)
  }
  return [...out].sort((a, b) => a - b)
}

const list = (words: string[]) => (words.length <= 2 ? words.join(' and ') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`)

/**
 * A five-field cron schedule ("minute hour day month weekday") in words, for
 * people: "0 9 * * 1-5" → "At 09:00, Monday to Friday". Times are as written
 * (the scheduler's zone). Throws an Error saying what's wrong when it isn't a
 * schedule, so it doubles as validation.
 */
export function cronText(cron: string): string {
  const f = cron.trim().split(/\s+/)
  if (f.length !== 5) throw new Error('A schedule has five parts: minute, hour, day, month, weekday.')
  const minute = cronField(f[0], 0, 59)
  const hour = cronField(f[1], 0, 23)
  const dom = cronField(f[2], 1, 31)
  const month = cronField(f[3], 1, 12)
  const dow = cronField(f[4].replace(/\b7\b/g, '0'), 0, 6)

  let when: string
  const step = (field: string) => /^\*\/(\d+)$/.exec(field)?.[1]
  if (!minute && !hour) when = 'Every minute'
  else if (step(f[0]) && !hour) when = `Every ${step(f[0])} minutes`
  else if (minute && !hour) when = minute.length === 1 && minute[0] === 0 ? 'Every hour' : `Every hour at ${list(minute.map((m) => `:${pad(m)}`))}`
  else if (step(f[1]) && minute?.length === 1) when = `Every ${step(f[1])} hours at :${pad(minute[0])}`
  else if (minute && hour && minute.length * hour.length <= 6) when = `At ${list(hour.flatMap((h) => minute.map((m) => `${pad(h)}:${pad(m)}`)))}`
  else when = `At minute ${f[0]} past hour ${f[1]}`

  const parts = [when]
  if (dow) {
    const contiguous = dow.length > 2 && dow.at(-1)! - dow[0] === dow.length - 1
    parts.push(contiguous ? `${DAYS[dow[0]]} to ${DAYS[dow.at(-1)!]}` : `on ${list(dow.map((d) => DAYS[d]))}`)
  }
  if (dom) parts.push(`on the ${list(dom.map(ordinal))}`)
  if (month) parts.push(`in ${list(month.map((m) => MONTHS[m - 1]))}`)
  return parts.join(', ')
}

type WallTime = { y: number; mo: number; d: number; dow: number; h: number; mi: number }
type Clock = { parts: (d: Date) => WallTime; make: (y: number, mo: number, d: number, h: number, mi: number) => Date }

const utcClock: Clock = {
  parts: (d) => ({ y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), dow: d.getUTCDay(), h: d.getUTCHours(), mi: d.getUTCMinutes() }),
  make: (y, mo, d, h, mi) => new Date(Date.UTC(y, mo, d, h, mi)),
}
const localClock: Clock = {
  parts: (d) => ({ y: d.getFullYear(), mo: d.getMonth(), d: d.getDate(), dow: d.getDay(), h: d.getHours(), mi: d.getMinutes() }),
  make: (y, mo, d, h, mi) => new Date(y, mo, d, h, mi),
}

/** Wall-clock time in an IANA zone, and back. Out-of-range parts roll over, as Date.UTC does. */
function zoneClock(timeZone: string): Clock {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', weekday: 'short',
  })
  const DOW: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
  const parts = (d: Date): WallTime => {
    const p: Record<string, string> = {}
    for (const x of fmt.formatToParts(d)) p[x.type] = x.value
    return { y: +p.year, mo: +p.month - 1, d: +p.day, dow: DOW[p.weekday], h: +p.hour % 24, mi: +p.minute }
  }
  // The zone's offset at an instant, in ms (wall time read as UTC, less the instant).
  const offset = (t: number) => {
    const w = parts(new Date(t))
    return Date.UTC(w.y, w.mo, w.d, w.h, w.mi) - Math.floor(t / 60000) * 60000
  }
  const make = (y: number, mo: number, d: number, h: number, mi: number) => {
    const wall = Date.UTC(y, mo, d, h, mi)
    let t = wall - offset(wall)
    t = wall - offset(t) // once more, for a date the first guess put across a clock change
    return new Date(t)
  }
  return { parts, make }
}

/**
 * The next times a five-part cron schedule fires, strictly after `from`: the
 * same syntax cronText reads (*, lists, ranges, steps, 0 or 7 for Sunday).
 * When both day of month and weekday are set, either one matching is enough
 * (standard cron). Times are read in UTC unless `timeZone` is 'local' or an
 * IANA zone ('Europe/London'), as the scheduler reads them. A schedule that
 * never fires (31 February) gives an empty list. Throws, as cronText does,
 * when it isn't a schedule, and a RangeError for a zone the browser doesn't know.
 */
export function nextRuns(cron: string, from: Date | number, count = 5, opts: { timeZone?: string } = {}): Date[] {
  cronText(cron) // validates, with the same messages
  const f = cron.trim().split(/\s+/)
  const all = (min: number, max: number) => Array.from({ length: max - min + 1 }, (_, i) => min + i)
  const minutes = new Set(cronField(f[0], 0, 59) ?? all(0, 59))
  const hours = new Set(cronField(f[1], 0, 23) ?? all(0, 23))
  const doms = new Set(cronField(f[2], 1, 31) ?? all(1, 31))
  const months = new Set(cronField(f[3], 1, 12) ?? all(1, 12))
  const dows = new Set(cronField(f[4].replace(/\b7\b/g, '0'), 0, 6) ?? all(0, 6))
  // As cron does: when day of month or weekday starts with * (or is ?), both must match; otherwise either.
  const either = !/^[*?]/.test(f[2]) && !/^[*?]/.test(f[4])
  const dayMatches = (dom: number, dow: number) => (either ? doms.has(dom) || dows.has(dow) : doms.has(dom) && dows.has(dow))

  const tz = opts.timeZone ?? 'UTC'
  const { parts, make } = tz === 'local' ? localClock : tz === 'UTC' ? utcClock : zoneClock(tz)

  const out: Date[] = []
  const start = typeof from === 'number' ? from : from.getTime()
  let t = new Date(Math.floor(start / 60000) * 60000 + 60000)
  // Skips a month, a day or an hour at a time; looks up to eight years ahead.
  const until = start + 8 * 366 * 86400000
  while (out.length < count && t.getTime() <= until) {
    const p = parts(t)
    let next: Date
    if (!months.has(p.mo + 1)) next = make(p.y, p.mo + 1, 1, 0, 0)
    else if (!dayMatches(p.d, p.dow)) next = make(p.y, p.mo, p.d + 1, 0, 0)
    else if (!hours.has(p.h)) next = make(p.y, p.mo, p.d, p.h + 1, 0)
    else if (!minutes.has(p.mi)) {
      const mi = [...minutes].find((m) => m > p.mi)
      next = mi === undefined ? make(p.y, p.mo, p.d, p.h + 1, 0) : make(p.y, p.mo, p.d, p.h, mi)
    } else {
      out.push(t)
      next = new Date(t.getTime() + 60000)
    }
    // Local clocks repeat an hour in autumn: never step backwards.
    t = next.getTime() > t.getTime() ? next : new Date(t.getTime() + 60000)
  }
  return out
}
