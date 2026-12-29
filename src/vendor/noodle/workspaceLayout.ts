/**
 * Workspace's split document area (FB-072), as data: a tree of splits whose
 * leaves are groups of tabs. Pure functions, so an app can save a layout,
 * restore it, and check it on the server the same way the template does.
 *
 *   { focused: 'g2', root: { kind: 'split', direction: 'row', sizes: [50, 50], children: [
 *       { kind: 'group', id: 'g1', tabs: ['runs', 'limits'], active: 'runs' },
 *       { kind: 'group', id: 'g2', tabs: ['runs'], active: 'runs' } ] } }
 *
 * The same document may sit in two groups: two views of one document (one
 * dirty state, one save). A group with no tabs is removed, unless it is the
 * only one. A split always has two or more children, never a child split of
 * its own direction, and `sizes` (percentages, one per child) adding to 100.
 */

/** One split of the document area: its own tab strip, and the tab it shows. */
export type WorkspaceGroup = { kind: 'group'; id: string; tabs: string[]; active: string | null }
/** Splits side by side (`row`) or stacked (`column`), with their sizes in percent. */
export type WorkspaceSplit = { kind: 'split'; direction: 'row' | 'column'; children: WorkspaceLayoutNode[]; sizes?: number[] }
export type WorkspaceLayoutNode = WorkspaceGroup | WorkspaceSplit
/** The whole document area: the tree, and the group that has focus (whose tab is `active`). */
export type WorkspaceLayout = { root: WorkspaceLayoutNode; focused: string }
/** Where a new split goes, beside a group. */
export type WorkspaceSplitSide = 'left' | 'right' | 'up' | 'down'

/** Most splits the document area holds (2 × 2). */
export const WORKSPACE_MAX_SPLITS = 4

/** The groups in reading order: left to right, top to bottom. */
export function workspaceGroups(layout: WorkspaceLayout | WorkspaceLayoutNode): WorkspaceGroup[] {
  const node = 'root' in layout ? layout.root : layout
  return node.kind === 'group' ? [node] : node.children.flatMap((c) => workspaceGroups(c))
}

/** A stable id for a node: a group's own id, or a split's first group's id. */
export function workspaceNodeId(node: WorkspaceLayoutNode): string {
  return node.kind === 'group' ? node.id : `split-${workspaceNodeId(node.children[0])}`
}

const even = (n: number) => Array.from({ length: n }, () => 100 / n)
const fit = (sizes: number[] | undefined, n: number) => {
  if (!sizes || sizes.length !== n || sizes.some((s) => !(s > 0))) return even(n)
  const sum = sizes.reduce((a, b) => a + b, 0)
  return sizes.map((s) => (s / sum) * 100)
}

/** Makes a node obey the rules above (empty groups out, single-child splits gone, same-direction splits merged). */
function tidy(node: WorkspaceLayoutNode): WorkspaceLayoutNode {
  if (node.kind === 'group') return node
  const sizes0 = fit(node.sizes, node.children.length)
  const kids: WorkspaceLayoutNode[] = []
  const sizes: number[] = []
  node.children.forEach((c0, i) => {
    const c = tidy(c0)
    if (c.kind === 'group' && c.tabs.length === 0) return
    if (c.kind === 'split' && c.direction === node.direction) {
      const inner = fit(c.sizes, c.children.length)
      c.children.forEach((cc, j) => { kids.push(cc); sizes.push((sizes0[i] * inner[j]) / 100) })
      return
    }
    kids.push(c)
    sizes.push(sizes0[i])
  })
  if (kids.length === 0) {
    const first = workspaceGroups(node)[0]
    return { ...first, tabs: [], active: null }
  }
  if (kids.length === 1) return kids[0]
  return { kind: 'split', direction: node.direction, children: kids, sizes: fit(sizes, kids.length) }
}

function mapGroups(node: WorkspaceLayoutNode, f: (g: WorkspaceGroup) => WorkspaceLayoutNode): WorkspaceLayoutNode {
  return node.kind === 'group' ? f(node) : { ...node, children: node.children.map((c) => mapGroups(c, f)) }
}

/** Tidies a layout and keeps each group's active tab, and the focus, on something that exists. */
export function tidyWorkspaceLayout(layout: WorkspaceLayout): WorkspaceLayout {
  const root = tidy(mapGroups(layout.root, (g) => {
    const tabs = [...new Set(g.tabs)]
    return { ...g, tabs, active: g.active && tabs.includes(g.active) ? g.active : tabs[0] ?? null }
  }))
  const groups = workspaceGroups(root)
  return { root, focused: groups.some((g) => g.id === layout.focused) ? layout.focused : groups[0].id }
}

