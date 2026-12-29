/**
 * Pure geometry and graph helpers for Canvas, PipelineGraph and Whiteboard:
 * edge routing, bounds, snapping, cycle detection and a small layered
 * left-to-right DAG layout. No DOM, so servers and tests get the same answer.
 */

export type Point = { x: number; y: number }
export type Rect = { x: number; y: number; w: number; h: number }
export type EdgeRoute = 'orthogonal' | 'curved'
export type Side = 'top' | 'right' | 'bottom' | 'left'
export type EdgeAxis = 'auto' | 'horizontal' | 'vertical'

export const centre = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

/** The smallest rect holding every rect, or null for none. */
export function boundsOf(rects: Rect[]): Rect | null {
  if (!rects.length) return null
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity
  for (const r of rects) {
    x1 = Math.min(x1, r.x); y1 = Math.min(y1, r.y)
    x2 = Math.max(x2, r.x + r.w); y2 = Math.max(y2, r.y + r.h)
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

export const intersects = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
export const contains = (outer: Rect, inner: Rect) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h
export const snap = (v: number, grid: number) => (grid > 0 ? Math.round(v / grid) * grid : v)

/** A rect from two corners in any order. */
export const rectFrom = (a: Point, b: Point): Rect => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) })

/** A resize handle: an edge (n, e, s, w) or a corner (ne, nw, se, sw). */
export type ResizeHandle = 'n' | 'e' | 's' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
export const RESIZE_HANDLES: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
/** Edges as signed numbers: left can be right of right after a flip. */
export type SignedBox = { left: number; top: number; right: number; bottom: number }

/**
 * Where a box goes when `handle` is dragged to `p`. An edge moves one axis,
 * a corner both. `keepRatio` (Shift) keeps the aspect ratio; `fromCentre`
 * (Alt) moves the opposite side too. Dragging past the opposite side flips
 * (the result's left is then greater than its right); neither side is ever
 * shorter than `min`.
 */
export function resizeBox(box: Rect, handle: ResizeHandle, p: Point, o: { keepRatio?: boolean; fromCentre?: boolean; min?: number } = {}): SignedBox {
  const min = o.min ?? 8
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2
  const hx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0
  const hy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0
  // The fixed point: the opposite side, or the centre.
  const ax = o.fromCentre ? cx : hx > 0 ? box.x : box.x + box.w
  const ay = o.fromCentre ? cy : hy > 0 ? box.y : box.y + box.h
  const k = o.fromCentre ? 2 : 1
  // Signed sizes along the handle's own direction (negative = flipped).
  let sw = hx ? (p.x - ax) * hx * k : box.w
  let sh = hy ? (p.y - ay) * hy * k : box.h
  if (o.keepRatio && box.w > 0 && box.h > 0) {
    if (hx && hy) {
      const s = Math.max(Math.abs(sw) / box.w, Math.abs(sh) / box.h)
      sw = Math.sign(sw || 1) * s * box.w
      sh = Math.sign(sh || 1) * s * box.h
    } else if (hx) sh = (Math.abs(sw) / box.w) * box.h
    else sw = (Math.abs(sh) / box.h) * box.w
  }
  const clamp = (v: number) => (Math.abs(v) < min ? Math.sign(v || 1) * min : v)
  sw = clamp(sw); sh = clamp(sh)
  const span = (h: number, a: number, size: number, c: number, start: number, len: number): [number, number] => {
    if (!h) return o.keepRatio && size !== len ? [c - size / 2, c + size / 2] : [start, start + len]
    if (o.fromCentre) return [c - size / 2, c + size / 2]
    return h > 0 ? [a, a + size] : [a - size, a]
  }
  const [left, right] = span(hx, ax, sw, cx, box.x, box.w)
  const [top, bottom] = span(hy, ay, sh, cy, box.y, box.h)
  return { left, top, right, bottom }
}

/** Map a rect inside `from` to where it goes when `from` becomes `to` (flips included). */
export function scaleRect(r: Rect, from: Rect, to: SignedBox): Rect {
  const fx = (v: number) => to.left + (from.w ? (v - from.x) / from.w : 0) * (to.right - to.left)
  const fy = (v: number) => to.top + (from.h ? (v - from.y) / from.h : 0) * (to.bottom - to.top)
  return rectFrom({ x: fx(r.x), y: fy(r.y) }, { x: fx(r.x + r.w), y: fy(r.y + r.h) })
}

