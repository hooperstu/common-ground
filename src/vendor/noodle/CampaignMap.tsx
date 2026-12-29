/**
 * CampaignMap: a campaign plan as a map of its decisive conditions. Columns are
 * the plan's phases, each as wide as its dates say; lanes are the lines of
 * operation; each decisive condition is a card with a triangle in its status
 * colour, in its phase and on its line; arrows show what enables what; decision
 * gates sit on the phase boundaries.
 *
 * Below CAMPAIGN_NARROW wide it becomes a list, phase by phase. Otherwise it is
 * built on Canvas, so it pans, zooms, fits, has a minimap and outline, and
 * every decisive condition is reachable from the keyboard. The layout is the
 * Stakeholder Ecosystem tool's campaign map (views/campaign-map/layout.ts):
 * pure and deterministic, the same plan always draws the same picture.
 */
import { Truncated } from './Tooltip'
import { useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { Triangle, TriangleAlert } from 'lucide-react'
import { Canvas, type CanvasEdge, type CanvasNode, type CanvasRegion } from './Canvas'
import { Tag } from './Tag'
import { StatusTag, type StatusWord } from './status'
import type { Intent } from './intent'

/* ---- Types ---------------------------------------------------------------- */

/** A column. With `start` and `end` (ISO dates) it is as wide as it is long; `weight` overrides that. */
export type CampaignPhase = { id: string; name: string; start?: string; end?: string; weight?: number }
/** A lane: a line of operation or effort. */
export type CampaignLine = { id: string; name: string }
/** A status a decisive condition can have. `intent` colours its triangle and tag. */
export type CampaignStatus = { id: string; label: string; intent: Intent }
/** A decisive condition. */
export type CampaignPoint = {
  id: string
  /** What must be true ("Landing beaches held"). */
  name: string
  line: string
  phase: string
  status?: string
  /** A key decisive condition, one a gate depends on: a larger triangle and a heavy outline. */
  key?: boolean
  /** How many risks threaten it: shown with a warning mark. */
  risks?: number
}
/** `from` enables `to`. 'conflicts' draws a dashed tie with no arrowhead meaning. */
export type CampaignLink = { from: string; to: string; kind?: 'enables' | 'conflicts' }
/** A decision gate, on the boundary after a phase. */
export type CampaignGate = { id: string; name: string; afterPhase: string; status?: 'not due' | 'pending' | 'passed' }

export type CampaignMapData = {
  phases: CampaignPhase[]
  lines: CampaignLine[]
  points: CampaignPoint[]
  statuses?: CampaignStatus[]
  links?: CampaignLink[]
  gates?: CampaignGate[]
}

/* ---- Geometry (the Ecosystem tool's layout.ts) ------------------------------ */

export const CAMPAIGN_NODE_W = 172
export const CAMPAIGN_NODE_H = 64
/** Below this width the plan is a list, phase by phase. */
export const CAMPAIGN_NARROW = 640
const ROW_GAP = 18
const PAD = 28
const CELL_PAD = 28
/** Room at the top of a lane for its label. */
const LANE_HEAD = 30
const LANE_PAD = 14
/** The one gap between background boxes: lane to lane, phase to phase, and the phase band to the first lane. */
const LANE_GAP = 8
/** Header: gate labels, then the phase band. */
const GATE_ROW_H = 26
const BAND_H = 30
/** Compact: the room either side of a card, and the width of a phase with no decisive conditions in it. */
const CELL_PAD_COMPACT = 10
const EMPTY_COL_W = 96
/** The smallest zoom the plan is still easy to read at (the Ecosystem tool's MIN_FIT). */
const READABLE = 0.72
/** The width the phases share between them, before any is widened to fit a card. */
const TOTAL_W = 1000

export type CampaignGeometry = {
  /** Top-left corner of each decisive condition's card. */
  points: Map<string, { x: number; y: number }>
  width: number
  height: number
  columns: { id: string; x: number; w: number; name: string; sub?: string }[]
  band: { y: number; h: number }
  lanes: { id: string; name: string; x: number; y: number; w: number; h: number; count: number }[]
  gates: { id: string; x: number; name: string; status: string; top: number; bottom: number }[]
}

const DAY = 86_400_000
const days = (a: string, b: string) => Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / DAY))
const colHeight = (n: number) => n * CAMPAIGN_NODE_H + Math.max(0, n - 1) * ROW_GAP

