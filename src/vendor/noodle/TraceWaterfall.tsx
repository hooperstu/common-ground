import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import clsx from 'clsx'
import { PILL, TEXT, type Intent } from './intent'
import { StatusTag, statusMeta, type StatusWord } from './status'
import { SegmentedControl } from './ToggleGroup'
import { Table, type TableColumn } from './Table'
import { Truncated } from './Tooltip'

/* ---- Types --------------------------------------------------------------- */

/** One unit of work in a trace: a request, a query, a call to another service. */
export type TraceSpan = {
  /** Unique in the trace. */
  id: string
  /** The span that started this one. Missing, or not in the trace: drawn as a root. */
  parentId?: string | null
  /** The operation: "GET /orders", "SELECT orders". */
  name: string
  /** The service or component that ran it. */
  service?: string
  /** Start in milliseconds, on the same clock for every span (epoch ms or an offset). */
  start: number
  /** Length in milliseconds. */
  duration: number
  /** A status word ("error", "ok", "timed-out"). Anything not success-like is shown as a StatusTag. */
  status?: StatusWord | (string & {})
}

export type TraceView = 'waterfall' | 'table'

/* ---- Helpers ------------------------------------------------------------- */

/** Milliseconds as trace tools write them: "0.42 ms", "8.5 ms", "240 ms", "1.24 s", "2m 5s". */
export function formatTraceTime(ms: number): string {
  if (!Number.isFinite(ms)) return '—'
  const a = Math.abs(ms)
  const sign = ms < 0 ? '-' : ''
  if (a === 0) return '0 ms'
  if (a < 1) return `${sign}${a.toFixed(2)} ms`
  if (a < 10) return `${sign}${Number(a.toFixed(1))} ms`
  if (a < 1000) return `${sign}${Math.round(a)} ms`
  if (a < 60_000) return `${sign}${Number((a / 1000).toFixed(a < 10_000 ? 2 : 1))} s`
  const m = Math.floor(a / 60_000), s = Math.round((a % 60_000) / 1000)
  return `${sign}${m}m${s ? ` ${s}s` : ''}`
}

type Node = { span: TraceSpan; children: Node[]; depth: number }

function buildTree(spans: TraceSpan[]) {
  const ids = new Set(spans.map((s) => s.id))
  const nodes = new Map<string, Node>(spans.map((s) => [s.id, { span: s, children: [], depth: 0 }]))
  const roots: Node[] = []
  for (const s of spans) {
    const n = nodes.get(s.id)!
    const p = s.parentId != null && s.parentId !== s.id && ids.has(s.parentId) ? nodes.get(s.parentId)! : null
    if (p) p.children.push(n)
    else roots.push(n)
  }
  const byStart = (a: Node, b: Node) => a.span.start - b.span.start
  // Depths from the roots; a cycle (bad data) is cut where it is first met.
  const seen = new Set<string>()
  const order: Node[] = []
  const walk = (n: Node, depth: number) => {
    if (seen.has(n.span.id)) return
    seen.add(n.span.id)
    n.depth = depth
    order.push(n)
    n.children.sort(byStart)
    for (const c of n.children) walk(c, depth + 1)
  }
  roots.sort(byStart).forEach((r) => walk(r, 0))
  return { nodes, roots, order }
}

/**
 * The spans on the critical path: the chain of work the trace's total time
 * waited on. From each root, step back from its end through the child that
 * finished last, then the child that finished last before that one started,
 * and so on, down every level.
 */
export function traceCriticalPath(spans: TraceSpan[]): Set<string> {
  const { roots } = buildTree(spans)
  const out = new Set<string>()
  const end = (n: Node) => n.span.start + n.span.duration
  const walk = (n: Node) => {
    if (out.has(n.span.id)) return
    out.add(n.span.id)
    let cursor = end(n)
    for (const c of [...n.children].sort((a, b) => end(b) - end(a))) {
      if (cursor <= n.span.start) break
      if (c.span.start >= cursor) continue
      walk(c)
      cursor = c.span.start
    }
  }
  roots.forEach(walk)
  return out
}

/** Round axis steps: 1, 2 or 5 × 10ⁿ ms, about four across. */
function ticks(total: number) {
  if (total <= 0) return [0]
  const raw = total / 4
  const p = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw)!
  const out: number[] = []
  for (let t = 0; t < total - step * 0.2; t += step) out.push(t)
  return out
}

