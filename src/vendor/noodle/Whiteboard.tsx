/**
 * Whiteboard: sticky notes, shapes, text, freehand pen, connectors between
 * anything and frames, on the Canvas. A toolbar of tools with single-key
 * shortcuts, align and distribute, bring to front and send to back, undo,
 * and the board as JSON out and back in. Controlled: `value` and `onChange`.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactElement, type ReactNode } from 'react'
import clsx from 'clsx'
import {
  AlignCenter, AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalDistributeCenter, AlignLeft, AlignRight, AlignStartHorizontal, AlignStartVertical,
  AlignVerticalDistributeCenter, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, ArrowDown, ArrowUp, ArrowUpRight, BringToFront, ChevronDown, Circle, ClipboardPaste, Copy, CopyPlus,
  Diamond, Download, FileCode2, Frame, Hand, Maximize, Minus, MousePointer2, Palette, PenLine, Pencil, Redo2, Scissors, SendToBack, Spline, Square, SquareDashedMousePointer, StickyNote,
  Trash2, Type, Undo2, Upload, Workflow, type LucideIcon,
} from 'lucide-react'
import { Button, IconButton } from './Button'
import { Canvas, type CanvasDoc, type CanvasEdge, type CanvasHandle, type CanvasNode, type CanvasNodeState, type CanvasPointerInfo, type CanvasTool, type CanvasViewport } from './Canvas'
import { alignRects, distributeRects, portPoint, rectFrom, snap, type EdgeRoute, type Point, type Rect, type Side } from './canvasGeometry'
import { ContextMenu, Menu, MenuItem, MenuSeparator, Submenu } from './Overlays'
import { Kbd } from './Tag'
import { Tooltip, Truncated } from './Tooltip'
import { useDownload } from './download'
import { getStroke } from './third-party/perfect-freehand'

/* ---- Types ---------------------------------------------------------------- */

export type WhiteboardItemType = 'note' | 'rect' | 'ellipse' | 'diamond' | 'line' | 'arrow' | 'text' | 'pen' | 'frame'
export type WhiteboardColour = 'yellow' | 'blue' | 'green' | 'red' | 'grey'
/** A line end fixed to a shape's connection point: it follows the shape when it moves or resizes. */
export type WhiteboardAttach = { id: string; side: Side }
export type WhiteboardItem = {
  type: WhiteboardItemType
  text?: string
  colour?: WhiteboardColour
  /** A pen stroke's points, or a line's two ends, relative to its box. */
  points?: [number, number][]
  /** A line's or arrow's ends, when they sit on a shape's connection point. */
  start?: WhiteboardAttach
  end?: WhiteboardAttach
  /** Text alignment across a shape or note (default centre; text items: left). */
  align?: WhiteboardTextAlign
  /** Text alignment down a shape or note (default middle; text items: top). */
  valign?: WhiteboardTextValign
  /** A line's label (its `text`): how far along it sits, 0 at the start to 1 at the end (default 0.5). */
  labelAt?: number
  /** The label nudged off the line by this much (board units), kept as the line moves. */
  labelOffset?: [number, number]
  /** The label's width, which its text wraps to (board units); by default it fits the text, up to 200. */
  labelWidth?: number
}
export type WhiteboardTextAlign = 'left' | 'centre' | 'right'
export type WhiteboardTextValign = 'top' | 'middle' | 'bottom'
export type WhiteboardNode = CanvasNode<WhiteboardItem>
export type WhiteboardBoard = { version: 1; nodes: WhiteboardNode[]; edges: CanvasEdge[] }
export type WhiteboardTool = 'select' | 'hand' | WhiteboardItemType | 'connector'

/**
 * What the Whiteboard needs from Noodle's opt-in Mermaid kit (`ds/mermaid`):
 * pass `() => import('…/mermaid')`. Declared here so the Whiteboard never
 * imports Mermaid itself.
 */
export type WhiteboardMermaidKit = {
  boardToMermaid: (board: WhiteboardBoard, options?: { ids?: string[] }) => { text: string; lost: string[] }
  MermaidImportDialog: ComponentType<{ open: boolean; onOpenChange: (open: boolean) => void; onInsert: (result: { board: WhiteboardBoard; kind: string; warnings: string[] }) => void }>
  MermaidExportDialog: ComponentType<{ open: boolean; onOpenChange: (open: boolean) => void; board: WhiteboardBoard; selected: string[]; title: string }>
}

export type WhiteboardProps = {
  /** Accessible name ("Whiteboard: lake migration plan"). */
  label: string
  value: WhiteboardBoard
  /** Without it the board is read-only: pan, zoom, select and read. */
  onChange?: (board: WhiteboardBoard) => void
  /** Used for the exported file's name. */
  title?: string
  /** Connector shape (default curved). */
  route?: EdgeRoute
  /** Where the view starts (pan and zoom); by default it fits the board. */
  defaultViewport?: CanvasViewport
  /**
   * Mermaid in and out: `() => import('…/noodle/mermaid')`. Adds Insert Mermaid
   * and Export Mermaid; the kit (and the mermaid package) loads on first use.
   */
  mermaid?: () => Promise<WhiteboardMermaidKit>
  className?: string
}

/* ---- Vocabulary ------------------------------------------------------------ */

/** Note and shape colours: token tints over the canvas, with fg text on them (contrast pairs). */
export const WHITEBOARD_COLOURS: Record<WhiteboardColour, { label: string; token: string }> = {
  yellow: { label: 'Yellow', token: '--warning-soft' },
  blue: { label: 'Blue', token: '--primary-soft' },
  green: { label: 'Green', token: '--success-soft' },
  red: { label: 'Red', token: '--danger-soft' },
  grey: { label: 'Grey', token: '--surface-2' },
}
const COLOUR_KEYS = Object.keys(WHITEBOARD_COLOURS) as WhiteboardColour[]
const tint = (c: WhiteboardColour = 'yellow') => `linear-gradient(var(${WHITEBOARD_COLOURS[c].token}), var(${WHITEBOARD_COLOURS[c].token})), var(--surface-0)`

type ToolDef = { id: WhiteboardTool; label: string; key: string; icon: LucideIcon }
const T = (id: WhiteboardTool, label: string, key: string, icon: LucideIcon): ToolDef => ({ id, label, key, icon })
/** Shapes share one toolbar button and a flyout, as in Figma. */
const SHAPE_TOOLS: ToolDef[] = [
  T('rect', 'Rectangle', 'R', Square),
  T('line', 'Line', 'L', Minus),
  T('arrow', 'Arrow', 'Shift+L', ArrowUpRight),
  T('ellipse', 'Ellipse', 'O', Circle),
  T('diamond', 'Diamond', 'D', Diamond),
]
/** Every tool in toolbar order: Move, Frame, the shapes, Pen, Text, Sticky, Connector, Hand. */
const TOOLS: ToolDef[] = [
  T('select', 'Move', 'V', MousePointer2),
  T('frame', 'Frame', 'F', Frame),
  ...SHAPE_TOOLS,
  T('pen', 'Pen', 'P', PenLine),
  T('text', 'Text', 'T', Type),
  T('note', 'Sticky note', 'S', StickyNote),
  T('connector', 'Connector', 'C', Spline),
  T('hand', 'Hand', 'H', Hand),
]
/** The whiteboard's own rows in the shortcuts dialog (the canvas adds its own). */
const WHITEBOARD_SHORTCUTS: [string, string][] = [
  ...TOOLS.map((t) => [t.key, `${t.label} tool`] as [string, string]),
  ['N', 'Sticky note tool (as S)'],
  ['Shift (held as you finish)', 'Keep the tool instead of going back to Move'],
  ['Shift / Alt while drawing', 'Square, circle or 45° line / draw from the centre'],
  ['Escape while drawing', 'Cancel'],
  ['Enter (with a tool, on the board)', 'Add one in the middle of the view'],
  ['Enter or double-click on a shape, note or line', 'Write in it (on a line: its label); Escape, Ctrl/⌘+Enter or a click outside saves'],
  ['Shift+F10 or the menu key', 'Actions for the selection (as right-click)'],
  [']  /  [', 'Bring to front / send to back'],
  ['Ctrl/⌘+]  /  Ctrl/⌘+[', 'Bring forward / send backward one step'],
  ['Shift+1', 'Zoom to fit'],
]
const SHAPE_IDS = new Set(SHAPE_TOOLS.map((t) => t.id))
const isLine = (t: WhiteboardItemType | WhiteboardTool | undefined) => t === 'line' || t === 'arrow'
/** Tools that make something by drawing on the board. */
const isMaker = (t: WhiteboardTool): t is WhiteboardItemType => t !== 'select' && t !== 'hand' && t !== 'connector'
const TYPE_NAME: Record<WhiteboardItemType, string> = { note: 'Note', rect: 'Rectangle', ellipse: 'Ellipse', diamond: 'Diamond', line: 'Line', arrow: 'Arrow', text: 'Text', pen: 'Drawing', frame: 'Frame' }
const DEFAULT_SIZE: Record<WhiteboardItemType, [number, number]> = { note: [160, 140], rect: [160, 100], ellipse: [160, 100], diamond: [140, 120], line: [120, 0], arrow: [120, 0], text: [200, 40], pen: [0, 0], frame: [480, 320] }
/** How near (in screen pixels) a line end must land to a connection point to fix to it. */
const PORT_REACH = 10

