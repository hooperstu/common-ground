/**
 * Charts on a page take turns to be drawn (FB-396): one at a time, in page order, with a break between
 * them in which the browser can scroll and answer. The first one asked for is drawn at once.
 */
type Turn = { el: Element; draw: () => void }

const waiting: Turn[] = []
let drawing: Turn | null = null
let queued = false

const before = (a: Turn, b: Turn) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_PRECEDING ? 1 : -1)

function next() {
  queued = false
  if (drawing) return
  waiting.sort(before)
  const turn = waiting.shift()
  if (!turn) return
  drawing = turn
  try {
    turn.draw()
  } catch (e) {
    end(turn)
    throw e
  }
}

function end(turn: Turn) {
  const at = waiting.indexOf(turn)
  if (at >= 0) waiting.splice(at, 1)
  if (drawing !== turn) return
  drawing = null
  if (waiting.length && !queued) {
    queued = true
    setTimeout(next, 0)
  }
}

/** Waits for a turn, then calls `draw`. The turn lasts until the function this returns is called; calling it early gives the place up. */
export function takeTurn(el: Element, draw: () => void): () => void {
  const turn: Turn = { el, draw }
  waiting.push(turn)
  if (!drawing && !queued) next()
  return () => end(turn)
}

/** Above this many marks a chart appears without easing in: each frame of the easing would draw them all again. */
export const EASED_MARKS = 500

type Loose = Record<string, unknown>
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : x == null ? [] : [x])
const size = (x: unknown) => (Array.isArray(x) ? x.length : 0)

/** How many marks an option draws: its series' points and links, or a dataset's rows for each series that reads one. */
export function markCount(option: object): number {
  const o = option as Loose
  const sources = list(o.dataset).map((d) => size((d as Loose | null)?.source))
  let count = 0
  for (const s of list(o.series) as (Loose | null)[]) {
    if (!s) continue
    count += s.data === undefined && s.nodes === undefined ? sources[Number(s.datasetIndex ?? 0)] ?? 0 : size(s.data) + size(s.nodes)
    count += size(s.links) + size(s.edges)
  }
  return count
}