/** The point in the middle of one side of a rect. */
export function portPoint(r: Rect, side: Side): Point {
  switch (side) {
    case 'top': return { x: r.x + r.w / 2, y: r.y }
    case 'bottom': return { x: r.x + r.w / 2, y: r.y + r.h }
    case 'left': return { x: r.x, y: r.y + r.h / 2 }
    case 'right': return { x: r.x + r.w, y: r.y + r.h / 2 }
  }
}

/**
 * Which sides an edge from a to b leaves and enters by. 'auto' picks the axis
 * with the bigger gap between the two boxes; 'horizontal' always joins right
 * to left (a left-to-right graph), 'vertical' bottom to top.
 */
export function edgeSides(a: Rect, b: Rect, axis: EdgeAxis = 'auto'): [Side, Side] {
  const ca = centre(a), cb = centre(b)
  const dx = cb.x - ca.x, dy = cb.y - ca.y
  const hgap = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w))
  const vgap = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h))
  const horizontal = axis === 'horizontal' || (axis === 'auto' && hgap >= vgap)
  if (horizontal) return axis === 'horizontal' || dx >= 0 ? ['right', 'left'] : ['left', 'right']
  return dy >= 0 ? ['bottom', 'top'] : ['top', 'bottom']
}

const OUT: Record<Side, Point> = { top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }

/** An edge's path, with what labels, badges and handles need. */
export type EdgeGeometry = {
  d: string
  /** The point halfway along, for a label. */
  mid: Point
  start: Point
  end: Point
  /** The point a fraction t (0 at the start, 1 at the end) along the path. */
  at: (t: number) => Point
  /** The unit direction of the path at t. */
  tangent: (t: number) => Point
  /** Curved routes: the unit vector a positive `bend` moves the curve along (left of the way it runs). */
  normal: Point
  /** Curved routes: the halfway point with no bend, so a drag can be turned back into a bend (see bendAt). */
  baseMid: Point
  /** Curved routes: turns how far the halfway point has moved along `normal` back into a bend. */
  unbend?: (offset: number) => number
}

const cubic = (p: Point, c1: Point, c2: Point, q: Point) => (t: number): Point => {
  const u = 1 - t
  return { x: u * u * u * p.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * q.x, y: u * u * u * p.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * q.y }
}

/** A point a fraction along a polyline, by length. */
const along = (pts: Point[]) => {
  const lens = pts.slice(1).map((q, i) => Math.hypot(q.x - pts[i].x, q.y - pts[i].y))
  const total = lens.reduce((a, b) => a + b, 0)
  return (t: number): Point => {
    let left = Math.min(1, Math.max(0, t)) * total
    for (let i = 0; i < lens.length; i++) {
      if (left <= lens[i] || i === lens.length - 1) {
        const k = lens[i] ? left / lens[i] : 0
        return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * k, y: pts[i].y + (pts[i + 1].y - pts[i].y) * k }
      }
      left -= lens[i]
    }
    return pts[0]
  }
}

const unit = (v: Point): Point => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l } }
const tangentOf = (at: (t: number) => Point) => (t: number) => {
  const a = at(Math.max(0, t - 0.01)), b = at(Math.min(1, t + 0.01))
  return unit({ x: b.x - a.x, y: b.y - a.y })
}

export type EdgePathOptions = {
  /** Curved routes: how far the curve bows from its natural line, in canvas units; positive is left of the way it runs. Default 0. */
  bend?: number
}

/**
 * An SVG path from rect a to rect b. Orthogonal routes run in straight
 * segments with one bend in the middle (or round the back when b is behind a);
 * curved routes are a cubic Bézier leaving and entering square to the sides,
 * bowed sideways by `bend`. When a and b are the same object, a loop off its top
 * right corner (selfLoopPath). Returns the path, the point halfway along (for a
 * label) and functions for points and directions along it.
 */