const quiet = (status?: string) => !status || statusMeta(status).intent === 'success'

/** Critical-path bars are solid; the rest are a tint with an edge. Both are graphics at 3:1. */
const SOLID: Record<Intent, string> = {
  none: 'bg-fg-muted border-fg-muted',
  primary: 'bg-primary border-primary',
  success: 'bg-success border-success',
  warning: 'bg-warning border-warning',
  danger: 'bg-danger border-danger',
  info: 'bg-info border-info',
}
const EDGE: Record<Intent, string> = {
  none: 'border-line-strong',
  primary: 'border-primary',
  success: 'border-success',
  warning: 'border-warning',
  danger: 'border-danger',
  info: 'border-info',
}

/** The status word as a tag; in a narrow container its icon, with the word as a tooltip (and in the row's name). */
function StatusMark({ status }: { status: string }) {
  const m = statusMeta(status)
  const Icon = m.icon
  return (
    <>
      <span className="ml-auto hidden shrink-0 @lg:inline-flex"><StatusTag status={status} /></span>
      <span title={m.label} className={clsx('ml-auto shrink-0 @lg:hidden', TEXT[m.intent])}><Icon size={14} aria-hidden /></span>
    </>
  )
}

/* ---- Component ----------------------------------------------------------- */

/**
 * One trace as a waterfall: spans nested under the span that called them,
 * each a bar on a shared time axis from the trace's first start to its last
 * end. Parents collapse; the critical path is solid; spans with a failing
 * status show it as a StatusTag and take its intent. Select a span to show
 * its details in an inspector. A Table view lists the same spans.
 *
 * It is a `treegrid`: ↑/↓ move between rows, → opens or goes to the first
 * child, ← closes or goes to the parent, Enter or Space selects.
 */
