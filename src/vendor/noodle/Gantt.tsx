import { Truncated } from './Tooltip'
import {
  Fragment, isValidElement, useEffect, useId, useMemo, useRef, useState,
  type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode,
} from 'react'
import { CalendarPlus, ChevronDown, ChevronRight, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { Button } from './Button'
import { PILL, type Intent } from './intent'

/* ---- Types --------------------------------------------------------------- */

/** One item on the chart: an epic, a release, a migration step. */
export type GanttRow = {
  /** Unique across the chart, children included. */
  id: string
  /** Shown in the label column; the start of the bar's accessible name. */
  label: ReactNode
  /** A second line under the label: a status Tag, a team, a key. */
  sublabel?: ReactNode
  /** First day, ISO `YYYY-MM-DD`. `null` (or no `end`) means not scheduled. */
  start: string | null
  /** Last day, inclusive, ISO `YYYY-MM-DD`. */
  end: string | null
  /** Done so far, 0–1. Drawn as a filled strip and said as "60% done". */
  progress?: number
  /** What the bar means (on track, at risk, blocked). Pair with words in the label or sublabel. */
  intent?: Intent
  /** Makes the bar a link. */
  href?: string
  /** Shown before the label. Decorative. */
  icon?: LucideIcon
  /** The icon's colour, for telling kinds apart: a CSS colour such as var(--chart-7). */
  iconColor?: string
  /** At the right of the label column: an owner's Avatar. Not shown on a phone, where the name needs the room. */
  aside?: ReactNode
  /** Sub-items, one level deep. The parent row gets a show/hide toggle. */
  children?: GanttRow[]
  /** With `onChange`: false keeps this row's dates fixed (no drag, no arrow keys, no Schedule). Default true. */
  editable?: boolean
}

/** `to` can't start until `from` ends. Drawn as a connector; said as "Blocked by …" on `to`. */
export type GanttDependency = { from: string; to: string }

/** Days visible on the chart, ISO `YYYY-MM-DD`, inclusive. */
export type GanttRange = { start: string; end: string }

/** New dates for a row, ISO `YYYY-MM-DD`, inclusive. */
export type GanttDates = { start: string; end: string }

/** Zoom: how much calendar a screen holds. */
export type GanttScale = 'week' | 'month' | 'quarter'

/* ---- Dates (whole UTC days, so no time-zone drift) ----------------------- */

const DAY = 86_400_000
const ISO = /^\d{4}-\d{2}-\d{2}$/
const dayOf = (iso: string | null | undefined) => {
  if (!iso || !ISO.test(iso)) return NaN
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / DAY
}
const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10)
const dateOf = (n: number) => new Date(n * DAY)
const todayIso = () => {
  const d = new Date()
  return isoOf(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY)
}

const FMT_DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const FMT_MONTH = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const FMT_MON = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })
// Words, not axis ticks: dates in full, "8 November 2026".
const FMT_DAY_LONG = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })
const FMT_FULL_LONG = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** "1 December – 19 December 2026"; the year once when both ends share it. */
function formatGanttRange(start: number, end: number) {
  if (start === end) return FMT_FULL_LONG.format(dateOf(start))
  const sameYear = dateOf(start).getUTCFullYear() === dateOf(end).getUTCFullYear()
  return `${(sameYear ? FMT_DAY_LONG : FMT_FULL_LONG).format(dateOf(start))} – ${FMT_FULL_LONG.format(dateOf(end))}`
}

/** The label column, in px: the least it can shrink to, where it starts, and the most a screen reader is told. */
const LABEL_MIN = 136
const LABEL_DEFAULT = 320
const LABEL_MAX = 720

/** Pixels per day at each scale. */
const DAY_PX: Record<GanttScale, number> = { week: 28, month: 10, quarter: 4 }

/** Progress strip per intent: the solid fill, a graphic (3:1), never the only signal. */
const FILL: Record<Intent, string> = {
  none: 'bg-fg-muted',
  primary: 'bg-primary',
  info: 'bg-info',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
}
const EDGE: Record<Intent, string> = {
  none: 'border-line-strong',
  primary: 'border-primary',
  info: 'border-info',
  success: 'border-success',
  warning: 'border-warning',
  danger: 'border-danger',
}