export function edgePath(a: Rect, b: Rect, route: EdgeRoute = 'orthogonal', axis: EdgeAxis = 'auto', options: EdgePathOptions = {}): EdgeGeometry {
  if (a === b) return selfLoopPath(a, options.bend)
  const [sa, sb] = edgeSides(a, b, axis)
  const p = portPoint(a, sa), q = portPoint(b, sb)
  const r = (n: number) => Math.round(n * 10) / 10
  if (route === 'curved') {
    const bend = options.bend ?? 0
    const dist = Math.max(40, Math.hypot(q.x - p.x, q.y - p.y) / 2)
    // A bend moves the curve's middle square to the way the unbent curve runs
    // there, towards the left of p → q (y down: (dy, -dx)). Square to the
    // middle, not to the chord: between diagonal nodes the curve is an S whose
    // middle runs nearly along the chord's normal, so A→B and B→A bent along
    // that normal slid along each other and looked crossed (FB-082).
    const b1 = { x: p.x + OUT[sa].x * dist, y: p.y + OUT[sa].y * dist }
    const b2 = { x: q.x + OUT[sb].x * dist, y: q.y + OUT[sb].y * dist }
    const run = unit({ x: q.x - p.x + b2.x - b1.x, y: q.y - p.y + b2.y - b1.y })
    const left = { x: q.y - p.y, y: -(q.x - p.x) }
    const square = { x: run.y, y: -run.x }
    const normal = square.x * left.x + square.y * left.y < 0 ? { x: -square.x, y: -square.y } : square
    // The ends slide a quarter of the bend along their sides (the two sides
    // are parallel), the same way, but stay on the node.
    const side = OUT[sa].x !== 0 ? { x: 0, y: Math.sign(normal.y) || 1 } : { x: Math.sign(normal.x) || 1, y: 0 }
    const sideLen = side.x !== 0 ? Math.min(a.w, b.w) : Math.min(a.h, b.h)
    const cap = Math.max(0, sideLen / 2 - 6)
    const end = Math.sign(bend) * Math.min(Math.abs(bend) / 4, cap)
    // How far the ends' slide moves the middle along normal.
    const endPull = side.x * normal.x + side.y * normal.y
    const p1 = { x: p.x + side.x * end, y: p.y + side.y * end }
    const q1 = { x: q.x + side.x * end, y: q.y + side.y * end }
    const c1 = { x: b1.x + normal.x * bend, y: b1.y + normal.y * bend }
    const c2 = { x: b2.x + normal.x * bend, y: b2.y + normal.y * bend }
    const at = cubic(p1, c1, c2, q1)
    const mid = at(0.5)
    // Halfway, the control points count 3/4 and the ends 1/4.
    // The middle also moves a little along the curve; baseMid takes it all, so a drag maps back exactly.
    const baseMid = cubic(p, b1, b2, q)(0.5)
    const k = 0.75 + 0.25 * endPull / 4
    const unbend = (offset: number) => Math.abs(offset) <= cap * 4 * k ? offset / k : (offset - Math.sign(offset) * cap * 0.25 * endPull) / 0.75
    return { d: `M${r(p1.x)},${r(p1.y)} C${r(c1.x)},${r(c1.y)} ${r(c2.x)},${r(c2.y)} ${r(q1.x)},${r(q1.y)}`, mid, start: p1, end: q1, at, tangent: tangentOf(at), normal, baseMid, unbend }
  }
  const poly = (pts: Point[], mid: Point, d: string): EdgeGeometry => {
    const at = along(pts)
    return { d, mid, start: p, end: q, at, tangent: tangentOf(at), normal: unit({ x: q.y - p.y, y: -(q.x - p.x) }), baseMid: mid }
  }
  if (sa === 'right' || sa === 'left') {
    const dir = OUT[sa].x
    if ((q.x - p.x) * dir >= 16) {
      const mx = (p.x + q.x) / 2
      return poly([p, { x: mx, y: p.y }, { x: mx, y: q.y }, q], { x: mx, y: (p.y + q.y) / 2 }, `M${r(p.x)},${r(p.y)} H${r(mx)} V${r(q.y)} H${r(q.x)}`)
    }
    const ox = p.x + dir * 16, ix = q.x - dir * 16, my = (p.y + q.y) / 2
    return poly([p, { x: ox, y: p.y }, { x: ox, y: my }, { x: ix, y: my }, { x: ix, y: q.y }, q], { x: (ox + ix) / 2, y: my }, `M${r(p.x)},${r(p.y)} H${r(ox)} V${r(my)} H${r(ix)} V${r(q.y)} H${r(q.x)}`)
  }
  const my = (p.y + q.y) / 2
  return poly([p, { x: p.x, y: my }, { x: q.x, y: my }, q], { x: (p.x + q.x) / 2, y: my }, `M${r(p.x)},${r(p.y)} V${r(my)} H${r(q.x)} V${r(q.y)}`)
}