export function TraceWaterfall({
  spans, label, selected, onSelect, defaultCollapsed = [], criticalPath = true, defaultView = 'waterfall', emptyLabel, className,
}: {
  spans: TraceSpan[]
  /** Accessible name ("Trace 4bf92f35, GET /checkout"). */
  label: string
  /** The selected span's id (controlled). */
  selected?: string | null
  /** Makes rows selectable: click, Enter or Space. Show the span's details beside the waterfall. */
  onSelect?: (span: TraceSpan) => void
  /** Spans whose children start hidden. */
  defaultCollapsed?: string[]
  /** Draw the critical path solid. Default true. */
  criticalPath?: boolean
  /** Which view opens first. People switch with the control above. */
  defaultView?: TraceView
  /** Shown when there are no spans. */
  emptyLabel?: string
  className?: string
}) {
  const [collapsed, setCollapsed] = useState(() => new Set(defaultCollapsed))
  const [view, setView] = useState<TraceView>(defaultView)
  const [focusId, setFocusId] = useState<string | null>(null)
  const rowsRef = useRef(new Map<string, HTMLElement>())

  const tree = useMemo(() => buildTree(spans), [spans])
  const critical = useMemo(() => (criticalPath ? traceCriticalPath(spans) : new Set<string>()), [spans, criticalPath])
  const t0 = spans.length ? Math.min(...spans.map((s) => s.start)) : 0
  const total = spans.length ? Math.max(...spans.map((s) => s.start + s.duration)) - t0 : 0
  const axis = useMemo(() => ticks(total), [total])
  const services = new Set(spans.map((s) => s.service).filter(Boolean)).size
  const failing = spans.filter((s) => !quiet(s.status) && statusMeta(s.status!).intent === 'danger').length

  if (!spans.length) {
    return <div className={clsx('rounded-md border border-line bg-surface-1 px-3 py-4 text-xs text-fg-muted', className)}>{emptyLabel ?? 'No spans in this trace.'}</div>
  }

  // Rows shown: depth-first, skipping what's under a collapsed span.
  const visible: Node[] = []
  const add = (n: Node) => { visible.push(n); if (!collapsed.has(n.span.id)) n.children.forEach(add) }
  tree.roots.forEach(add)
  const ids = visible.map((n) => n.span.id)
  const tabStop = [focusId, selected].find((id) => id != null && ids.includes(id)) ?? ids[0]

  const pct = (ms: number) => (total > 0 ? (ms / total) * 100 : 0)
  const describe = (s: TraceSpan) => [
    s.name,
    s.service,
    s.status && !quiet(s.status) ? statusMeta(s.status).label : null,
    `starts at ${formatTraceTime(s.start - t0)}`,
    `lasts ${formatTraceTime(s.duration)}`,
    critical.has(s.id) ? 'on the critical path' : null,
  ].filter(Boolean).join(', ')

  const focus = (id: string | undefined) => {
    if (!id) return
    setFocusId(id)
    rowsRef.current.get(id)?.focus()
  }
  const setOpen = (id: string, open: boolean) => setCollapsed((c) => {
    const n = new Set(c)
    if (open) n.delete(id); else n.add(id)
    return n
  })

  const onKeyDown = (ev: KeyboardEvent<HTMLElement>, n: Node, i: number) => {
    const id = n.span.id
    const hasKids = n.children.length > 0
    const open = hasKids && !collapsed.has(id)
    switch (ev.key) {
      case 'ArrowDown': focus(ids[Math.min(ids.length - 1, i + 1)]); break
      case 'ArrowUp': focus(ids[Math.max(0, i - 1)]); break
      case 'Home': focus(ids[0]); break
      case 'End': focus(ids[ids.length - 1]); break
      case 'ArrowRight':
        if (hasKids && !open) setOpen(id, true)
        else if (open) focus(n.children[0].span.id)
        break
      case 'ArrowLeft': {
        const parent = n.span.parentId != null ? tree.nodes.get(n.span.parentId) : undefined
        if (open) setOpen(id, false)
        else if (parent && n.depth > 0) focus(parent.span.id)
        break
      }
      case 'Enter':
      case ' ':
        onSelect?.(n.span)
        break
      default: return
    }
    ev.preventDefault()
  }

  const summary = (
    <span className="text-2xs text-fg-muted" data-numeric>
      {spans.length} {spans.length === 1 ? 'span' : 'spans'}
      {services > 0 && <> · {services} {services === 1 ? 'service' : 'services'}</>}
      {' · '}{formatTraceTime(total)}
      {failing > 0 && <> · <span className="text-danger-text">{failing} {failing === 1 ? 'error' : 'errors'}</span></>}
    </span>
  )

  const columns: TableColumn<Node>[] = [
    {
      key: 'name', header: 'Span', stacked: 'title', sort: (n) => n.span.name,
      cell: (n) => <span style={{ paddingLeft: `${n.depth * 0.75}rem` }}>{n.span.name}</span>,
    },
    { key: 'service', header: 'Service', sort: (n) => n.span.service, cell: (n) => n.span.service ?? '—' },
    { key: 'start', header: 'Starts at', numeric: true, sort: (n) => n.span.start, cell: (n) => formatTraceTime(n.span.start - t0) },
    { key: 'duration', header: 'Duration', numeric: true, sort: (n) => n.span.duration, cell: (n) => formatTraceTime(n.span.duration) },
    { key: 'status', header: 'Status', cell: (n) => (n.span.status ? <StatusTag status={n.span.status} /> : '—') },
    ...(criticalPath ? [{ key: 'critical', header: 'Critical path', cell: (n: Node) => (critical.has(n.span.id) ? 'Yes' : 'No') }] : []),
  ]

  return (
    <div className={clsx('@container min-w-0 overflow-hidden rounded-md border border-line bg-surface-1', className)}>
      <div className="flex min-h-(--size-bar) flex-wrap items-center justify-between gap-2 border-b border-line px-2 py-1">
        {summary}
        <div className="flex items-center gap-3">
          {criticalPath && view === 'waterfall' && (
            <span className="flex items-center gap-1.5 text-2xs text-fg-muted">
              <span aria-hidden className="h-2 w-4 rounded-sm border border-fg-muted bg-fg-muted" />
              Critical path
            </span>
          )}
          <SegmentedControl<TraceView>
            label="View"
            value={view}
            onValueChange={setView}
            options={[{ value: 'waterfall', label: 'Waterfall' }, { value: 'table', label: 'Table' }]}
          />
        </div>
      </div>

      {view === 'table' ? (
        <Table
          label={label}
          columns={columns}
          rows={tree.order}
          rowKey={(n) => n.span.id}
          onRowClick={onSelect && ((n) => onSelect(n.span))}
          selectedKey={selected ?? undefined}
          className="rounded-none border-0"
        />
      ) : (
        <div
          role="treegrid"
          aria-label={label}
          aria-rowcount={visible.length + 1}
          className="[--trace-dur:4.5rem] [--trace-label:min(24rem,45%)]"
        >
          {/* Axis */}
          <div role="row" aria-rowindex={1} className="flex h-row border-b border-line text-2xs text-fg-muted">
            <div role="columnheader" className="flex w-(--trace-label) shrink-0 items-center border-r border-line px-2 font-medium">Span</div>
            <div role="columnheader" className="relative min-w-0 flex-1">
              <span className="sr-only">Time, 0 ms to {formatTraceTime(total)}</span>
              <div aria-hidden className="absolute inset-0">
                {axis.map((t, k) => (
                  <span key={t} data-numeric className={clsx('absolute inset-y-0 items-center border-l border-line pl-1 whitespace-nowrap', k % 2 || pct(t) > 60 ? 'hidden @lg:flex' : 'flex')} style={{ left: `${pct(t)}%` }}>
                    {formatTraceTime(t)}
                  </span>
                ))}
              </div>
            </div>
            <div role="columnheader" className="flex w-(--trace-dur) shrink-0 items-center justify-end border-l border-line px-2 font-medium">Duration</div>
          </div>

          {/* Spans */}
          {visible.map((n, i) => {
            const s = n.span
            const kids = n.children.length > 0
            const open = kids && !collapsed.has(s.id)
            const intent: Intent = s.status ? statusMeta(s.status).intent : 'none'
            const barIntent: Intent = quiet(s.status) ? 'primary' : intent
            const isSel = selected === s.id
            return (
              <div
                key={s.id}
                ref={(el) => { if (el) rowsRef.current.set(s.id, el); else rowsRef.current.delete(s.id) }}
                role="row"
                aria-rowindex={i + 2}
                aria-level={n.depth + 1}
                aria-expanded={kids ? open : undefined}
                aria-selected={onSelect ? isSel : undefined}
                aria-label={describe(s)}
                tabIndex={tabStop === s.id ? 0 : -1}
                onFocus={() => setFocusId(s.id)}
                onKeyDown={(ev) => onKeyDown(ev, n, i)}
                onClick={() => { setFocusId(s.id); onSelect?.(s) }}
                className={clsx(
                  'flex h-row border-b border-line last:border-b-0 focus-visible:outline-offset-[-2px]',
                  onSelect && 'cursor-pointer',
                  isSel ? 'bg-primary-soft' : 'hover:bg-surface-hover',
                )}
              >
                <div role="gridcell" className="flex w-(--trace-label) min-w-0 shrink-0 items-center gap-1 overflow-hidden border-r border-line pr-2 text-xs" style={{ paddingLeft: `calc(0.25rem + ${n.depth * 0.75}rem)` }}>
                  {kids ? (
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label={`${open ? 'Hide' : 'Show'} spans under ${s.name}`}
                      onClick={(ev) => { ev.stopPropagation(); setOpen(s.id, !open) }}
                      className="flex size-control-sm shrink-0 items-center justify-center rounded-sm text-fg-muted hover:bg-surface-hover hover:text-fg"
                    >
                      {open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
                    </button>
                  ) : <span aria-hidden className="size-control-sm shrink-0" />}
                  <Truncated><span className="min-w-12 truncate font-medium text-fg">{s.name}</span></Truncated>
                  {s.service && <Truncated><span className="hidden min-w-0 shrink-[4] truncate text-2xs text-fg-muted @lg:inline">{s.service}</span></Truncated>}
                  {!quiet(s.status) && <StatusMark status={s.status!} />}
                </div>
                <div role="gridcell" aria-hidden className="relative min-w-0 flex-1">
                  {axis.slice(1).map((t) => <span key={t} className="absolute inset-y-0 w-px bg-line" style={{ left: `${pct(t)}%` }} />)}
                  <span
                    className={clsx(
                      'absolute inset-y-1.5 min-w-0.5 rounded-sm border',
                      critical.has(s.id) ? SOLID[barIntent] : [PILL[barIntent], EDGE[barIntent]],
                    )}
                    style={{ left: `${Math.min(pct(s.start - t0), 99.5)}%`, width: `${pct(s.duration)}%` }}
                  />
                </div>
                <div role="gridcell" aria-hidden data-numeric className="flex w-(--trace-dur) shrink-0 items-center justify-end border-l border-line px-2 text-2xs text-fg-muted">
                  {formatTraceTime(s.duration)}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