/** One group holding every open document: the layout before anything is split. */
export function singleWorkspaceLayout(open: string[], active: string | null, id = 'g1'): WorkspaceLayout {
  return { root: { kind: 'group', id, tabs: [...open], active: active && open.includes(active) ? active : open[0] ?? null }, focused: id }
}

/**
 * Fits a layout (saved, restored or the app's own) to the documents that are
 * open: tabs no longer open go, documents open but in no group join the
 * focused group, and `active` is shown and focused. With no layout, one group.
 */
export function reconcileWorkspaceLayout(layout: WorkspaceLayout | null | undefined, open: string[], active: string | null): WorkspaceLayout {
  if (!layout || !isWorkspaceLayout(layout)) return singleWorkspaceLayout(open, active)
  const isOpen = new Set(open)
  const kept = mapGroups(layout.root, (g) => ({ ...g, tabs: g.tabs.filter((t) => isOpen.has(t)) }))
  const placed = new Set(workspaceGroups(kept).flatMap((g) => g.tabs))
  const missing = open.filter((x) => !placed.has(x))
  const focusedId = workspaceGroups(kept).some((g) => g.id === layout.focused) ? layout.focused : workspaceGroups(kept)[0].id
  // Tidy first, so a group emptied above is gone before missing documents look for a home.
  let next = tidyWorkspaceLayout({ root: kept, focused: focusedId })
  if (missing.length) next = updateGroup(next, next.focused, (g) => ({ ...g, tabs: [...g.tabs, ...missing] }))
  if (active && isOpen.has(active)) {
    const groups = workspaceGroups(next)
    const home = groups.find((g) => g.id === next.focused && g.tabs.includes(active)) ?? groups.find((g) => g.tabs.includes(active))
    if (home) next = updateGroup({ ...next, focused: home.id }, home.id, (g) => ({ ...g, active }))
  }
  return next
}

/** The open documents, in the order given, then any the layout adds. */
export function workspaceOpenDocuments(layout: WorkspaceLayout, order: string[] = []): string[] {
  const inLayout = new Set(workspaceGroups(layout).flatMap((g) => g.tabs))
  const kept = order.filter((x) => inLayout.has(x))
  const seen = new Set(kept)
  for (const g of workspaceGroups(layout)) for (const t of g.tabs) if (!seen.has(t)) { seen.add(t); kept.push(t) }
  return kept
}

/** The focused group's shown tab: what Workspace reports as `active`. */
export function workspaceActiveDocument(layout: WorkspaceLayout): string | null {
  return workspaceGroups(layout).find((g) => g.id === layout.focused)?.active ?? null
}

/** Changes one group, then tidies. */
export function updateGroup(layout: WorkspaceLayout, gid: string, f: (g: WorkspaceGroup) => WorkspaceGroup): WorkspaceLayout {
  return tidyWorkspaceLayout({ ...layout, root: mapGroups(layout.root, (g) => (g.id === gid ? f(g) : g)) })
}

function freshId(layout: WorkspaceLayout) {
  const used = new Set(workspaceGroups(layout).map((g) => g.id))
  let n = used.size + 1
  while (used.has(`g${n}`)) n++
  return `g${n}`
}

/** Takes a tab out of a group; focus moves to a neighbour when that empties the group. */
export function removeWorkspaceTab(layout: WorkspaceLayout, gid: string, fid: string): WorkspaceLayout {
  const groups = workspaceGroups(layout)
  const at = groups.findIndex((g) => g.id === gid)
  const g = groups[at]
  if (!g) return layout
  const i = g.tabs.indexOf(fid)
  const tabs = g.tabs.filter((t) => t !== fid)
  const active = g.active === fid ? tabs[Math.min(i, tabs.length - 1)] ?? null : g.active
  const emptied = tabs.length === 0 && groups.length > 1
  const focused = emptied && layout.focused === gid ? (groups[at - 1] ?? groups[at + 1]).id : layout.focused
  return updateGroup({ ...layout, focused }, gid, (x) => ({ ...x, tabs, active }))
}

/**
 * Puts a tab in a group, shows it and focuses the group. `index` is its place
 * among the group's other tabs (the end when left out); a tab already there
 * stays where it is unless `index` is given.
 */
export function addWorkspaceTab(layout: WorkspaceLayout, gid: string, fid: string, index?: number): WorkspaceLayout {
  return updateGroup({ ...layout, focused: gid }, gid, (g) => ({ ...g, tabs: placeTab(g.tabs, fid, index), active: fid }))
}

function placeTab(tabs0: string[], fid: string, index?: number) {
  if (index === undefined && tabs0.includes(fid)) return tabs0
  const tabs = tabs0.filter((t) => t !== fid)
  tabs.splice(index === undefined ? tabs.length : Math.max(0, Math.min(index, tabs.length)), 0, fid)
  return tabs
}