/**
 * An edge through fixed corner points (FB-312): straight runs from a's port,
 * through each point in turn, into b's port. A layout that knows where the
 * nodes sit (layeredLayout's `routes`) uses it to send a line round nodes
 * instead of through them.
 */
export function viaPath(a: Rect, b: Rect, via: Point[], axis: EdgeAxis = 'auto'): EdgeGeometry {
  const [sa, sb] = edgeSides(a, b, axis)
  const p = portPoint(a, sa), q = portPoint(b, sb)
  const pts = [p, ...via, q].filter((pt, i, all) => i === 0 || pt.x !== all[i - 1].x || pt.y !== all[i - 1].y)
  const r = (n: number) => Math.round(n * 10) / 10
  const at = along(pts)
  const mid = at(0.5)
  return { d: `M${r(p.x)},${r(p.y)} ${pts.slice(1).map((pt) => `L${r(pt.x)},${r(pt.y)}`).join(' ')}`, mid, start: p, end: q, at, tangent: tangentOf(at), normal: unit({ x: q.y - p.y, y: -(q.x - p.x) }), baseMid: mid }
}

/**
 * An edge from a node to itself: a loop leaving the top side near the right
 * and coming back into the right side near the top. `bend` makes it bigger
 * (default 0: a 48-unit loop).
 */
export function selfLoopPath(r: Rect, bend = 0): EdgeGeometry {
  const size = Math.max(24, 48 + bend)
  const p = { x: r.x + r.w - Math.min(24, r.w / 3), y: r.y }
  const q = { x: r.x + r.w, y: r.y + Math.min(16, r.h / 3) }
  const c1 = { x: p.x, y: p.y - size }
  const c2 = { x: q.x + size, y: q.y }
  const at = cubic(p, c1, c2, q)
  const rd = (n: number) => Math.round(n * 10) / 10
  const normal = unit({ x: 1, y: -1 })
  const mid = at(0.5)
  return { d: `M${rd(p.x)},${rd(p.y)} C${rd(c1.x)},${rd(c1.y)} ${rd(c2.x)},${rd(c2.y)} ${rd(q.x)},${rd(q.y)}`, mid, start: p, end: q, at, tangent: tangentOf(at), normal, baseMid: { x: mid.x - normal.x * bend * 0.75, y: mid.y - normal.y * bend * 0.75 } }
}

/** The bend that puts a curved edge's halfway point nearest `p` (for a drag handle): rounded to whole units. */
export function bendAt(g: Pick<EdgeGeometry, 'normal' | 'baseMid' | 'unbend'>, p: Point): number {
  const offset = (p.x - g.baseMid.x) * g.normal.x + (p.y - g.baseMid.y) * g.normal.y
  return Math.round(g.unbend ? g.unbend(offset) : offset / 0.75)
}

/* ---- Graphs -------------------------------------------------------------- */

type Link = { from: string; to: string }

/** A path of ids from `from` to `to` following edges, or null when there is none. */
export function findPath(edges: Link[], from: string, to: string): string[] | null {
  const out = new Map<string, string[]>()
  for (const e of edges) out.set(e.from, [...(out.get(e.from) ?? []), e.to])
  const prev = new Map<string, string>([[from, '']])
  const queue = [from]
  while (queue.length) {
    const n = queue.shift()!
    if (n === to) {
      const path = [n]
      let p = prev.get(n)!
      while (p) { path.unshift(p); p = prev.get(p)! }
      return path
    }
    for (const m of out.get(n) ?? []) if (!prev.has(m)) { prev.set(m, n); queue.push(m) }
  }
  return null
}

/**
 * Would adding from → to make a cycle? Returns the existing path from `to`
 * back to `from` that the new edge would close (to … from), or null if it's safe.
 * An edge to itself is a cycle of one: [from].
 */