/** A node's accessible name and description from its item. */
export function whiteboardLabel(item: WhiteboardItem): { label: string; description: string } {
  const text = item.text?.trim().replace(/\s+/g, ' ')
  const name = TYPE_NAME[item.type]
  const label = text ? `${name}: ${text.length > 80 ? `${text.slice(0, 79)}…` : text}` : isLine(item.type) ? name : `${name}, empty`
  const colour = item.colour && item.type !== 'text' && item.type !== 'pen' && item.type !== 'frame' ? WHITEBOARD_COLOURS[item.colour].label.toLowerCase() : ''
  return { label, description: colour }
}

/** Builds a node for an item, with its label filled in. */
export function whiteboardNode(id: string, item: WhiteboardItem, rect: Rect): WhiteboardNode {
  const { label, description } = whiteboardLabel(item)
  const line = isLine(item.type)
  return {
    id, ...rect, label, description: description || undefined, data: item,
    container: item.type === 'frame' || undefined,
    resizable: item.type !== 'pen' && !line,
    // A line takes the pointer only on its stroke, and draws its own end handles.
    ...(line ? { passThrough: true, connectable: false } : {}),
  }
}

const SIDES: Side[] = ['top', 'right', 'bottom', 'left']
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isPair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length >= 2 && isNumber(v[0]) && isNumber(v[1])
const isAttach = (v: unknown): v is WhiteboardAttach => !!v && typeof v === 'object' && typeof (v as WhiteboardAttach).id === 'string' && SIDES.includes((v as WhiteboardAttach).side)

/** What each optional part of an item must be to be drawn. A line's points are its two ends. */
const ITEM_PARTS: { [K in Exclude<keyof WhiteboardItem, 'type'>]-?: (v: unknown, type: WhiteboardItemType) => boolean } = {
  text: (v) => typeof v === 'string',
  colour: (v) => COLOUR_KEYS.includes(v as WhiteboardColour),
  points: (v, type) => Array.isArray(v) && v.every(isPair) && (!isLine(type) || v.length === 2),
  start: isAttach,
  end: isAttach,
  align: (v) => ['left', 'centre', 'right'].includes(v as string),
  valign: (v) => ['top', 'middle', 'bottom'].includes(v as string),
  labelAt: isNumber,
  labelOffset: isPair,
  labelWidth: isNumber,
}
/** The parts of an item that can't be drawn. */
const badParts = (item: WhiteboardItem) => (Object.keys(ITEM_PARTS) as (keyof typeof ITEM_PARTS)[]).filter((k) => item[k] !== undefined && !ITEM_PARTS[k](item[k], item.type))

/**
 * A board with the parts that can't be drawn left out, so one malformed item
 * (saved by something other than this whiteboard) doesn't take the whole board
 * down for everyone who opens it (FB-304). The same board back when it is sound.
 */
function drawable(board: WhiteboardBoard): WhiteboardBoard {
  let changed = false
  const nodes = board.nodes.map((n) => {
    const bad = n.data ? badParts(n.data) : []
    if (!bad.length) return n
    changed = true
    const data = { ...n.data! }
    for (const k of bad) delete data[k]
    return { ...n, data }
  })
  const edges = board.edges.map((e) => {
    if (e.label === undefined || typeof e.label === 'string') return e
    changed = true
    return { ...e, label: undefined }
  })
  return changed ? { ...board, nodes, edges } : board
}

/** The board as JSON text (pretty-printed). */
export const boardToJson = (board: WhiteboardBoard) => JSON.stringify(board, null, 2)

/** A board from JSON text. Throws an Error with a readable message when it isn't one. */
export function boardFromJson(text: string): WhiteboardBoard {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { throw new Error('This file is not JSON.') }
  const b = raw as Partial<WhiteboardBoard>
  if (!b || typeof b !== 'object' || !Array.isArray(b.nodes) || !Array.isArray(b.edges)) throw new Error('This JSON is not a whiteboard: it needs "nodes" and "edges" lists.')
  if (b.version !== 1) throw new Error(`This board is version ${String(b.version)}; this whiteboard reads version 1.`)
  const types = new Set(Object.keys(TYPE_NAME))
  const nodes = b.nodes.filter((n): n is WhiteboardNode => !!n && typeof n.id === 'string' && [n.x, n.y, n.w, n.h].every((v) => typeof v === 'number' && Number.isFinite(v)) && types.has(n.data?.type as string) && !badParts(n.data!).length)
  if (nodes.length !== b.nodes.length) throw new Error(`${b.nodes.length - nodes.length} of the ${b.nodes.length} items are not valid whiteboard items.`)
  const ids = new Set(nodes.map((n) => n.id))
  const edges = b.edges.filter((e): e is CanvasEdge => !!e && typeof e.id === 'string' && ids.has(e.from) && ids.has(e.to))
  return { version: 1, nodes: nodes.map((n) => whiteboardNode(n.id, n.data!, n)), edges: edges.map(({ id, from, to, label }) => ({ id, from, to, ...(label && typeof label === 'string' ? { label } : {}) })) }
}

let wbCounter = 0
const newId = (kind: string) => `${kind}-${Date.now().toString(36)}${(wbCounter++).toString(36)}`
const isTextTarget = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
const sameRect = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h

/** A line or arrow node from its two ends (board coordinates): exactly those points, nothing snapped. */
function lineNode(id: string, item: WhiteboardItem, a: Point, b: Point): WhiteboardNode {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y)
  return whiteboardNode(id, { ...item, points: [[a.x - x, a.y - y], [b.x - x, b.y - y]] }, { x, y, w: Math.max(1, Math.abs(a.x - b.x)), h: Math.max(1, Math.abs(a.y - b.y)) })
}
/** A line's two ends in board coordinates, with its box at `at`. */
function endsOf(n: WhiteboardNode, at: Rect = n): [Point, Point] {
  const p = n.data?.points ?? [[0, 0], [n.w, n.h]]
  return [{ x: at.x + p[0][0], y: at.y + p[0][1] }, { x: at.x + p[1][0], y: at.y + p[1][1] }]
}

/**
 * After any change: a line end fixed to a shape goes to that shape's
 * connection point when the shape moved or resized; a line moved on its own
 * lets go of shapes that stayed put.
 */
function settleLines(nodes: WhiteboardNode[], before: WhiteboardNode[]): WhiteboardNode[] {
  const now = new Map(nodes.map((n) => [n.id, n])), prev = new Map(before.map((n) => [n.id, n]))
  return nodes.map((n) => {
    const item = n.data
    if (!item || !isLine(item.type) || (!item.start && !item.end)) return n
    const ends = endsOf(n)
    const next: WhiteboardItem = { ...item }
    let changed = false
    const was = prev.get(n.id)
    for (const [i, k] of (['start', 'end'] as const).entries()) {
      const at = item[k]
      if (!at) continue
      const shape = now.get(at.id)
      if (!shape) { delete next[k]; changed = true; continue }
      const port = portPoint(shape, at.side)
      const old = prev.get(at.id)
      const together = !!was && !!old && shape.w === old.w && shape.h === old.h && shape.x - old.x === n.x - was.x && shape.y - old.y === n.y - was.y
      if ((!old || !sameRect(old, shape)) && !together) { ends[i] = port; changed = true }
      else if (Math.hypot(ends[i].x - port.x, ends[i].y - port.y) > 0.5) { delete next[k]; changed = true }
    }
    return changed ? lineNode(n.id, next, ends[0], ends[1]) : n
  })
}

// Pen ink: perfect-freehand (MIT, vendored) turns the pointer's path into a smoothed outline that thins as the pen speeds up.
const PEN_INK = { size: 5, thinning: 0.55, smoothing: 0.5, streamline: 0.45, simulatePressure: true }
const f2 = (n: number) => Math.round(n * 100) / 100

/** An SVG path (filled, not stroked) for a pen stroke through `points`; `done` is false while it is still being drawn. */
function penInk(points: [number, number][], done = true): string {
  const o = getStroke(points, { ...PEN_INK, last: done })
  if (o.length < 2) return ''
  let d = `M${f2(o[0][0])},${f2(o[0][1])} Q`
  for (let i = 0; i < o.length; i++) {
    const [x0, y0] = o[i]
    const [x1, y1] = o[(i + 1) % o.length]
    d += `${f2(x0)},${f2(y0)} ${f2((x0 + x1) / 2)},${f2((y0 + y1) / 2)} `
  }
  return `${d}Z`
}