const phaseDates = (p: CampaignPhase) => (p.start && p.end ? `${p.start} to ${p.end}` : p.start ? `from ${p.start}` : p.end ? `to ${p.end}` : undefined)

/** Order the cards in each column of a lane to keep enabling ties short (a few barycentre sweeps). */
function barycentreOrder(columns: string[][], links: readonly CampaignLink[]) {
  const pos = new Map<string, number>()
  const refresh = () => { for (const col of columns) col.forEach((id, i) => pos.set(id, i)) }
  refresh()
  const enabling = links.filter((l) => l.kind !== 'conflicts')
  const mean = (ids: string[]) => {
    const ps = ids.map((id) => pos.get(id)).filter((p): p is number => p !== undefined)
    return ps.length ? ps.reduce((s, p) => s + p, 0) / ps.length : undefined
  }
  const sweep = (dir: 1 | -1) => {
    const order = dir === 1 ? [...columns.keys()] : [...columns.keys()].reverse()
    for (const c of order) {
      const scored = columns[c].map((id, i) => {
        const neighbours = dir === 1 ? enabling.filter((l) => l.to === id).map((l) => l.from) : enabling.filter((l) => l.from === id).map((l) => l.to)
        return { id, key: mean(neighbours) ?? i }
      })
      scored.sort((a, b) => a.key - b.key || (a.id < b.id ? -1 : 1))
      columns[c] = scored.map((s) => s.id)
      refresh()
    }
  }
  for (let i = 0; i < 3; i++) { sweep(1); sweep(-1) }
}

/**
 * Where everything goes. Points on an unknown line or phase are left out. `compact` is for a plan too wide to read
 * in its container: less room either side of a card, and a phase with no decisive conditions kept narrow.
 */
export function layoutCampaignMap(data: CampaignMapData, { compact = false }: { compact?: boolean } = {}): CampaignGeometry {
  const lineIds = new Set(data.lines.map((l) => l.id))
  const filled = new Set(data.points.filter((p) => lineIds.has(p.line)).map((p) => p.phase))
  const minW = (phase: string) => (compact ? (filled.has(phase) ? CAMPAIGN_NODE_W + CELL_PAD_COMPACT * 2 : EMPTY_COL_W) : CAMPAIGN_NODE_W + CELL_PAD * 2)
  const spans = data.phases.map((p) => p.weight ?? (p.start && p.end ? days(p.start, p.end) : undefined))
  const known = spans.filter((d): d is number => d !== undefined).sort((a, b) => a - b)
  // A phase with no dates is drawn about as long as the typical one.
  const typical = known.length ? known[Math.floor(known.length / 2)] : 1
  const weights = spans.map((s) => s ?? typical)
  const total = weights.reduce((s, w) => s + w, 0) || 1
  const columns: CampaignGeometry['columns'] = []
  let x = PAD
  data.phases.forEach((p, i) => {
    const w = Math.max(minW(p.id), Math.round(((compact ? 0 : TOTAL_W) * weights[i]) / total))
    // Compact columns are too narrow for the dates beside the name.
    const sub = compact ? undefined : phaseDates(p)
    columns.push({ id: p.id, x, w, name: p.name, ...(sub ? { sub } : {}) })
    x += w
  })
  const right = x
  const bandY = PAD + GATE_ROW_H
  const lanesTop = bandY + BAND_H + LANE_GAP
  const colOf = new Map(data.phases.map((p, i) => [p.id, i]))
  const links = data.links ?? []

  const points = new Map<string, { x: number; y: number }>()
  const lanes: CampaignGeometry['lanes'] = []
  let y = lanesTop
  for (const line of data.lines) {
    const members = data.points.filter((p) => p.line === line.id && colOf.has(p.phase))
    const cols: string[][] = data.phases.map(() => [])
    for (const p of members) cols[colOf.get(p.phase)!].push(p.id)
    for (const col of cols) col.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    barycentreOrder(cols, links)
    const inner = Math.max(colHeight(Math.max(0, ...cols.map((c) => c.length))), CAMPAIGN_NODE_H)
    cols.forEach((col, c) => {
      const g = columns[c]
      const y0 = y + LANE_HEAD + (inner - colHeight(col.length)) / 2
      col.forEach((id, i) => points.set(id, { x: g.x + (g.w - CAMPAIGN_NODE_W) / 2, y: y0 + i * (CAMPAIGN_NODE_H + ROW_GAP) }))
    })
    const h = LANE_HEAD + inner + LANE_PAD
    lanes.push({ id: line.id, name: line.name, x: PAD, y, w: right - PAD, h, count: members.length })
    y += h + LANE_GAP
  }
  const bottom = y - LANE_GAP
  const gates: CampaignGeometry['gates'] = []
  for (const g of data.gates ?? []) {
    const col = columns.find((c) => c.id === g.afterPhase)
    if (col) gates.push({ id: g.id, x: col.x + col.w, name: g.name, status: g.status ?? 'not due', top: bandY, bottom })
  }
  return { points, width: right + PAD, height: bottom + PAD, columns, band: { y: bandY, h: BAND_H }, lanes, gates }
}