export function cycleThrough(edges: Link[], from: string, to: string): string[] | null {
  if (from === to) return [from]
  return findPath(edges, to, from)
}

/** Every id upstream (ancestors) or downstream (descendants) of `id`, not including it. */
export function lineage(edges: Link[], id: string, direction: 'up' | 'down'): Set<string> {
  const next = new Map<string, string[]>()
  for (const e of edges) {
    const [a, b] = direction === 'down' ? [e.from, e.to] : [e.to, e.from]
    next.set(a, [...(next.get(a) ?? []), b])
  }
  const seen = new Set<string>()
  const stack = [id]
  while (stack.length) for (const m of next.get(stack.pop()!) ?? []) if (!seen.has(m) && m !== id) { seen.add(m); stack.push(m) }
  return seen
}

/**
 * Topological waves: ids grouped so that everything in a wave depends only on
 * earlier waves (among `ids`). Edges to or from ids outside the set are ignored.
 * A cycle among them ends up in the last wave rather than looping.
 */
export function topoWaves(edges: Link[], ids: string[]): string[][] {
  const set = new Set(ids)
  const indeg = new Map(ids.map((i) => [i, 0]))
  const out = new Map<string, string[]>()
  for (const e of edges) if (set.has(e.from) && set.has(e.to) && e.from !== e.to) {
    indeg.set(e.to, indeg.get(e.to)! + 1)
    out.set(e.from, [...(out.get(e.from) ?? []), e.to])
  }
  const waves: string[][] = []
  let current = ids.filter((i) => indeg.get(i) === 0)
  const done = new Set<string>()
  while (current.length) {
    waves.push(current)
    current.forEach((i) => done.add(i))
    const next: string[] = []
    for (const i of current) for (const m of out.get(i) ?? []) {
      indeg.set(m, indeg.get(m)! - 1)
      if (indeg.get(m) === 0) next.push(m)
    }
    current = next
  }
  const rest = ids.filter((i) => !done.has(i))
  if (rest.length) waves.push(rest)
  return waves
}

/* ---- Layered layout ------------------------------------------------------ */

export type LayoutInput = { id: string; group?: string; w?: number; h?: number }
export type LayoutDirection = 'down' | 'right'
export type LayoutOptions = {
  /**
   * Which way the layers run. 'down' (default): sources at the top, each layer
   * a row below the one it is built from. 'right': layers as columns, left to
   * right. Noodle's rule is top to bottom; 'right' is for a caller that turns
   * the result itself (the Mermaid importer does).
   */
  direction?: LayoutDirection
  /** Default node size. */
  nodeWidth?: number
  nodeHeight?: number
  /**
   * Horizontal and vertical space between nodes. Going 'down', gapY is between
   * rows (layers, default 56) and gapX between nodes in a row (default 24);
   * going 'right', gapX is between columns (72) and gapY within a column (20).
   */
  gapX?: number
  gapY?: number
  /** Space reserved above a group's nodes for its label, and around them. */
  groupHeader?: number
  groupPadding?: number
  /** Space between stacked groups. */
  groupGap?: number
  /**
   * Going 'down', the most nodes of one group side by side in a row (default
   * 8). A fuller row wraps onto more lines inside its layer, so a pipeline
   * with 98 sources reads down the page instead of off its side; lines from
   * a wrapped row run round the nodes (`routes`). 0 never wraps. Ignored
   * going 'right'.
   */
  wrap?: number
}
export type LayoutResult = {
  nodes: Map<string, Rect & { layer: number }>
  groups: Map<string, Rect>
  bounds: Rect
  /**
   * Corner points for edges that would otherwise cross nodes, keyed
   * `${from}>${to}`: those leaving or entering a wrapped row. Pass them to
   * the edge's `via`. Other edges route themselves.
   */
  routes: Map<string, Point[]>
}

/**
 * A layered top-to-bottom layout for a DAG (Sugiyama, small): each node's
 * layer (row) is its longest path from a source; nodes in a layer are ordered
 * by the average place of their neighbours, swept a few times to cut
 * crossings. Groups are kept together and drawn as boxes: each group takes a
 * band down the rows it spans, packed rightwards so boxes never overlap.
 * `direction: 'right'` turns it: layers become columns and groups pack
 * downwards. Cycles are tolerated (the back edge is ignored for layering).
 */