/* ---- Text in shapes, labels on lines ---- */
const TEXT_TYPES = new Set<WhiteboardItemType>(['note', 'rect', 'ellipse', 'diamond', 'text'])
const COLOURABLE = new Set<WhiteboardItemType>(['note', 'rect', 'ellipse', 'diamond'])
const alignOf = (item: WhiteboardItem): WhiteboardTextAlign => item.align ?? (item.type === 'text' ? 'left' : 'centre')
const valignOf = (item: WhiteboardItem): WhiteboardTextValign => item.valign ?? (item.type === 'text' ? 'top' : 'middle')
const ALIGN_CLASS: Record<WhiteboardTextAlign, string> = { left: 'text-left', centre: 'text-center', right: 'text-right' }
const VALIGN_CLASS: Record<WhiteboardTextValign, string> = { top: 'justify-start', middle: 'justify-center', bottom: 'justify-end' }
/**
 * Where text wraps inside a shape (relative to its box), less padding. For an
 * ellipse and a diamond it is a rectangle inscribed in the shape, made wide
 * rather than square so lines of text stay long: 0.8 × 0.6 of an ellipse
 * (0.8² + 0.6² = 1), 0.6 × 0.4 of a diamond (0.6 + 0.4 = 1).
 */
export function whiteboardTextBox(type: WhiteboardItemType, w: number, h: number): Rect {
  const [kw, kh] = type === 'ellipse' ? [0.8, 0.6] : type === 'diamond' ? [0.6, 0.4] : [1, 1]
  const pad = type === 'text' ? 2 : type === 'note' ? 12 : type === 'rect' ? 8 : 2
  const iw = w * kw, ih = h * kh
  return { x: (w - iw) / 2 + pad, y: (h - ih) / 2 + pad, w: Math.max(0, iw - 2 * pad), h: Math.max(0, ih - 2 * pad) }
}
/** A point on the segment a→b at t, nudged by `off`. */
const along = (a: Point, b: Point, t: number, off: [number, number] = [0, 0]): Point => ({ x: a.x + (b.x - a.x) * t + off[0], y: a.y + (b.y - a.y) * t + off[1] })
/** How far along a→b the point nearest `p` is (0 to 1). */
const tOn = (a: Point, b: Point, p: Point) => {
  const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy
  return len ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0.5
}
/** A label may sit this far off its line (board units); nearer than LABEL_SNAP screen pixels, it sits on it. */
const LABEL_REACH = 48, LABEL_SNAP = 6
const LABEL_MIN_W = 40, LABEL_MAX_W = 480
const MOD = typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform) ? '⌘' : 'Ctrl+'

type Drawing = { start: Point; end: Point; points: [number, number][]; shift: boolean; alt: boolean; over: string | null }

