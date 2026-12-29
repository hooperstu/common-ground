import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import clsx from 'clsx'
import { useNow } from './time'
import { PILL } from './intent'
import { Truncated } from './Tooltip'

/* ---- Types --------------------------------------------------------------- */

/** One person on call for a stretch of time. */
export type RotaShift = {
  /** Unique within its layer (or within the overrides). */
  id: string
  /** Who is on call. The bar's text; colours the bar's edge. */
  person: string
  /** Start, an ISO instant ("2026-12-21T09:00:00Z"). */
  start: string
  /** End, an ISO instant, exclusive: the moment the next person takes over. */
  end: string
}

/** A repeating rotation (the primary weekly rota, a weekend cover rota). Later layers win where they overlap earlier ones. */
export type RotaLayer = {
  id: string
  /** The row header ("Primary, weekly"). */
  label: ReactNode
  /** A second line: the hand-off rule ("Hand-off Mon 09:00"). */
  sublabel?: ReactNode
  shifts: RotaShift[]
}

/** One stretch of the final rota: who gets paged, and which shift says so. `person: null` is a gap. */
export type RotaSegment = {
  start: string
  end: string
  person: string | null
  /** Where it comes from: an override, a layer, or nothing (a gap). */
  source: 'override' | 'layer' | 'gap'
  /** The layer it comes from, when `source` is `'layer'`. */
  layerId?: string
  /** The shift it comes from (not set for a gap). */
  shift?: RotaShift
}

/** Zoom: `week` shows two weeks with 6-hour ticks, `month` a month of days. */
export type RotaScale = 'week' | 'month'

/* ---- Resolving the final rota -------------------------------------------- */

const ms = (iso: string | number) => (typeof iso === 'number' ? iso : Date.parse(iso))
const iso = (t: number) => new Date(t).toISOString().replace('.000Z', 'Z')

/**
 * The final rota between `from` and `to`: overrides win over every layer,
 * a later layer wins over an earlier one, and time no shift covers is a gap
 * (`person: null`). Adjacent stretches of the same shift are merged.
 */
export function resolveRota(layers: RotaLayer[], overrides: RotaShift[], from: string | number, to: string | number): RotaSegment[] {
  const a = ms(from), b = ms(to)
  if (!(b > a)) return []
  const cuts = new Set([a, b])
  const all = [...layers.flatMap((l) => l.shifts), ...overrides]
  for (const s of all) for (const t of [ms(s.start), ms(s.end)]) if (t > a && t < b) cuts.add(t)
  const times = [...cuts].sort((x, y) => x - y)
  const covers = (s: RotaShift, t: number) => ms(s.start) <= t && t < ms(s.end)

  const out: RotaSegment[] = []
  for (let i = 0; i < times.length - 1; i++) {
    const t = times[i]
    let seg: Omit<RotaSegment, 'start' | 'end'> = { person: null, source: 'gap' }
    const o = [...overrides].reverse().find((s) => covers(s, t))
    if (o) seg = { person: o.person, source: 'override', shift: o }
    else {
      for (let l = layers.length - 1; l >= 0; l--) {
        const s = layers[l].shifts.find((x) => covers(x, t))
        if (s) { seg = { person: s.person, source: 'layer', layerId: layers[l].id, shift: s }; break }
      }
    }
    const last = out[out.length - 1]
    if (last && last.source === seg.source && last.shift === seg.shift && last.person === seg.person) last.end = iso(times[i + 1])
    else out.push({ start: iso(t), end: iso(times[i + 1]), ...seg })
  }
  return out
}

/* ---- Words --------------------------------------------------------------- */

const FMT_WHEN = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' })
const FMT_DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const FMT_MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
/** "Mon 21 Dec, 09:00" (UTC; the header says so). */
const when = (t: number) => FMT_WHEN.format(new Date(t)).replace(/,? (\d\d:\d\d)$/, ', $1')
const spanWords = (s: number, e: number) => `${when(s)} to ${when(e)} UTC`

/* ---- Layout -------------------------------------------------------------- */

const HOUR = 3_600_000
const DAY = 24 * HOUR
/** Pixels per hour at each scale. */
const HOUR_PX: Record<RotaScale, number> = { week: 5, month: 1.5 }
/** Days shown by default, and how many before today. */
const DEFAULT_DAYS: Record<RotaScale, [before: number, days: number]> = { week: [1, 14], month: [3, 31] }
/** Person colours: the categorical chart palette, in order of first appearance. */
const SWATCHES = 8

const dayStart = (t: number) => Math.floor(t / DAY) * DAY
const parseDay = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.parse(`${d}T00:00:00Z`) : NaN)

type Bar = { key: string; seg: RotaSegment; s: number; e: number }
type Row = { key: string; header: ReactNode; sublabel?: ReactNode; bars: Bar[]; final?: boolean; empty?: string }

