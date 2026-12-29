/**
 * Mermaid in and out of a whiteboard.
 *
 *   mermaidToBoard(text)   flowchart / graph, sequenceDiagram, erDiagram → native
 *                          whiteboard shapes and connectors, laid out by layeredLayout
 *   boardToMermaid(board)  a board (or a selection) → flowchart text
 *   renderMermaidSvg(text) the diagram as SVG, themed from the resolved tokens
 *
 * The `mermaid` package (bundled, never fetched) is only used to parse and to
 * draw a preview. It is loaded with a dynamic import, so its weight sits in its
 * own chunk and costs nothing until someone opens Mermaid.
 */
import type { CanvasEdge } from '../Canvas'
import { layeredLayout, type Rect } from '../canvasGeometry'
import { cspNonce } from '../csp'
import { whiteboardNode, type WhiteboardBoard, type WhiteboardColour, type WhiteboardItem, type WhiteboardItemType, type WhiteboardNode, type WhiteboardTextAlign, type WhiteboardTextValign } from '../Whiteboard'

export type MermaidKind = 'flowchart' | 'sequence' | 'er'
export type MermaidImport = {
  board: WhiteboardBoard
  kind: MermaidKind
  /** What didn't come across, in words ("Line styles (dotted, thick) are drawn as plain connectors"). */
  warnings: string[]
}
export type MermaidExport = {
  text: string
  /** What the text leaves out, in words ("2 drawings", "positions and sizes"). */
  lost: string[]
}

/* ---- Loading -------------------------------------------------------------- */

type MermaidApi = typeof import('mermaid').default
let loading: Promise<MermaidApi> | null = null

/** The mermaid package, loaded once on first use (its own chunk). */
export function loadMermaid(): Promise<MermaidApi> {
  loading ??= import('mermaid').then((m) => {
    m.default.initialize({ startOnLoad: false, securityLevel: 'strict' })
    return m.default
  })
  return loading
}

/* ---- Text helpers --------------------------------------------------------- */