/** Plain text of a label, for announcements. */
function textOf(n: ReactNode): string {
  if (n == null || typeof n === 'boolean') return ''
  if (typeof n === 'string' || typeof n === 'number') return String(n)
  if (Array.isArray(n)) return n.map(textOf).join('')
  if (isValidElement<{ children?: ReactNode }>(n)) return textOf(n.props.children)
  return ''
}

type Seg = { key: string; label: string; from: number; to: number }

/** Calendar bands for the header: months / quarters, and weeks / days / months beneath. */
function bands(scale: GanttScale, r0: number, r1: number): { top: Seg[]; bottom: Seg[]; lines: number[] } {
  const months: Seg[] = []
  const quarters: Seg[] = []
  let d = dateOf(r0)
  while (d.getTime() / DAY <= r1) {
    const y = d.getUTCFullYear(), m = d.getUTCMonth()
    const from = Math.max(r0, Date.UTC(y, m, 1) / DAY)
    const to = Math.min(r1, Date.UTC(y, m + 1, 0) / DAY)
    months.push({ key: `${y}-${m}`, label: (scale === 'quarter' ? FMT_MON : FMT_MONTH).format(dateOf(from)), from, to })
    const q = Math.floor(m / 3)
    const last = quarters[quarters.length - 1]
    if (last && last.key === `${y}-q${q}`) last.to = to
    else quarters.push({ key: `${y}-q${q}`, label: `Q${q + 1} ${y}`, from, to })
    d = new Date(Date.UTC(y, m + 1, 1))
  }
  if (scale === 'quarter') return { top: quarters, bottom: months, lines: months.slice(1).map((s) => s.from) }
  const days: Seg[] = []
  const weeks: Seg[] = []
  for (let n = r0; n <= r1; n++) {
    const date = dateOf(n)
    if (scale === 'week') days.push({ key: String(n), label: String(date.getUTCDate()), from: n, to: n })
    // Weeks start on Monday.
    if (date.getUTCDay() === 1 || n === r0) weeks.push({ key: `w${n}`, label: FMT_DAY.format(date), from: n, to: Math.min(r1, n + ((8 - date.getUTCDay()) % 7 || 7) - 1) })
  }
  const mondays = weeks.filter((w) => dateOf(w.from).getUTCDay() === 1 && w.from !== r0).map((w) => w.from)
  return scale === 'week' ? { top: months, bottom: days, lines: mondays } : { top: months, bottom: weeks, lines: mondays }
}

type Visible = { row: GanttRow; depth: 0 | 1; s: number; e: number; scheduled: boolean }

/* ---- Component ----------------------------------------------------------- */

/**
 * A roadmap: items as bars over calendar days, with a sticky label column
 * and a timeline that scrolls sideways. Rows can have one level of children
 * (collapsible), dependencies are drawn as connectors and said as
 * "Blocked by …", and a Today marker shows where you are. The label column's
 * edge drags (or ←/→ on it) to make long names readable; double-click resets.
 *
 * It is a `grid`: each row has a row header (the label) and a cell holding
 * the bar. Bars have roving focus (↑/↓, Home/End). With `onChange`, bars move
 * by dragging the body or ←/→, and resize by dragging an edge or Shift+←/→;
 * each change is announced. Enter or a click opens (`onOpen`, or `href`).
 */
