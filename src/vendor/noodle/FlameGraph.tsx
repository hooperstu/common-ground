/**
 * FlameGraph (FB-176): a profile as nested frames, where a frame's width is
 * its share of the total (time, samples, bytes) and its children sit in the
 * row beneath (icicle) or above (flame). Click or Enter zooms into a frame,
 * search keeps the matching frames coloured and greys the rest, and a toggle
 * shows the same data as a table of functions by self and total value.
 *
 * Colours come from the chart tokens: one categorical colour per `group`
 * (package, module, thread) or, with no groups, the sequential ramp by self
 * value. Frame text is near-black or near-white, whichever reads on the fill.
 */
import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import clsx from 'clsx'
import { ChartColumn, Search, Table2 } from 'lucide-react'
import { useBrand, useTheme } from './theme'
import { chartColors, textOn } from './chartTheme'
import { heatStep } from './HeatCell'
import { Button, IconButton } from './Button'
import { TextInput } from './Input'
import { Truncated } from './Tooltip'
import { Table, type TableColumn } from './Table'

/** One frame of a profile: `value` is its total, children included. */
export type FlameNode = {
  name: string
  /** Total for this frame and everything it called. Self is value minus the children's values. */
  value: number
  children?: FlameNode[]
  /** Colour key: package, module, thread. Frames in the same group share a colour. */
  group?: string
}

export type FlameGraphProps = {
  /** The root frame ("all", or the process). */
  root: FlameNode
  /** Accessible name ("CPU profile, checkout-api, last 15 minutes"). */
  label: string
  /** What value counts, for the default format: "samples", "ms", "bytes". */
  unit?: string
  /** Formats a value for names, the detail line and the table. Default: grouped digits and `unit`. */
  formatValue?: (value: number) => string
  /** 'icicle' puts the root on top (default); 'flame' puts it at the bottom. */
  orientation?: 'icicle' | 'flame'
  /** 'group': a categorical colour per group. 'self': the sequential ramp by self value. Default: 'group' when any frame has one. */
  colorBy?: 'group' | 'self'
  /** Shows the search field. Default true. */
  searchable?: boolean
  /** Adds the "Show as table" toggle. Default true. */
  table?: boolean
  /** Frames narrower than this share of the zoomed width aren't drawn (the table still lists them). Default 0.001. */
  minFrameWidth?: number
  /** Shown when the root has no value. */
  emptyLabel?: string
  className?: string
}

type Frame = {
  node: FlameNode
  depth: number
  /** Start and end, in value units from the root's left edge. */
  x0: number
  x1: number
  self: number
  parent: number
  children: number[]
  /** Pre-order range: frame j is a descendant of this one when start < j < end. */
  end: number
}

/** Lays the tree out in pre-order. A frame is at least as wide as its children. */
function layout(root: FlameNode): Frame[] {
  const frames: Frame[] = []
  const total = (n: FlameNode): number => {
    const own = Number.isFinite(n.value) && n.value > 0 ? n.value : 0
    const kids = (n.children ?? []).reduce((s, c) => s + total(c), 0)
    return Math.max(own, kids)
  }
  const walk = (n: FlameNode, depth: number, x0: number, parent: number): number => {
    const i = frames.length
    const value = total(n)
    const f: Frame = { node: n, depth, x0, x1: x0 + value, self: value, parent, children: [], end: i + 1 }
    frames.push(f)
    let x = x0
    for (const c of n.children ?? []) {
      const w = total(c)
      if (w <= 0) continue
      f.children.push(walk(c, depth + 1, x, i))
      x += w
      f.self -= w
    }
    f.self = Math.max(0, f.self)
    f.end = frames.length
    return i
  }
  if (total(root) > 0) walk(root, 0, 0, -1)
  return frames
}

const pct = (v: number, of: number) => `${of > 0 ? ((100 * v) / of).toFixed(1) : '0.0'}%`

type Row = { name: string; self: number; total: number }