/** Every decisive condition up and down the enabling chains from one. */
export function campaignChain(links: readonly CampaignLink[], id: string): Set<string> {
  const out = new Set<string>([id])
  const walk = (dir: 'up' | 'down') => {
    const queue = [id]
    while (queue.length) {
      const v = queue.pop()!
      for (const l of links) {
        if (l.kind === 'conflicts') continue
        const next = dir === 'up' ? (l.to === v ? l.from : undefined) : l.from === v ? l.to : undefined
        if (next && !out.has(next)) { out.add(next); queue.push(next) }
      }
    }
  }
  walk('up')
  walk('down')
  return out
}

/* ---- Drawing ---------------------------------------------------------------- */

const TRIANGLE: Record<Intent, string> = {
  none: 'text-fg-subtle',
  primary: 'text-primary-text',
  info: 'text-info-text',
  success: 'text-success-text',
  warning: 'text-warning-text',
  danger: 'text-danger-text',
}
const STRIPE: Record<Intent, string> = {
  none: 'bg-line-strong',
  primary: 'bg-primary',
  info: 'bg-info',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
}
/** A gate's status in the status vocabulary. */
const GATE_STATUS: Record<string, StatusWord> = { 'not due': 'waiting', pending: 'pending', passed: 'passed' }
const GateTag = ({ name, status = 'not due', className }: { name: string; status?: string; className?: string }) =>
  <StatusTag status={GATE_STATUS[status] ?? status} label={`Gate ${name} · ${status}`} className={className} />

type PointData = { point: CampaignPoint; status?: CampaignStatus; dimmed: boolean }

function PointCard({ point, status, dimmed, selected }: PointData & { selected: boolean }) {
  const intent = status?.intent ?? 'none'
  return (
    <div
      className={clsx(
        'relative flex h-full w-full gap-2 rounded-md border bg-surface-1 py-1.5 pr-2 pl-3 transition-opacity duration-(--duration-fast)',
        selected ? 'border-primary' : point.key ? 'border-2 border-fg' : 'border-line-strong',
        dimmed && 'opacity-30',
      )}
    >
      <span aria-hidden className={clsx('absolute top-2 bottom-2 left-1 w-1 rounded-full', STRIPE[intent])} />
      <Triangle aria-hidden size={point.key ? 20 : 15} fill="currentColor" className={clsx('mt-0.5 shrink-0', TRIANGLE[intent])} />
      <span className="flex min-w-0 flex-1 flex-col justify-between">
        <Truncated><span className="line-clamp-2 text-2xs leading-tight font-semibold text-fg">
          <span className="font-mono font-medium text-fg-muted">{point.id}</span> {point.name}
        </span></Truncated>
        <span className="flex items-center gap-1.5">
          {status && <Tag intent={status.intent} round>{status.label}</Tag>}
          {point.risks ? (
            <span className="ml-auto inline-flex items-center gap-0.5 text-2xs font-medium text-warning-text">
              <TriangleAlert size={11} aria-hidden />{point.risks}
            </span>
          ) : null}
        </span>
      </span>
    </div>
  )
}