export function layeredLayout(nodes: LayoutInput[], edges: Link[], options: LayoutOptions = {}): LayoutResult {
  const { direction = 'down', nodeWidth = 220, nodeHeight = 84, groupHeader = 32, groupPadding = 14, groupGap = 28 } = options
  const { gapX = direction === 'down' ? 24 : 72, gapY = direction === 'down' ? 56 : 20, wrap = 8 } = options
  const ids = nodes.map((n) => n.id)
  const known = new Set(ids)
  const links = edges.filter((e) => known.has(e.from) && known.has(e.to) && e.from !== e.to)

  // Layers: longest path from a source, over the acyclic part.
  const layer = new Map<string, number>(ids.map((i) => [i, 0]))
  const waves = topoWaves(links, ids)
  const order = waves.flat()
  const pos = new Map(order.map((id, i) => [id, i]))
  for (const id of order) for (const e of links) if (e.from === id && pos.get(e.to)! > pos.get(id)!) layer.set(e.to, Math.max(layer.get(e.to)!, layer.get(id)! + 1))
  // Pull sources forward, next to their first consumer, so a lone source doesn't sit far from it.
  for (const id of [...order].reverse()) {
    const outs = links.filter((e) => e.from === id).map((e) => layer.get(e.to)!)
    const ins = links.some((e) => e.to === id)
    if (!ins && outs.length) layer.set(id, Math.max(layer.get(id)!, Math.min(...outs) - 1))
  }

  const groupOf = new Map(nodes.map((n) => [n.id, n.group ?? `\u0000${n.id}`]))
  const groupKeys = [...new Set(nodes.map((n) => groupOf.get(n.id)!))]

  // Order within layers by barycentre, sweeping left→right then right→left.
  const nLayers = Math.max(0, ...layer.values()) + 1
  const columns: string[][] = Array.from({ length: nLayers }, () => [])
  for (const id of order) columns[layer.get(id)!].push(id)
  const rank = new Map<string, number>()
  const setRanks = () => columns.forEach((c) => c.forEach((id, i) => rank.set(id, i)))
  setRanks()
  const groupRank = new Map(groupKeys.map((g, i) => [g, i]))
  for (let sweep = 0; sweep < 4; sweep++) {
    const down = sweep % 2 === 0
    const range = down ? [...columns.keys()].slice(1) : [...columns.keys()].reverse().slice(1)
    for (const l of range) {
      const neighbours = (id: string) => links.filter((e) => (down ? e.to === id && layer.get(e.from) === l - 1 : e.from === id && layer.get(e.to) === l + 1)).map((e) => rank.get(down ? e.from : e.to)!)
      const bary = new Map(columns[l].map((id) => {
        const ns = neighbours(id)
        return [id, ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : rank.get(id)!]
      }))
      columns[l].sort((a, b) => bary.get(a)! - bary.get(b)!)
      setRanks()
    }
    // Rank groups by the mean rank of their members, so related groups sit near each other.
    const means = groupKeys.map((g) => {
      const members = ids.filter((i) => groupOf.get(i) === g)
      return [g, members.reduce((s, i) => s + rank.get(i)!, 0) / members.length] as const
    })
    means.sort((a, b) => a[1] - b[1]).forEach(([g], i) => groupRank.set(g, i))
    for (const c of columns) c.sort((a, b) => groupRank.get(groupOf.get(a)!)! - groupRank.get(groupOf.get(b)!)! || rank.get(a)! - rank.get(b)!)
    setRanks()
  }

  const sizeOf = new Map(nodes.map((n) => [n.id, { w: n.w ?? nodeWidth, h: n.h ?? nodeHeight }]))
  const maxW = Math.max(...nodes.map((n) => n.w ?? nodeWidth), nodeWidth)
  const maxH = Math.max(...nodes.map((n) => n.h ?? nodeHeight), nodeHeight)
  const out = new Map<string, Rect & { layer: number }>()
  const groups = new Map<string, Rect>()
  const routes = new Map<string, Point[]>()
  const sortedGroups = [...groupKeys].sort((a, b) => groupRank.get(a)! - groupRank.get(b)!)
  const span = (g: string) => {
    const members = ids.filter((i) => groupOf.get(i) === g)
    const ls = members.map((i) => layer.get(i)!)
    const l1 = Math.min(...ls), l2 = Math.max(...ls)
    const most = Math.max(...Array.from({ length: l2 - l1 + 1 }, (_, k) => members.filter((i) => layer.get(i) === l1 + k).length))
    return { members, l1, l2, most, boxed: !g.startsWith('\u0000') }
  }

  if (direction === 'down') {
    // Layers are rows, top to bottom. Each group spans [min layer, max layer] as a
    // band down the rows, as wide as its fullest row (up to `wrap` nodes), packed
    // rightwards. A group's row with more than `wrap` nodes wraps onto more lines.
    const colW = maxW + gapX
    const per = wrap > 0 ? Math.floor(wrap) : Infinity
    const lineGap = Math.max(24, Math.round(gapY / 2))
    const anyBoxed = sortedGroups.some((g) => !g.startsWith('\u0000'))
    const rowOf = (l: number, g: string) => columns[l].filter((i) => groupOf.get(i) === g)
    // How many lines each layer takes: its most-wrapped group's.
    const lines = Array.from({ length: nLayers }, (_, l) => Math.max(1, ...sortedGroups.map((g) => Math.ceil(rowOf(l, g).length / per))))
    const layerH = (l: number) => lines[l] * maxH + (lines[l] - 1) * lineGap
    // Each row is pushed down by a group header and padding, so a box ending in
    // one row never meets a box starting in the next.
    const tops = [0]
    for (let l = 1; l < nLayers; l++) tops.push(tops[l - 1] + layerH(l - 1) + gapY + (anyBoxed ? groupHeader + groupPadding : 0))
    const rowTop = (l: number) => tops[l]
    const nodeTop = (l: number, line: number) => rowTop(l) + (anyBoxed ? groupHeader : 0) + line * (maxH + lineGap)
    // Where each node sits in its group's row: [line, lines in that row].
    const placeOf = new Map<string, [number, number]>()
    const right = new Array(nLayers).fill(0)
    for (const g of sortedGroups) {
      const { members, l1, l2, most, boxed } = span(g)
      const across = Math.min(most, per)
      let left = 0
      for (let l = l1; l <= l2; l++) left = Math.max(left, right[l])
      const inner = left + (boxed ? groupPadding : 0)
      for (let l = l1; l <= l2; l++) {
        const row = rowOf(l, g)
        const n = Math.ceil(row.length / per)
        row.forEach((id, k) => {
          const line = Math.floor(k / per), at = k % per
          const onLine = Math.min(per, row.length - line * per)
          const offset = ((across - onLine) * colW) / 2
          const s = sizeOf.get(id)!
          out.set(id, { x: inner + offset + at * colW, y: nodeTop(l, line), w: s.w, h: s.h, layer: l })
          placeOf.set(id, [line, n])
        })
      }
      const width = (boxed ? groupPadding * 2 : 0) + across * colW - gapX
      if (boxed) {
        const bottom = Math.max(...members.map((i) => out.get(i)!.y + out.get(i)!.h))
        groups.set(g, { x: left, y: rowTop(l1), w: width, h: bottom + groupPadding - rowTop(l1) })
      }
      for (let l = l1; l <= l2; l++) right[l] = left + width + (boxed ? groupGap : gapX)
    }
    // Lines from a wrapped row would cross the lines of nodes below or above it:
    // send them down the gap to the node's right instead. They leave the row in
    // the space below the layer and enter the next the same way round.
    if (lines.some((n) => n > 1)) {
      const gapBelow = (l: number) => (rowTop(l) + (anyBoxed ? groupHeader : 0) + layerH(l) + (anyBoxed ? groupPadding : 0) + rowTop(l + 1)) / 2
      for (const e of links) {
        const a = out.get(e.from)!, b = out.get(e.to)!
        if (b.layer <= a.layer) continue
        const [la, na] = placeOf.get(e.from)!, [lb] = placeOf.get(e.to)!
        const outBuried = la < na - 1, inBuried = lb > 0
        if (!outBuried && !inBuried) continue
        const px = a.x + a.w / 2, qx = b.x + b.w / 2, y = gapBelow(a.layer)
        const pts: Point[] = []
        if (outBuried) {
          const y1 = a.y + a.h + lineGap / 2, gx = a.x + a.w + gapX / 2
          pts.push({ x: px, y: y1 }, { x: gx, y: y1 }, { x: gx, y })
        } else pts.push({ x: px, y })
        if (inBuried) {
          const y2 = b.y - lineGap / 2, gx = b.x + b.w + gapX / 2
          pts.push({ x: gx, y }, { x: gx, y: y2 }, { x: qx, y: y2 })
        } else pts.push({ x: qx, y })
        routes.set(`${e.from}>${e.to}`, pts)
      }
    }
  } else {
    // Layers are columns, left to right. Bands: each group spans [min layer, max
    // layer] and is as tall as its fullest column, packed downwards.
    const rowH = maxH + gapY
    const colW = maxW + gapX
    const bottom = new Array(nLayers).fill(0)
    for (const g of sortedGroups) {
      const { members, l1, l2, most: rows, boxed } = span(g)
      let top = 0
      for (let l = l1; l <= l2; l++) top = Math.max(top, bottom[l])
      const inner = top + (boxed ? groupHeader : 0)
      for (let l = l1; l <= l2; l++) {
        const col = columns[l].filter((i) => groupOf.get(i) === g)
        const offset = ((rows - col.length) * rowH) / 2
        col.forEach((id, k) => {
          const s = sizeOf.get(id)!
          out.set(id, { x: l * colW + (boxed ? groupPadding : 0), y: inner + offset + k * rowH, w: s.w, h: s.h, layer: l })
        })
      }
      const height = (boxed ? groupHeader + groupPadding : 0) + rows * rowH - gapY
      if (boxed) groups.set(g, { x: l1 * colW, y: top, w: (l2 - l1) * colW + Math.max(...members.map((i) => sizeOf.get(i)!.w)) + groupPadding * 2, h: height })
      for (let l = l1; l <= l2; l++) bottom[l] = top + height + (boxed ? groupGap : gapY)
    }
    // A boxed group is wider than its column by its padding: shift later columns right to make room.
    if (groups.size) {
      const shift = (l: number) => l * groupPadding * 2
      for (const [id, r] of out) out.set(id, { ...r, x: r.x + shift(r.layer) })
      for (const [g, r] of groups) {
        const members = ids.filter((i) => groupOf.get(i) === g).map((i) => layer.get(i)!)
        const l1 = Math.min(...members), l2 = Math.max(...members)
        groups.set(g, { ...r, x: r.x + shift(l1), w: r.w + shift(l2) - shift(l1) })
      }
    }
  }
  return { nodes: out, groups, routes, bounds: boundsOf([...out.values(), ...groups.values()]) ?? { x: 0, y: 0, w: 0, h: 0 } }
}