/** A profile as a flame graph (or icicle) with zoom, search and a table of the same data. */
export function FlameGraph({
  root, label, unit = 'samples', formatValue, orientation = 'icicle', colorBy, searchable = true, table = true,
  minFrameWidth = 0.001, emptyLabel = 'No samples in this profile.', className,
}: FlameGraphProps) {
  const [theme] = useTheme()
  const [brand] = useBrand()
  const colors = useMemo(() => chartColors(theme, brand), [theme, brand])
  const fmt = formatValue ?? ((v: number) => `${v.toLocaleString()} ${unit}`)

  const frames = useMemo(() => layout(root), [root])
  const total = frames[0] ? frames[0].x1 : 0
  const groups = useMemo(() => [...new Set(frames.map((f) => f.node.group).filter((g): g is string => !!g))], [frames])
  const mode = colorBy ?? (groups.length ? 'group' : 'self')
  const maxSelf = useMemo(() => frames.reduce((m, f) => Math.max(m, f.self), 0), [frames])

  const [zoom, setZoom] = useState(0)
  const [active, setActive] = useState(0)
  const [hover, setHover] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [showTable, setShowTable] = useState(false)
  const els = useRef(new Map<number, HTMLDivElement>())

  const z = frames[zoom] ?? frames[0]
  const q = query.trim().toLowerCase()
  const matches = (f: Frame) => !q || f.node.name.toLowerCase().includes(q)

  const fill = (f: Frame) => {
    if (mode === 'group') {
      const i = f.node.group ? groups.indexOf(f.node.group) : -1
      return i >= 0 && i < colors.categorical.length ? colors.categorical[i] : colors.tone.grey
    }
    return colors.sequential[heatStep(maxSelf ? f.self / maxSelf : 0, colors.sequential.length)]
  }

  /** What's drawn at the current zoom: the zoomed frame's ancestors at full width, then its subtree rescaled. */
  const visible = useMemo(() => {
    const out = new Map<number, { left: number; width: number }>()
    if (!z) return out
    for (let a = z.parent; a >= 0; a = frames[a].parent) out.set(a, { left: 0, width: 1 })
    const w = z.x1 - z.x0
    for (let i = zoom; i < z.end; i++) {
      const f = frames[i]
      const width = (f.x1 - f.x0) / w
      if (width >= minFrameWidth || i === zoom) out.set(i, { left: (f.x0 - z.x0) / w, width })
    }
    return out
  }, [frames, z, zoom, minFrameWidth])
  const depth = useMemo(() => Math.max(0, ...[...visible.keys()].map((i) => frames[i].depth)), [visible, frames])

  /** The share of the total in matching frames, each counted once (a match inside a match isn't added again). */
  const matched = useMemo(() => {
    if (!q) return null
    let value = 0
    let count = 0
    for (let i = 0; i < frames.length; i++) {
      if (!frames[i].node.name.toLowerCase().includes(q)) continue
      count++
      let inside = false
      for (let a = frames[i].parent; a >= 0; a = frames[a].parent) if (frames[a].node.name.toLowerCase().includes(q)) { inside = true; break }
      if (!inside) value += frames[i].x1 - frames[i].x0
    }
    return { count, value }
  }, [frames, q])

  const rows = useMemo<Row[]>(() => {
    const by = new Map<string, Row>()
    frames.forEach((f) => {
      const r = by.get(f.node.name) ?? { name: f.node.name, self: 0, total: 0 }
      r.self += f.self
      // Recursion: count a function's total once, at its outermost frame.
      let nested = false
      for (let a = f.parent; a >= 0; a = frames[a].parent) if (frames[a].node.name === f.node.name) { nested = true; break }
      if (!nested) r.total += f.x1 - f.x0
      by.set(f.node.name, r)
    })
    return [...by.values()].filter((r) => !q || r.name.toLowerCase().includes(q))
  }, [frames, q])

  if (!frames.length) return <p className={clsx('text-sm text-fg-muted', className)}>{emptyLabel}</p>

  const current = visible.has(active) ? active : zoom
  const shown = frames[hover ?? current]
  const nameOf = (f: Frame) => `${f.node.name}, ${fmt(f.x1 - f.x0)} (${pct(f.x1 - f.x0, total)}), self ${fmt(f.self)}`

  const zoomTo = (i: number) => {
    setZoom(i)
    setActive(i)
  }
  const move = (i: number | undefined) => {
    if (i === undefined || !visible.has(i)) return
    setActive(i)
    els.current.get(i)?.focus()
  }
  const sameRow = (dir: 1 | -1) => {
    const f = frames[current]
    const row = [...visible.keys()].filter((i) => frames[i].depth === f.depth).sort((a, b) => frames[a].x0 - frames[b].x0)
    return row[row.indexOf(current) + dir]
  }
  const toChild = () => frames[current].children.find((c) => visible.has(c))
  const toParent = () => (frames[current].parent >= 0 ? frames[current].parent : undefined)
  const onKey = (e: KeyboardEvent) => {
    const down = orientation === 'icicle' ? toChild : toParent
    const up = orientation === 'icicle' ? toParent : toChild
    const keys: Record<string, () => void> = {
      ArrowLeft: () => move(sameRow(-1)),
      ArrowRight: () => move(sameRow(1)),
      ArrowDown: () => move(down()),
      ArrowUp: () => move(up()),
      Home: () => move(zoom),
      Enter: () => zoomTo(current),
      ' ': () => zoomTo(current),
      Escape: () => zoom !== 0 && zoomTo(0),
    }
    const run = keys[e.key]
    if (!run) return
    e.preventDefault()
    run()
  }

  const columns: TableColumn<Row>[] = [
    { key: 'name', header: 'Function', cell: (r) => r.name, mono: true, stacked: 'title', sort: (r) => r.name },
    { key: 'self', header: 'Self', cell: (r) => `${fmt(r.self)} (${pct(r.self, total)})`, numeric: true, sort: (r) => r.self },
    { key: 'total', header: 'Total', cell: (r) => `${fmt(r.total)} (${pct(r.total, total)})`, numeric: true, sort: (r) => r.total },
  ]

  return (
    <div data-chart="" className={clsx('flex w-full min-w-0 flex-col gap-2', className)}>
      <div className="flex flex-wrap items-center gap-2" data-print="hide">
        {searchable && (
          <TextInput
            size="sm"
            leftIcon={Search}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a function"
            aria-label="Find frames"
            className="w-56 max-w-full"
          />
        )}
        {matched && (
          <span className="text-xs text-fg-muted" aria-live="polite">
            {matched.count ? `${matched.count} ${matched.count === 1 ? 'frame' : 'frames'}, ${pct(matched.value, total)} of total` : 'No frames match'}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          {zoom !== 0 && !showTable && <Button size="sm" variant="secondary" onClick={() => zoomTo(0)}>Reset zoom</Button>}
          {table && (
            <IconButton size="sm" icon={showTable ? ChartColumn : Table2} label={showTable ? 'Show as flame graph' : 'Show as table'} onClick={() => setShowTable((s) => !s)} />
          )}
        </div>
      </div>

      {showTable ? (
        <Table label={label} columns={columns} rows={rows} rowKey={(r) => r.name} defaultSort={{ key: 'self', desc: true }} limit={25} empty="No functions match." />
      ) : (
        <>
          <div
            role="tree"
            aria-label={label}
            onKeyDown={onKey}
            onPointerLeave={() => setHover(null)}
            className="relative w-full overflow-hidden bg-surface-0"
            style={{ height: `calc(var(--size-row) * ${depth + 1})` }}
          >
            {[...visible].map(([i, pos]) => {
              const f = frames[i]
              const on = matches(f)
              const bg = fill(f)
              const row = orientation === 'icicle' ? f.depth : depth - f.depth
              return (
                <Truncated key={i}>
                  <div
                    ref={(el) => {
                      if (el) els.current.set(i, el)
                      else els.current.delete(i)
                    }}
                    role="treeitem"
                    aria-level={f.depth + 1}
                    aria-label={nameOf(f)}
                    aria-current={i === zoom || undefined}
                    aria-selected={false}
                    tabIndex={i === current ? 0 : -1}
                    data-match={q && on ? '' : undefined}
                    onClick={() => zoomTo(i)}
                    onFocus={() => setActive(i)}
                    onPointerEnter={() => setHover(i)}
                    className={clsx(
                      'absolute h-(--size-row) cursor-pointer truncate bg-clip-content pr-px pb-px text-2xs leading-(--size-row) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-current',
                      !on && 'bg-surface-2 text-fg-muted',
                    )}
                    style={{
                      left: `${pos.left * 100}%`,
                      width: `${pos.width * 100}%`,
                      top: `calc(var(--size-row) * ${row})`,
                      ...(on && { backgroundColor: bg, color: textOn(bg) }),
                    }}
                  >
                    <span aria-hidden className="px-1">{f.node.name}</span>
                  </div>
                </Truncated>
              )
            })}
          </div>
          <div aria-hidden className="flex min-w-0 flex-wrap gap-x-3 text-xs text-fg-muted">
            <Truncated disabled><span className="truncate font-mono text-fg">{shown.node.name}</span></Truncated>
            <span>Total {fmt(shown.x1 - shown.x0)} ({pct(shown.x1 - shown.x0, total)})</span>
            <span>Self {fmt(shown.self)} ({pct(shown.self, total)})</span>
          </div>
          {mode === 'group' && groups.length > 1 && (
            <ul aria-label="Colour key" className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-xs text-fg-muted">
              {groups.slice(0, colors.categorical.length).map((g, i) => (
                <li key={g} className="flex items-center gap-1">
                  <span aria-hidden className="size-2.5 rounded-xs" style={{ backgroundColor: colors.categorical[i] }} />
                  {g}
                </li>
              ))}
              {groups.length > colors.categorical.length && (
                <li className="flex items-center gap-1">
                  <span aria-hidden className="size-2.5 rounded-xs" style={{ backgroundColor: colors.tone.grey }} />
                  Other
                </li>
              )}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