export function CampaignMap({ data, label, selected, onSelect, height, minimap = false, className }: {
  data: CampaignMapData
  /** Accessible name: what the plan shows ("Campaign plan: two key decisive conditions are off track"). */
  label: string
  /** The chosen decisive condition: its chain stays lit and the rest fades. */
  selected?: string | null
  /** Called with a decisive condition's id when it is chosen, and null when the choice is cleared. Without it the map is read-only. */
  onSelect?: (id: string | null) => void
  /** Height in px. Default: the plan's height at the size it is fitted to, between 280 and 1400. */
  height?: number
  minimap?: boolean
  className?: string
}) {
  // The plan as designed where it can be read at that size; else compact, so more of it fits the width.
  const [width, setWidth] = useState(0)
  const geo = useMemo(() => {
    const full = layoutCampaignMap(data)
    return width > 0 && (width - 96) / full.width < READABLE ? layoutCampaignMap(data, { compact: true }) : full
  }, [data, width])
  const status = useMemo(() => new Map((data.statuses ?? []).map((s) => [s.id, s])), [data.statuses])
  const links = data.links ?? []
  const chain = useMemo(() => (selected && geo.points.has(selected) ? campaignChain(links, selected) : undefined), [links, selected, geo])
  const lineName = useMemo(() => new Map(data.lines.map((l) => [l.id, l.name])), [data.lines])
  const phaseName = useMemo(() => new Map(data.phases.map((p) => [p.id, p.name])), [data.phases])

  const nodes = useMemo<CanvasNode<PointData>[]>(() => data.points.flatMap((p) => {
    const at = geo.points.get(p.id)
    if (!at) return []
    const st = p.status ? status.get(p.status) : undefined
    const words = [st?.label, p.key ? 'key decisive condition' : '', `${lineName.get(p.line) ?? p.line}, ${phaseName.get(p.phase) ?? p.phase}`, p.risks ? `${p.risks} ${p.risks === 1 ? 'risk' : 'risks'}` : ''].filter(Boolean).join(', ')
    return [{ id: p.id, label: `${p.id} ${p.name}`, description: words, x: at.x, y: at.y, w: CAMPAIGN_NODE_W, h: CAMPAIGN_NODE_H, movable: false, resizable: false, data: { point: p, status: st, dimmed: chain ? !chain.has(p.id) : false } }]
  }), [data.points, geo, status, chain, lineName, phaseName])

  const edges = useMemo<CanvasEdge[]>(() => links.filter((l) => geo.points.has(l.from) && geo.points.has(l.to)).map((l) => {
    const lit = chain ? chain.has(l.from) && chain.has(l.to) && l.kind !== 'conflicts' : false
    return { id: `${l.from}>${l.to}`, from: l.from, to: l.to, route: 'curved', tone: lit ? 'primary' : 'muted', dashed: l.kind === 'conflicts' }
  }), [links, geo, chain])

  // Canvas regions: the phase band along the top, then a lane per line of operation.
  const regions = useMemo<CanvasRegion[]>(() => [
    ...geo.columns.map((c, i) => {
      // The band lines up with the lanes' edges; between phases the gap is the lanes' own.
      const [l, r] = [i === 0 ? 0 : LANE_GAP / 2, i === geo.columns.length - 1 ? 0 : LANE_GAP / 2]
      return { id: `phase:${c.id}`, label: c.name, ...(c.sub ? { description: c.sub } : {}), x: c.x + l, y: geo.band.y, w: c.w - l - r, h: geo.band.h }
    }),
    ...geo.lanes.map((l) => ({ id: l.id, label: l.name, description: `${l.count} ${l.count === 1 ? 'decisive condition' : 'decisive conditions'}`, x: l.x, y: l.y, w: l.w, h: l.h })),
  ], [geo])

  // The gates, in the plan's own coordinates.
  const overlay = (
    <div className="pointer-events-none" aria-hidden>
      {geo.gates.map((g) => (
        <div key={g.id}>
          <div className="absolute w-0 border-l border-dashed border-fg-muted" style={{ left: g.x, top: g.top, height: g.bottom - g.top }} />
          <div className="absolute flex -translate-x-1/2 justify-center" style={{ left: g.x, top: g.top - GATE_ROW_H + 2 }}>
            <GateTag name={g.name} status={g.status} />
          </div>
        </div>
      ))}
    </div>
  )

  // As tall as the plan is at the zoom Canvas fits it to (48px of room all round, never under 40%), so there is no empty band.
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  const zoom = Math.min(1.25, Math.max(0.4, (width - 96) / geo.width))
  const fitted = Math.min(1400, Math.max(280, Math.round(geo.height * zoom) + 96))

  // Narrow (a phone, a side panel): the same plan as a list, phase by phase, so nothing is too small to read.
  if (width > 0 && width < CAMPAIGN_NARROW) {
    const pointsIn = (phase: string, line: string) => data.points.filter((p) => p.phase === phase && p.line === line)
    return (
      <div ref={box} role="group" aria-label={label} className={clsx('flex w-full min-w-0 flex-col gap-3', className)}>
        {data.phases.map((ph) => {
          const dates = phaseDates(ph)
          const gate = (data.gates ?? []).filter((g) => g.afterPhase === ph.id)
          return (
            <section key={ph.id} aria-label={ph.name} className="flex flex-col gap-2 rounded-md border border-line bg-surface-1 p-2">
              <h3 className="flex flex-wrap items-baseline gap-x-2 text-xs font-semibold text-fg">
                {ph.name}
                {dates && <span className="text-2xs font-normal text-fg-muted">{dates}</span>}
              </h3>
              {data.lines.map((line) => {
                const ps = pointsIn(ph.id, line.id)
                if (!ps.length) return null
                return (
                  <div key={line.id} className="flex flex-col gap-1.5">
                    <span className="text-2xs font-semibold tracking-wide text-fg-muted uppercase">{line.name}</span>
                    {ps.map((p) => {
                      const enables = links.filter((l) => l.from === p.id && l.kind !== 'conflicts').map((l) => l.to)
                      const card = <PointCard point={p} status={p.status ? status.get(p.status) : undefined} dimmed={chain ? !chain.has(p.id) : false} selected={selected === p.id} />
                      return (
                        <div key={p.id} className="flex flex-col gap-0.5">
                          {onSelect ? (
                            <button type="button" aria-pressed={selected === p.id} onClick={() => onSelect(selected === p.id ? null : p.id)} className="h-16 w-full rounded-md text-left focus-visible:outline focus-visible:outline-1 focus-visible:outline-focus">{card}</button>
                          ) : <div className="h-16 w-full">{card}</div>}
                          {enables.length > 0 && <span className="pl-3 text-2xs text-fg-muted">Enables {enables.join(', ')}</span>}
                        </div>
                      )
                    })}
                  </div>
                )
              })}
              {gate.map((g) => <GateTag key={g.id} name={g.name} status={g.status} className="self-start" />)}
            </section>
          )
        })}
      </div>
    )
  }

  return (
    <div ref={box} className={clsx('w-full min-w-0 overflow-hidden rounded-md border border-line', className)} style={{ height: height ?? fitted }}>
      {width > 0 && <Canvas<PointData>
        label={label}
        nodes={nodes}
        edges={edges}
        regions={regions}
        overlay={overlay}
        route="curved"
        edgeAxis="auto"
        movable={false}
        connectable={false}
        grid={false}
        minimap={minimap}
        selected={selected ? [selected] : []}
        onSelectedChange={onSelect ? (ids) => onSelect(ids.length ? ids[ids.length - 1] : null) : undefined}
        renderNode={(n, s) => <PointCard {...n.data!} selected={s.selected} />}
        className="h-full w-full"
      />}
    </div>
  )
}