/** Aligns rects along one edge or centre line. */
export function alignRects<T extends Rect>(items: T[], how: 'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom'): T[] {
  const b = boundsOf(items)
  if (!b || items.length < 2) return items
  return items.map((r) => {
    switch (how) {
      case 'left': return { ...r, x: b.x }
      case 'centre': return { ...r, x: b.x + (b.w - r.w) / 2 }
      case 'right': return { ...r, x: b.x + b.w - r.w }
      case 'top': return { ...r, y: b.y }
      case 'middle': return { ...r, y: b.y + (b.h - r.h) / 2 }
      case 'bottom': return { ...r, y: b.y + b.h - r.h }
    }
  })
}

/** Spaces rects evenly between the first and last along an axis (equal gaps). */
export function distributeRects<T extends Rect>(items: T[], axis: 'horizontal' | 'vertical'): T[] {
  if (items.length < 3) return items
  const [p, s] = axis === 'horizontal' ? (['x', 'w'] as const) : (['y', 'h'] as const)
  const sorted = [...items].sort((a, b) => a[p] - b[p])
  const first = sorted[0], last = sorted[sorted.length - 1]
  const total = sorted.reduce((n, r) => n + r[s], 0)
  const gap = (last[p] + last[s] - first[p] - total) / (sorted.length - 1)
  let at = first[p]
  const placed = new Map<T, number>()
  for (const r of sorted) { placed.set(r, at); at += r[s] + gap }
  return items.map((r) => ({ ...r, [p]: Math.round(placed.get(r)!) }))
}