/* ---- Component ----------------------------------------------------------- */

/**
 * An on-call schedule: each layer's shifts over time, the overrides on top,
 * and the final rota they resolve to (who actually gets paged), with a Now
 * line and "on call now / next" above. Times are UTC.
 *
 * It is a `grid` like Gantt: a sticky row header per layer and a timeline
 * that scrolls sideways. Shifts have roving focus (←/→ along a row, ↑/↓
 * between rows at the same time, Home/End); Enter or a click calls
 * `onSelect`, which is where a swap or an override starts.
 */
export function Rota({
  layers, overrides, label, now, range, scale = 'week', onSelect, emptyLabel, className,
}: {
  layers: RotaLayer[]
  /** One-off cover. Given (even empty), an Overrides row is shown; they win over every layer. */
  overrides?: RotaShift[]
  /** Accessible name ("Payments on-call"). */
  label: string
  /** The Now line and "on call now". ISO instant. Default: the clock (ClockContext). */
  now?: string
  /** Days to show, ISO `YYYY-MM-DD`, inclusive. Default: from the day before now, 14 days (week) or 31 (month). */
  range?: { start: string; end: string }
  /** Zoom. */
  scale?: RotaScale
  /** Click or Enter on any shift, override or final-rota stretch (gaps too): start a swap or override here. */
  onSelect?: (segment: RotaSegment) => void
  /** Shown when there are no layers. */
  emptyLabel?: ReactNode
  /** Size and layout. */
  className?: string
}) {
  const uid = useId()
  const clock = useNow()
  const t0 = now ? ms(now) : clock.getTime()
  const hp = HOUR_PX[scale]
  const scroller = useRef<HTMLDivElement>(null)
  const targets = useRef(new Map<string, HTMLButtonElement>())
  const [focusKey, setFocusKey] = useState<string | null>(null)
  const ov = useMemo(() => overrides ?? [], [overrides])

  // The window, whole UTC days.
  const [r0, r1] = useMemo(() => {
    const a = parseDay(range?.start), b = parseDay(range?.end)
    if (!Number.isNaN(a) && !Number.isNaN(b) && b >= a) return [a, b + DAY]
    const [before, days] = DEFAULT_DAYS[scale]
    const start = dayStart(t0) - before * DAY
    return [start, start + days * DAY]
  }, [range?.start, range?.end, scale, t0])

  const final = useMemo(() => resolveRota(layers, ov, r0, r1), [layers, ov, r0, r1])

  // Now and next: looked up past the window, so "next" is right at its edge too.
  const { current, next } = useMemo(() => {
    const ends = [...layers.flatMap((l) => l.shifts), ...ov].map((s) => ms(s.end))
    const horizon = Math.max(t0 + DAY, ...ends)
    const ahead = resolveRota(layers, ov, t0, horizon)
    const cur = ahead[0]
    return { current: cur, next: ahead.find((s) => s.person !== cur?.person) }
  }, [layers, ov, t0])

  // One colour per person.
  const swatch = useMemo(() => {
    const m = new Map<string, number>()
    for (const s of [...layers.flatMap((l) => l.shifts), ...ov]) if (!m.has(s.person)) m.set(s.person, (m.size % SWATCHES) + 1)
    return m
  }, [layers, ov])

  const width = ((r1 - r0) / HOUR) * hp
  const x = (t: number) => ((Math.min(Math.max(t, r0), r1) - r0) / HOUR) * hp
  const showNow = t0 >= r0 && t0 < r1

  const clip = (seg: RotaSegment, key: string): Bar | null => {
    const s = ms(seg.start), e = ms(seg.end)
    return e > r0 && s < r1 && e > s ? { key, seg, s, e } : null
  }
  const shiftBars = (shifts: RotaShift[], prefix: string, source: 'layer' | 'override', layerId?: string) =>
    [...shifts]
      .sort((p, q) => ms(p.start) - ms(q.start))
      .map((s) => clip({ start: s.start, end: s.end, person: s.person, source, layerId, shift: s }, `${prefix}:${s.id}`))
      .filter((b): b is Bar => !!b)

  const rows: Row[] = [
    ...layers.map((l) => ({ key: `l:${l.id}`, header: l.label, sublabel: l.sublabel, bars: shiftBars(l.shifts, `l:${l.id}`, 'layer', l.id), empty: 'No shifts in view' })),
    ...(overrides ? [{ key: 'o', header: 'Overrides', sublabel: 'Win over every layer', bars: shiftBars(ov, 'o', 'override'), empty: 'No overrides' }] : []),
    { key: 'f', header: 'Final rota', sublabel: 'Who gets paged', bars: final.map((seg, i) => clip(seg, `f:${i}`)).filter((b): b is Bar => !!b), final: true },
  ]

  useEffect(() => {
    const el = scroller.current
    if (el && showNow) el.scrollLeft = Math.max(0, x(t0) - 96)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!layers.length) {
    return <div className={clsx('rounded-md border border-line bg-surface-1 px-3 py-4 text-xs text-fg-muted', className)}>{emptyLabel ?? 'No rota yet.'}</div>
  }

  const keys = rows.flatMap((r) => r.bars.map((b) => b.key))
  const tabStop = focusKey && keys.includes(focusKey) ? focusKey : keys[0]
  const focus = (key?: string) => {
    if (!key) return
    setFocusKey(key)
    targets.current.get(key)?.focus()
  }
  /** The bar in `row` at the time `bar` starts (or the nearest one). */
  const sameTime = (row: Row, bar: Bar) => {
    const mid = Math.max(bar.s, r0)
    return row.bars.find((b) => b.s <= mid && mid < b.e)
      ?? [...row.bars].sort((p, q) => Math.abs(p.s - mid) - Math.abs(q.s - mid))[0]
  }
  const onKeyDown = (ev: KeyboardEvent<HTMLButtonElement>, ri: number, bi: number) => {
    const row = rows[ri], bar = row.bars[bi]
    const vertical = (d: number) => {
      for (let r = ri + d; r >= 0 && r < rows.length; r += d) if (rows[r].bars.length) return focus(sameTime(rows[r], bar).key)
    }
    switch (ev.key) {
      case 'ArrowRight': focus(row.bars[bi + 1]?.key); break
      case 'ArrowLeft': focus(row.bars[bi - 1]?.key); break
      case 'ArrowDown': vertical(1); break
      case 'ArrowUp': vertical(-1); break
      case 'Home': focus(row.bars[0].key); break
      case 'End': focus(row.bars[row.bars.length - 1].key); break
      default: return
    }
    ev.preventDefault()
  }

  // Header bands: days over 6-hour ticks (week), months over days (month).
  const days: number[] = []
  for (let d = r0; d < r1; d += DAY) days.push(d)
  const top = scale === 'week'
    ? days.map((d) => ({ key: `d${d}`, label: FMT_DAY.format(new Date(d)), from: d, to: d + DAY }))
    : days.reduce<{ key: string; label: string; from: number; to: number }[]>((acc, d) => {
        const m = FMT_MONTH.format(new Date(d))
        const last = acc[acc.length - 1]
        if (last?.label === m) last.to = d + DAY
        else acc.push({ key: `m${d}`, label: m, from: d, to: d + DAY })
        return acc
      }, [])
  const bottom = scale === 'week'
    ? days.flatMap((d) => [6, 12, 18].map((h) => ({ key: `h${d + h * HOUR}`, label: String(h).padStart(2, '0'), from: d + h * HOUR, to: d + (h + 6) * HOUR })))
    : days.map((d) => ({ key: `n${d}`, label: String(new Date(d).getUTCDate()), from: d, to: d + DAY }))
  const lines = scale === 'week' ? days.slice(1) : days.filter((d) => new Date(d).getUTCDay() === 1 && d !== r0)
  const headStyle = { '--rota-head': showNow ? '3.75rem' : '2.5rem' } as CSSProperties
  const nowX = x(t0)

  const who = (seg?: RotaSegment) => (seg?.person ? <strong className="font-semibold text-fg">{seg.person}</strong> : <strong className="font-semibold text-danger-text">No one</strong>)

  return (
    <div className={clsx('grid min-w-0 max-w-full gap-2', className)}>
      {current && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
          <span>On call now: {who(current)} until {when(ms(current.end))} UTC{current.source === 'override' && ' (override)'}</span>
          {next && <span>Next: {who(next)} from {when(ms(next.start))} UTC</span>}
        </p>
      )}
      <div className="relative overflow-hidden rounded-md border border-line bg-surface-1">
        <div
          ref={scroller}
          role="grid"
          aria-label={label}
          aria-rowcount={rows.length + 1}
          className="overflow-x-auto overscroll-x-contain [--rota-label:8.5rem] [--rota-row:calc(var(--size-row)+0.875rem)] sm:[--rota-label:12rem]"
          style={headStyle}
        >
          <div className="relative" style={{ width: `calc(var(--rota-label) + ${width}px)` }}>
            {/* Gridlines. Decorative: each shift's name says its times. */}
            <div aria-hidden className="pointer-events-none absolute top-(--rota-head) left-(--rota-label)" style={{ width, height: `calc(${rows.length} * var(--rota-row))` }}>
              {lines.map((t) => <span key={t} className="absolute inset-y-0 w-px bg-line" style={{ left: x(t) }} />)}
            </div>

            <div role="row" aria-rowindex={1} className="flex h-(--rota-head) border-b border-line">
              <div role="columnheader" className="sticky left-0 z-(--layer-sticky) flex w-(--rota-label) shrink-0 items-end border-r border-line bg-surface-1 px-2 pb-1 text-2xs font-medium text-fg-muted">
                Times in UTC
              </div>
              <div role="columnheader" className="relative shrink-0" style={{ width }}>
                <span className="sr-only">{spanWords(r0, r1)}</span>
                <div aria-hidden className="absolute inset-0 flex flex-col text-2xs text-fg-muted">
                  {showNow && (
                    <div className="relative h-5 shrink-0">
                      <span className={clsx('absolute top-0.5 -translate-x-1/2 rounded-sm px-1 font-medium whitespace-nowrap', PILL.primary)} style={{ left: nowX }}>Now</span>
                    </div>
                  )}
                  {[top, bottom].map((band, bi) => (
                    <div key={bi} className={clsx('relative h-5 shrink-0', bi === 1 && 'border-t border-line')}>
                      {band.map((seg) => (
                        <span
                          key={seg.key}
                          data-numeric
                          className={clsx('absolute inset-y-0 flex items-center overflow-clip border-l border-line whitespace-nowrap', bi === 0 && 'font-medium text-fg')}
                          style={{ left: x(seg.from), width: x(seg.to) - x(seg.from) }}
                        >
                          <span className="sticky left-(--rota-label) px-1">{seg.label}</span>
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {rows.map((row, ri) => (
              <div key={row.key} role="row" aria-rowindex={ri + 2} className={clsx('flex h-(--rota-row) border-b border-line last:border-b-0', row.final && 'bg-surface-2')}>
                <div
                  role="rowheader"
                  id={`${uid}-${row.key}`}
                  className={clsx('sticky left-0 z-(--layer-sticky) flex w-(--rota-label) min-w-0 shrink-0 flex-col justify-center border-r border-line px-2', row.final ? 'bg-surface-2' : 'bg-surface-1')}
                >
                  <Truncated><span className={clsx('truncate text-xs text-fg', row.final ? 'font-semibold' : 'font-medium')}>{row.header}</span></Truncated>
                  {row.sublabel && <Truncated><span className="truncate text-2xs text-fg-muted">{row.sublabel}</span></Truncated>}
                </div>
                <div role="gridcell" className="relative shrink-0" style={{ width }}>
                  {!row.bars.length && (
                    <span className="sticky left-[calc(var(--rota-label)+0.5rem)] inline-flex h-full items-center px-2 text-2xs text-fg-muted">{row.empty}</span>
                  )}
                  {row.bars.map((b, bi) => {
                    const { seg } = b
                    const gap = seg.person == null
                    const isNow = row.final && b.s <= t0 && t0 < b.e
                    const n = seg.person ? swatch.get(seg.person) : undefined
                    const name = [
                      gap ? 'No one on call' : seg.person,
                      spanWords(b.s, b.e),
                      row.final && seg.source === 'override' && 'override',
                      isNow && 'on call now',
                    ].filter(Boolean).join(', ')
                    return (
                      <button
                        key={b.key}
                        ref={(el) => { if (el) targets.current.set(b.key, el); else targets.current.delete(b.key) }}
                        type="button"
                        tabIndex={tabStop === b.key ? 0 : -1}
                        aria-label={name}
                        onFocus={() => setFocusKey(b.key)}
                        onKeyDown={(ev) => onKeyDown(ev, ri, bi)}
                        onClick={() => onSelect?.(seg)}
                        className={clsx(
                          'absolute inset-y-1.5 flex min-w-0 items-center overflow-clip rounded-sm border text-left text-2xs font-medium select-none focus-visible:outline-offset-1',
                          gap ? clsx(PILL.danger, 'border-dashed border-danger') : 'border-line-strong bg-surface-1 text-fg',
                          !gap && row.final && seg.source === 'override' && 'border-dashed',
                          onSelect ? 'cursor-pointer hover:bg-surface-hover' : 'cursor-default',
                        )}
                        style={{ left: x(b.s), width: Math.max(2, x(b.e) - x(b.s)) }}
                      >
                        {n && <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: `var(--chart-${n})` }} />}
                        <Truncated content={name}><span className="sticky left-(--rota-label) min-w-0 truncate pr-1.5 pl-2.5">{gap ? 'No one' : seg.person}</span></Truncated>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}

            {/* The Now line, after the rows so it draws over the bars. Decorative: the current stretch says "on call now". */}
            {showNow && (
              <div aria-hidden className="pointer-events-none absolute top-(--rota-head) left-(--rota-label)" style={{ width, height: `calc(${rows.length} * var(--rota-row))` }}>
                <span className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-primary" style={{ left: nowX }} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
