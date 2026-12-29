/**
 * lineageLayout: the pure layout engine behind LineageGraph (FB-031, FB-034).
 * A layered top-to-bottom DAG layout: cycles are broken, each connected part
 * is layered by longest path from its sources (sources pulled down to sit
 * next to what they feed), crossings are reduced with a few barycentre
 * sweeps, and parts sit side by side. Edges come back as smooth cubic SVG
 * paths, from the bottom of a node to the top of the next. `direction:
 * 'right'` turns it: layers as columns, parts stacked. No DOM and no React here, so it can move onto a shared
 * graph engine (PipelineGraph) later and runs on a server or in a worker.
 *
 * `lineageAround` cuts the sub-graph within N hops of a focus node (for
 * "expand one hop at a time") and says which shown nodes have more beyond.
 * It only ever sees what the caller passes: nodes the person may not see are
 * never in the data, so they are never counted.
 */
import type { StatusWord } from '../status'
import type { MarkingValue, RunStatus } from '../record/types'

/** What a node is. Each kind has its own icon and word. */
export type LineageKind = 'table' | 'run' | 'pipeline' | 'report' | 'source' | 'snapshot' | 'step'

/** One thing in the graph: a table, run, pipeline, report version, source, snapshot or pipeline step. */
export type LineageNode = {
  /** Unique id; edges refer to it. */
  id: string
  /** What people call it: `marts.port_calls`, "Weekly port activity v12". */
  label: string
  kind: LineageKind
  /** One short line under the label: "12.4M rows", "succeeded · 4m 12s". */
  sublabel?: string
  /** Its state, shown as icon and word (StatusTag). */
  status?: StatusWord | RunStatus
  /** Its protective marking, shown first on the node. */
  marking?: string | MarkingValue
  /** Where the node's own page lives. Used when there is no `onSelect`. */
  href?: string
  /** Pin the node to a layer (0 = the top row). Pipeline steps use it for source → load → staging → models → marts. */
  layer?: number
}

/** Data flows `from` → `to`: `from` is upstream (made from), `to` downstream (used by). */
export type LineageEdge = {
  from: string
  to: string
  /** A short word on the edge: "reads", "snapshot 812", a column mapping. */
  label?: string
}

export type LineageLayoutOptions = {
  /** 'down' (default): sources at the top, layers as rows. 'right': layers as columns, left to right. */
  direction?: 'down' | 'right'
  /** Node box width in px. Default 208. */
  nodeWidth?: number
  /** Node box height in px. Default 84. */
  nodeHeight?: number
  /** Horizontal space between nodes. Default 24 going down (within a row), 72 going right (between columns). */
  gapX?: number
  /** Vertical space between nodes. Default 56 going down (between rows), 20 going right (within a column). */
  gapY?: number
  /** Space between disconnected parts. Default 40. */
  gapPart?: number
  /** Padding around the whole drawing. Default 16. */
  padding?: number
  /** Barycentre sweeps (each one down and up). Default 4. */
  passes?: number
  /** The focus node: its part is laid out first (leftmost going down, at the top going right). */
  focus?: string
}

/** A node with its box. */
export type PlacedLineageNode = {
  node: LineageNode
  x: number
  y: number
  width: number
  height: number
  /** Layer: 0 = the top row going down, the leftmost column going right. */
  layer: number
  /** Position in its layer: 0 = leftmost in a row, topmost in a column. */
  order: number
}

/** An edge with its path. */
export type PlacedLineageEdge = {
  edge: LineageEdge
  /** SVG path `d`: a cubic from the bottom of `from` to the top of `to` (from its right to the left of `to`, going right). */
  d: string
  /** Where a label sits (the curve's midpoint). */
  mid: { x: number; y: number }
  /** True when the edge closed a cycle and was drawn backwards against the flow. */
  reversed: boolean
}

export type LineageLayout = {
  nodes: PlacedLineageNode[]
  edges: PlacedLineageEdge[]
  /** Total drawing size in px. */
  width: number
  height: number
}

const DEFAULTS = { nodeWidth: 208, nodeHeight: 84, gapPart: 40, padding: 16, passes: 4 }