const ENTITIES: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'", nbsp: ' ' }
/** Mermaid label text → plain text: <br> to newlines, #quot; and &amp; style codes decoded, markdown backticks dropped. */
export function mermaidLabelText(raw: string): string {
  return raw
    // The parser keeps entity codes in its own encoding (#quot; is stored as ﬂ°quot¶ß, #35; as ﬂ°°35¶ß).
    .replace(/ﬂ°°(\d+)¶ß/g, '#$1;')
    .replace(/ﬂ°(\w+)¶ß/g, '#$1;')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/[#&](\w+);/g, (m, code: string) => (/^\d+$/.test(code) ? String.fromCharCode(Number(code)) : ENTITIES[code] ?? m))
    .replace(/^"`?|`?"$/g, '')
    .trim()
}
/** Plain text → a quoted Mermaid label. */
const label = (text: string) => `"${text.replace(/"/g, '#quot;').replace(/\r?\n/g, '<br>') || ' '}"`

const sizeFor = (text: string, type: WhiteboardItemType): { w: number; h: number } => {
  const lines = text.split('\n')
  const longest = Math.max(...lines.map((l) => l.length), 4)
  const w = Math.min(260, Math.max(type === 'diamond' ? 160 : 120, longest * 7 + (type === 'diamond' ? 80 : 40)))
  const wrapped = lines.reduce((n, l) => n + Math.max(1, Math.ceil((l.length * 7) / (w - 32))), 0)
  const h = Math.max(type === 'note' ? 100 : type === 'diamond' ? 100 : 60, wrapped * 16 + (type === 'diamond' ? 56 : 32))
  return { w: Math.round(w / 20) * 20, h: Math.round(h / 20) * 20 }
}

/** The class a node's type and colour travel in: wb-note-yellow, wb-diamond-grey, wb-text. */
const CLASS_RE = /^wb-(note|rect|ellipse|diamond|text)(?:-(yellow|blue|green|red|grey))?$/
/** Text alignment, when it isn't the default, travels in a second class: wb-align-left-top. */
const ALIGN_RE = /^wb-align-(left|centre|right)-(top|middle|bottom)$/

/* ---- Mermaid → board ------------------------------------------------------ */

type Draft = { key: string; item: WhiteboardItem; group?: string; w: number; h: number }
type DraftEdge = { from: string; to: string; label?: string }
type Direction = 'LR' | 'RL' | 'TB' | 'BT'

/**
 * Parse Mermaid text into whiteboard items, laid out left to right (or top to
 * bottom, as the diagram says) from (0, 0). Throws an Error with a readable
 * message when the text isn't a diagram it can read.
 */
export async function mermaidToBoard(text: string, options: { idPrefix?: string } = {}): Promise<MermaidImport> {
  const prefix = options.idPrefix ?? `mm${Date.now().toString(36)}-`
  const source = text.trim()
  if (!source) throw new Error('There is no Mermaid text to read.')
  const mermaid = await loadMermaid()
  let diagram: { type: string; db: unknown }
  try {
    diagram = (await mermaid.mermaidAPI.getDiagramFromText(source)) as unknown as { type: string; db: unknown }
  } catch (err) {
    const message = (err as Error).message?.split('\n').find((l) => l.trim()) ?? 'it could not be parsed'
    throw new Error(/no diagram type detected/i.test(message) ? 'This is not Mermaid: start with flowchart, sequenceDiagram or erDiagram.' : `Mermaid couldn't read this: ${message}`)
  }
  const type = diagram.type
  if (type === 'flowchart-v2' || type === 'flowchart' || type === 'graph') return fromFlowchart(diagram.db as FlowDb, prefix)
  if (type === 'sequence') return fromSequence(diagram.db as SequenceDb, prefix)
  if (type === 'er') return fromEr(diagram.db as ErDb, prefix)
  throw new Error(`Mermaid ${type} diagrams can't be put on a whiteboard yet: use flowchart, sequenceDiagram or erDiagram.`)
}

type FlowDb = {
  getVertices: () => Map<string, { id: string; text?: string; type?: string; classes?: string[] }>
  getEdges: () => { start: string; end: string; text?: string; stroke?: string; type?: string }[]
  getSubGraphs: () => { id: string; title: string; nodes: string[] }[]
  getDirection?: () => string
}

function fromFlowchart(db: FlowDb, prefix: string): MermaidImport {
  const warnings = new Set<string>()
  const subgraphs = db.getSubGraphs()
  const subgraphIds = new Set(subgraphs.map((s) => s.id))
  // The innermost subgraph wins (Mermaid lists inner ones first).
  const groupOf = new Map<string, string>()
  for (const s of subgraphs) for (const n of s.nodes) if (!groupOf.has(n) && !subgraphIds.has(n)) groupOf.set(n, s.id)
  if (subgraphs.some((s) => s.nodes.some((n) => subgraphIds.has(n)))) warnings.add('Nested subgraphs become side-by-side frames.')

  const drafts: Draft[] = []
  for (const v of db.getVertices().values()) {
    const text = mermaidLabelText(v.text ?? v.id)
    const cls = (v.classes ?? []).map((c) => CLASS_RE.exec(c)).find(Boolean)
    let type: WhiteboardItemType
    let colour: WhiteboardColour | undefined
    if (cls) {
      type = cls[1] as WhiteboardItemType
      colour = (cls[2] as WhiteboardColour | undefined) ?? (type === 'note' ? 'yellow' : type === 'text' ? undefined : 'grey')
    } else {
      const t = v.type ?? 'square'
      type = ['circle', 'doublecircle', 'ellipse', 'stadium'].includes(t) ? 'ellipse' : ['diamond', 'hexagon'].includes(t) ? 'diamond' : 'rect'
      colour = 'grey'
      if (!['square', 'round', 'rect', 'circle', 'doublecircle', 'ellipse', 'stadium', 'diamond', 'hexagon'].includes(t)) warnings.add(`Shapes Noodle doesn't draw (${t}) become rectangles.`)
    }
    const al = (v.classes ?? []).map((c) => ALIGN_RE.exec(c)).find(Boolean)
    const align = al ? { align: al[1] as WhiteboardTextAlign, valign: al[2] as WhiteboardTextValign } : {}
    drafts.push({ key: v.id, item: { type, text, ...(colour ? { colour } : {}), ...align }, group: groupOf.get(v.id), ...sizeFor(text, type) })
  }
  const edges: DraftEdge[] = []
  for (const e of db.getEdges()) {
    if (subgraphIds.has(e.start) || subgraphIds.has(e.end)) { warnings.add('Links to or from a whole subgraph are left out.'); continue }
    if (e.stroke && e.stroke !== 'normal') warnings.add('Line styles (dotted, thick) are drawn as plain connectors.')
    if (e.type && e.type !== 'arrow_point' && e.type !== 'arrow_open') warnings.add('Arrowhead styles (circle, cross, both ends) become plain arrows.')
    const text = e.text ? mermaidLabelText(e.text) : ''
    edges.push({ from: e.start, to: e.end, ...(text ? { label: text } : {}) })
  }
  const titles = new Map(subgraphs.map((s) => [s.id, mermaidLabelText(s.title || s.id)]))
  const dir = (db.getDirection?.() ?? 'TB').replace('TD', 'TB') as Direction
  return { board: place(drafts, edges, prefix, dir, titles), kind: 'flowchart', warnings: [...warnings] }
}

type SequenceDb = {
  getActors: () => Map<string, { name: string; description?: string }>
  getMessages: () => { from?: string; to?: string; message?: string; type?: number }[]
  getNotes?: () => unknown[]
}

function fromSequence(db: SequenceDb, prefix: string): MermaidImport {
  const actors = [...db.getActors().values()]
  const messages = db.getMessages().filter((m) => m.from && m.to && typeof m.message === 'string')
  const warnings = ['Each message becomes a numbered connector; messages between the same two participants share one.']
  if (db.getMessages().length > messages.length) warnings.push('Notes, loops, alternatives and activations are left out.')
  const nodes = actors.map((a, i) => {
    const text = mermaidLabelText(a.description || a.name)
    const size = sizeFor(text, 'rect')
    return whiteboardNode(`${prefix}${a.name}`, { type: 'rect', colour: 'blue', text }, { x: i * 280, y: 0, w: Math.max(160, size.w), h: 60 })
  })
  const merged = new Map<string, string[]>()
  messages.forEach((m, i) => {
    const key = `${m.from}>${m.to}`
    merged.set(key, [...(merged.get(key) ?? []), `${i + 1}. ${mermaidLabelText(m.message!)}`])
  })
  const edges: CanvasEdge[] = [...merged].map(([key, labels], i) => {
    const [from, to] = key.split('>')
    return { id: `${prefix}e${i}`, from: `${prefix}${from}`, to: `${prefix}${to}`, label: labels.join('; ') }
  })
  return { board: { version: 1, nodes, edges: edges.filter((e) => e.from !== e.to) }, kind: 'sequence', warnings }
}

type ErDb = {
  getEntities: () => Map<string, { id: string; label: string; alias?: string; attributes: { type: string; name: string; keys?: string[]; comment?: string }[] }>
  getRelationships: () => { entityA: string; entityB: string; roleA: string; relSpec: { cardA: string; cardB: string; relType: string } }[]
}

const CARDINALITY: Record<string, string> = { ONLY_ONE: 'exactly one', ZERO_OR_ONE: 'zero or one', ONE_OR_MORE: 'one or more', ZERO_OR_MORE: 'zero or more', MD_PARENT: 'parent' }

function fromEr(db: ErDb, prefix: string): MermaidImport {
  const entities = [...db.getEntities().values()]
  const drafts: Draft[] = entities.map((e) => {
    const attrs = e.attributes.map((a) => `${a.type} ${a.name}${a.keys?.length ? ` ${a.keys.join(',')}` : ''}`)
    const text = [e.alias || e.label, ...attrs].join('\n')
    const size = sizeFor(text, 'rect')
    return { key: e.id, item: { type: 'rect', colour: 'grey', text }, w: Math.max(180, size.w), h: size.h }
  })
  const edges: DraftEdge[] = db.getRelationships().map((r) => ({
    from: r.entityA, to: r.entityB,
    label: `${r.roleA ? `${mermaidLabelText(r.roleA)}: ` : ''}${CARDINALITY[r.relSpec.cardB] ?? r.relSpec.cardB} to ${CARDINALITY[r.relSpec.cardA] ?? r.relSpec.cardA}`,
  }))
  return { board: place(drafts, edges, prefix, 'LR', new Map()), kind: 'er', warnings: ['Cardinality is written on each connector; crow\'s feet are not drawn.'] }
}

/** Lay drafts out with layeredLayout (turned for top-to-bottom), frames round each group. */
function place(drafts: Draft[], edges: DraftEdge[], prefix: string, dir: Direction, titles: Map<string, string>): WhiteboardBoard {
  const vertical = dir === 'TB' || dir === 'BT'
  const out = layeredLayout(
    drafts.map((d) => ({ id: d.key, group: d.group, w: vertical ? d.h : d.w, h: vertical ? d.w : d.h })),
    edges,
    { direction: 'right', gapX: vertical ? 60 : 80, gapY: vertical ? 60 : 32, groupHeader: 40, groupPadding: 24, groupGap: 48 },
  )
  const turn = (r: Rect): Rect => (vertical ? { x: r.y, y: r.x, w: r.h, h: r.w } : r)
  const flip = (r: Rect, b: Rect): Rect => (dir === 'RL' ? { ...r, x: b.x + b.w - (r.x - b.x) - r.w } : dir === 'BT' ? { ...r, y: b.y + b.h - (r.y - b.y) - r.h } : r)
  const bounds = turn(out.bounds)
  const rect = (r: Rect) => {
    const p = flip(turn(r), bounds)
    return { x: Math.round(p.x - bounds.x), y: Math.round(p.y - bounds.y), w: Math.round(p.w), h: Math.round(p.h) }
  }
  const frames: WhiteboardNode[] = [...out.groups].map(([g, r]) => whiteboardNode(`${prefix}${g}`, { type: 'frame', text: titles.get(g) ?? g }, rect(r)))
  // Frame titles sit above the frame: move contents down a little so the first row clears the header.
  const nodes = drafts.map((d) => whiteboardNode(`${prefix}${d.key}`, d.item, rect(out.nodes.get(d.key)!)))
  const ids = new Set(drafts.map((d) => d.key))
  return {
    version: 1,
    nodes: [...frames, ...nodes],
    edges: edges.filter((e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to).map((e, i) => ({ id: `${prefix}e${i}`, from: `${prefix}${e.from}`, to: `${prefix}${e.to}`, ...(e.label ? { label: e.label } : {}) })),
  }
}

/* ---- Board → Mermaid ------------------------------------------------------ */

const SHAPE: Record<string, (id: string, l: string) => string> = {
  rect: (id, l) => `${id}[${l}]`,
  note: (id, l) => `${id}[${l}]`,
  text: (id, l) => `${id}[${l}]`,
  ellipse: (id, l) => `${id}([${l}])`,
  diamond: (id, l) => `${id}{${l}}`,
}

const inside = (outer: Rect, inner: Rect) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h

/**
 * A board (or the items with `ids`, and anything inside a selected frame) as a
 * Mermaid flowchart. Frames become subgraphs (nested when frames nest), notes,
 * shapes and text become nodes carrying their type and colour in a class
 * (`:::wb-note-yellow`), connectors become links with their labels. Positions,
 * sizes and pen drawings are not kept: `lost` says what was left out.
 */
export function boardToMermaid(board: WhiteboardBoard, options: { ids?: string[]; direction?: 'LR' | 'TD' } = {}): MermaidExport {
  let nodes = board.nodes
  if (options.ids?.length) {
    const picked = new Set(options.ids)
    for (const f of board.nodes.filter((n) => picked.has(n.id) && n.data?.type === 'frame')) for (const n of board.nodes) if (n.id !== f.id && inside(f, n)) picked.add(n.id)
    nodes = board.nodes.filter((n) => picked.has(n.id))
  }
  const lost: string[] = []
  const pens = nodes.filter((n) => n.data?.type === 'pen').length
  if (pens) lost.push(`${pens} ${pens === 1 ? 'drawing' : 'drawings'} (pen strokes have no Mermaid form)`)
  // Lines and arrows fixed to a shape at both ends become links; loose ones have no Mermaid form.
  const isLink = (n: WhiteboardNode) => n.data?.type === 'line' || n.data?.type === 'arrow'
  const links = nodes.filter(isLink)
  const kept = nodes.filter((n) => n.data && n.data.type !== 'pen' && !isLink(n))
  const frames = kept.filter((n) => n.data!.type === 'frame').sort((a, b) => a.w * a.h - b.w * b.h)
  const items = kept.filter((n) => n.data!.type !== 'frame')

  // Short, safe ids in reading order (top to bottom, left to right).
  const order = [...kept].sort((a, b) => a.y - b.y || a.x - b.x)
  const idOf = new Map<string, string>()
  let nf = 0, nn = 0
  for (const n of order) idOf.set(n.id, n.data!.type === 'frame' ? `frame${++nf}` : `n${++nn}`)

  // Each item and frame belongs to the smallest frame holding it.
  const parentOf = (r: WhiteboardNode) => frames.find((f) => f.id !== r.id && f.w * f.h > r.w * r.h && inside(f, r))?.id
  const children = new Map<string | undefined, WhiteboardNode[]>()
  for (const n of [...frames, ...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const p = parentOf(n)
    children.set(p, [...(children.get(p) ?? []), n])
  }

  const lines = [`flowchart ${options.direction ?? 'LR'}`]
  const emit = (n: WhiteboardNode, depth: number) => {
    const pad = '  '.repeat(depth)
    const item = n.data!
    if (item.type === 'frame') {
      lines.push(`${pad}subgraph ${idOf.get(n.id)}[${label(item.text || 'Frame')}]`)
      for (const c of children.get(n.id) ?? []) emit(c, depth + 1)
      lines.push(`${pad}end`)
      return
    }
    const cls = `wb-${item.type}${item.type !== 'text' && item.colour ? `-${item.colour}` : ''}`
    lines.push(`${pad}${SHAPE[item.type](idOf.get(n.id)!, label(item.text ?? ''))}:::${cls}`)
    // Mermaid has no text alignment of its own; a second class carries it, for the way back in.
    const def = item.type === 'text' ? ['left', 'top'] : ['centre', 'middle']
    const al = [item.align ?? def[0], item.valign ?? def[1]]
    if (al[0] !== def[0] || al[1] !== def[1]) lines.push(`${pad}class ${idOf.get(n.id)} wb-align-${al[0]}-${al[1]}`)
  }
  for (const n of children.get(undefined) ?? []) emit(n, 1)

  let dropped = 0
  for (const e of board.edges) {
    const a = idOf.get(e.from), b = idOf.get(e.to)
    if (!a || !b) { if (options.ids?.length ? kept.some((n) => n.id === e.from || n.id === e.to) : true) dropped++; continue }
    lines.push(`  ${a} -->${e.label ? `|${label(e.label)}|` : ''} ${b}`)
  }
  let loose = 0
  for (const l of links) {
    const a = l.data!.start && idOf.get(l.data!.start.id), b = l.data!.end && idOf.get(l.data!.end.id)
    if (!a || !b) { loose++; continue }
    lines.push(`  ${a} ${l.data!.type === 'arrow' ? '-->' : '---'}${l.data!.text ? `|${label(l.data!.text)}|` : ''} ${b}`)
  }
  if (loose) lost.push(`${loose} ${loose === 1 ? 'line' : 'lines'} not fixed to a shape at both ends`)
  if (dropped) lost.push(`${dropped} ${dropped === 1 ? 'connector' : 'connectors'} to things left out`)
  lost.push('positions and sizes (Mermaid lays the diagram out again)')
  return { text: lines.join('\n') + '\n', lost }
}

/* ---- Rendering, themed from the tokens ------------------------------------ */

/** Resolve a CSS colour (oklch, color-mix, var()) to #rrggbb, as Mermaid needs. */
function resolveColour(css: string, el: Element): string {
  const probe = document.createElement('span')
  probe.style.color = css
  probe.style.display = 'none'
  el.appendChild(probe)
  const computed = getComputedStyle(probe).color
  probe.remove()
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return computed
    ctx.fillStyle = computed
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')
  } catch {
    return computed
  }
}

/**
 * Mermaid themeVariables from the tokens in force at `el` (its theme and
 * brand). Mermaid can't read var(), so each token is resolved to a colour now:
 * call it again after the theme changes. Pairs are ones the contrast check
 * already holds: fg on surface-1 and surface-2, fg-subtle lines on surface-0.
 */
export function mermaidThemeVariables(el: Element = document.documentElement): Record<string, string | boolean> {
  const t = (name: string) => resolveColour(`var(--${name})`, el)
  const surface0 = t('surface-0'), surface1 = t('surface-1'), surface2 = t('surface-2'), fg = t('fg'), muted = t('fg-muted'), subtle = t('fg-subtle'), border = t('line-field'), primary = t('primary-text')
  // Dark when the page is: Mermaid derives a few shades from this, and picks its shadow colour by it.
  const darkMode = /^#[0-9a-f]{6}$/.test(surface0) && parseInt(surface0.slice(1, 3), 16) + parseInt(surface0.slice(3, 5), 16) + parseInt(surface0.slice(5, 7), 16) < 384
  return {
    darkMode, dropShadow: 'none', useGradient: false,
    background: surface0, mainBkg: surface1, primaryColor: surface1, primaryTextColor: fg, primaryBorderColor: border,
    secondaryColor: surface2, secondaryTextColor: fg, secondaryBorderColor: border, tertiaryColor: surface0, tertiaryTextColor: fg, tertiaryBorderColor: border,
    nodeBorder: border, nodeTextColor: fg, textColor: fg, titleColor: fg, lineColor: subtle, defaultLinkColor: subtle, arrowheadColor: subtle,
    edgeLabelBackground: surface1, clusterBkg: surface0, clusterBorder: border,
    actorBkg: surface1, actorBorder: border, actorTextColor: fg, actorLineColor: subtle, signalColor: subtle, signalTextColor: fg,
    labelBoxBkgColor: surface1, labelBoxBorderColor: border, labelTextColor: fg, loopTextColor: fg, noteBkgColor: surface2, noteTextColor: fg, noteBorderColor: border,
    activationBkgColor: surface2, activationBorderColor: border, sequenceNumberColor: surface0,
    attributeBackgroundColorOdd: surface1, attributeBackgroundColorEven: surface2,
    errorBkgColor: surface2, errorTextColor: fg, fontFamily: getComputedStyle(el).fontFamily, fontSize: getComputedStyle(el).fontSize,
    // Accent for highlighted links (Mermaid's linkStyle); muted for secondary text.
    tertiaryLinkColor: primary, mutedTextColor: muted,
  }
}

let renderCount = 0
// The browser's own parser: withCspSafeStyles wraps DOMParser while Mermaid draws, and insertMermaidSvg may run meanwhile.
const nativeParse = typeof DOMParser === 'undefined' ? null : DOMParser.prototype.parseFromString
let queue: Promise<unknown> = Promise.resolve()

const STYLE_ATTR = /(\s)style=("[^"]*"|'[^']*')/gi
const STYLE_ELEM = /<style(\s[^>]*)?>([\s\S]*?)<\/style\s*>/gi

/**
 * Set inline styles aside in markup before it is parsed: a browser checks a
 * page's style-src as it parses `style="…"` attributes and <style> elements,
 * even in an inert document (DOMParser, template, createHTMLDocument), and
 * logs each refusal. `style="…"` becomes `data-noodle-style="…"`, and
 * <style> becomes <noodle-style>; `restoreInlineStyles` puts them back
 * through the CSSOM and a nonced <style>, which a policy allows.
 */
function setInlineStylesAside(markup: string): string {
  if (!/style/i.test(markup)) return markup
  return markup.replace(STYLE_ELEM, '<noodle-style$1>$2</noodle-style>').replace(STYLE_ATTR, '$1data-noodle-style=$2')
}

/** Undo `setInlineStylesAside` under `root` (and on it), making new <style> elements in `doc` with the page's nonce. */
function restoreInlineStyles(root: ParentNode, doc: Document = document) {
  const nonce = cspNonce()
  const els = [...(root instanceof Element ? [root] : []), ...root.querySelectorAll<HTMLElement | SVGElement>('[data-noodle-style]')]
  for (const n of els) {
    const css = n.getAttribute('data-noodle-style')
    if (css === null || !('style' in n)) continue
    n.removeAttribute('data-noodle-style')
    n.style.cssText = css
  }
  for (const old of root.querySelectorAll('noodle-style')) {
    const st = doc.createElementNS(old.parentElement?.namespaceURI ?? 'http://www.w3.org/1999/xhtml', 'style') as HTMLStyleElement
    for (const a of old.attributes) if (a.name !== 'nonce') st.setAttributeNS(a.namespaceURI, a.name, a.value)
    if (nonce) st.nonce = nonce
    st.textContent = old.textContent
    old.replaceWith(st)
  }
}

/**
 * Runs `fn` with inline styles kept inside a strict Content Security Policy
 * (`style-src 'self' 'nonce-…'`, no 'unsafe-inline'). Mermaid has no nonce
 * option: while it draws it writes `style` attributes with setAttribute, adds
 * a <style> element, sets innerHTML on label elements, and sanitises its
 * output with DOMPurify (which parses it with DOMParser). Each would be
 * refused, and logged, under such a policy. While `fn` runs:
 * `setAttribute('style', …)` goes through the CSSOM (`el.style.cssText`);
 * every <style> created carries the page's nonce (`cspNonce()`); and markup
 * given to `innerHTML` or `DOMParser.parseFromString` has its inline styles
 * set aside before parsing and put back through the CSSOM after. Calls run
 * one at a time, and everything is put back after each.
 */
export async function withCspSafeStyles<T>(fn: () => Promise<T>): Promise<T> {
  const run = async () => {
    const proto = Element.prototype
    const setAttribute = proto.setAttribute
    const createElement = Document.prototype.createElement
    const createElementNS = Document.prototype.createElementNS
    const parseFromString = DOMParser.prototype.parseFromString
    const inner = Object.getOwnPropertyDescriptor(proto, 'innerHTML')
    const nonce = cspNonce()
    proto.setAttribute = function (this: Element, name: string, value: string) {
      if (name.toLowerCase() === 'style' && 'style' in this) { (this as HTMLElement).style.cssText = String(value); return }
      return setAttribute.call(this, name, value)
    }
    const tag = <E extends Element>(el: E): E => {
      if (nonce && el.localName === 'style') (el as unknown as HTMLStyleElement).nonce = nonce
      return el
    }
    Document.prototype.createElement = function (this: Document, ...args: Parameters<Document['createElement']>) { return tag(createElement.apply(this, args)) } as Document['createElement']
    Document.prototype.createElementNS = function (this: Document, ...args: [string | null, string, ElementCreationOptions?]) { return tag(createElementNS.apply(this, args as never)) } as Document['createElementNS']
    DOMParser.prototype.parseFromString = function (this: DOMParser, markup: string, type: DOMParserSupportedType) {
      const doc = parseFromString.call(this, setInlineStylesAside(String(markup)), type)
      restoreInlineStyles(doc, doc)
      return doc
    } as DOMParser['parseFromString']
    if (inner?.set) {
      Object.defineProperty(proto, 'innerHTML', {
        ...inner,
        set(this: Element, markup: string) {
          inner.set!.call(this, setInlineStylesAside(String(markup)))
          restoreInlineStyles(this, this.ownerDocument)
        },
      })
    }
    try {
      return await fn()
    } finally {
      proto.setAttribute = setAttribute
      Document.prototype.createElement = createElement
      Document.prototype.createElementNS = createElementNS
      DOMParser.prototype.parseFromString = parseFromString
      if (inner) Object.defineProperty(proto, 'innerHTML', inner)
    }
  }
  const next = queue.then(run, run)
  queue = next.catch(() => undefined)
  return next
}

/** Draw Mermaid text as an SVG string in Noodle's colours (resolved at `el`). Throws on text Mermaid can't read. */
export async function renderMermaidSvg(text: string, el: Element = document.documentElement): Promise<string> {
  const mermaid = await loadMermaid()
  const themeVariables = mermaidThemeVariables(el)
  return withCspSafeStyles(async () => {
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base', themeVariables, fontFamily: String(themeVariables.fontFamily) })
    const { svg } = await mermaid.render(`noodle-mermaid-${++renderCount}`, text)
    // Sequence actors carry an offset shadow filter of their own; Noodle's diagrams are flat.
    return svg.replace(/\sfilter="url\(#[^"]*drop-shadow\)"/g, '')
  })
}

/**
 * Put Mermaid's SVG into `host` without breaking a strict Content Security
 * Policy. Its `style="…"` attributes and <style> elements are set aside before
 * the text is parsed in an inert document (DOMParser); scripts and on*
 * handlers are dropped; the nodes are adopted; then the styles are put back
 * through the CSSOM and as a <style> carrying the page's nonce, both of which
 * a policy allows. No innerHTML, no setAttribute('style'), nothing logged.
 */
export function insertMermaidSvg(host: Element, svg: string): SVGSVGElement | null {
  const parser = new DOMParser()
  const doc = (nativeParse ?? parser.parseFromString).call(parser, `<!doctype html><body>${setInlineStylesAside(svg)}`, 'text/html')
  const root = doc.body.querySelector('svg')
  if (!root) { host.replaceChildren(); return null }
  for (const bad of root.querySelectorAll('script')) bad.remove()
  for (const n of [root, ...root.querySelectorAll('*')]) for (const a of [...n.attributes]) if (/^on/i.test(a.name)) n.removeAttribute(a.name)
  const node = document.adoptNode(root)
  host.replaceChildren(node)
  restoreInlineStyles(node)
  return node as SVGSVGElement
}

/** The colour names the export writes as classes, for docs and tests. */
// Spelled out, not read from WHITEBOARD_COLOURS: Whiteboard imports this module, so that value isn't ready yet at load time.
const COLOUR_NAMES: WhiteboardColour[] = ['yellow', 'blue', 'green', 'red', 'grey']
export const MERMAID_CLASSES = (['note', 'rect', 'ellipse', 'diamond'] as const).flatMap((t) => COLOUR_NAMES.map((c) => `wb-${t}-${c}`)).concat('wb-text')