/** The in-place editor: a plain textarea (typed text stays text), growing with what is typed, caret at the end. */
function TextField({ label, value, onChange, onDone, multiline, className }: {
  label: string
  value: string
  onChange: (v: string) => void
  onDone: () => void
  multiline: boolean
  className: string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const done = useRef(false)
  const finish = () => { if (done.current) return; done.current = true; onDone() }
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${el.scrollHeight}px`
  }, [value])
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus({ preventScroll: true })
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])
  return (
    <textarea
      ref={ref}
      aria-label={label}
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey || !multiline))) { e.preventDefault(); finish() }
      }}
      className={clsx('block resize-none overflow-hidden break-words', className)}
    />
  )
}

/* ---- Component ------------------------------------------------------------- */

export function Whiteboard({ label, value: given, onChange, title = 'whiteboard', route = 'curved', defaultViewport, mermaid, className }: WhiteboardProps) {
  const value = useMemo(() => drawable(given), [given])
  const editable = !!onChange
  const canvas = useRef<CanvasHandle>(null)
  const canvasBox = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [tool, setTool] = useState<WhiteboardTool>('select')
  const [selected, setSelected] = useState<string[]>([])
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  // A new line label goes where the line was double-clicked.
  const [editLabelAt, setEditLabelAt] = useState<number | null>(null)
  const dblAt = useRef<Point | null>(null)
  const [labelDrag, setLabelDrag] = useState<{ id: string; at?: number; offset?: [number, number]; width?: number } | null>(null)
  const labelGrab = useRef<{ dx: number; dy: number; moved: boolean }>({ dx: 0, dy: 0, moved: false })
  const [menu, setMenu] = useState<{ at: Point; world: Point; on: 'items' | 'board'; restore: HTMLElement | null } | null>(null)
  const [drawing, setDrawingState] = useState<Drawing | null>(null)
  const drawingRef = useRef<Drawing | null>(null)
  const setDrawing = (d: Drawing | null) => { drawingRef.current = d; setDrawingState(d) }
  const [lastShape, setLastShape] = useState<WhiteboardTool>('rect')
  const [zoom, setZoom] = useState(defaultViewport?.zoom ?? 1)
  const [endpoint, setEndpoint] = useState<{ id: string; name: 'start' | 'end'; point: Point; attach?: WhiteboardAttach; over: string | null } | null>(null)
  // Shift held at the end of a use keeps the tool (Figma); tracked here because a click carries no key state of its own.
  const shiftHeld = useRef(false)
  useEffect(() => {
    const f = (e: globalThis.KeyboardEvent) => { shiftHeld.current = e.shiftKey }
    window.addEventListener('keydown', f)
    window.addEventListener('keyup', f)
    return () => { window.removeEventListener('keydown', f); window.removeEventListener('keyup', f) }
  }, [])
  const [importError, setImportError] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  const [mermaidOpen, setMermaidOpenState] = useState<'in' | 'out' | null>(null)
  const [kit, setKit] = useState<WhiteboardMermaidKit | null>(null)
  const [kitLoading, setKitLoading] = useState(false)
  /** Open a Mermaid dialog, loading the kit first if it isn't yet. */
  const setMermaidOpen = (which: 'in' | 'out' | null) => {
    setMermaidOpenState(which)
    if (!which || kit || !mermaid || kitLoading) return
    setKitLoading(true)
    mermaid().then((k) => setKit(k), (err: Error) => { setMermaidOpenState(null); setImportError(`Couldn't load Mermaid: ${err.message}`) }).finally(() => setKitLoading(false))
  }

  const nodes = value.nodes
  // Lines and arrows paint over shapes and notes: later siblings draw on top (stacking order, no z-index).
  const ordered = useMemo(() => [...nodes.filter((n) => !isLine(n.data?.type)), ...nodes.filter((n) => isLine(n.data?.type))], [nodes])
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes])
  const selNodes = selected.map((id) => byId.get(id)).filter((n): n is WhiteboardNode => !!n)

  const toBoard = (doc: CanvasDoc<WhiteboardItem>): WhiteboardBoard => ({ version: 1, nodes: doc.nodes, edges: doc.edges })
  const commit = useCallback((next: { nodes: WhiteboardNode[]; edges: CanvasEdge[] }) => canvas.current?.commit<WhiteboardItem>(next), [])

  const canvasTool: CanvasTool = tool === 'select' ? 'select' : tool === 'hand' ? 'hand' : tool === 'connector' ? 'connect' : editable ? 'draw' : 'select'

  const pick = (id: WhiteboardTool) => {
    setTool(id)
    if (SHAPE_IDS.has(id)) setLastShape(id)
    const t = TOOLS.find((x) => x.id === id)!
    setStatus(`${t.label} tool. ${isMaker(id) && id !== 'pen' ? 'Click or drag on the board, or press Enter to add one in the middle. Hold Shift to keep the tool.' : ''}`)
  }

  /** The nearest shape connection point within reach of `p`, if any. */
  const portNear = (p: Point): { point: Point; attach: WhiteboardAttach } | null => {
    const reach = PORT_REACH / zoom
    let best: { point: Point; attach: WhiteboardAttach } | null = null, bestD = reach
    for (const n of nodes) {
      const t = n.data?.type
      if (!t || isLine(t) || t === 'pen') continue
      for (const side of SIDES) {
        const q = portPoint(n, side), d = Math.hypot(q.x - p.x, q.y - p.y)
        if (d <= bestD) { bestD = d; best = { point: q, attach: { id: n.id, side } } }
      }
    }
    return best
  }
  /** Shift: the nearest 45° from `from`. */
  const at45 = (from: Point, to: Point): Point => {
    const len = Math.hypot(to.x - from.x, to.y - from.y), step = Math.PI / 4
    const a = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / step) * step
    return { x: from.x + Math.round(len * Math.cos(a) * 100) / 100, y: from.y + Math.round(len * Math.sin(a) * 100) / 100 }
  }

  /* ---- Creating ---- */
  const itemFor = (type: WhiteboardItemType): WhiteboardItem => ({ type, ...(type === 'note' ? { colour: 'yellow' as const } : type === 'rect' || type === 'ellipse' || type === 'diamond' ? { colour: 'grey' as const } : {}) })
  const add = (node: WhiteboardNode, keep = false) => {
    const type = node.data!.type
    // Frames go first so they sit behind what's in them.
    commit({ nodes: type === 'frame' ? [node, ...nodes] : [...nodes, node], edges: value.edges })
    setSelected([node.id])
    if (keep) setStatus(`Added ${TYPE_NAME[type].toLowerCase()}. ${TYPE_NAME[type]} tool kept (Shift).`)
    else {
      setTool('select')
      setStatus(`Added ${TYPE_NAME[type].toLowerCase()}.`)
      if (type !== 'pen' && !isLine(type)) startEdit(node.id, node.data!.text ?? (type === 'frame' ? 'Frame' : ''))
    }
    return node.id
  }
  const create = (type: WhiteboardItemType, rect: Rect, extra: Partial<WhiteboardItem> = {}, keep = false) =>
    add(whiteboardNode(newId(type), { ...itemFor(type), ...extra }, rect), keep)

  /** A click (under 3 screen pixels of movement) drops a default-size item; a drag sizes it. */
  const isClick = (d: Drawing) => Math.hypot(d.end.x - d.start.x, d.end.y - d.start.y) * zoom < 3
  /** The box a drag makes, exactly from the pointer: Shift squares it, Alt draws from the centre. */
  const shapeRect = (type: WhiteboardItemType, d: Drawing): Rect => {
    const [dw, dh] = DEFAULT_SIZE[type]
    if (isClick(d)) return { x: d.start.x, y: d.start.y, w: dw, h: dh }
    let dx = d.end.x - d.start.x, dy = d.end.y - d.start.y
    if (d.shift) { const m = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * m; dy = Math.sign(dy || 1) * m }
    const far = { x: d.start.x + dx, y: d.start.y + dy }
    return d.alt ? rectFrom({ x: d.start.x - dx, y: d.start.y - dy }, far) : rectFrom(d.start, far)
  }
  /** A line's ends: where the pointer went down and came up, or a connection point it landed on. */
  const lineFrom = (d: Drawing): { a: Point; b: Point; start?: WhiteboardAttach; end?: WhiteboardAttach } => {
    const s0 = d.alt ? null : portNear(d.start)
    const a0 = s0?.point ?? d.start
    if (isClick(d)) return { a: a0, b: { x: a0.x + DEFAULT_SIZE.line[0], y: a0.y }, start: s0?.attach }
    if (d.shift) {
      const b = at45(a0, d.end)
      return d.alt ? { a: { x: 2 * a0.x - b.x, y: 2 * a0.y - b.y }, b } : { a: a0, b, start: s0?.attach }
    }
    const e0 = portNear(d.end)
    const b = e0?.point ?? d.end
    return d.alt ? { a: { x: 2 * a0.x - b.x, y: 2 * a0.y - b.y }, b, end: e0?.attach } : { a: a0, b, start: s0?.attach, end: e0?.attach }
  }
  /** What a drag makes, as a node: the preview while drawing and the result are the same thing. */
  const drawnNode = (type: WhiteboardItemType, d: Drawing, id: string): WhiteboardNode => {
    if (isLine(type)) {
      const l = lineFrom(d)
      return lineNode(id, { type, ...(l.start ? { start: l.start } : {}), ...(l.end ? { end: l.end } : {}) }, l.a, l.b)
    }
    return whiteboardNode(id, itemFor(type), shapeRect(type, d))
  }

  const onDraw = (phase: 'start' | 'move' | 'end' | 'cancel', p: Point, info: CanvasPointerInfo) => {
    if (!editable || !isMaker(tool)) return
    if (phase === 'cancel') { setDrawing(null); setStatus('Drawing cancelled.'); return }
    if (phase === 'start') return setDrawing({ start: p, end: p, points: [[p.x, p.y]], shift: info.shiftKey, alt: info.altKey, over: info.over })
    const d0 = drawingRef.current
    if (!d0) return
    const d: Drawing = { ...d0, end: p, shift: info.shiftKey, alt: info.altKey, over: info.over, points: tool === 'pen' ? [...d0.points, [p.x, p.y]] : d0.points }
    if (phase === 'move') return setDrawing(d)
    setDrawing(null)
    const keep = info.shiftKey || shiftHeld.current
    if (tool === 'pen') {
      const pts = d.points
      if (pts.length < 2) return
      const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1])
      const x = Math.min(...xs) - 4, y = Math.min(...ys) - 4
      const w = Math.max(...xs) - x + 4, h = Math.max(...ys) - y + 4
      create('pen', { x, y, w: Math.max(w, 8), h: Math.max(h, 8) }, { points: pts.map(([px, py]) => [Math.round(px - x), Math.round(py - y)]) }, keep)
      return
    }
    add(drawnNode(tool, d, newId(tool)), keep)
  }

  /** Add an item in the middle of the view (keyboard: the tool key then Enter). */
  const addAtCentre = (type: WhiteboardItemType) => {
    const c = canvas.current?.viewCentre() ?? { x: 0, y: 0 }
    const [w, h] = DEFAULT_SIZE[type]
    if (isLine(type)) return add(lineNode(newId(type), { type }, { x: snap(c.x - w / 2, 20), y: snap(c.y, 20) }, { x: snap(c.x - w / 2, 20) + w, y: snap(c.y, 20) }))
    create(type, { x: snap(c.x - w / 2, 20), y: snap(c.y - h / 2, 20), w, h })
  }

  /* ---- Line ends: drag a selected line's end; it fixes to a connection point it lands on ---- */
  const onHandle = (phase: 'start' | 'move' | 'end' | 'cancel', h: { id: string; name: string }, p: Point, info: CanvasPointerInfo) => {
    const n = byId.get(h.id)
    if (!n || !isLine(n.data?.type)) return
    if (h.name === 'label' || h.name === 'label-width') return onLabelHandle(phase, n, h.name, p)
    if (h.name !== 'start' && h.name !== 'end') return
    const name: 'start' | 'end' = h.name
    if (phase === 'cancel') return setEndpoint(null)
    const [a, b] = endsOf(n)
    const other = name === 'start' ? b : a
    const near = info.shiftKey ? null : portNear(p)
    const point = info.shiftKey ? at45(other, p) : near?.point ?? p
    const ep = { id: n.id, name, point, attach: near?.attach, over: info.over }
    if (phase !== 'end') return setEndpoint(ep)
    setEndpoint(null)
    const item: WhiteboardItem = { ...n.data! }
    if (near) item[name] = near.attach
    else delete item[name]
    const moved = lineNode(n.id, item, name === 'start' ? point : a, name === 'end' ? point : b)
    commit({ nodes: nodes.map((m) => (m.id === n.id ? moved : m)), edges: value.edges })
    setStatus(near ? `${TYPE_NAME[item.type]} end fixed to ${byId.get(near.attach.id)?.label ?? 'a shape'}.` : `${TYPE_NAME[item.type]} end moved.`)
  }

  /* ---- Line labels: drag along the line (and a little off it), or drag the side handle to set the width it wraps at ---- */
  const onLabelHandle = (phase: 'start' | 'move' | 'end' | 'cancel', n: WhiteboardNode, name: 'label' | 'label-width', p: Point) => {
    if (phase === 'cancel') return setLabelDrag(null)
    const item = n.data!
    const [a, b] = endsOf(n)
    const at = item.labelAt ?? 0.5, off = item.labelOffset ?? [0, 0]
    const centre = along(a, b, at, off)
    if (phase === 'start') {
      labelGrab.current = { dx: p.x - centre.x, dy: p.y - centre.y, moved: false }
      return setLabelDrag({ id: n.id })
    }
    // A press without a move (the first half of a double-click) changes nothing.
    if (phase === 'move') labelGrab.current.moved = true
    if (phase === 'end' && !labelGrab.current.moved) return setLabelDrag(null)
    let next: { id: string; at?: number; offset?: [number, number]; width?: number }
    if (name === 'label') {
      const q = { x: p.x - labelGrab.current.dx, y: p.y - labelGrab.current.dy }
      const t = Math.round(tOn(a, b, q) * 1000) / 1000
      const base = along(a, b, t)
      let ox = q.x - base.x, oy = q.y - base.y
      const d = Math.hypot(ox, oy)
      if (d * zoom < LABEL_SNAP) { ox = 0; oy = 0 } else if (d > LABEL_REACH) { ox *= LABEL_REACH / d; oy *= LABEL_REACH / d }
      next = { id: n.id, at: t, offset: [Math.round(ox), Math.round(oy)] }
    } else {
      next = { id: n.id, width: Math.round(Math.min(LABEL_MAX_W, Math.max(LABEL_MIN_W, 2 * Math.abs(p.x - centre.x)))) }
    }
    if (phase === 'move') return setLabelDrag(next)
    setLabelDrag(null)
    const changed: WhiteboardItem = { ...item }
    if (next.at !== undefined) changed.labelAt = next.at
    if (next.offset) { if (next.offset[0] || next.offset[1]) changed.labelOffset = next.offset; else delete changed.labelOffset }
    if (next.width !== undefined) changed.labelWidth = next.width
    commit({ nodes: nodes.map((m) => (m.id === n.id ? whiteboardNode(n.id, changed, m) : m)), edges: value.edges })
    setStatus(name === 'label' ? `Label moved to ${Math.round((changed.labelAt ?? 0.5) * 100)}% along the ${TYPE_NAME[item.type].toLowerCase()}.` : `Label width ${changed.labelWidth}.`)
  }

  /* ---- Text editing ---- */
  /** Write in a shape or note, or on a line (its label: where `at` is along it, for a new one). */
  function startEdit(id: string, text?: string, at?: Point | null) {
    if (!editable) return
    const n = byId.get(id) ?? canvasNodes().find((m) => m.id === id) ?? null
    if (n?.data?.type === 'pen') return
    setEditing(id)
    setDraft(text ?? n?.data?.text ?? '')
    if (n && isLine(n.data?.type) && !n.data?.text) {
      const [a, b] = endsOf(n)
      setEditLabelAt(at ? Math.round(tOn(a, b, at) * 1000) / 1000 : 0.5)
    } else setEditLabelAt(null)
  }
  const finishEdit = () => {
    const id = editing
    if (!id) return
    setEditing(null)
    const current = canvasNodes().find((n) => n.id === id)
    const text = draft.replace(/\s+$/, '')
    if (current && (current.data?.text ?? '') !== text) {
      const item: WhiteboardItem = { ...current.data!, text }
      if (!text) delete item.text
      if (isLine(item.type)) {
        if (!text) { delete item.labelAt; delete item.labelOffset; delete item.labelWidth }
        else if (editLabelAt !== null && item.labelAt === undefined && editLabelAt !== 0.5) item.labelAt = editLabelAt
      }
      commit({ nodes: canvasNodes().map((n) => (n.id === id ? whiteboardNode(n.id, item, n) : n)), edges: value.edges })
      setStatus(text ? `${isLine(item.type) ? 'Label' : 'Text'} saved.` : `${isLine(item.type) ? 'Label' : 'Text'} removed.`)
    }
    setEditLabelAt(null)
    requestAnimationFrame(() => canvas.current?.focusNode(id))
  }
  /** "Rectangle 3": the item's type and its place among items of that type, for the editor's name. */
  const ordinal = (n: WhiteboardNode) => `${TYPE_NAME[n.data!.type]} ${nodes.filter((m) => m.data?.type === n.data!.type).findIndex((m) => m.id === n.id) + 1}`
  // The latest nodes, for callbacks that run after a commit in the same tick.
  const latest = useRef(nodes)
  latest.current = nodes
  const canvasNodes = () => latest.current

  /* ---- Arranging ---- */
  const replace = (changed: WhiteboardNode[], message: string) => {
    const map = new Map(changed.map((n) => [n.id, n]))
    commit({ nodes: nodes.map((n) => map.get(n.id) ?? n), edges: value.edges })
    setStatus(message)
  }
  const align = (how: Parameters<typeof alignRects>[1]) => replace(alignRects(selNodes, how), `Aligned ${selNodes.length} items (${how}).`)
  const distribute = (axis: 'horizontal' | 'vertical') => replace(distributeRects(selNodes, axis), `Spaced ${selNodes.length} items evenly, ${axis}ly.`)
  /** Stacking order: to the front or back, or one step forward or backward past the next item that isn't selected. */
  const order = (where: 'front' | 'back' | 'forward' | 'backward') => {
    const ids = new Set(selected)
    if (!nodes.some((n) => ids.has(n.id))) return
    let next: WhiteboardNode[]
    if (where === 'front' || where === 'back') {
      const moving = nodes.filter((n) => ids.has(n.id)), rest = nodes.filter((n) => !ids.has(n.id))
      next = where === 'front' ? [...rest, ...moving] : [...moving, ...rest]
    } else {
      next = [...nodes]
      const step = (i: number, j: number) => { if (ids.has(next[i].id) && !ids.has(next[j].id)) [next[i], next[j]] = [next[j], next[i]] }
      if (where === 'forward') for (let i = next.length - 2; i >= 0; i--) step(i, i + 1)
      else for (let i = 1; i < next.length; i++) step(i, i - 1)
    }
    commit({ nodes: next, edges: value.edges })
    setStatus({ front: 'Brought to front.', back: 'Sent to back.', forward: 'Brought forward.', backward: 'Sent backward.' }[where])
  }
  const colour = (c: WhiteboardColour) => {
    replace(selNodes.filter((n) => n.data && COLOURABLE.has(n.data.type)).map((n) => whiteboardNode(n.id, { ...n.data!, colour: c }, n)), `Colour set to ${WHITEBOARD_COLOURS[c].label.toLowerCase()}.`)
  }
  const textNodes = selNodes.filter((n) => n.data && TEXT_TYPES.has(n.data.type))
  const setAlign = (patch: { align?: WhiteboardTextAlign; valign?: WhiteboardTextValign }) => {
    replace(textNodes.map((n) => whiteboardNode(n.id, { ...n.data!, ...patch }, n)), patch.align ? `Text aligned ${patch.align === 'centre' ? 'to the centre' : patch.align}.` : `Text at the ${patch.valign}.`)
  }
  const removeSelected = () => {
    const gone = new Set(selected)
    if (!gone.size) return
    commit({ nodes: nodes.filter((n) => !gone.has(n.id)), edges: value.edges.filter((e) => !gone.has(e.id) && !gone.has(e.from) && !gone.has(e.to)) })
    setSelected([])
    setStatus(gone.size === 1 ? 'Deleted 1 item.' : `Deleted ${gone.size} items.`)
  }

  /* ---- Import and export ---- */
  const downloads = useDownload()
  const exportJson = () => {
    void downloads.save(`${title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'whiteboard'}.board.json`, boardToJson(value), 'application/json').then((r) => { if (!r.error) setStatus('Board exported as JSON.') })
  }
  const importJson = async (file: File) => {
    try {
      const board = boardFromJson(await file.text())
      commit(board)
      setImportError(null)
      setSelected([])
      setStatus(`Imported ${board.nodes.length} items from ${file.name}.`)
      requestAnimationFrame(() => canvas.current?.fit())
    } catch (err) {
      setImportError(`Couldn't import ${file.name}: ${(err as Error).message}`)
    }
  }

  /** Mermaid shapes land beside what's there (or mid-view on an empty board), selected and in view. */
  const insertMermaid = ({ board, kind }: { board: WhiteboardBoard; kind: string }) => {
    const wasEmpty = value.nodes.length === 0
    const taken = new Set(value.nodes.map((n) => n.id))
    const stamp = Date.now().toString(36)
    const id = (old: string) => (taken.has(`${stamp}-${old}`) ? `${stamp}-${old}-${Math.random().toString(36).slice(2, 6)}` : `${stamp}-${old}`)
    const ids = new Map(board.nodes.map((n) => [n.id, id(n.id)]))
    const w = Math.max(0, ...board.nodes.map((n) => n.x + n.w))
    const h = Math.max(0, ...board.nodes.map((n) => n.y + n.h))
    // An empty board: in the middle of the view. Otherwise to the right of what's there, top-aligned, so nothing is covered.
    const c = canvas.current?.viewCentre() ?? { x: 0, y: 0 }
    const dx = wasEmpty ? snap(c.x - w / 2, 20) : snap(Math.max(...value.nodes.map((n) => n.x + n.w)) + 120, 20)
    const dy = wasEmpty ? snap(c.y - h / 2, 20) : snap(Math.min(...value.nodes.map((n) => n.y)), 20)
    const nodes = board.nodes.map((n) => ({ ...n, id: ids.get(n.id)!, x: n.x + dx, y: n.y + dy }))
    const edges = board.edges.map((e) => ({ ...e, id: `${stamp}-${e.id}`, from: ids.get(e.from)!, to: ids.get(e.to)! }))
    const frames = nodes.filter((n) => n.data?.type === 'frame')
    commit({ nodes: [...frames, ...value.nodes, ...nodes.filter((n) => n.data?.type !== 'frame')], edges: [...value.edges, ...edges] })
    setSelected(nodes.map((n) => n.id))
    setStatus(`Added ${nodes.length} items from a Mermaid ${kind === 'er' ? 'ER diagram' : kind}.`)
    requestAnimationFrame(() => (wasEmpty ? canvas.current?.fit() : canvas.current?.centerOn(nodes[0].id)))
  }

  /* ---- Context menu: right-click, Shift+F10 or the menu key ---- */
  const surfaceOf = () => canvasBox.current?.querySelector<HTMLElement>('[aria-roledescription="canvas"]') ?? null
  const openMenu = (at: Point, on: 'items' | 'board', restore: HTMLElement | null) => {
    setMenu({ at, world: canvas.current?.toWorld(at.x, at.y) ?? { x: 0, y: 0 }, on, restore })
  }
  const onContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    const t = e.target as Element
    if (isTextTarget(t) || !t.closest('[aria-roledescription="canvas"]')) return
    e.preventDefault()
    if (editing) return
    const nodeEl = t.closest<HTMLElement>('[data-node-id]')
    const id = nodeEl?.dataset.nodeId ?? t.closest<SVGElement>('[data-edge-id]')?.dataset.edgeId
    // Right-click on something not selected selects it first; on the selection, the menu acts on all of it.
    if (id && !selected.includes(id)) setSelected([id])
    if (!id && selected.length) setSelected([])
    openMenu({ x: e.clientX, y: e.clientY }, id ? 'items' : 'board', nodeEl ?? surfaceOf())
  }
  const openMenuFromKeys = (target: HTMLElement) => {
    const nodeEl = target.closest<HTMLElement>('[data-node-id]')
    const id = nodeEl?.dataset.nodeId
    if (id && !selected.includes(id)) setSelected([id])
    const r = (nodeEl ?? surfaceOf() ?? target).getBoundingClientRect()
    openMenu(nodeEl ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: r.left + 16, y: r.top + 16 }, id || selected.length ? 'items' : 'board', nodeEl ?? surfaceOf())
  }
  const closeMenu = () => {
    const restore = menu?.restore
    setMenu(null)
    requestAnimationFrame(() => { if (!document.activeElement || document.activeElement === document.body) restore?.focus({ preventScroll: true }) })
  }
  const copyAsMermaid = async () => {
    if (!mermaid) return
    try {
      const k = kit ?? await mermaid()
      if (!kit) setKit(k)
      const { text } = k.boardToMermaid(value, { ids: selected })
      await navigator.clipboard.writeText(text)
      setStatus(`Copied ${selNodes.length} ${selNodes.length === 1 ? 'item' : 'items'} as Mermaid.`)
    } catch (err) {
      setImportError(`Couldn't copy as Mermaid: ${(err as Error).message}`)
    }
  }
  /** What the menu holds: only what applies, in groups with separators between them. */
  const menuGroups = (): ReactElement[][] => {
    if (!menu) return []
    const canPaste = editable && !!canvas.current?.canPaste()
    const paste = canPaste ? [
      <MenuItem key="paste" icon={ClipboardPaste} shortcut={`${MOD}V`} onClick={() => canvas.current?.paste()}>Paste</MenuItem>,
      <MenuItem key="paste-here" icon={ClipboardPaste} onClick={() => canvas.current?.paste(menu.world)}>Paste here</MenuItem>,
    ] : []
    if (menu.on === 'board') {
      return [
        paste.slice(1),
        [
          ...(nodes.length ? [<MenuItem key="all" icon={SquareDashedMousePointer} shortcut={`${MOD}A`} onClick={() => canvas.current?.selectAll()}>Select all</MenuItem>] : []),
          <MenuItem key="fit" icon={Maximize} shortcut="⇧1" onClick={() => canvas.current?.fit()}>Zoom to fit</MenuItem>,
        ],
        mermaid && editable ? [<MenuItem key="mermaid" icon={Workflow} onClick={() => setMermaidOpen('in')}>Insert Mermaid…</MenuItem>] : [],
      ]
    }
    const has = selNodes.length > 0
    const one = selNodes.length === 1 ? selNodes[0] : null
    const oneType = one?.data?.type
    const expressible = selNodes.some((n) => n.data && (TEXT_TYPES.has(n.data.type) || n.data.type === 'frame'))
    return [
      editable && has ? [
        <MenuItem key="cut" icon={Scissors} shortcut={`${MOD}X`} onClick={() => canvas.current?.cut()}>Cut</MenuItem>,
        <MenuItem key="copy" icon={Copy} shortcut={`${MOD}C`} onClick={() => canvas.current?.copy()}>Copy</MenuItem>,
        ...paste,
      ] : paste,
      editable ? [
        ...(has ? [<MenuItem key="dup" icon={CopyPlus} shortcut={`${MOD}D`} onClick={() => canvas.current?.duplicate()}>Duplicate</MenuItem>] : []),
        ...(selected.length ? [<MenuItem key="del" icon={Trash2} shortcut="⌫" onClick={removeSelected}>Delete</MenuItem>] : []),
        ...(one && oneType !== 'pen' ? [<MenuItem key="edit" icon={Pencil} shortcut="↵" onClick={() => startEdit(one.id)}>{isLine(oneType) ? (one.data?.text ? 'Edit label' : 'Add label') : 'Edit text'}</MenuItem>] : []),
      ] : [],
      editable && has ? [
        <MenuItem key="front" icon={BringToFront} shortcut="]" onClick={() => order('front')}>Bring to front</MenuItem>,
        <MenuItem key="fwd" icon={ArrowUp} shortcut={`${MOD}]`} onClick={() => order('forward')}>Bring forward</MenuItem>,
        <MenuItem key="bwd" icon={ArrowDown} shortcut={`${MOD}[`} onClick={() => order('backward')}>Send backward</MenuItem>,
        <MenuItem key="back" icon={SendToBack} shortcut="[" onClick={() => order('back')}>Send to back</MenuItem>,
      ] : [],
      [
        ...(mermaid && expressible ? [<MenuItem key="mm" icon={FileCode2} onClick={() => void copyAsMermaid()}>Copy as Mermaid</MenuItem>] : []),
        ...(editable && anyColourable ? [
          <Submenu key="colour" label="Colour" icon={Palette}>
            {COLOUR_KEYS.map((c) => <MenuItem key={c} onClick={() => colour(c)}>{WHITEBOARD_COLOURS[c].label}</MenuItem>)}
          </Submenu>,
        ] : []),
      ],
    ]
  }

  /* ---- Keys: single-letter tools (never while typing) ---- */
  const toolKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || editing || isTextTarget(e.target)) return false
    const k = e.key.toUpperCase()
    const name = e.shiftKey && k === 'L' ? 'Shift+L' : k === 'N' ? 'S' : k
    const t = TOOLS.find((x) => x.key === name)
    if (!t || (!editable && t.id !== 'select' && t.id !== 'hand')) return false
    // With exactly two items selected, L connects them (the canvas's own shortcut).
    if (t.id === 'line' && selected.filter((id) => byId.has(id)).length === 2) return false
    pick(t.id)
    e.preventDefault()
    return true
  }
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (toolKey(e)) return
    if (editing) return
    if ((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') { openMenuFromKeys(e.target as HTMLElement); e.preventDefault(); return }
    if (editable && (e.key === ']' || e.key === '[') && !e.altKey && selNodes.length) {
      const step = e.metaKey || e.ctrlKey
      order(e.key === ']' ? (step ? 'forward' : 'front') : (step ? 'backward' : 'back'))
      e.preventDefault()
      return
    }
    if (e.shiftKey && e.code === 'Digit1' && !e.metaKey && !e.ctrlKey && !e.altKey) { canvas.current?.fit(); e.preventDefault(); return }
    if (e.metaKey || e.ctrlKey || e.altKey) return
    // Enter with a creation tool on the empty canvas adds an item in the middle of the view.
    const onNode = (e.target as HTMLElement).closest('[data-node-id]')
    if (e.key === 'Enter' && !onNode && editable && isMaker(tool) && tool !== 'pen') {
      addAtCentre(tool)
      e.preventDefault()
    }
  }
  /** Arrow keys move between the toolbar's buttons. */
  const onToolbarKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
    const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
    const i = items.indexOf(document.activeElement as HTMLButtonElement)
    if (i < 0) return
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length
    items[next]?.focus()
    e.preventDefault()
  }

  /* ---- Drawing items ---- */
  const renderNode = (n: WhiteboardNode, state: CanvasNodeState) => {
    const item = n.data!
    // Text wraps in the shape's inner box, aligned as set (centred by default), and is clipped there: it never spills past the shape.
    const box = whiteboardTextBox(item.type, n.w, n.h)
    const text = (
      <div
        data-text-box=""
        data-align={alignOf(item)}
        data-valign={valignOf(item)}
        className={clsx('absolute flex flex-col overflow-hidden', VALIGN_CLASS[valignOf(item)], ALIGN_CLASS[alignOf(item)])}
        style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
      >
        {editing !== n.id && (item.text
          ? <span className={clsx('break-words whitespace-pre-wrap text-fg', item.type === 'text' ? 'text-sm' : 'text-xs')}>{item.text}</span>
          : item.type === 'text' && <span className="text-sm text-fg-muted">Text</span>)}
      </div>
    )
    switch (item.type) {
      case 'note':
        return <div className="relative h-full w-full rounded-xs shadow-elevation-1" style={{ background: tint(item.colour) }}>{text}</div>
      case 'text':
        return <div className={clsx('relative h-full w-full rounded-xs', state.selected && 'bg-surface-hover')}>{text}</div>
      case 'frame':
        return (
          <div className="h-full w-full rounded-lg border-2 border-dashed border-line-strong bg-surface-1/40">
            <Truncated><span className="absolute -top-6 left-0 max-w-full truncate text-xs font-semibold text-fg">{item.text || 'Frame'}</span></Truncated>
          </div>
        )
      case 'line':
      case 'arrow': {
        // Drawn from its ends; an end fixed to a shape follows it live while the shape is dragged or resized.
        const live = state.rectOf(n.id) ?? n
        const moved = live.x !== n.x || live.y !== n.y
        const stored = endsOf(n, live)
        const [a, b] = (['start', 'end'] as const).map((k, i) => {
          if (endpoint?.id === n.id && endpoint.name === k) return endpoint.point
          const at = item[k]
          const r = at && !moved ? state.rectOf(at.id) : undefined
          return r && at ? portPoint(r, at.side) : stored[i]
        }).map((q) => ({ x: q.x - live.x, y: q.y - live.y }))
        const head = `wb-head-${n.id}`
        // The label: on the line at its place along it (live while it or the line moves), on the surface colour so the line doesn't strike through it.
        const ld = labelDrag?.id === n.id ? labelDrag : null
        const lp = along(a, b, ld?.at ?? item.labelAt ?? 0.5, ld?.offset ?? item.labelOffset)
        const lw = ld?.width ?? item.labelWidth
        const handles = state.selected && editable
        const labelEl = item.text && editing !== n.id && (
          <div
            data-line-label=""
            data-handle={handles ? 'label' : undefined}
            className={clsx(
              'pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded-xs bg-surface-0 px-1 py-0.5 text-center text-xs break-words whitespace-pre-wrap text-fg',
              handles && 'cursor-move outline-1 outline-primary',
              !lw && 'w-max',
            )}
            style={{ left: lp.x, top: lp.y, width: lw, maxWidth: lw ? undefined : 200 }}
          >
            {item.text}
            {handles && <span aria-hidden data-handle="label-width" className="absolute top-1/2 right-0 size-2 translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded-xs border border-primary bg-surface-0" />}
          </div>
        )
        return (
          <>
          <svg aria-hidden width={1} height={1} className="absolute top-0 left-0 overflow-visible">
            {item.type === 'arrow' && (
              <defs>
                <marker id={head} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="12" markerHeight="12" orient="auto-start-reverse" markerUnits="userSpaceOnUse" className={state.selected ? 'fill-primary-text' : 'fill-fg'}>
                  <path d="M0,0 L10,5 L0,10 z" />
                </marker>
              </defs>
            )}
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} data-line-hit="" className="pointer-events-auto stroke-transparent" strokeWidth={14 / state.zoom} strokeLinecap="round" />
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} data-line="" className={state.selected ? 'stroke-primary-text' : 'stroke-fg'} strokeWidth={2} strokeLinecap="round" markerEnd={item.type === 'arrow' ? `url(#${head})` : undefined} />
            {state.selected && editable && [a, b].map((q, i) => (
              <circle key={i} data-handle={i ? 'end' : 'start'} cx={q.x} cy={q.y} r={5 / state.zoom} strokeWidth={1.5 / state.zoom} className="pointer-events-auto cursor-crosshair fill-surface-0 stroke-primary" />
            ))}
          </svg>
          {labelEl}
          </>
        )
      }
      case 'pen': {
        return <svg aria-hidden width={n.w} height={n.h} className="overflow-visible"><path data-pen-ink d={penInk(item.points ?? [])} className="fill-fg stroke-none" /></svg>
      }
      default: {
        const shape = item.type === 'rect'
          ? <rect x={1} y={1} width={n.w - 2} height={n.h - 2} rx={6} />
          : item.type === 'ellipse'
            ? <ellipse cx={n.w / 2} cy={n.h / 2} rx={n.w / 2 - 1} ry={n.h / 2 - 1} />
            : <polygon points={`${n.w / 2},1 ${n.w - 1},${n.h / 2} ${n.w / 2},${n.h - 1} 1,${n.h / 2}`} />
        return (
          <div className="relative h-full w-full">
            <svg aria-hidden width={n.w} height={n.h} className="absolute inset-0 overflow-visible">
              <g className="fill-surface-0 stroke-none">{shape}</g>
              <g className="stroke-fg" strokeWidth={1.5} style={{ fill: `var(${WHITEBOARD_COLOURS[item.colour ?? 'grey'].token})` }}>{shape}</g>
            </svg>
            {text}
          </div>
        )
      }
    }
  }

  const editingNode = editing ? byId.get(editing) : undefined
  const overlay: ReactNode = (
    <>
      {drawing && tool === 'pen' && (
        <svg aria-hidden className="pointer-events-none absolute top-0 left-0 overflow-visible" width="1" height="1">
          <path data-pen-ink d={penInk(drawing.points, false)} className="fill-fg stroke-none" />
        </svg>
      )}
      {drawing && isMaker(tool) && tool !== 'pen' && (() => {
        // The real shape, drawn by the same renderNode at the same place as the one it becomes.
        const node = drawnNode(tool, drawing, 'draw-preview')
        return (
          <div aria-hidden data-draw-preview={tool} className="pointer-events-none absolute" style={{ left: node.x, top: node.y, width: node.w, height: node.h }}>
            {renderNode(node, { selected: false, zoom, connecting: false, rectOf: () => undefined })}
          </div>
        )
      })()}
      {(() => {
        // While a line end is being placed: the connection points of the shape under it.
        const over = drawing && isLine(tool) ? drawing.over : endpoint?.over
        const shape = over ? byId.get(over) : undefined
        if (!shape || isLine(shape.data?.type) || shape.data?.type === 'pen') return null
        return SIDES.map((side) => {
          const q = portPoint(shape, side)
          return <span key={side} aria-hidden className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-primary bg-surface-0" style={{ left: q.x, top: q.y, width: 10 / zoom, height: 10 / zoom, borderWidth: 2 / zoom }} />
        })
      })()}
      {editingNode && (() => {
        // A real text field where the text goes: in the shape's inner box with its alignment, on a line where its label sits.
        const item = editingNode.data!
        const field = (className: string, multiline = true) => (
          <TextField label={`Text ${isLine(item.type) ? 'on' : 'in'} ${ordinal(editingNode)}`} value={draft} onChange={setDraft} onDone={finishEdit} multiline={multiline} className={className} />
        )
        if (item.type === 'frame') {
          return (
            <div className="absolute" style={{ left: editingNode.x, top: editingNode.y - 30, width: Math.min(editingNode.w, 320) }}>
              {field('w-full rounded-xs border-2 border-primary bg-surface-0 px-2 py-1 text-xs font-semibold text-fg', false)}
            </div>
          )
        }
        if (isLine(item.type)) {
          const [a, b] = endsOf(editingNode)
          const q = along(a, b, item.labelAt ?? editLabelAt ?? 0.5, item.labelOffset)
          return (
            <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: q.x, top: q.y, width: item.labelWidth ?? 160 }}>
              {field('w-full rounded-xs bg-surface-0 px-1 py-0.5 text-center text-xs text-fg outline-2 outline-primary')}
            </div>
          )
        }
        const box = whiteboardTextBox(item.type, editingNode.w, editingNode.h)
        return (
          <div className={clsx('absolute flex flex-col', VALIGN_CLASS[valignOf(item)])} style={{ left: editingNode.x + box.x, top: editingNode.y + box.y, width: Math.max(box.w, 40), height: Math.max(box.h, 20) }}>
            {field(clsx('w-full bg-transparent p-0 text-fg outline-none', ALIGN_CLASS[alignOf(item)], item.type === 'text' ? 'text-sm' : 'text-xs'), item.type !== 'text')}
          </div>
        )
      })()}
    </>
  )

  const toolButton = (t: ToolDef) => (
    <Tooltip key={t.id} content={<span className="flex items-center gap-2">{t.label}<Kbd>{t.key}</Kbd></span>}>
      <Button
        variant="minimal"
        size="sm"
        icon={t.icon}
        active={tool === t.id}
        aria-pressed={tool === t.id}
        aria-label={t.label}
        aria-keyshortcuts={t.key}
        onClick={() => pick(t.id)}
      />
    </Tooltip>
  )

  const anyColourable = selNodes.some((n) => n.data && COLOURABLE.has(n.data.type))
  const groups = menuGroups().filter((g) => g.length)

  return (
    <div
      ref={canvasBox}
      className={clsx('flex min-h-0 flex-col overflow-hidden border border-line bg-surface-1', className)}
      onKeyDown={(e) => { toolKey(e) }}
      onContextMenu={onContextMenu}
      // Where a double-click landed: a new line label goes there.
      onDoubleClickCapture={(e) => { dblAt.current = canvas.current?.toWorld(e.clientX, e.clientY) ?? null }}
    >
      <div role="toolbar" aria-label="Whiteboard tools" aria-orientation="horizontal" onKeyDown={onToolbarKey} className="flex shrink-0 flex-wrap items-center gap-1 border-b border-line px-2 py-1">
        <span role="group" aria-label="Tools" className="flex items-center gap-0.5">
          {toolButton(TOOLS[0])}
          {editable && (
            <>
              {toolButton(TOOLS.find((t) => t.id === 'frame')!)}
              <span role="group" aria-label="Shapes" className="flex items-center">
                {toolButton(SHAPE_TOOLS.find((t) => t.id === lastShape) ?? SHAPE_TOOLS[0])}
                <Menu trigger={<Button variant="minimal" size="sm" icon={ChevronDown} aria-label="Shapes: pick one" className="w-4 px-0" />}>
                  {SHAPE_TOOLS.map((t) => <MenuItem key={t.id} icon={t.icon} shortcut={t.key} onClick={() => pick(t.id)}>{t.label}</MenuItem>)}
                </Menu>
              </span>
              {TOOLS.filter((t) => ['pen', 'text', 'note', 'connector'].includes(t.id)).map(toolButton)}
            </>
          )}
          {toolButton(TOOLS.find((t) => t.id === 'hand')!)}
        </span>
        {editable && (
          <>
            <span aria-hidden className="mx-1 h-4 w-px bg-line" />
            <IconButton label="Undo" icon={Undo2} size="sm" onClick={() => canvas.current?.undo()} />
            <IconButton label="Redo" icon={Redo2} size="sm" onClick={() => canvas.current?.redo()} />
            <IconButton label="Delete selected" icon={Trash2} size="sm" disabled={!selected.length} onClick={removeSelected} />
            <span aria-hidden className="mx-1 h-4 w-px bg-line" />
            <span role="group" aria-label="Align" className="flex items-center">
              <IconButton label="Align left" icon={AlignStartVertical} size="sm" disabled={selNodes.length < 2} onClick={() => align('left')} />
              <IconButton label="Align centres" icon={AlignCenterVertical} size="sm" disabled={selNodes.length < 2} onClick={() => align('centre')} />
              <IconButton label="Align right" icon={AlignEndVertical} size="sm" disabled={selNodes.length < 2} onClick={() => align('right')} />
              <IconButton label="Align top" icon={AlignStartHorizontal} size="sm" disabled={selNodes.length < 2} onClick={() => align('top')} />
              <IconButton label="Align middles" icon={AlignCenterHorizontal} size="sm" disabled={selNodes.length < 2} onClick={() => align('middle')} />
              <IconButton label="Align bottom" icon={AlignEndHorizontal} size="sm" disabled={selNodes.length < 2} onClick={() => align('bottom')} />
              <IconButton label="Distribute horizontally" icon={AlignHorizontalDistributeCenter} size="sm" disabled={selNodes.length < 3} onClick={() => distribute('horizontal')} />
              <IconButton label="Distribute vertically" icon={AlignVerticalDistributeCenter} size="sm" disabled={selNodes.length < 3} onClick={() => distribute('vertical')} />
            </span>
            <span role="group" aria-label="Order" className="flex items-center">
              <IconButton label="Bring to front" icon={BringToFront} size="sm" disabled={!selNodes.length} onClick={() => order('front')} />
              <IconButton label="Send to back" icon={SendToBack} size="sm" disabled={!selNodes.length} onClick={() => order('back')} />
            </span>
            {anyColourable && (
              <span role="group" aria-label="Colour" className="ml-1 flex items-center gap-0.5">
                {COLOUR_KEYS.map((c) => (
                  <Tooltip key={c} content={WHITEBOARD_COLOURS[c].label}>
                    <button
                      type="button"
                      aria-label={`Colour: ${WHITEBOARD_COLOURS[c].label}`}
                      aria-pressed={selNodes.every((n) => n.data?.colour === c)}
                      onClick={() => colour(c)}
                      className="flex size-6 items-center justify-center rounded-sm hover:bg-surface-hover aria-pressed:bg-surface-active"
                    >
                      <span aria-hidden className="size-4 rounded-full border border-line-field" style={{ background: tint(c) }} />
                    </button>
                  </Tooltip>
                ))}
              </span>
            )}
            {textNodes.length > 0 && (
              <span role="group" aria-label="Text alignment" className="ml-1 flex items-center">
                {([['left', 'Align text left', AlignLeft], ['centre', 'Centre text', AlignCenter], ['right', 'Align text right', AlignRight]] as const).map(([v, l, icon]) => (
                  <IconButton key={v} label={l} icon={icon} size="sm" active={textNodes.every((n) => alignOf(n.data!) === v)} aria-pressed={textNodes.every((n) => alignOf(n.data!) === v)} onClick={() => setAlign({ align: v })} />
                ))}
                {([['top', 'Text to top', AlignVerticalJustifyStart], ['middle', 'Text to middle', AlignVerticalJustifyCenter], ['bottom', 'Text to bottom', AlignVerticalJustifyEnd]] as const).map(([v, l, icon]) => (
                  <IconButton key={v} label={l} icon={icon} size="sm" active={textNodes.every((n) => valignOf(n.data!) === v)} aria-pressed={textNodes.every((n) => valignOf(n.data!) === v)} onClick={() => setAlign({ valign: v })} />
                ))}
              </span>
            )}
          </>
        )}
        <span className="ml-auto flex items-center gap-1">
          {mermaid && editable && <Button size="sm" variant="minimal" icon={Workflow} loading={kitLoading && mermaidOpen === 'in'} onClick={() => setMermaidOpen('in')}>Insert Mermaid</Button>}
          {mermaid && <Button size="sm" variant="minimal" icon={FileCode2} loading={kitLoading && mermaidOpen === 'out'} onClick={() => setMermaidOpen('out')}>Export Mermaid</Button>}
          {!downloads.off && <Button size="sm" variant="minimal" icon={Download} onClick={exportJson}>Export JSON</Button>}
          {editable && (
            <>
              <Button size="sm" variant="minimal" icon={Upload} onClick={() => fileInput.current?.click()}>Import</Button>
              <input
                ref={fileInput}
                type="file"
                accept=".json,application/json"
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = '' }}
              />
            </>
          )}
        </span>
      </div>
      {importError && (
        <p role="alert" className="flex items-center gap-2 border-b border-line bg-danger-soft px-3 py-1.5 text-xs text-fg">
          <span className="flex-1">{importError}</span>
          <Button size="sm" variant="secondary" onClick={() => setImportError(null)}>Dismiss</Button>
        </p>
      )}
      <Canvas<WhiteboardItem>
        ref={canvas}
        label={label}
        nodes={ordered}
        edges={value.edges}
        onChange={onChange ? (doc) => {
          // A connector made: the tool goes back to Move unless Shift is held.
          if (tool === 'connector' && doc.edges.length > value.edges.length && !shiftHeld.current) setTool('select')
          onChange(toBoard({ nodes: settleLines(doc.nodes, value.nodes), edges: doc.edges }))
        } : undefined}
        onHandle={onHandle}
        edgesAbove
        defaultViewport={defaultViewport}
        onViewportChange={(v) => setZoom(v.zoom)}
        selected={selected}
        onSelectedChange={setSelected}
        onActivate={(id) => { startEdit(id, undefined, dblAt.current); dblAt.current = null }}
        route={route}
        tool={canvasTool}
        emptyDrag="marquee"
        onDraw={onDraw}
        overlay={overlay}
        renderNode={renderNode}
        onKeyDown={onKeyDown}
        createId={newId}
        shortcuts={WHITEBOARD_SHORTCUTS}
        empty={<p className="max-w-xs text-center text-xs text-fg-muted">{editable ? 'Empty board. Press S and click to add a sticky note, or pick a tool above.' : 'Nothing on this board.'}</p>}
        className="min-h-80 flex-1"
      />
      <p role="status" className="sr-only">{status}</p>
      {downloads.alert}
      {groups.length > 0 && (
        <ContextMenu
          open={!!menu}
          onOpenChange={(o) => { if (!o) closeMenu() }}
          at={menu?.at ?? null}
          label={menu?.on === 'board' ? 'Board actions' : selNodes.length === 1 ? `Actions for ${ordinal(selNodes[0])}` : `Actions for ${selected.length} items`}
        >
          {groups.flatMap((g, i) => (i ? [<MenuSeparator key={`sep-${i}`} />, ...g] : g))}
        </ContextMenu>
      )}
      {kit && editable && <kit.MermaidImportDialog open={mermaidOpen === 'in'} onOpenChange={(o) => setMermaidOpen(o ? 'in' : null)} onInsert={insertMermaid} />}
      {kit && <kit.MermaidExportDialog open={mermaidOpen === 'out'} onOpenChange={(o) => setMermaidOpen(o ? 'out' : null)} board={value} selected={selected} title={title} />}
    </div>
  )
}
