type Box = { containLabel?: boolean; left?: number; right?: number; top?: number; bottom?: number }
type Named = { name?: string; nameLocation?: string; show?: boolean }

/** How far a horizontal axis's name reaches below its labels. */
const X_NAME_ROOM = 22

/**
 * Keeps the names beside the vertical axes on the canvas (FB-372). `containLabel` makes room for an axis's
 * labels but not its name, so a chart with short labels (a 5 by 5 risk matrix) drew the name off the left edge.
 * The outer bounds make room for both, and leave the plot where it was when nothing needs the room.
 */
export function roomForNames<T extends object>(o: T): T {
  const { grid, xAxis, yAxis } = o as { grid?: Box | Box[]; xAxis?: Named | Named[]; yAxis?: Named | Named[] }
  const middle = (a?: Named | Named[]) => [a ?? []].flat().some((x) => !!x.name && x.nameLocation === 'middle' && x.show !== false)
  if (!grid || Array.isArray(grid) || !grid.containLabel || !middle(yAxis)) return o
  const { containLabel: _, ...box } = grid
  // containLabel is turned off, not left out: the theme turns it on, and it would win over the bounds
  // the horizontal axis's name is drawn in the space under the plot that `bottom` leaves for it
  const under = middle(xAxis) ? X_NAME_ROOM : 0
  return { ...o, grid: { ...box, containLabel: false, outerBoundsMode: 'auto', outerBoundsContain: 'all', outerBounds: { left: box.left ?? 0, right: box.right ?? 0, top: 0, bottom: Math.max(0, (box.bottom ?? 0) - under) } } } as T
}