export function Gantt({
  rows, label, dependencies = [], scale = 'month', today, range,
  onChange, onOpen, defaultCollapsed = [], emptyLabel, className,
}: {
  rows: GanttRow[]
  /** Accessible name ("Platform roadmap"). */
  label: string
  /** Connectors from the end of `from` to the start of `to`. */
  dependencies?: GanttDependency[]
  /** Zoom. `week` shows days, `month` shows weeks, `quarter` shows months. */
  scale?: GanttScale
  /** ISO day of the Today marker. Also where "Schedule" starts an unscheduled row. */
  today?: string
  /** Days to show. Default: the rows' first to last day (and today), padded. */
  range?: GanttRange
  /** Called with a row's new dates after a drag, a key press or "Schedule". The chart shows `rows` as given: update them. */
  onChange?: (id: string, dates: GanttDates) => void
  /** Enter or click on a bar. A row with `href` is also a link. */
  onOpen?: (row: GanttRow) => void
  /** Parent rows that start collapsed. */
  defaultCollapsed?: string[]
  /** Shown when there are no rows. */
  emptyLabel?: ReactNode
  /** Size and layout. */
  className?: string
}) {
  const uid = useId()
  const dw = DAY_PX[scale]
  const [collapsed, setCollapsed] = useState(() => new Set(defaultCollapsed))
  const [focusId, setFocusId] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ id: string; s: number; e: number } | null>(null)
  const [said, setSaid] = useState('')
  // The label column's width once someone has dragged it; null is the default.
  const [labelWidth, setLabelWidth] = useState<number | null>(null)
  const labelHead = useRef<HTMLDivElement>(null)
  const colDrag = useRef<{ x0: number; w0: number } | null>(null)
  const targets = useRef(new Map<string, HTMLElement>())
  const scroller = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: string; mode: 'move' | 'start' | 'end'; x0: number; s0: number; e0: number; moved: boolean } | null>(null)
  const swallowClick = useRef(false)

  // Every row by id, children included, collapsed or not.
  const byId = useMemo(() => {
    const m = new Map<string, GanttRow>()
    for (const r of rows) { m.set(r.id, r); for (const c of r.children ?? []) m.set(c.id, c) }
    return m
  }, [rows])

  const t0 = dayOf(today)
  const span = (r: GanttRow) => {
    let s = dayOf(r.start), e = dayOf(r.end)
    if (e < s) [s, e] = [e, s]
    return { s, e, scheduled: !Number.isNaN(s) && !Number.isNaN(e) }
  }

  // The visible range.
  const [r0, r1] = useMemo(() => {
    const given = [dayOf(range?.start), dayOf(range?.end)]
    if (!Number.isNaN(given[0]) && !Number.isNaN(given[1]) && given[1] >= given[0]) return given
    const days = [...byId.values()].flatMap((r) => { const { s, e, scheduled } = span(r); return scheduled ? [s, e] : [] })
    if (!Number.isNaN(t0)) days.push(t0)
    if (!days.length) days.push(dayOf(todayIso()))
    let a = Math.min(...days) - 7, b = Math.max(...days) + 14
    if (scale === 'week') a -= (dateOf(a).getUTCDay() + 6) % 7 // back to Monday
    else {
      const sa = dateOf(a), sb = dateOf(b)
      a = Date.UTC(sa.getUTCFullYear(), sa.getUTCMonth(), 1) / DAY
      b = Date.UTC(sb.getUTCFullYear(), sb.getUTCMonth() + 1, 0) / DAY
    }
    return [a, b]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byId, range?.start, range?.end, t0, scale])

  const width = (r1 - r0 + 1) * dw
  const axis = useMemo(() => bands(scale, r0, r1), [scale, r0, r1])
  const showToday = !Number.isNaN(t0) && t0 >= r0 && t0 <= r1

  const visible: Visible[] = []
  for (const row of rows) {
    const add = (r: GanttRow, depth: 0 | 1) => {
      let { s, e, scheduled } = span(r)
      if (preview?.id === r.id) ({ s, e } = preview)
      visible.push({ row: r, depth, s, e, scheduled })
    }
    add(row, 0)
    if (row.children?.length && !collapsed.has(row.id)) for (const c of row.children) add(c, 1)
  }
  const indexOf = new Map(visible.map((v, i) => [v.row.id, i]))
  const blockers = new Map<string, GanttRow[]>()
  for (const d of dependencies) {
    const from = byId.get(d.from)
    if (from && byId.has(d.to)) blockers.set(d.to, [...(blockers.get(d.to) ?? []), from])
  }

  // Scroll today into view once.
  useEffect(() => {
    const el = scroller.current
    if (el && showToday) el.scrollLeft = Math.max(0, (t0 - r0) * dw - 96)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!rows.length) {
    return <div className={clsx('rounded-md border border-line bg-surface-1 px-3 py-4 text-xs text-fg-muted', className)}>{emptyLabel ?? 'Nothing scheduled yet.'}</div>
  }

  const ids = visible.map((v) => v.row.id)
  const tabStop = focusId != null && ids.includes(focusId) ? focusId : ids[0]
  const focusAt = (i: number) => {
    const id = ids[Math.max(0, Math.min(ids.length - 1, i))]
    setFocusId(id)
    targets.current.get(id)?.focus()
  }
  const setTarget = (id: string) => (el: HTMLElement | null) => { if (el) targets.current.set(id, el); else targets.current.delete(id) }

  /** Can this row's dates change here? */
  const can = (row: GanttRow) => !!onChange && row.editable !== false
  const commit = (row: GanttRow, s: number, e: number, verb: string) => {
    onChange?.(row.id, { start: isoOf(s), end: isoOf(e) })
    setSaid(`${verb} ${textOf(row.label) || row.id}: ${formatGanttRange(s, e)}`)
  }

  /** ↑/↓/Home/End between rows; ←/→ (Shift: end only) change dates. */
  const onKeyDown = (ev: KeyboardEvent<HTMLElement>, v: Visible, i: number) => {
    switch (ev.key) {
      case 'ArrowDown': focusAt(i + 1); break
      case 'ArrowUp': focusAt(i - 1); break
      case 'Home': focusAt(0); break
      case 'End': focusAt(ids.length - 1); break
      case 'ArrowLeft':
      case 'ArrowRight': {
        if (!can(v.row) || !v.scheduled) return
        const d = ev.key === 'ArrowRight' ? 1 : -1
        if (ev.shiftKey) commit(v.row, v.s, Math.max(v.s, v.e + d), 'Resized')
        else commit(v.row, v.s + d, v.e + d, 'Moved')
        break
      }
      default: return
    }
    ev.preventDefault()
  }

  const onPointerDown = (ev: PointerEvent<HTMLElement>, v: Visible) => {
    if (!can(v.row) || ev.button !== 0) return
    const handle = (ev.target as HTMLElement).closest<HTMLElement>('[data-handle]')?.dataset.handle
    drag.current = { id: v.row.id, mode: handle === 'start' || handle === 'end' ? handle : 'move', x0: ev.clientX, s0: v.s, e0: v.e, moved: false }
    ev.currentTarget.setPointerCapture?.(ev.pointerId)
  }
  const onPointerMove = (ev: PointerEvent<HTMLElement>) => {
    const g = drag.current
    if (!g) return
    if (Math.abs(ev.clientX - g.x0) > 3) g.moved = true
    if (!g.moved) return
    const d = Math.round((ev.clientX - g.x0) / dw)
    const next = g.mode === 'move' ? { s: g.s0 + d, e: g.e0 + d }
      : g.mode === 'start' ? { s: Math.min(g.s0 + d, g.e0), e: g.e0 }
      : { s: g.s0, e: Math.max(g.e0 + d, g.s0) }
    setPreview({ id: g.id, ...next })
  }
  const onPointerUp = (ev: PointerEvent<HTMLElement>, v: Visible) => {
    const g = drag.current
    drag.current = null
    if (ev.currentTarget.hasPointerCapture?.(ev.pointerId)) ev.currentTarget.releasePointerCapture(ev.pointerId)
    if (!g?.moved) return
    swallowClick.current = true
    const p = preview
    setPreview(null)
    if (p && (p.s !== g.s0 || p.e !== g.e0)) commit(v.row, p.s, p.e, g.mode === 'move' ? 'Moved' : 'Resized')
  }

  // Never so wide that the timeline is gone: 80% of the chart at most.
  const sizeLabel = (w: number) => {
    const room = scroller.current?.clientWidth ?? 0
    setLabelWidth(Math.round(Math.max(LABEL_MIN, Math.min(room ? Math.max(LABEL_MIN, room * 0.8) : LABEL_MAX, w))))
  }
  const labelNow = () => labelWidth ?? labelHead.current?.offsetWidth ?? 0
  const colHandle = {
    onPointerDown: (ev: PointerEvent<HTMLElement>) => {
      if (ev.button !== 0) return
      ev.preventDefault()
      colDrag.current = { x0: ev.clientX, w0: labelNow() }
      ev.currentTarget.setPointerCapture?.(ev.pointerId)
    },
    onPointerMove: (ev: PointerEvent<HTMLElement>) => { if (colDrag.current) sizeLabel(colDrag.current.w0 + ev.clientX - colDrag.current.x0) },
    onPointerUp: () => { colDrag.current = null },
    onPointerCancel: () => { colDrag.current = null },
    onDoubleClick: () => setLabelWidth(null),
  }

  const todayX = (t0 - r0) * dw + dw / 2
  const headStyle = { '--gantt-head': showToday ? '3.75rem' : '2.5rem', ...(labelWidth !== null && { '--gantt-label': `${labelWidth}px` }) } as CSSProperties

  return (
    <div className={clsx('relative min-w-0 max-w-full overflow-hidden rounded-md border border-line bg-surface-1', className)}>
      <div
        ref={scroller}
        role="grid"
        aria-label={label}
        aria-rowcount={visible.length + 1}
        className="overflow-x-auto overscroll-x-contain [--gantt-label:8.5rem] [--gantt-row:calc(var(--size-row)+0.875rem)] sm:[--gantt-label:20rem] lg:[--gantt-label:28rem]"
        style={headStyle}
      >
        <div className="relative" style={{ width: `calc(var(--gantt-label) + ${width}px)` }}>
          {/* Gridlines, Today line and dependency connectors. Decorative: the same facts are in each bar's name and description. */}
          <div aria-hidden className="pointer-events-none absolute top-(--gantt-head) left-(--gantt-label)" style={{ width, height: `calc(${visible.length} * var(--gantt-row))` }}>
            {axis.lines.map((n) => <span key={n} className="absolute inset-y-0 w-px bg-line" style={{ left: (n - r0) * dw }} />)}
            {showToday && <span className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-today" style={{ left: todayX }} />}
            <svg className="absolute inset-0 size-full overflow-visible" viewBox={`0 0 ${width} ${Math.max(1, visible.length)}`} preserveAspectRatio="none">
              {dependencies.map((d) => {
                const a = indexOf.get(d.from), b = indexOf.get(d.to)
                if (a == null || b == null) return null
                const from = visible[a], to = visible[b]
                if (!from.scheduled || !to.scheduled) return null
                const x1 = (Math.min(from.e, r1) - r0 + 1) * dw, x2 = (Math.max(to.s, r0) - r0) * dw
                const y1 = a + 0.5, y2 = b + 0.5
                const path = x2 >= x1 + 12
                  ? `M ${x1} ${y1} H ${x1 + 6} V ${y2} H ${x2}`
                  : `M ${x1} ${y1} H ${x1 + 6} V ${(y1 + y2) / 2} H ${x2 - 6} V ${y2} H ${x2}`
                return <path key={`${d.from}-${d.to}`} d={path} fill="none" vectorEffect="non-scaling-stroke" strokeWidth={1.5} className="stroke-fg-subtle" />
              })}
            </svg>
          </div>

          {/* Header */}
          <div role="row" aria-rowindex={1} className="flex h-(--gantt-head) border-b border-line">
            <div ref={labelHead} role="columnheader" className="sticky left-0 z-(--layer-sticky) flex w-(--gantt-label) shrink-0 items-end border-r border-line bg-surface-1 px-2 pb-1 text-2xs font-medium text-fg-muted">
              Item
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Width of the Item column"
                aria-valuemin={LABEL_MIN}
                aria-valuemax={LABEL_MAX}
                aria-valuenow={labelWidth ?? LABEL_DEFAULT}
                tabIndex={0}
                {...colHandle}
                onKeyDown={(ev) => {
                  if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return
                  ev.preventDefault()
                  sizeLabel((labelNow() || LABEL_DEFAULT) + (ev.key === 'ArrowRight' ? 16 : -16))
                }}
                className="absolute inset-y-0 -right-1 w-2 cursor-col-resize touch-none after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 hover:after:bg-primary focus-visible:outline-offset-1 focus-visible:after:bg-primary active:after:bg-primary"
              />
            </div>
            <div role="columnheader" className="relative shrink-0" style={{ width }}>
              <span className="sr-only">Schedule, {formatGanttRange(r0, r1)}</span>
              <div aria-hidden className="absolute inset-0 flex flex-col text-2xs text-fg-muted">
                {showToday && (
                  <div className="relative h-5 shrink-0">
                    <span className="absolute top-0.5 -translate-x-1/2 rounded-sm bg-today px-1 font-medium whitespace-nowrap text-today-fg" style={{ left: todayX }}>
                      Today
                    </span>
                  </div>
                )}
                {[axis.top, axis.bottom].map((band, bi) => (
                  <div key={bi} className={clsx('relative h-5 shrink-0', bi === 1 && 'border-t border-line')}>
                    {band.map((seg) => (
                      <span
                        key={seg.key}
                        data-numeric
                        className={clsx('absolute inset-y-0 flex items-center overflow-clip border-l border-line whitespace-nowrap', bi === 0 && 'font-medium text-fg')}
                        style={{ left: (seg.from - r0) * dw, width: (seg.to - seg.from + 1) * dw }}
                      >
                        {/* Sticks to the label column so a band that started off-screen still says which month it is. */}
                        <span className="sticky left-(--gantt-label) px-1">{seg.label}</span>
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Rows */}
          {visible.map((v, i) => {
            const { row } = v
            const labelId = `${uid}-${row.id}-label`
            const datesId = `${uid}-${row.id}-dates`
            const blockId = `${uid}-${row.id}-blocked`
            const blocked = blockers.get(row.id)
            const intent = row.intent ?? 'none'
            const pct = row.progress != null ? Math.round(Math.max(0, Math.min(1, row.progress)) * 100) : null
            const Icon = row.icon
            const isParent = !!row.children?.length && v.depth === 0
            const open = isParent && !collapsed.has(row.id)
            const tab = tabStop === row.id ? 0 : -1
            const toggle = () => setCollapsed((c) => { const n = new Set(c); if (n.has(row.id)) n.delete(row.id); else n.add(row.id); return n })

            const left = (Math.max(v.s, r0) - r0) * dw
            const barW = Math.max(dw, (Math.min(v.e, r1) - Math.max(v.s, r0) + 1) * dw)
            const barProps = {
              ref: setTarget(row.id),
              tabIndex: tab,
              'aria-labelledby': `${labelId} ${datesId}`,
              'aria-describedby': blocked ? blockId : undefined,
              onFocus: () => setFocusId(row.id),
              onKeyDown: (ev: KeyboardEvent<HTMLElement>) => onKeyDown(ev, v, i),
              onPointerDown: (ev: PointerEvent<HTMLElement>) => onPointerDown(ev, v),
              onPointerMove,
              onPointerUp: (ev: PointerEvent<HTMLElement>) => onPointerUp(ev, v),
              onPointerCancel: () => { drag.current = null; setPreview(null) },
              onClick: (ev: { preventDefault: () => void }) => {
                if (swallowClick.current) { swallowClick.current = false; ev.preventDefault(); return }
                onOpen?.(row)
              },
              draggable: false,
              className: clsx(
                'absolute inset-y-1.5 flex min-w-0 items-center overflow-clip rounded-sm border text-left text-2xs font-medium select-none',
                'transition-[left,width] duration-(--duration-fast) motion-reduce:transition-none focus-visible:outline-offset-1',
                PILL[intent], EDGE[intent],
                can(row) ? 'cursor-grab touch-none active:cursor-grabbing' : onOpen || row.href ? 'cursor-pointer' : 'cursor-default',
                preview?.id === row.id && 'transition-none',
              ),
              style: { left, width: barW },
            }
            const barInner = (
              <>
                {/* Sticks to the label column, so a bar that started off-screen still shows its text. */}
                <span className="sticky left-(--gantt-label) flex min-w-0 items-center gap-1 px-1.5">
                  <Truncated><span className="min-w-0 truncate">{row.label}</span></Truncated>
                  {pct != null && <span data-numeric className="shrink-0">{pct}%</span>}
                </span>
                {pct != null && <span aria-hidden className={clsx('absolute bottom-0 left-0 h-1', FILL[intent])} style={{ width: `${pct}%` }} />}
                {can(row) && <span aria-hidden data-handle="start" className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize" />}
                {can(row) && <span aria-hidden data-handle="end" className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize" />}
              </>
            )

            return (
              <div key={row.id} role="row" aria-rowindex={i + 2} className="flex h-(--gantt-row) border-b border-line last:border-b-0">
                <div
                  role="rowheader"
                  className={clsx('sticky left-0 z-(--layer-sticky) flex w-(--gantt-label) min-w-0 shrink-0 items-center gap-1.5 border-r border-line bg-surface-1 pr-2', v.depth ? 'pl-9' : 'pl-1.5')}
                >
                  {isParent ? (
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-label={`Sub-items of ${textOf(row.label) || row.id}`}
                      onClick={toggle}
                      className="flex size-control-sm shrink-0 items-center justify-center rounded-sm text-fg-muted hover:bg-surface-hover hover:text-fg"
                    >
                      {open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
                    </button>
                  ) : <span aria-hidden className="size-control-sm shrink-0" />}
                  {Icon && <Icon size={14} aria-hidden className="shrink-0 text-fg-muted" style={row.iconColor ? { color: row.iconColor } : undefined} />}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <Truncated><span id={labelId} className="truncate text-xs font-medium text-fg">{row.label}</span></Truncated>
                    {row.sublabel && <Truncated><span className="truncate text-2xs text-fg-muted">{row.sublabel}</span></Truncated>}
                  </span>
                  {row.aside && <span className="hidden shrink-0 items-center sm:flex">{row.aside}</span>}
                  <span aria-hidden {...colHandle} className="absolute inset-y-0 -right-1 w-2 cursor-col-resize touch-none after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 hover:after:bg-primary active:after:bg-primary" />
                </div>
                <div
                  role="gridcell"
                  className="relative shrink-0"
                  style={{ width }}
                  {...(!v.scheduled && !can(row) && {
                    ref: setTarget(row.id),
                    tabIndex: tab,
                    'aria-labelledby': `${labelId} ${datesId}`,
                    'aria-describedby': blocked ? blockId : undefined,
                    onFocus: () => setFocusId(row.id),
                    onKeyDown: (ev: KeyboardEvent<HTMLElement>) => onKeyDown(ev, v, i),
                  })}
                >
                  <span id={datesId} className="sr-only">
                    {v.scheduled ? `${formatGanttRange(v.s, v.e)}${pct != null ? `, ${pct}% done` : ''}` : 'Not scheduled'}
                  </span>
                  {blocked && (
                    <span id={blockId} className="sr-only">
                      Blocked by {blocked.map((b, k) => <Fragment key={b.id}>{k > 0 && ', '}{b.label}</Fragment>)}
                    </span>
                  )}
                  {v.scheduled ? (
                    row.href
                      ? <a href={row.href} {...barProps}>{barInner}</a>
                      : <button type="button" {...barProps}>{barInner}</button>
                  ) : (
                    <span className="sticky left-[calc(var(--gantt-label)+0.5rem)] inline-flex h-full items-center gap-2 px-2 text-2xs text-fg-muted">
                      {can(row) ? (
                        <>
                          <span aria-hidden>Not scheduled</span>
                          <Button
                            ref={setTarget(row.id)}
                            tabIndex={tab}
                            size="sm"
                            variant="secondary"
                            icon={CalendarPlus}
                            aria-label={`Schedule ${textOf(row.label) || row.id}`}
                            aria-describedby={`${datesId}${blocked ? ` ${blockId}` : ''}`}
                            onFocus={() => setFocusId(row.id)}
                            onKeyDown={(ev) => onKeyDown(ev, v, i)}
                            onClick={() => {
                              const s = Number.isNaN(t0) ? dayOf(todayIso()) : t0
                              commit(row, s, s + 14, 'Scheduled')
                            }}
                          >
                            Schedule
                          </Button>
                        </>
                      ) : (
                        <span aria-hidden>Not scheduled</span>
                      )}
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <div aria-live="polite" className="sr-only">{said}</div>
    </div>
  )
}