/**
 * A new group beside `gid` on `side`, holding `fid`, focused. `move` takes
 * the tab out of where it was (`from`, default `gid`); otherwise the new group
 * is a second view of the same document. Null when there is no room (four
 * splits) or nothing would change.
 */
export function splitWorkspaceGroup(layout: WorkspaceLayout, gid: string, side: WorkspaceSplitSide, fid: string, move?: { from: string }): WorkspaceLayout | null {
  const groups = workspaceGroups(layout)
  if (!groups.some((g) => g.id === gid)) return null
  const from = move ? groups.find((g) => g.id === move.from) : undefined
  if (move && !from?.tabs.includes(fid)) return null
  // Moving the only tab of a group beside itself would leave the layout as it was.
  const leavesEmpty = !!from && from.tabs.length === 1
  if (leavesEmpty && from.id === gid) return null
  if (groups.length - (leavesEmpty ? 1 : 0) >= WORKSPACE_MAX_SPLITS) return null
  const id = freshId(layout)
  const fresh: WorkspaceGroup = { kind: 'group', id, tabs: [fid], active: fid }
  const direction = side === 'left' || side === 'right' ? 'row' : 'column'
  const before = side === 'left' || side === 'up'
  let root = mapGroups(layout.root, (g) => (g.id === gid ? { kind: 'split', direction, children: before ? [fresh, g] : [g, fresh], sizes: [50, 50] } : g))
  if (from) root = mapGroups(root, (g) => {
    if (g.id !== from.id) return g
    const tabs = g.tabs.filter((t) => t !== fid)
    const i = g.tabs.indexOf(fid)
    return { ...g, tabs, active: g.active === fid ? tabs[Math.min(i, tabs.length - 1)] ?? null : g.active }
  })
  return tidyWorkspaceLayout({ root, focused: id })
}

/** Moves a tab to another group (at `index`, else the end); the group it left goes when emptied. */
export function moveWorkspaceTab(layout: WorkspaceLayout, from: string, fid: string, to: string, index?: number): WorkspaceLayout {
  if (from === to) return addWorkspaceTab(layout, to, fid, index)
  // Add first, so the target exists while the source may vanish.
  const added = mapGroups(layout.root, (g) => (g.id === to ? { ...g, tabs: placeTab(g.tabs, fid, index), active: fid } : g))
  return removeWorkspaceTab({ root: added, focused: to }, from, fid)
}

/** Closes a split without closing anything: its tabs join its neighbour (the one before it, else after). */
export function closeWorkspaceGroup(layout: WorkspaceLayout, gid: string): WorkspaceLayout {
  const groups = workspaceGroups(layout)
  const at = groups.findIndex((g) => g.id === gid)
  if (at < 0 || groups.length < 2) return layout
  const gone = groups[at]
  const into = groups[at - 1] ?? groups[at + 1]
  const root = mapGroups(layout.root, (g) => {
    if (g.id === gid) return { ...g, tabs: [] }
    if (g.id === into.id) return { ...g, tabs: [...g.tabs, ...gone.tabs.filter((t) => !g.tabs.includes(t))], active: gone.active ?? g.active }
    return g
  })
  return tidyWorkspaceLayout({ root, focused: into.id })
}

/** Sets the sizes of the split that holds these children (by workspaceNodeId), from a resize. */
export function resizeWorkspaceSplit(layout: WorkspaceLayout, splitId: string, sizes: number[]): WorkspaceLayout {
  const walk = (n: WorkspaceLayoutNode): WorkspaceLayoutNode =>
    n.kind === 'group' ? n : workspaceNodeId(n) === splitId ? { ...n, sizes: fit(sizes, n.children.length) } : { ...n, children: n.children.map(walk) }
  return { ...layout, root: walk(layout.root) }
}

/** True for something shaped like a WorkspaceLayout (for one read back from storage). */
export function isWorkspaceLayout(x: unknown): x is WorkspaceLayout {
  const node = (n: unknown): boolean => {
    if (!n || typeof n !== 'object') return false
    const o = n as Record<string, unknown>
    if (o.kind === 'group') return typeof o.id === 'string' && Array.isArray(o.tabs) && o.tabs.every((t) => typeof t === 'string') && (o.active === null || typeof o.active === 'string')
    if (o.kind === 'split') return (o.direction === 'row' || o.direction === 'column') && Array.isArray(o.children) && o.children.length > 0 && o.children.every(node) && (o.sizes === undefined || (Array.isArray(o.sizes) && o.sizes.every((s) => typeof s === 'number')))
    return false
  }
  return !!x && typeof x === 'object' && typeof (x as WorkspaceLayout).focused === 'string' && node((x as WorkspaceLayout).root)
}