/** Keeps edges whose two ends are both present, once each, without self loops. */
export function cleanEdges(nodes: LineageNode[], edges: LineageEdge[]): LineageEdge[] {
  const ids = new Set(nodes.map((n) => n.id))
  const seen = new Set<string>()
  const out: LineageEdge[] = []
  for (const e of edges) {
    if (e.from === e.to || !ids.has(e.from) || !ids.has(e.to)) continue
    const key = `${e.from}\u0000${e.to}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(e)
  }
  return out
}

/** The edges that close a cycle (found by depth-first search, sources first). */
function backEdges(ids: string[], edges: LineageEdge[]): Set<LineageEdge> {
  const out = new Map<string, LineageEdge[]>()
  const indeg = new Map<string, number>(ids.map((id) => [id, 0]))
  for (const e of edges) {
    out.set(e.from, [...(out.get(e.from) ?? []), e])
    indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1)
  }
  const state = new Map<string, 1 | 2>() // 1 on the stack, 2 done
  const back = new Set<LineageEdge>()
  const visit = (start: string) => {
    // Iterative DFS so a long chain can't overflow the stack.
    const stack: { id: string; i: number }[] = [{ id: start, i: 0 }]
    state.set(start, 1)
    while (stack.length) {
      const top = stack[stack.length - 1]
      const outs = out.get(top.id) ?? []
      if (top.i >= outs.length) {
        state.set(top.id, 2)
        stack.pop()
        continue
      }
      const e = outs[top.i++]
      const s = state.get(e.to)
      if (s === 1) back.add(e)
      else if (s === undefined) {
        state.set(e.to, 1)
        stack.push({ id: e.to, i: 0 })
      }
    }
  }
  for (const id of ids) if (!state.has(id) && indeg.get(id) === 0) visit(id)
  for (const id of ids) if (!state.has(id)) visit(id)
  return back
}

/** Connected parts (ignoring direction), in the order their first node appears. */
function parts(ids: string[], edges: LineageEdge[]): string[][] {
  const adj = new Map<string, string[]>(ids.map((id) => [id, []]))
  for (const e of edges) {
    adj.get(e.from)!.push(e.to)
    adj.get(e.to)!.push(e.from)
  }
  const seen = new Set<string>()
  const out: string[][] = []
  for (const id of ids) {
    if (seen.has(id)) continue
    const part: string[] = []
    const queue = [id]
    seen.add(id)
    while (queue.length) {
      const v = queue.shift()!
      part.push(v)
      for (const w of adj.get(v)!) if (!seen.has(w)) (seen.add(w), queue.push(w))
    }
    const order = new Map(ids.map((x, i) => [x, i]))
    out.push(part.sort((a, b) => order.get(a)! - order.get(b)!))
  }
  return out
}

/** Layers for one acyclic part: longest path from sources, sources pulled next to what they feed, pinned layers kept. */
function assignLayers(ids: string[], dag: [string, string][], pinned: Map<string, number>): Map<string, number> {
  const preds = new Map<string, string[]>(ids.map((id) => [id, []]))
  const succs = new Map<string, string[]>(ids.map((id) => [id, []]))
  for (const [a, b] of dag) (succs.get(a)!.push(b), preds.get(b)!.push(a))
  // Kahn's topological order.
  const indeg = new Map(ids.map((id) => [id, preds.get(id)!.length]))
  const queue = ids.filter((id) => indeg.get(id) === 0)
  const topo: string[] = []
  while (queue.length) {
    const v = queue.shift()!
    topo.push(v)
    for (const w of succs.get(v)!) {
      indeg.set(w, indeg.get(w)! - 1)
      if (indeg.get(w) === 0) queue.push(w)
    }
  }
  const layer = new Map<string, number>()
  for (const v of topo) {
    const fromPreds = Math.max(0, ...preds.get(v)!.map((p) => layer.get(p)! + 1))
    layer.set(v, Math.max(fromPreds, pinned.get(v) ?? 0))
  }
  // Pull unpinned sources right, next to the nearest thing they feed.
  for (const v of [...topo].reverse()) {
    if (pinned.has(v) || preds.get(v)!.length || !succs.get(v)!.length) continue
    layer.set(v, Math.min(...succs.get(v)!.map((s) => layer.get(s)! - 1)))
  }
  const min = Math.min(...layer.values())
  for (const [k, v] of layer) layer.set(k, v - min)
  return layer
}

/** Lays out nodes and edges top to bottom (or left to right). Pure: the same input gives the same output. */
export function layoutLineage(nodes: LineageNode[], edges: LineageEdge[], opts: LineageLayoutOptions = {}): LineageLayout {
  const direction = opts.direction ?? 'down'
  const down = direction === 'down'
  const o = { ...DEFAULTS, gapX: down ? 24 : 72, gapY: down ? 56 : 20, ...opts }
  const byId = new Map<string, LineageNode>()
  for (const n of nodes) if (!byId.has(n.id)) byId.set(n.id, n)
  const list = [...byId.values()]
  const ids = list.map((n) => n.id)
  const clean = cleanEdges(list, edges)
  const back = backEdges(ids, clean)
  const dag: [string, string][] = clean.map((e) => (back.has(e) ? [e.to, e.from] : [e.from, e.to]))
  const pinned = new Map(list.filter((n) => n.layer !== undefined).map((n) => [n.id, Math.max(0, Math.floor(n.layer!))]))

  let groups = parts(ids, clean)
  if (o.focus) groups = [...groups.filter((g) => g.includes(o.focus!)), ...groups.filter((g) => !g.includes(o.focus!))]

  const placed: PlacedLineageNode[] = []
  const pos = new Map<string, PlacedLineageNode>()
  // Going down, parts sit side by side (`along` is x); going right, they stack (`along` is y).
  let along = o.padding
  let across = 0
  for (const group of groups) {
    const inGroup = new Set(group)
    const gdag = dag.filter(([a]) => inGroup.has(a))
    const layer = assignLayers(group, gdag, pinned)
    const count = Math.max(...layer.values()) + 1
    const columns: string[][] = Array.from({ length: count }, () => [])
    for (const id of group) columns[layer.get(id)!].push(id)

    // Barycentre sweeps: order each column by the mean position of its neighbours.
    const up = new Map<string, string[]>(group.map((id) => [id, []]))
    const dn = new Map<string, string[]>(group.map((id) => [id, []]))
    for (const [a, b] of gdag) (dn.get(a)!.push(b), up.get(b)!.push(a))
    const rank = new Map<string, number>()
    const rerank = () => columns.forEach((c) => c.forEach((id, i) => rank.set(id, i)))
    rerank()
    const sortBy = (col: string[], nbrs: Map<string, string[]>) => {
      const bary = new Map(col.map((id, i) => {
        const ns = nbrs.get(id)!
        return [id, ns.length ? ns.reduce((s, n) => s + rank.get(n)!, 0) / ns.length : i] as const
      }))
      col.sort((a, b) => bary.get(a)! - bary.get(b)! || rank.get(a)! - rank.get(b)!)
      col.forEach((id, i) => rank.set(id, i))
    }
    for (let p = 0; p < o.passes; p++) {
      for (let c = 1; c < count; c++) sortBy(columns[c], up)
      for (let c = count - 2; c >= 0; c--) sortBy(columns[c], dn)
    }

    // Size along a layer (across rows going down, down columns going right).
    const step = down ? o.nodeWidth + o.gapX : o.nodeHeight + o.gapY
    const inLayer = (n: number) => n * (down ? o.nodeWidth : o.nodeHeight) + (n - 1) * (down ? o.gapX : o.gapY)
    const layerStep = down ? o.nodeHeight + o.gapY : o.nodeWidth + o.gapX
    const widest = Math.max(...columns.map((c) => c.length))
    const partSize = inLayer(widest)
    columns.forEach((col, c) => {
      const offset = (partSize - inLayer(col.length)) / 2
      col.forEach((id, i) => {
        const a = along + offset + i * step
        const l = o.padding + c * layerStep
        const p: PlacedLineageNode = {
          node: byId.get(id)!,
          x: down ? a : l,
          y: down ? l : a,
          width: o.nodeWidth,
          height: o.nodeHeight,
          layer: c,
          order: i,
        }
        placed.push(p)
        pos.set(id, p)
      })
    })
    across = Math.max(across, o.padding * 2 + count * (down ? o.nodeHeight : o.nodeWidth) + (count - 1) * (down ? o.gapY : o.gapX))
    along += partSize + o.gapPart
  }
  const alongTotal = placed.length ? along - o.gapPart + o.padding : o.padding * 2
  const width = down ? alongTotal : across
  const height = down ? across : alongTotal

  const r = (n: number) => Math.round(n * 10) / 10
  const placedEdges: PlacedLineageEdge[] = clean.map((edge) => {
    const a = pos.get(edge.from)!
    const b = pos.get(edge.to)!
    if (down) {
      const x1 = a.x + a.width / 2
      const y1 = a.y + a.height
      const x2 = b.x + b.width / 2
      const y2 = b.y
      const bend = Math.max(o.gapY / 2, Math.abs(y2 - y1) / 2)
      const d = `M ${r(x1)} ${r(y1)} C ${r(x1)} ${r(y1 + bend)}, ${r(x2)} ${r(y2 - bend)}, ${r(x2)} ${r(y2)}`
      // Midpoint of a cubic at t = 0.5.
      const mid = { x: r((x1 + x2) / 2), y: r((y1 + 3 * (y1 + bend) + 3 * (y2 - bend) + y2) / 8) }
      return { edge, d, mid, reversed: back.has(edge) }
    }
    const x1 = a.x + a.width
    const y1 = a.y + a.height / 2
    const x2 = b.x
    const y2 = b.y + b.height / 2
    const bend = Math.max(o.gapX / 2, Math.abs(x2 - x1) / 2)
    const d = `M ${r(x1)} ${r(y1)} C ${r(x1 + bend)} ${r(y1)}, ${r(x2 - bend)} ${r(y2)}, ${r(x2)} ${r(y2)}`
    const mid = { x: r((x1 + 3 * (x1 + bend) + 3 * (x2 - bend) + x2) / 8), y: r((y1 + y2) / 2) }
    return { edge, d, mid, reversed: back.has(edge) }
  })

  return { nodes: placed, edges: placedEdges, width, height }
}

export type LineageAround = {
  nodes: LineageNode[]
  edges: LineageEdge[]
  /** Shown nodes with more upstream beyond the cut (draw a "+" on their left). */
  moreUpstream: string[]
  /** Shown nodes with more downstream beyond the cut (draw a "+" on their right). */
  moreDownstream: string[]
  /** How many hops upstream and downstream exist at all from the focus. */
  reach: { up: number; down: number }
}

/** Breadth-first hop counts from `start` along `next`. */
function hops(start: string, next: Map<string, string[]>): Map<string, number> {
  const dist = new Map([[start, 0]])
  const queue = [start]
  while (queue.length) {
    const v = queue.shift()!
    for (const w of next.get(v) ?? []) if (!dist.has(w)) (dist.set(w, dist.get(v)! + 1), queue.push(w))
  }
  return dist
}

/**
 * The sub-graph within `up` hops upstream and `down` hops downstream of
 * `focusId`, with every edge between the nodes kept, and which kept nodes have
 * more beyond. An unknown focus gives an empty graph.
 */
export function lineageAround(
  focusId: string,
  nodes: LineageNode[],
  edges: LineageEdge[],
  depth: { up: number; down: number },
): LineageAround {
  if (!nodes.some((n) => n.id === focusId)) return { nodes: [], edges: [], moreUpstream: [], moreDownstream: [], reach: { up: 0, down: 0 } }
  const clean = cleanEdges(nodes, edges)
  const preds = new Map<string, string[]>()
  const succs = new Map<string, string[]>()
  for (const e of clean) {
    preds.set(e.to, [...(preds.get(e.to) ?? []), e.from])
    succs.set(e.from, [...(succs.get(e.from) ?? []), e.to])
  }
  const upDist = hops(focusId, preds)
  const downDist = hops(focusId, succs)
  const keep = new Set<string>()
  for (const [id, d] of upDist) if (d <= depth.up) keep.add(id)
  for (const [id, d] of downDist) if (d <= depth.down) keep.add(id)
  const kept = nodes.filter((n) => keep.has(n.id))
  const keptEdges = clean.filter((e) => keep.has(e.from) && keep.has(e.to))
  const moreUpstream = kept.filter((n) => upDist.has(n.id) && (preds.get(n.id) ?? []).some((p) => !keep.has(p))).map((n) => n.id)
  const moreDownstream = kept.filter((n) => downDist.has(n.id) && (succs.get(n.id) ?? []).some((s) => !keep.has(s))).map((n) => n.id)
  return {
    nodes: kept,
    edges: keptEdges,
    moreUpstream,
    moreDownstream,
    reach: { up: Math.max(...upDist.values()), down: Math.max(...downDist.values()) },
  }
}
