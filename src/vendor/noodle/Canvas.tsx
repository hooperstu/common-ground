/**
 * Canvas: the infinite surface PipelineGraph and Whiteboard are built on.
 * Pan, zoom, a dot grid with snap, a minimap, selection (click, Shift-click,
 * marquee), move by drag or arrow keys, resize, delete, undo and redo, copy
 * and paste, and connectors drawn by dragging from a port. Nodes are a
 * listbox of options, so Tab, arrows and Enter work without a mouse; the
 * Outline lists every node and connection as text.
 *
 * Controlled: pass `nodes` and `edges` and take `onChange`. Without
 * `onChange` the canvas is read-only (pan, zoom, select, open).
 */
import { Truncated } from './Tooltip'
import {
  useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState,
  type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type Ref,
} from 'react'
import clsx from 'clsx'
import { ArrowDown, ArrowUp, Keyboard, ListTree, Maximize, Minus, Plus, X, type LucideIcon } from 'lucide-react'
import { Button, IconButton } from './Button'
import { Dialog } from './Overlays'
import { Kbd } from './Tag'
import { TextInput } from './Input'
import { useDensity } from './theme'
import type { DataSeries } from './Text'
import {
  bendAt, boundsOf, contains, edgePath, intersects, portPoint, rectFrom, resizeBox, scaleRect, selfLoopPath, snap, viaPath, RESIZE_HANDLES,
  type EdgeAxis, type EdgeGeometry, type EdgeRoute, type Point, type Rect, type ResizeHandle, type Side,
} from './canvasGeometry'

/* ---- Types ---------------------------------------------------------------- */

export type CanvasNode<D = unknown> = Rect & {
  id: string
  /** The node's accessible name, and its name in the outline. */
  label: string
  /** Read after the name ("Mart, succeeded 4 minutes ago"), and shown in the outline. */
  description?: string
  /** Your data: renderNode gets it back. */
  data?: D
  /** A frame: moving it moves every node inside it. Drawn behind other nodes. */
  container?: boolean
  movable?: boolean
  resizable?: boolean
  /** Can be joined by connectors (default true when the canvas is connectable). */
  connectable?: boolean
  /**
   * Only the parts of renderNode marked pointer-events-auto take the pointer
   * (a line's stroke), and the canvas draws no ring, ports or resize box for
   * it: renderNode draws its own selection.
   */
  passThrough?: boolean
  /**
   * The default node's outline, for telling kinds apart (FB-095): 'box'
   * (default), 'pill' (a plain variable), 'double' (two borders: an outcome)
   * or 'inset' (a box with an inner border: a stock). Ignored with renderNode.
   */
  shape?: CanvasNodeShape
  /** A small icon before the label (an outside driver's lever). Default node only. */
  icon?: LucideIcon
  /** A group colour on the border: a categorical chart slot, 1 to 8. Default node only; say the group in description too. */
  tone?: DataSeries
  /** A live value drawn on the default node and read with its name (FB-096). See CanvasNodeValue. */
  value?: CanvasNodeValue
}

export type CanvasNodeShape = 'box' | 'pill' | 'double' | 'inset'

/**
 * A node's live state while a simulation plays: its level, which way it is
 * moving, how full it is, and whether it is held at a limit. The node reads
 * "Backlog, +9.9, rising, at capacity".
 */
export type CanvasNodeValue = {
  /** The level as text: '+9.9', '1,204'. */
  text: string
  trend?: 'up' | 'down'
  /** How full, 0 to 1: a tank's level, drawn as a fill rising from the bottom. Animates under the duration tokens. */
  fill?: number
  /** The value's colour. Default: the muted text colour. */
  tone?: CanvasEdgeTone
  /** Held at a limit: 'at capacity', 'at floor'. Outlines the node in flagTone and shows the words. */
  flag?: string
  flagTone?: 'warning' | 'danger'
}

export type CanvasEdgeTone = 'default' | 'primary' | 'success' | 'danger' | 'muted'

export type CanvasEdge = {
  id: string
  from: string
  to: string
  label?: string
  tone?: CanvasEdgeTone
  /** Dashes flowing towards the arrow: something is moving along it now. */
  animated?: boolean
  /** A dashed line, or 'dotted' (an unknown polarity, in causal loop notation). */
  dashed?: boolean | 'dashed' | 'dotted'
  /** Line weight from a value, 0 to 1 (a link's strength): 1 to 4 canvas units. Default: the usual 1.5. */
  weight?: number
  /** What the edge carries right now, drawn as dashes running towards the arrow (FB-094). See CanvasEdgeFlow. */
  flow?: CanvasEdgeFlow
  /** Overrides the canvas's `route` for this edge. */
  route?: EdgeRoute
  /**
   * Fixed corner points, in canvas units: the edge runs straight from its
   * source through each in turn to its target, ignoring `route` and `bend`.
   * For a layout that routes lines round nodes (layeredLayout's `routes`);
   * only on a canvas whose nodes don't move.
   */
  via?: Point[]
  /**
   * How far a curved edge bows sideways, in canvas units (positive: left of
   * the way it runs). Default 0, or 28 when an edge runs the other way between
   * the same two nodes, so A→B and B→A never overlap. On a self-edge (from ===
   * to) it makes the loop bigger. Dragging the handle on a selected edge, or
   * [ and ], changes it through onChange.
   */
  bend?: number
  /** A small disc on the edge: a causal link's polarity (+, −, ?), a count. Tap or Enter calls onEdgeBadgeActivate. */
  badge?: CanvasEdgeBadge
  /** A delay mark: two short strokes across the middle (‖), as in system dynamics. Said in the outline. */
  delay?: boolean
}

/**
 * Live flow on an edge: dashes running towards the effect, in a tone, as
 * thick as the amount. Under reduced motion the dashes stand still, at the
 * same weight. Read in the outline ("flow 60%", or your label).
 */
export type CanvasEdgeFlow = {
  /** 0 to 1: the dash's weight. */
  amount: number
  /** A tone, or a categorical chart slot (1 to 8). Default: the edge's tone. */
  tone?: CanvasEdgeTone | DataSeries
  /** How the outline says it ("pushing up strongly"). Default: the amount as a percentage. */
  label?: string
}

export type CanvasEdgeBadge = {
  /** One or two characters: '+', '−', '?'. */
  text: string
  /** The disc's colour. Default: the edge's tone. */
  tone?: CanvasEdgeTone
  /** Near the arrowhead (default), the middle, or the start. */
  at?: 'head' | 'mid' | 'tail'
  /** What the badge means, for the outline and announcements ("positive"). Default: the text. */
  label?: string
}

/**
 * A labelled symbol drawn at a point: a causal loop diagram's loop marker
 * (a circular arrow with R1 or B1 inside). Selectable and reachable by Tab
 * like a node; Enter or double-click calls onActivate with its id. Selecting
 * it highlights the nodes and edges in `path`.
 */
export type CanvasMarker = {
  id: string
  /** The centre, in canvas units. */
  x: number
  y: number
  /** Short text inside the symbol: 'R1', 'B2'. */
  label: string
  tone?: CanvasEdgeTone
  /** Which way the arrow turns. Default 'cw'. */
  direction?: 'cw' | 'ccw'
  /** Read after the name ("Reinforcing: word of mouth"), and shown in the outline. */
  description?: string
  /** Ids of the nodes and edges the marker stands for, highlighted while it is selected. */
  path?: string[]
}

/** A labelled box drawn behind the nodes (a group). Not selectable; may hold actions. */
export type CanvasRegion = Rect & { id: string; label: string; description?: string; actions?: ReactNode }

export type CanvasDoc<D = unknown> = { nodes: CanvasNode<D>[]; edges: CanvasEdge[] }
export type CanvasViewport = { x: number; y: number; zoom: number }
export type CanvasTool = 'select' | 'hand' | 'connect' | 'draw'

export type CanvasNodeState = {
  selected: boolean
  zoom: number
  connecting: boolean
  /** Where a node is drawn right now, mid-drag or mid-resize included. */
  rectOf: (id: string) => Rect | undefined
}

/** Modifier keys held during a pointer gesture. */
export type CanvasPointerInfo = { over: string | null; shiftKey: boolean; altKey: boolean }

export type CanvasHandle = {
  /** Zoom and pan so every node is in view. */
  fit: () => void
  zoomTo: (zoom: number) => void
  /** Pan so the node is in the middle, without changing the zoom. */
  centerOn: (id: string) => void
  focusNode: (id: string) => void
  /** Apply a change as one undoable step (calls onChange). */
  commit: <D>(doc: CanvasDoc<D>) => void
  undo: () => void
  redo: () => void
  /** The world point under the middle of the view: where new things go. */
  viewCentre: () => Point
  getViewport: () => CanvasViewport
  /** The world point under a viewport point (a pointer event's clientX, clientY). */
  toWorld: (clientX: number, clientY: number) => Point
  /** Copy the selection (as Ctrl/⌘+C); false when nothing is selected. */
  copy: () => boolean
  /** Copy, then delete, the selection (as Ctrl/⌘+X). */
  cut: () => void
  /** Paste what was copied (as Ctrl/⌘+V), offset a little; or with its top-left corner at `at` (Paste here). */
  paste: (at?: Point) => void
  /** Whether there is anything to paste. */
  canPaste: () => boolean
  /** Copy the selection beside itself and select the copies (as Ctrl/⌘+D); leaves the clipboard alone. */
  duplicate: () => void
  /** Select every node (as Ctrl/⌘+A). */
  selectAll: () => void
  /** Open a node's name for editing (with `renamable`). */
  rename: (id: string) => void
}

export type CanvasProps<D = unknown> = {
  /** Accessible name of the canvas ("Pipeline: daily arrivals"). */
  label: string
  nodes: CanvasNode<D>[]
  edges?: CanvasEdge[]
  regions?: CanvasRegion[]
  /** Draws a node's body inside its box. Default: a card with the label and description. */
  renderNode?: (node: CanvasNode<D>, state: CanvasNodeState) => ReactNode
  /** Edits as whole new documents. Without it the canvas is read-only. */
  onChange?: (doc: CanvasDoc<D>) => void
  /** Nodes can be dragged and moved with arrow keys (default true when editable). */
  movable?: boolean
  /** Return a reason to refuse a connection ("would make a cycle"); it is shown and announced. */
  validateConnect?: (from: string, to: string) => string | null | undefined
  /** Handle a new connection yourself. Default: add an edge through onChange. */
  onConnect?: (from: string, to: string) => void
  /** Handle deletion yourself. Default: remove through onChange. */
  onDelete?: (ids: string[]) => void
  /** Handle undo and redo yourself (when your document isn't the canvas's). */
  onUndo?: () => void
  onRedo?: () => void
  /** Connectors can be drawn (default: when editable or onConnect is given). */
  connectable?: boolean
  selected?: string[]
  defaultSelected?: string[]
  onSelectedChange?: (ids: string[]) => void
  /** Enter or double-click on a node or marker: open or edit it. Return 'rename' to rename the node in place instead (with `renamable`). */
  onActivate?: (id: string) => void | 'rename'
  /**
   * Nodes can be renamed in place: F2 (or Enter and double-click, when there
   * is no onActivate or it returns 'rename') turns the label into a text box
   * on the node. Enter saves, Escape cancels. Default false.
   */
  renamable?: boolean
  /** A rename was saved. Default: the label changes through onChange. */
  onRename?: (id: string, label: string) => void
  /**
   * Double-click, or double-tap, on empty canvas: the world point (snapped to
   * the grid when snapping). Add a node there; return its id and the canvas
   * selects it, focuses it and, with `renamable`, opens its name for editing.
   */
  onCreateAt?: (point: Point) => string | void
  /**
   * How the first view is framed (FB-090). 'auto' (default): fit everything,
   * but never below 40%, so a big map opens readable at its top left. 'all':
   * everything in view, however small (a template preview). { minZoom }:
   * fit, with your own floor (a readable size on phones).
   */
  initialFit?: 'auto' | 'all' | { minZoom: number }
  /**
   * Copy and cut (keys, menu or the handle) call this with the copied node
   * ids; what you return travels with the clipboard and comes back to
   * onPaste, so app data the canvas doesn't know (links, polarity) survives.
   */
  onCopy?: (ids: string[]) => unknown
  /**
   * Paste yourself: `payload` is what onCopy returned, `at` the world point
   * for the copies' top-left corner. Return the new node ids and the canvas
   * selects them. Without it the canvas pastes its own copy.
   */
  onPaste?: (payload: unknown, at: Point) => string[] | void
  /** Duplicate yourself: the node ids and the world point for the copies' top-left corner. Return the new ids to select them. */
  onDuplicate?: (ids: string[], at: Point) => string[] | void
  /** Labelled symbols, such as loop markers. See CanvasMarker. */
  markers?: CanvasMarker[]
  /** An edge's badge was tapped, clicked or picked with Enter (with the edge selected). */
  onEdgeBadgeActivate?: (edgeId: string) => void
  route?: EdgeRoute
  /** Which sides connectors join: 'auto' (the wider gap), or always 'horizontal' (a left-to-right graph) or 'vertical'. */
  edgeAxis?: EdgeAxis
  grid?: boolean
  gridSize?: number
  snapToGrid?: boolean
  minimap?: boolean
  tool?: CanvasTool
  /** What dragging on empty space does: 'pan' (default) or 'marquee'. Shift+drag always draws a marquee. */
  emptyDrag?: 'pan' | 'marquee'
  /**
   * Pointer input in the draw tool, in world coordinates (exactly under the
   * pointer at any zoom and pan). `over` is the node under the pointer, if
   * any. 'cancel' when Escape stops the drag.
   */
  onDraw?: (phase: 'start' | 'move' | 'end' | 'cancel', point: Point, info: CanvasPointerInfo) => void
  /**
   * Dragging an element marked data-handle="name" inside a node (a line's
   * endpoint): your renderNode draws the handle, you apply the change.
   */
  onHandle?: (phase: 'start' | 'move' | 'end' | 'cancel', handle: { id: string; name: string }, point: Point, info: CanvasPointerInfo) => void
  /** Draw connectors above the nodes rather than behind them (a whiteboard's lines sit on top). */
  edgesAbove?: boolean
  /** The smallest a node can be resized to, in canvas units (default 16). */
  minSize?: number
  /** Drawn in world coordinates above the nodes: an inline editor, a stroke in progress. */
  overlay?: ReactNode
  /** Extra rows for the shortcuts dialog. */
  shortcuts?: [string, string][]
  /** Runs before the canvas's own keys; call preventDefault to take a key. */
  onKeyDown?: (e: ReactKeyboardEvent<HTMLElement>) => void
  /** New ids for pasted nodes and edges. */
  createId?: (kind: 'node' | 'edge') => string
  /** Shown in the middle when there are no nodes. */
  empty?: ReactNode
  defaultViewport?: CanvasViewport
  onViewportChange?: (vp: CanvasViewport) => void
  ref?: Ref<CanvasHandle>
  className?: string
}

/* ---- Constants and small helpers ------------------------------------------ */

const MIN_ZOOM = 0.1, MAX_ZOOM = 4
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))
const SIDES: Side[] = ['top', 'right', 'bottom', 'left']
const TONE_STROKE: Record<CanvasEdgeTone, string> = {
  default: 'stroke-fg-subtle',
  muted: 'stroke-fg-subtle',
  primary: 'stroke-primary-text',
  success: 'stroke-success-text',
  danger: 'stroke-danger-text',
}
/** A badge's disc and text: the tone's soft fill, ringed and lettered in its text colour. */
const BADGE: Record<CanvasEdgeTone, { disc: string; text: string }> = {
  default: { disc: 'fill-surface-1 stroke-fg-subtle', text: 'fill-fg' },
  muted: { disc: 'fill-surface-1 stroke-fg-subtle', text: 'fill-fg-muted' },
  primary: { disc: 'fill-primary-soft stroke-primary-text', text: 'fill-primary-text' },
  success: { disc: 'fill-success-soft stroke-success-text', text: 'fill-success-text' },
  danger: { disc: 'fill-danger-soft stroke-danger-text', text: 'fill-danger-text' },
}
const BADGE_AT = { head: 0.8, mid: 0.5, tail: 0.2 } as const
/** Stroke classes for a flow in a categorical chart slot. */
const SERIES_STROKE: Record<DataSeries, string> = {
  1: 'stroke-chart-1', 2: 'stroke-chart-2', 3: 'stroke-chart-3', 4: 'stroke-chart-4',
  5: 'stroke-chart-5', 6: 'stroke-chart-6', 7: 'stroke-chart-7', 8: 'stroke-chart-8',
}
/** A group colour on a node's border: the slot's text version, so it reads at 3:1 on any surface. */
const SERIES_BORDER: Record<DataSeries, string> = {
  1: 'border-chart-text-1', 2: 'border-chart-text-2', 3: 'border-chart-text-3', 4: 'border-chart-text-4',
  5: 'border-chart-text-5', 6: 'border-chart-text-6', 7: 'border-chart-text-7', 8: 'border-chart-text-8',
}
const VALUE_TEXT: Record<CanvasEdgeTone, string> = {
  default: 'text-fg', muted: 'text-fg-muted', primary: 'text-primary-text', success: 'text-success-text', danger: 'text-danger-text',
}
const FILL_BG: Record<CanvasEdgeTone, string> = {
  default: 'bg-primary-soft', muted: 'bg-surface-2', primary: 'bg-primary-soft', success: 'bg-success-soft', danger: 'bg-danger-soft',
}
/** Edge weight range in canvas units, for `weight` 0 to 1. */
const WEIGHT_MIN = 1, WEIGHT_MAX = 4
const clamp01 = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0))
/** The node's outline radius by shape: the selection ring follows it. */
const SHAPE_ROUND: Record<CanvasNodeShape, string> = { box: 'rounded-md', pill: 'rounded-full', double: 'rounded-md', inset: 'rounded-sm' }
/** A node's value as words: "+9.9, rising, at capacity". */
export function nodeValueText(v: CanvasNodeValue): string {
  return [v.text, v.trend === 'up' ? 'rising' : v.trend === 'down' ? 'falling' : null, v.flag].filter(Boolean).join(', ')
}
/** A node's accessible name: its label, value and description. */
const nodeName = (n: CanvasNode) => [n.label, n.value && nodeValueText(n.value), n.description].filter(Boolean).join(', ')
/** The smallest target on touch, in CSS px (WCAG 2.5.5). */
const TOUCH_TARGET = 44
/** Bend given to each of two edges running opposite ways between one pair. */
const PAIR_BEND = 28
const TONE_FILL: Record<CanvasEdgeTone, string> = {
  default: 'fill-fg-subtle',
  muted: 'fill-fg-subtle',
  primary: 'fill-primary-text',
  success: 'fill-success-text',
  danger: 'fill-danger-text',
}
/** Shared by every canvas on the page; `payload` is what the copying canvas's onCopy returned. */
let clipboard: (CanvasDoc & { payload?: unknown }) | null = null
let idCounter = 0
const defaultId = (kind: 'node' | 'edge') => `${kind}-${Date.now().toString(36)}-${(idCounter++).toString(36)}`
const RESIZE_CURSOR: Record<ResizeHandle, string> = {
  n: 'cursor-ns-resize', s: 'cursor-ns-resize', e: 'cursor-ew-resize', w: 'cursor-ew-resize',
  nw: 'cursor-nwse-resize', se: 'cursor-nwse-resize', ne: 'cursor-nesw-resize', sw: 'cursor-nesw-resize',
}
const isTextTarget = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
const mod = (e: { metaKey: boolean; ctrlKey: boolean }) => e.metaKey || e.ctrlKey

/** The shortcuts every canvas has. */
export const CANVAS_SHORTCUTS: [string, string][] = [
  ['Tab / Shift+Tab', 'Next or previous node; where nodes can\'t be moved, into and out of the nodes'],
  ['Arrow keys, where nodes can\'t be moved', 'The nearest node that way'],
  ['Page Down / Page Up, Home / End, where nodes can\'t be moved', 'The next node or the one before, the first or the last'],
  ['Arrow keys', 'Move the selected nodes (Shift: further); on the empty canvas, pan'],
  ['Alt+Arrow keys (Shift: further)', 'Resize the selected node'],
  ['Drag an edge or corner of the selection box', 'Resize (Shift keeps the shape, Alt from the centre; past the far side flips)'],
  ['Enter', 'Open or edit the focused node; on a selected edge, its badge'],
  ['F2', 'Rename the focused node (when renaming is on)'],
  ['[ / ]', 'Bend the selected edge one way or the other'],
  ['Space', 'Select the focused node (Shift+Space adds it)'],
  ['L', 'Connect the first selected node to the second'],
  ['Delete / Backspace', 'Delete what is selected'],
  ['Ctrl/⌘+Z, Ctrl/⌘+Shift+Z', 'Undo, redo'],
  ['Ctrl/⌘+C, X, V, D', 'Copy, cut, paste, duplicate'],
  ['Ctrl/⌘+A', 'Select everything'],
  ['Escape', 'Clear the selection, or stop a drag'],
  ['+ / −', 'Zoom in, zoom out'],
  ['0 / 1', 'Fit everything, zoom to 100%'],
  ['Drag on empty space, Space+drag, scroll', 'Pan'],
  ['Shift+drag on empty space', 'Select everything in a box'],
  ['Ctrl/⌘+scroll, pinch', 'Zoom'],
  ['Double-click or double-tap on empty space', 'Add a node there (when the app allows it)'],
  ['Long-press on empty space', 'The context menu, on touch'],
  ['?', 'This list'],
]

/** An edge as the outline reads it: "To Sales (+ positive, delayed)". */
function edgeText(e: CanvasEdge, toLabel: string): string {
  const extras = [
    e.label,
    e.badge && (e.badge.label && e.badge.label !== e.badge.text ? `${e.badge.text} ${e.badge.label}` : e.badge.text),
    e.delay && 'delayed',
    e.dashed === 'dotted' && 'dotted',
    e.weight !== undefined && `weight ${Math.round(clamp01(e.weight) * 100)}%`,
    e.flow && `flow ${e.flow.label ?? `${Math.round(clamp01(e.flow.amount) * 100)}%`}`,
  ].filter(Boolean)
  return `${e.from === e.to ? 'To itself' : `To ${toLabel}`}${extras.length ? ` (${extras.join(', ')})` : ''}`
}

function DefaultNode({ node, selected }: { node: CanvasNode; selected: boolean }) {
  const shape = node.shape ?? 'box'
  const v = node.value
  const flagged = !!v?.flag
  const border = selected ? 'border-primary' : flagged ? (v?.flagTone === 'danger' ? 'border-danger' : 'border-warning') : node.tone ? SERIES_BORDER[node.tone] : 'border-line-strong'
  const Icon = node.icon
  return (
    <div
      data-shape={shape}
      className={clsx(
        'relative flex h-full w-full flex-col justify-center overflow-hidden border bg-surface-1 py-2',
        SHAPE_ROUND[shape], shape === 'pill' ? 'px-4' : 'px-3',
        (node.tone || flagged) && !selected && 'border-2', border,
      )}
    >
      {v?.fill !== undefined && (
        <div
          aria-hidden
          data-node-fill=""
          className={clsx('absolute inset-x-0 bottom-0 transition-[height] duration-(--duration-slow) ease-out', FILL_BG[v.tone ?? 'default'])}
          style={{ height: `${clamp01(v.fill) * 100}%` }}
        />
      )}
      {(shape === 'double' || shape === 'inset') && (
        <div aria-hidden className={clsx('pointer-events-none absolute border', border, shape === 'double' ? 'inset-[3px] rounded-[5px]' : 'inset-[5px] rounded-[2px]')} />
      )}
      <span className="relative flex min-w-0 items-center gap-1.5">
        {Icon && <Icon aria-hidden size={14} className="shrink-0 text-fg-muted" />}
        <Truncated><span className="truncate text-xs font-medium text-fg">{node.label}</span></Truncated>
      </span>
      {v && (
        <span data-node-value="" className="relative flex min-w-0 items-center gap-1 text-2xs tabular-nums">
          <span className={clsx('font-semibold', VALUE_TEXT[v.tone ?? 'muted'])}>{v.text}</span>
          {v.trend === 'up' && <ArrowUp aria-hidden size={11} className={VALUE_TEXT[v.tone ?? 'muted']} />}
          {v.trend === 'down' && <ArrowDown aria-hidden size={11} className={VALUE_TEXT[v.tone ?? 'muted']} />}
          {v.flag && <Truncated><span className={clsx('truncate font-medium', v.flagTone === 'danger' ? 'text-danger-text' : 'text-warning-text')}>{v.flag}</span></Truncated>}
        </span>
      )}
      {node.description && <Truncated><span className="relative truncate text-2xs text-fg-muted">{node.description}</span></Truncated>}
    </div>
  )
}

type Drag =
  | { kind: 'pan'; start: Point; vp: CanvasViewport }
  | { kind: 'move'; start: Point; ids: string[]; moved: boolean }
  | { kind: 'resize'; handle: ResizeHandle; box: Rect; rects: Map<string, Rect> }
  | { kind: 'handle'; id: string; name: string }
  | { kind: 'marquee'; start: Point; additive: boolean; base: string[] }
  | { kind: 'connect'; from: string; start: Point }
  | { kind: 'draw' }
  | { kind: 'minimap' }
  | { kind: 'bend'; id: string }

/** Whether the main pointer is coarse (a finger). */
function useCoarsePointer() {
  const query = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null
  const [coarse, setCoarse] = useState(() => !!query?.matches)
  useEffect(() => {
    if (!query) return
    const on = () => setCoarse(query.matches)
    query.addEventListener?.('change', on)
    return () => query.removeEventListener?.('change', on)
  }, [query])
  return coarse
}

/** The circular-arrow glyph of a loop marker, in a 40-unit box. */
function MarkerGlyph({ direction, tone }: { direction: 'cw' | 'ccw'; tone: CanvasEdgeTone }) {
  // An arc of about 300° round the centre; the arrowhead at the end shows the turn.
  const r = 16, c = 20
  const a0 = -60, a1 = 240
  const pt = (deg: number) => ({ x: c + r * Math.cos((deg * Math.PI) / 180), y: c + r * Math.sin((deg * Math.PI) / 180) })
  const s = pt(a0), e = pt(a1)
  const d = `M${s.x.toFixed(2)},${s.y.toFixed(2)} A${r},${r} 0 1 1 ${e.x.toFixed(2)},${e.y.toFixed(2)}`
  // Tangent at the end, along the way the arc runs (clockwise in screen space).
  const t = ((a1 + 90) * Math.PI) / 180
  const head = (x: number, y: number, ang: number) => {
    const k = 6
    const l = { x: x - k * Math.cos(ang - 0.5), y: y - k * Math.sin(ang - 0.5) }
    const rr = { x: x - k * Math.cos(ang + 0.5), y: y - k * Math.sin(ang + 0.5) }
    return `M${l.x.toFixed(2)},${l.y.toFixed(2)} L${x.toFixed(2)},${y.toFixed(2)} L${rr.x.toFixed(2)},${rr.y.toFixed(2)}`
  }
  return (
    <svg aria-hidden viewBox="0 0 40 40" className={clsx('absolute inset-0 h-full w-full overflow-visible', direction === 'ccw' && '-scale-x-100')}>
      <path d={d} className={clsx('fill-none', TONE_STROKE[tone])} strokeWidth={2} strokeLinecap="round" />
      <path d={head(e.x, e.y, t)} className={clsx('fill-none', TONE_STROKE[tone])} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/* ---- Component ------------------------------------------------------------ */

export function Canvas<D = unknown>(props: CanvasProps<D>) {
  const {
    label, nodes, edges = [], regions = [], renderNode, onChange, validateConnect, onConnect, onDelete, onUndo, onRedo,
    onActivate, route = 'orthogonal', edgeAxis = 'auto', grid = true, gridSize = 20, snapToGrid = true, minimap = true, tool = 'select', emptyDrag = 'pan',
    onDraw, onHandle, edgesAbove = false, minSize = 16, overlay, shortcuts = [], onKeyDown, createId = defaultId, empty, defaultViewport, onViewportChange, ref, className,
    renamable = false, onRename, onCreateAt, markers = [], onEdgeBadgeActivate, initialFit = 'auto', onCopy, onPaste, onDuplicate,
  } = props
  const coarse = useCoarsePointer()
  const [density] = useDensity()
  /** Touch-sized targets: on a coarse pointer, or in comfortable density. */
  const touchTargets = coarse || density === 'comfortable'
  /** One button of the view controls: as wide as the stack, square corners inside its border. */
  const control = clsx('w-full! justify-center rounded-none! px-0! focus-visible:-outline-offset-2', touchTargets && 'h-11!')
  const editable = !!onChange
  const movable = props.movable ?? editable
  const connectable = props.connectable ?? (editable || !!onConnect)
  const uid = useId().replace(/:/g, '')

  // Selection (controlled or not), kept in the order things were selected.
  const [ownSelected, setOwnSelected] = useState<string[]>(props.defaultSelected ?? [])
  const selected = props.selected ?? ownSelected
  const selectedSet = useMemo(() => new Set(selected), [selected])
  const setSelected = useCallback((ids: string[]) => {
    if (props.selected === undefined) setOwnSelected(ids)
    props.onSelectedChange?.(ids)
  }, [props])

  // Viewport.
  const [vp, setVpState] = useState<CanvasViewport>(defaultViewport ?? { x: 40, y: 40, zoom: 1 })
  const vpRef = useRef(vp)
  vpRef.current = vp
  const setVp = useCallback((next: CanvasViewport) => {
    const v = { ...next, zoom: clampZoom(next.zoom) }
    vpRef.current = v
    setVpState(v)
    onViewportChange?.(v)
  }, [onViewportChange])

  const surface = useRef<HTMLDivElement>(null)
  const nodeEls = useRef(new Map<string, HTMLElement>())
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const [pointer, setPointer] = useState<Point | null>(null)
  const [hoverTarget, setHoverTarget] = useState<string | null>(null)
  const [delta, setDelta] = useState<Point>({ x: 0, y: 0 })
  const [resized, setResized] = useState<Map<string, Rect> | null>(null)
  const [spaceDown, setSpaceDown] = useState(false)
  const [outlineOpen, setOutlineOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [notice, setNotice] = useState<{ text: string; tone: 'info' | 'danger'; n: number } | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const pointers = useRef(new Map<number, Point>())
  const pinch = useRef<{ dist: number; zoom: number } | null>(null)
  const pasteCount = useRef(0)
  const [liveBend, setLiveBend] = useState<{ id: string; bend: number } | null>(null)
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null)
  const pendingCreate = useRef<string | null>(null)
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null)
  const touchCreatedAt = useRef(0)
  const longPress = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null)

  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes])
  const doc = useMemo<CanvasDoc<D>>(() => ({ nodes, edges }), [nodes, edges])
  const docRef = useRef(doc)
  docRef.current = doc

  const say = useCallback((text: string) => setAnnouncement((a) => (a === text ? `${text} ` : text)), [])
  const refuse = useCallback((text: string) => {
    setNotice((n) => ({ text, tone: 'danger', n: (n?.n ?? 0) + 1 }))
    say(text)
  }, [say])
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(t)
  }, [notice])

  /* ---- History ---- */
  const undoStack = useRef<CanvasDoc<D>[]>([])
  const redoStack = useRef<CanvasDoc<D>[]>([])
  const commit = useCallback((next: CanvasDoc<D>) => {
    if (!onChange) return
    undoStack.current = [...undoStack.current.slice(-99), docRef.current]
    redoStack.current = []
    onChange(next)
  }, [onChange])
  const undo = useCallback(() => {
    if (onUndo) return onUndo()
    const prev = undoStack.current.pop()
    if (!prev || !onChange) return say('Nothing to undo')
    redoStack.current.push(docRef.current)
    onChange(prev)
    say('Undone')
  }, [onUndo, onChange, say])
  const redo = useCallback(() => {
    if (onRedo) return onRedo()
    const next = redoStack.current.pop()
    if (!next || !onChange) return say('Nothing to redo')
    undoStack.current.push(docRef.current)
    onChange(next)
    say('Redone')
  }, [onRedo, onChange, say])

  /* ---- Geometry ---- */
  const moving = useMemo(() => {
    if (drag?.kind !== 'move') return new Set<string>()
    return new Set(drag.ids)
  }, [drag])
  const rectOf = useCallback((n: CanvasNode<D>): Rect => {
    let r: Rect = n
    if (moving.has(n.id)) r = { ...r, x: n.x + delta.x, y: n.y + delta.y }
    const rz = resized?.get(n.id)
    if (rz) r = rz
    return r
  }, [moving, delta, resized])
  const liveRect = useCallback((id: string) => { const n = byId.get(id); return n ? rectOf(n) : undefined }, [byId, rectOf])

  /** Edges running both ways between one pair: each bows to its own side when curved. */
  const paired = useMemo(() => {
    const keys = new Set(edges.map((e) => `${e.from}\u0000${e.to}`))
    return new Set(edges.filter((e) => e.from !== e.to && keys.has(`${e.to}\u0000${e.from}`)).map((e) => e.id))
  }, [edges])
  const bendOf = useCallback((edge: CanvasEdge) => {
    if (liveBend?.id === edge.id) return liveBend.bend
    if (edge.bend !== undefined) return edge.bend
    return paired.has(edge.id) && (edge.route ?? route) === 'curved' ? PAIR_BEND : 0
  }, [liveBend, paired, route])
  /** Where an edge is drawn now, or null when an end is missing. */
  const geometryOf = useCallback((edge: CanvasEdge, bend = bendOf(edge)): EdgeGeometry | null => {
    const a = byId.get(edge.from), b = byId.get(edge.to)
    if (!a || !b) return null
    if (edge.from === edge.to) return selfLoopPath(rectOf(a), bend)
    if (edge.via?.length) return viaPath(rectOf(a), rectOf(b), edge.via, edgeAxis)
    return edgePath(rectOf(a), rectOf(b), edge.route ?? route, edgeAxis, { bend })
  }, [byId, rectOf, route, edgeAxis, bendOf])
  /** Bends show a handle on curved edges and self-edges. */
  const bendable = (edge: CanvasEdge) => edge.from === edge.to || (!edge.via?.length && (edge.route ?? route) === 'curved')

  const toWorld = useCallback((clientX: number, clientY: number): Point => {
    const box = surface.current?.getBoundingClientRect()
    const v = vpRef.current
    return { x: (clientX - (box?.left ?? 0) - v.x) / v.zoom, y: (clientY - (box?.top ?? 0) - v.y) / v.zoom }
  }, [])

  const zoomAround = useCallback((zoom: number, at?: Point) => {
    const v = vpRef.current
    const z = clampZoom(zoom)
    const p = at ?? { x: size.w / 2, y: size.h / 2 }
    const wx = (p.x - v.x) / v.zoom, wy = (p.y - v.y) / v.zoom
    setVp({ zoom: z, x: p.x - wx * z, y: p.y - wy * z })
  }, [setVp, size])

  const contentBounds = useCallback(() => boundsOf([...docRef.current.nodes, ...regions, ...markers.map((m) => ({ x: m.x - 20, y: m.y - 20, w: 40, h: 40 }))]), [regions, markers])
  /** Fit everything in view. With `minZoom`, never smaller than that: then the top left of the content shows, and the rest is a pan away. */
  const fit = useCallback((minZoom = 0) => {
    const b = contentBounds()
    const w = surface.current?.clientWidth || size.w, h = surface.current?.clientHeight || size.h
    if (!b || !w || !h) return
    const pad = 48
    const zoom = clampZoom(Math.max(minZoom, Math.min((w - pad * 2) / Math.max(b.w, 1), (h - pad * 2) / Math.max(b.h, 1), 1.25)))
    const x = b.w * zoom > w - pad * 2 ? pad / 2 - b.x * zoom : (w - b.w * zoom) / 2 - b.x * zoom
    const y = b.h * zoom > h - pad * 2 ? pad / 2 - b.y * zoom : (h - b.h * zoom) / 2 - b.y * zoom
    setVp({ zoom, x, y })
  }, [contentBounds, setVp, size])

  const centerOn = useCallback((id: string) => {
    const n = docRef.current.nodes.find((x) => x.id === id)
    const w = surface.current?.clientWidth || size.w, h = surface.current?.clientHeight || size.h
    if (!n || !w) return
    const v = vpRef.current
    setVp({ ...v, x: w / 2 - (n.x + n.w / 2) * v.zoom, y: h / 2 - (n.y + n.h / 2) * v.zoom })
  }, [setVp, size])

  /** Bring a node into view if it isn't (keyboard focus must never land off screen). */
  const reveal = useCallback((id: string) => {
    const n = docRef.current.nodes.find((x) => x.id === id)
    const w = surface.current?.clientWidth || 0, h = surface.current?.clientHeight || 0
    if (!n || !w || !h) return
    const v = vpRef.current
    const sx = n.x * v.zoom + v.x, sy = n.y * v.zoom + v.y
    if (sx < 0 || sy < 0 || sx + n.w * v.zoom > w || sy + n.h * v.zoom > h) centerOn(id)
  }, [centerOn])

  const focusNode = useCallback((id: string) => {
    nodeEls.current.get(id)?.focus({ preventScroll: true })
    reveal(id)
  }, [reveal])

  /* ---- Rename in place ---- */
  const canRename = renamable && (!!onRename || editable)
  const startRename = useCallback((id: string) => {
    const n = docRef.current.nodes.find((x) => x.id === id)
    if (!canRename || !n) return
    reveal(id)
    setRenaming({ id, value: n.label })
  }, [canRename, reveal])
  /** Enter, F2 or double-click on a node or marker. */
  const activate = (id: string) => {
    const answer = onActivate?.(id)
    if (byId.has(id) && (answer === 'rename' || (!onActivate && canRename))) startRename(id)
  }

  useImperativeHandle(ref, () => ({
    fit: () => fit(), zoomTo: (z) => zoomAround(z), centerOn, focusNode, commit: commit as CanvasHandle['commit'], undo, redo,
    viewCentre: () => {
      const v = vpRef.current
      const w = surface.current?.clientWidth || 600, h = surface.current?.clientHeight || 400
      return { x: (w / 2 - v.x) / v.zoom, y: (h / 2 - v.y) / v.zoom }
    },
    getViewport: () => vpRef.current,
    toWorld: (x, y) => toWorld(x, y),
    copy: () => clip.current.copy(),
    cut: () => clip.current.cut(),
    paste: (at) => clip.current.paste(at),
    canPaste: () => !!clipboard?.nodes.length,
    duplicate: () => clip.current.duplicate(),
    selectAll: () => clip.current.selectAll(),
    rename: (id) => startRename(id),
  }), [fit, zoomAround, centerOn, focusNode, commit, undo, redo, toWorld, startRename])

  // Size, and fit once when there is first room and content.
  const fitted = useRef(false)
  useLayoutEffect(() => {
    const el = surface.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let last = { w: el.clientWidth, h: el.clientHeight }
    // Keep the middle of the view where it was when the canvas changes size (a panel opens beside it).
    const ro = new ResizeObserver(() => {
      const next = { w: el.clientWidth, h: el.clientHeight }
      if (last.w && last.h && fitted.current) {
        const v = vpRef.current
        setVp({ ...v, x: v.x + (next.w - last.w) / 2, y: v.y + (next.h - last.h) / 2 })
      }
      last = next
      setSize(next)
    })
    ro.observe(el)
    setSize(last)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    if (fitted.current || !size.w || !size.h || !nodes.length || defaultViewport) return
    fitted.current = true
    fit(initialFit === 'all' ? 0 : typeof initialFit === 'object' ? initialFit.minZoom : 0.4)
  }, [size, nodes.length, fit, defaultViewport, initialFit])

  // Wheel: scroll pans, Ctrl/⌘+scroll (and trackpad pinch) zooms. Not passive, so the page doesn't scroll too.
  useEffect(() => {
    const el = surface.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const box = el.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey) zoomAround(vpRef.current.zoom * Math.exp(-e.deltaY * 0.01), { x: e.clientX - box.left, y: e.clientY - box.top })
      else {
        const v = vpRef.current
        const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX
        const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY
        setVp({ ...v, x: v.x - dx, y: v.y - dy })
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAround, setVp])

  /* ---- Editing operations ---- */
  const describe = useCallback((id: string) => byId.get(id)?.label ?? edges.find((e) => e.id === id)?.label ?? id, [byId, edges])

  const tryConnect = useCallback((from: string, to: string) => {
    const a = byId.get(from), b = byId.get(to)
    if (!a || !b) return
    if (edges.some((e) => e.from === from && e.to === to)) return refuse(`${a.label} is already connected to ${b.label}.`)
    const reason = validateConnect?.(from, to)
    if (reason) return refuse(reason)
    if (onConnect) onConnect(from, to)
    else if (onChange) commit({ nodes, edges: [...edges, { id: createId('edge'), from, to }] })
    else return
    say(`Connected ${a.label} to ${b.label}.`)
  }, [byId, edges, validateConnect, onConnect, onChange, commit, nodes, createId, refuse, say])

  const deleteSelected = useCallback(() => {
    if (!selected.length) return
    if (onDelete) onDelete(selected)
    else if (onChange) {
      const gone = new Set(selected)
      commit({ nodes: nodes.filter((n) => !gone.has(n.id)), edges: edges.filter((e) => !gone.has(e.id) && !gone.has(e.from) && !gone.has(e.to)) })
    } else return
    say(selected.length === 1 ? `Deleted ${describe(selected[0])}.` : `Deleted ${selected.length} items.`)
    setSelected([])
    surface.current?.focus({ preventScroll: true })
  }, [selected, onDelete, onChange, commit, nodes, edges, describe, say, setSelected])

  const copy = useCallback(() => {
    const ids = new Set(selected.filter((id) => byId.has(id)))
    if (!ids.size) return false
    clipboard = { nodes: nodes.filter((n) => ids.has(n.id)), edges: edges.filter((e) => ids.has(e.from) && ids.has(e.to)) }
    if (onCopy) clipboard.payload = onCopy([...ids])
    pasteCount.current = 0
    say(`Copied ${ids.size} ${ids.size === 1 ? 'node' : 'nodes'}.`)
    return true
  }, [selected, byId, nodes, edges, say, onCopy])

  /** Put copies of `from` on the canvas, moved by (dx, dy), and select them. */
  const place = useCallback((from: CanvasDoc, dx: number, dy: number, verb: string) => {
    if (!onChange || !from.nodes.length) return
    const map = new Map<string, string>()
    const pasted = from.nodes.map((n) => {
      const id = createId('node')
      map.set(n.id, id)
      return { ...n, id, x: n.x + dx, y: n.y + dy } as CanvasNode<D>
    })
    const pastedEdges = from.edges.map((e) => ({ ...e, id: createId('edge'), from: map.get(e.from)!, to: map.get(e.to)! }))
    commit({ nodes: [...nodes, ...pasted], edges: [...edges, ...pastedEdges] })
    setSelected(pasted.map((n) => n.id))
    say(`${verb} ${pasted.length} ${pasted.length === 1 ? 'node' : 'nodes'}.`)
    requestAnimationFrame(() => pasted[0] && nodeEls.current.get(pasted[0].id)?.focus({ preventScroll: true }))
  }, [onChange, createId, commit, nodes, edges, setSelected, say])

  /** Select what the app's own paste or duplicate made. */
  const selectMade = useCallback((ids: string[] | void, verb: string) => {
    if (!ids || !ids.length) return
    setSelected(ids)
    say(`${verb} ${ids.length} ${ids.length === 1 ? 'node' : 'nodes'}.`)
    requestAnimationFrame(() => nodeEls.current.get(ids[0])?.focus({ preventScroll: true }))
  }, [setSelected, say])

  const paste = useCallback((at?: Point) => {
    if (!clipboard?.nodes.length) return
    const x0 = Math.min(...clipboard.nodes.map((n) => n.x)), y0 = Math.min(...clipboard.nodes.map((n) => n.y))
    if (!at) pasteCount.current += 1
    const off = gridSize * 2 * pasteCount.current
    const to = at ?? { x: x0 + off, y: y0 + off }
    if (onPaste) return selectMade(onPaste(clipboard.payload, to), 'Pasted')
    place(clipboard, to.x - x0, to.y - y0, 'Pasted')
  }, [gridSize, place, onPaste, selectMade])

  const duplicate = useCallback(() => {
    const ids = new Set(selected.filter((id) => byId.has(id)))
    if (!ids.size) return
    const picked = nodes.filter((n) => ids.has(n.id))
    if (onDuplicate) {
      const at = { x: Math.min(...picked.map((n) => n.x)) + gridSize * 2, y: Math.min(...picked.map((n) => n.y)) + gridSize * 2 }
      return selectMade(onDuplicate([...ids], at), 'Duplicated')
    }
    place({ nodes: picked, edges: edges.filter((e) => ids.has(e.from) && ids.has(e.to)) }, gridSize * 2, gridSize * 2, 'Duplicated')
  }, [selected, byId, nodes, edges, gridSize, place, onDuplicate, selectMade])

  const commitRename = useCallback((save: boolean) => {
    const r = renaming
    if (!r) return
    setRenaming(null)
    const n = byId.get(r.id)
    const value = r.value.trim()
    if (save && n && value && value !== n.label) {
      if (onRename) onRename(r.id, value)
      else commit({ nodes: nodes.map((m) => (m.id === r.id ? { ...m, label: value } : m)), edges })
      say(`Renamed to ${value}.`)
    } else if (!save) say('Rename cancelled.')
    requestAnimationFrame(() => nodeEls.current.get(r.id)?.focus({ preventScroll: true }))
  }, [renaming, byId, onRename, commit, nodes, edges, say])

  /** Asks the app for a node at a viewport point (double-click or double-tap on empty canvas). */
  const createAt = (clientX: number, clientY: number) => {
    if (!onCreateAt) return
    const w = toWorld(clientX, clientY)
    const p = snapToGrid && grid ? { x: snap(w.x, gridSize), y: snap(w.y, gridSize) } : w
    const id = onCreateAt(p)
    if (typeof id === 'string') pendingCreate.current = id
  }
  // A node the app just added at onCreateAt: select it, focus it, and open its name.
  useEffect(() => {
    const id = pendingCreate.current
    if (!id || !byId.has(id)) return
    pendingCreate.current = null
    setSelected([id])
    requestAnimationFrame(() => nodeEls.current.get(id)?.focus({ preventScroll: true }))
    if (canRename) startRename(id)
    else say(`Added ${byId.get(id)!.label}.`)
  }, [byId, setSelected, canRename, startRename, say])

  /** Bend the one selected edge by `by` units, as one undoable step. */
  const bendSelected = (by: number) => {
    const edge = selected.length === 1 ? edges.find((x) => x.id === selected[0]) : undefined
    if (!edge || !editable || !bendable(edge)) return false
    const next = bendOf(edge) + by
    commit({ nodes, edges: edges.map((x) => (x.id === edge.id ? { ...x, bend: next } : x)) })
    say(`Bend ${next}.`)
    return true
  }

  const cancelLongPress = () => {
    if (longPress.current) clearTimeout(longPress.current.timer)
    longPress.current = null
  }

  const selectAll = useCallback(() => { setSelected(nodes.map((n) => n.id)); say(`${nodes.length} selected.`) }, [nodes, setSelected, say])
  const clip = useRef({ copy: () => false as boolean, cut: () => {}, paste: (_at?: Point) => {}, duplicate: () => {}, selectAll: () => {} })
  clip.current = { copy, cut: () => { if (copy()) deleteSelected() }, paste, duplicate, selectAll }

  /** Every node that moves with these: the nodes themselves, and anything inside a frame among them. */
  const withContents = useCallback((ids: string[]) => {
    const set = new Set(ids)
    for (const id of ids) {
      const n = byId.get(id)
      if (n?.container) for (const m of nodes) if (m.id !== id && contains(n, m)) set.add(m.id)
    }
    return [...set].filter((id) => byId.get(id)?.movable !== false)
  }, [byId, nodes])

  const moveBy = useCallback((ids: string[], dx: number, dy: number) => {
    const set = new Set(withContents(ids))
    if (!set.size) return
    const s = (v: number) => (snapToGrid && grid ? snap(v, gridSize) : Math.round(v))
    const lead = byId.get(ids[0])
    // Snap the lead node; the rest keep their offsets from it.
    const sdx = lead ? s(lead.x + dx) - lead.x : dx, sdy = lead ? s(lead.y + dy) - lead.y : dy
    commit({ nodes: nodes.map((n) => (set.has(n.id) ? { ...n, x: n.x + sdx, y: n.y + sdy } : n)), edges })
  }, [withContents, snapToGrid, grid, gridSize, byId, commit, nodes, edges])

  /* ---- Pointer input ---- */
  const overAt = (x: number, y: number) => (document.elementFromPoint?.(x, y) as Element | null)?.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId ?? null
  /** Selected nodes the bounding box resizes together. */
  const resizableSelection = useMemo(
    () => selected.map((id) => byId.get(id)).filter((n): n is CanvasNode<D> => !!n && n.resizable !== false && !n.passThrough),
    [selected, byId],
  )
  const startDrag = (d: Drag, e: ReactPointerEvent) => {
    dragRef.current = d
    setDrag(d)
    surface.current?.setPointerCapture?.(e.pointerId)
  }
  const endDrag = () => {
    dragRef.current = null
    setDrag(null)
    setDelta({ x: 0, y: 0 })
    setResized(null)
    setPointer(null)
    setHoverTarget(null)
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const t = e.target as Element
    // Only touch pinches: a mouse or pen press starts afresh (its last release may have landed on a menu, outside the canvas).
    if (e.pointerType !== 'touch') pointers.current.clear()
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2) {
      // Two fingers: pinch to zoom. Whatever one finger started is dropped.
      const [a, b] = [...pointers.current.values()]
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: vpRef.current.zoom }
      endDrag()
      return
    }
    if (t.closest('button, a, input, textarea, select, [contenteditable="true"]') && !t.closest('[data-node-id]')) return
    if (e.button === 2) return
    const p = toWorld(e.clientX, e.clientY)
    const nodeEl = t.closest<HTMLElement>('[data-node-id]')
    const nodeId = nodeEl?.dataset.nodeId ?? null
    // Connectors drawn above nodes still let a port under them start a connection.
    const port = t.closest<HTMLElement>('[data-port]')
      ?? (t.closest('[data-edge-id]') ? (document.elementsFromPoint?.(e.clientX, e.clientY) ?? []).find((el) => el.matches('[data-port]')) as HTMLElement | undefined : undefined)
      ?? null
    const portNodeId = port?.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId ?? null
    const edgeEl = port ? null : t.closest<SVGElement>('[data-edge-id]')
    const info = (over: string | null): CanvasPointerInfo => ({ over, shiftKey: e.shiftKey, altKey: e.altKey })
    const resizeEl = t.closest<HTMLElement>('[data-resize]')
    if (resizeEl && editable && !(e.button === 1 || tool === 'hand' || spaceDown)) {
      e.preventDefault()
      const ids = resizableSelection.map((n) => n.id)
      const box = boundsOf(resizableSelection)
      if (!box) return
      surface.current?.focus({ preventScroll: true })
      return startDrag({ kind: 'resize', handle: resizeEl.dataset.resize as ResizeHandle, box, rects: new Map(ids.map((id) => [id, byId.get(id)! as Rect])) }, e)
    }
    const bendEl = t.closest<SVGElement>('[data-bend]')
    if (bendEl && editable && tool === 'select' && !spaceDown && e.button === 0) {
      e.preventDefault()
      surface.current?.focus({ preventScroll: true })
      return startDrag({ kind: 'bend', id: bendEl.dataset.bend! }, e)
    }
    const markerEl = t.closest<HTMLElement>('[data-marker-id]')
    if (markerEl && !(e.button === 1 || tool === 'hand' || spaceDown)) {
      const id = markerEl.dataset.markerId!
      setSelected(e.shiftKey || mod(e) ? (selectedSet.has(id) ? selected.filter((i) => i !== id) : [...selected, id]) : [id])
      markerEl.focus({ preventScroll: true })
      return
    }
    const handleEl = t.closest<HTMLElement>('[data-handle]')
    if (handleEl && nodeId && editable && tool === 'select' && !spaceDown && e.button === 0) {
      e.preventDefault()
      surface.current?.focus({ preventScroll: true })
      const h = { id: nodeId, name: handleEl.dataset.handle! }
      onHandle?.('start', h, p, info(null))
      return startDrag({ kind: 'handle', ...h }, e)
    }

    if (e.button === 1 || tool === 'hand' || spaceDown) {
      e.preventDefault()
      return startDrag({ kind: 'pan', start: { x: e.clientX, y: e.clientY }, vp: vpRef.current }, e)
    }
    if (tool === 'draw') {
      e.preventDefault()
      // Focus the board, so Escape reaches it and cancels the stroke.
      surface.current?.focus({ preventScroll: true })
      onDraw?.('start', p, info(nodeId))
      return startDrag({ kind: 'draw' }, e)
    }
    if (port && portNodeId) {
      e.preventDefault()
      setPointer(p)
      return startDrag({ kind: 'connect', from: portNodeId, start: p }, e)
    }
    if (nodeId) {
      const n = byId.get(nodeId)
      if (tool === 'connect' && connectable && n?.connectable !== false) {
        e.preventDefault()
        setPointer(p)
        return startDrag({ kind: 'connect', from: nodeId, start: p }, e)
      }
      let next = selected
      if (e.shiftKey || mod(e)) next = selectedSet.has(nodeId) ? selected.filter((i) => i !== nodeId) : [...selected, nodeId]
      else if (!selectedSet.has(nodeId)) next = [nodeId]
      if (next !== selected) setSelected(next)
      nodeEls.current.get(nodeId)?.focus({ preventScroll: true })
      if (movable && next.includes(nodeId)) startDrag({ kind: 'move', start: p, ids: withContents(next.filter((i) => byId.has(i))), moved: false }, e)
      return
    }
    if (edgeEl) {
      const id = edgeEl.dataset.edgeId!
      if (t.closest('[data-edge-badge]')) {
        setSelected([id])
        surface.current?.focus({ preventScroll: true })
        onEdgeBadgeActivate?.(id)
        return
      }
      setSelected(e.shiftKey ? (selectedSet.has(id) ? selected.filter((i) => i !== id) : [...selected, id]) : [id])
      surface.current?.focus({ preventScroll: true })
      return
    }
    // Empty canvas.
    surface.current?.focus({ preventScroll: true })
    if (e.pointerType === 'touch') {
      // Double-tap adds a node (onCreateAt); a long press opens the context menu.
      const now = e.timeStamp || Date.now()
      const last = lastTap.current
      if (last && now - last.t < 350 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30 && onCreateAt) {
        lastTap.current = null
        touchCreatedAt.current = now
        createAt(e.clientX, e.clientY)
        return
      }
      lastTap.current = { t: now, x: e.clientX, y: e.clientY }
      cancelLongPress()
      const { clientX, clientY } = e
      longPress.current = {
        x: clientX, y: clientY,
        timer: setTimeout(() => {
          longPress.current = null
          endDrag()
          surface.current?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY }))
        }, 550),
      }
    }
    if (tool === 'connect') return
    if (emptyDrag === 'pan' && !e.shiftKey) {
      if (selected.length) setSelected([])
      return startDrag({ kind: 'pan', start: { x: e.clientX, y: e.clientY }, vp: vpRef.current }, e)
    }
    startDrag({ kind: 'marquee', start: p, additive: e.shiftKey, base: e.shiftKey ? selected : [] }, e)
    setPointer(p)
    if (!e.shiftKey && selected.length) setSelected([])
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      const box = surface.current!.getBoundingClientRect()
      zoomAround(pinch.current.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / Math.max(pinch.current.dist, 1)), { x: (a.x + b.x) / 2 - box.left, y: (a.y + b.y) / 2 - box.top })
      return
    }
    if (longPress.current && Math.hypot(e.clientX - longPress.current.x, e.clientY - longPress.current.y) > 8) cancelLongPress()
    const d = dragRef.current
    if (!d) return
    const p = toWorld(e.clientX, e.clientY)
    switch (d.kind) {
      case 'bend': {
        const edge = edges.find((x) => x.id === d.id)
        const g = edge && geometryOf(edge, 0)
        if (g) setLiveBend({ id: d.id, bend: bendAt(g, p) })
        break
      }
      case 'pan':
        setVp({ ...d.vp, x: d.vp.x + e.clientX - d.start.x, y: d.vp.y + e.clientY - d.start.y })
        break
      case 'move': {
        const dx = p.x - d.start.x, dy = p.y - d.start.y
        if (!d.moved && Math.hypot(dx, dy) * vpRef.current.zoom < 3) return
        d.moved = true
        setDelta({ x: dx, y: dy })
        break
      }
      case 'resize': {
        const to = resizeBox(d.box, d.handle, p, { keepRatio: e.shiftKey, fromCentre: e.altKey, min: minSize })
        setResized(new Map([...d.rects].map(([id, r]) => [id, scaleRect(r, d.box, to)])))
        break
      }
      case 'handle':
        onHandle?.('move', { id: d.id, name: d.name }, p, { over: overAt(e.clientX, e.clientY), shiftKey: e.shiftKey, altKey: e.altKey })
        break
      case 'marquee':
      case 'connect': {
        setPointer(p)
        if (d.kind === 'connect') {
          const over = (document.elementFromPoint?.(e.clientX, e.clientY) as Element | null)?.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId ?? null
          setHoverTarget(over && over !== d.from ? over : null)
        }
        break
      }
      case 'draw':
        onDraw?.('move', p, { over: overAt(e.clientX, e.clientY), shiftKey: e.shiftKey, altKey: e.altKey })
        break
      case 'minimap':
        break
    }
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId)
    cancelLongPress()
    if (pointers.current.size < 2) pinch.current = null
    const d = dragRef.current
    if (!d) return
    const p = toWorld(e.clientX, e.clientY)
    if (d.kind === 'bend') {
      const edge = edges.find((x) => x.id === d.id)
      const g = edge && geometryOf(edge, 0)
      if (edge && g) {
        const bend = bendAt(g, p)
        const resting = edge.bend ?? (paired.has(edge.id) && (edge.route ?? route) === 'curved' ? PAIR_BEND : 0)
        if (bend !== resting) {
          commit({ nodes, edges: edges.map((x) => (x.id === edge.id ? { ...x, bend } : x)) })
          say(`Bend ${bend}.`)
        }
      }
      setLiveBend(null)
    }
    if (d.kind === 'move' && d.moved) {
      const lead = d.ids[0]
      moveBy(d.ids.length ? [lead, ...d.ids.slice(1)] : d.ids, p.x - d.start.x, p.y - d.start.y)
      say(d.ids.length === 1 ? `Moved ${describe(lead)}.` : `Moved ${d.ids.length} nodes.`)
    } else if (d.kind === 'resize') {
      // Where the pointer came up, so the result is exactly the last frame drawn.
      const to = resizeBox(d.box, d.handle, p, { keepRatio: e.shiftKey, fromCentre: e.altKey, min: minSize })
      const r = (v: number) => Math.round(v * 100) / 100
      const next = new Map([...d.rects].map(([id, rect]) => { const q = scaleRect(rect, d.box, to); return [id, { x: r(q.x), y: r(q.y), w: r(q.w), h: r(q.h) }] }))
      if ([...next].some(([id, q]) => { const o = d.rects.get(id)!; return o.x !== q.x || o.y !== q.y || o.w !== q.w || o.h !== q.h })) {
        commit({ nodes: nodes.map((n) => { const q = next.get(n.id); return q ? { ...n, ...q } : n }), edges })
        say(next.size === 1 ? `Resized ${describe([...next.keys()][0])}.` : `Resized ${next.size} items.`)
      }
    } else if (d.kind === 'handle') {
      onHandle?.('end', { id: d.id, name: d.name }, p, { over: overAt(e.clientX, e.clientY), shiftKey: e.shiftKey, altKey: e.altKey })
    } else if (d.kind === 'marquee' && pointer) {
      const box = rectFrom(d.start, p)
      if (box.w * vpRef.current.zoom > 3 || box.h * vpRef.current.zoom > 3) {
        const hit = nodes.filter((n) => intersects(box, n) && !(n.container && !contains(box, n))).map((n) => n.id)
        const next = [...d.base, ...hit.filter((h) => !d.base.includes(h))]
        setSelected(next)
        if (hit.length) say(`${next.length} selected.`)
      }
    } else if (d.kind === 'connect') {
      const over = (document.elementFromPoint?.(e.clientX, e.clientY) as Element | null)?.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId ?? hoverTarget
      if (over && over !== d.from) tryConnect(d.from, over)
    } else if (d.kind === 'draw') {
      onDraw?.('end', p, { over: overAt(e.clientX, e.clientY), shiftKey: e.shiftKey, altKey: e.altKey })
    }
    endDrag()
  }

  const ordered = useMemo(() => [...nodes.filter((n) => n.container), ...nodes.filter((n) => !n.container)], [nodes])

  /* ---- Keyboard ---- */
  // Where arrows move nodes, Tab goes from node to node. Where they don't, the nodes are one tab
  // stop, as in any listbox, so a graph of 200 nodes doesn't stand between the reader and the page.
  const [lastStop, setLastStop] = useState<string | null>(null)
  const stopId = movable ? null : lastStop !== null && byId.has(lastStop) ? lastStop : selected.find((i) => byId.has(i)) ?? ordered[0]?.id ?? null

  const nearest = (from: CanvasNode<D>, key: string) => {
    const c = { x: from.x + from.w / 2, y: from.y + from.h / 2 }
    let best: CanvasNode<D> | null = null, bestScore = Infinity
    for (const n of nodes) {
      if (n.id === from.id) continue
      const dx = n.x + n.w / 2 - c.x, dy = n.y + n.h / 2 - c.y
      const along = key === 'ArrowRight' ? dx : key === 'ArrowLeft' ? -dx : key === 'ArrowDown' ? dy : -dy
      const across = key === 'ArrowRight' || key === 'ArrowLeft' ? Math.abs(dy) : Math.abs(dx)
      if (along <= 0) continue
      const score = along + across * 2
      if (score < bestScore) { bestScore = score; best = n }
    }
    return best
  }

  const handleKey = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (isTextTarget(e.target)) return
    onKeyDown?.(e)
    if (e.defaultPrevented) return
    const target = e.target as HTMLElement
    const focusedId = target.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId
    const focusedMarker = target.closest<HTMLElement>('[data-marker-id]')?.dataset.markerId
    const inSurface = !!surface.current?.contains(target)
    const k = e.key
    const done = () => { e.preventDefault(); e.stopPropagation() }

    if (k === ' ' && !focusedId && !focusedMarker && inSurface) { if (!e.repeat) setSpaceDown(true); return done() }
    if (mod(e) && (k === 'z' || k === 'Z')) { (e.shiftKey ? redo : undo)(); return done() }
    if (mod(e) && (k === 'y' || k === 'Y')) { redo(); return done() }
    if (mod(e) && (k === 'a' || k === 'A') && inSurface) { selectAll(); return done() }
    if (mod(e) && (k === 'c' || k === 'C') && editable) { if (copy()) done(); return }
    if (mod(e) && (k === 'x' || k === 'X') && editable) { if (copy()) { deleteSelected(); done() } return }
    if (mod(e) && (k === 'v' || k === 'V') && editable) { paste(); return done() }
    if (mod(e) && (k === 'd' || k === 'D') && editable) { duplicate(); return done() }
    if (mod(e)) return
    if ((k === 'Delete' || k === 'Backspace') && selected.length && (editable || onDelete)) { deleteSelected(); return done() }
    if (k === 'Escape') {
      if (dragRef.current) {
        const d = dragRef.current
        if (d.kind === 'draw') onDraw?.('cancel', pointer ?? { x: 0, y: 0 }, { over: null, shiftKey: false, altKey: false })
        if (d.kind === 'handle') onHandle?.('cancel', { id: d.id, name: d.name }, pointer ?? { x: 0, y: 0 }, { over: null, shiftKey: false, altKey: false })
        endDrag()
        say('Cancelled.')
      } else if (selected.length) { setSelected([]); say('Selection cleared.') }
      else return
      return done()
    }
    if (k === '?') { setHelpOpen(true); return done() }
    if (k === '+' || k === '=') { zoomAround(vpRef.current.zoom * 1.25); return done() }
    if (k === '-' || k === '_') { zoomAround(vpRef.current.zoom / 1.25); return done() }
    if (k === '0' && !e.altKey) { fit(); return done() }
    if (k === '1' && !e.altKey) { zoomAround(1); return done() }
    if ((k === 'l' || k === 'L') && connectable) {
      const ns = selected.filter((i) => byId.has(i))
      if (ns.length === 2) tryConnect(ns[0], ns[1])
      else refuse('Select two nodes to connect: the first is where the connection starts.')
      return done()
    }
    if (!inSurface) return
    if (focusedId && k === 'F2' && canRename) { startRename(focusedId); return done() }
    if (focusedId && (k === 'Enter' || k === 'F2')) { activate(focusedId); return done() }
    if (focusedMarker && k === 'Enter') { onActivate?.(focusedMarker); return done() }
    if (focusedMarker && k === ' ') {
      setSelected(e.shiftKey ? (selectedSet.has(focusedMarker) ? selected.filter((i) => i !== focusedMarker) : [...selected, focusedMarker]) : [focusedMarker])
      return done()
    }
    if (!focusedId && !focusedMarker && selected.length === 1) {
      const edge = edges.find((x) => x.id === selected[0])
      if (edge && k === 'Enter' && edge.badge && onEdgeBadgeActivate) { onEdgeBadgeActivate(edge.id); return done() }
      if (edge && (k === '[' || k === ']') && bendSelected(k === ']' ? 8 : -8)) return done()
    }
    if (focusedId && k === ' ') {
      setSelected(e.shiftKey ? (selectedSet.has(focusedId) ? selected.filter((i) => i !== focusedId) : [...selected, focusedId]) : [focusedId])
      return done()
    }
    if (focusedId && !movable && (k === 'Home' || k === 'End' || k === 'PageUp' || k === 'PageDown')) {
      // In reading order, so every node can be reached whatever the layout.
      const at = ordered.findIndex((n) => n.id === focusedId), last = ordered.length - 1
      const next = ordered[k === 'Home' ? 0 : k === 'End' ? last : Math.min(last, Math.max(0, at + (k === 'PageDown' ? 1 : -1)))]
      focusNode(next.id)
      if (!e.shiftKey) setSelected([next.id])
      return done()
    }
    if (k.startsWith('Arrow')) {
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k]!
      if (focusedId) {
        const ids = selectedSet.has(focusedId) ? selected.filter((i) => byId.has(i)) : [focusedId]
        const n = byId.get(focusedId)!
        if (e.altKey && editable && n.resizable !== false && ids.length === 1) {
          const step = (snapToGrid && grid ? gridSize : 10) * (e.shiftKey ? 5 : 1)
          const w = Math.max(minSize, n.w + dir[0] * step), h = Math.max(minSize, n.h + dir[1] * step)
          commit({ nodes: nodes.map((m) => (m.id === n.id ? { ...m, w, h } : m)), edges })
          say(`${describe(n.id)}: ${Math.round(w)} by ${Math.round(h)}.`)
          return done()
        }
        if (movable && !e.altKey) {
          if (!selectedSet.has(focusedId)) setSelected([focusedId])
          const step = (snapToGrid && grid ? gridSize : 10) * (e.shiftKey ? 5 : 1)
          moveBy([focusedId, ...ids.filter((i) => i !== focusedId)], dir[0] * step, dir[1] * step)
          return done()
        }
        const next = nearest(n, k)
        if (next) { focusNode(next.id); if (!e.shiftKey) setSelected([next.id]) }
        return done()
      }
      const v = vpRef.current, step = e.shiftKey ? 200 : 50
      setVp({ ...v, x: v.x - dir[0] * step, y: v.y - dir[1] * step })
      return done()
    }
  }
  const handleKeyUp = (e: ReactKeyboardEvent<HTMLElement>) => { if (e.key === ' ') setSpaceDown(false) }

  /* ---- Drawing ---- */
  const worldStyle = { transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})`, transformOrigin: '0 0' }
  const cursor = drag?.kind === 'resize' ? RESIZE_CURSOR[drag.handle] : drag?.kind === 'pan' ? 'cursor-grabbing' : tool === 'hand' || spaceDown ? 'cursor-grab' : tool === 'draw' || tool === 'connect' ? 'cursor-crosshair' : 'cursor-default'
  const marquee = drag?.kind === 'marquee' && pointer ? rectFrom(drag.start, pointer) : null
  const connectLine = drag?.kind === 'connect' && pointer ? (() => {
    const from = byId.get(drag.from)
    if (!from) return null
    const r = rectOf(from)
    const target = hoverTarget ? byId.get(hoverTarget) : null
    if (target) return edgePath(r, target, route, edgeAxis).d
    const side = SIDES.reduce((best, s) => {
      const q = portPoint(r, s), bq = portPoint(r, best)
      return Math.hypot(q.x - pointer.x, q.y - pointer.y) < Math.hypot(bq.x - pointer.x, bq.y - pointer.y) ? s : best
    }, 'right' as Side)
    const s = portPoint(r, side)
    return `M${s.x},${s.y} L${pointer.x},${pointer.y}`
  })() : null
  const gridPx = gridSize * vp.zoom
  const showGrid = grid && gridPx >= 6
  const tones = [...new Set(edges.map((e) => e.tone ?? 'default'))]
  /** What the selected markers stand for: their paths, drawn in the primary colour. */
  const highlighted = new Set(markers.filter((m) => selectedSet.has(m.id)).flatMap((m) => m.path ?? []))
  const selectionBox = editable && tool === 'select' && drag?.kind !== 'move' && resizableSelection.length ? boundsOf(resizableSelection.map((n) => rectOf(n))) : null
  const nodeCount = nodes.length, edgeCount = edges.length
  const shortcutRows = [...CANVAS_SHORTCUTS, ...shortcuts]
  // Connectors: behind the nodes, or above them with edgesAbove.
  const edgesLayer = (
  <svg aria-hidden className="pointer-events-none absolute top-0 left-0 overflow-visible" width="1" height="1" style={worldStyle}>
    <defs>
      {(['default', 'primary', 'success', 'danger', 'muted'] as const).filter((t) => tones.includes(t) || t === 'primary' || t === 'default').map((t) => (
        <marker key={t} id={`${uid}-arrow-${t}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse" markerUnits="userSpaceOnUse" className={TONE_FILL[t]}>
          <path d="M0,0 L10,5 L0,10 z" className="stroke-none" />
        </marker>
      ))}
    </defs>
    {edges.map((edge) => {
      const g = geometryOf(edge)
      if (!g) return null
      const { d, mid } = g
      const isSel = selectedSet.has(edge.id)
      const tone = isSel || highlighted.has(edge.id) ? 'primary' : (edge.tone ?? 'default')
      // The delay strokes sit across the middle, square to the path.
      const delayMarks = edge.delay ? (() => {
        const tg = g.tangent(0.5), n = { x: -tg.y, y: tg.x }
        return [-3, 3].map((o) => {
          const c = { x: mid.x + tg.x * o, y: mid.y + tg.y * o }
          return `M${c.x - n.x * 7},${c.y - n.y * 7} L${c.x + n.x * 7},${c.y + n.y * 7}`
        }).join(' ')
      })() : null
      const badgeAt = edge.badge ? g.at(BADGE_AT[edge.badge.at ?? 'head']) : null
      const badgeTone = edge.badge?.tone ?? edge.tone ?? 'default'
      const hit = (touchTargets ? TOUCH_TARGET : 12) / vp.zoom
      return (
        <g key={edge.id} data-edge-id={edge.id} className="pointer-events-auto cursor-pointer">
          <path d={d} className="fill-none stroke-transparent" strokeWidth={hit} />
          <path
            d={d}
            markerEnd={`url(#${uid}-arrow-${tone})`}
            className={clsx('fill-none', TONE_STROKE[tone], edge.animated && 'noodle-edge-flow')}
            strokeWidth={edge.weight !== undefined ? WEIGHT_MIN + clamp01(edge.weight) * (WEIGHT_MAX - WEIGHT_MIN) + (isSel ? 0.75 : 0) : isSel || tone === 'primary' ? 2.25 : 1.5}
            strokeDasharray={edge.animated ? undefined : edge.dashed === 'dotted' ? '0.1 4' : edge.dashed ? '5 4' : undefined}
            strokeLinecap={edge.dashed === 'dotted' ? 'round' : undefined}
          />
          {edge.flow && (
            <path
              d={d}
              data-edge-flow=""
              className={clsx(
                'noodle-edge-flow fill-none opacity-80',
                typeof edge.flow.tone === 'number' ? SERIES_STROKE[edge.flow.tone] : TONE_STROKE[edge.flow.tone ?? edge.tone ?? 'default'],
              )}
              strokeWidth={1.5 + clamp01(edge.flow.amount) * 4.5}
            />
          )}
          {delayMarks && <path d={delayMarks} data-edge-delay="" className={clsx('fill-none', TONE_STROKE[tone])} strokeWidth={2} strokeLinecap="round" />}
          {edge.label && (
            <text x={mid.x} y={mid.y - (edge.delay ? 12 : 6)} textAnchor="middle" className="fill-fg-muted stroke-surface-0 text-2xs [paint-order:stroke]" strokeWidth={4}>{edge.label}</text>
          )}
          {edge.badge && badgeAt && (
            <g data-edge-badge={edge.id}>
              <circle cx={badgeAt.x} cy={badgeAt.y} r={Math.max(10, hit / 2)} className="fill-transparent stroke-none" />
              {/* An opaque backing, so the edge never shows through a soft fill. */}
              <circle cx={badgeAt.x} cy={badgeAt.y} r={10} className="fill-surface-0 stroke-none" />
              <circle cx={badgeAt.x} cy={badgeAt.y} r={10} className={BADGE[badgeTone].disc} strokeWidth={1.5} />
              <text x={badgeAt.x} y={badgeAt.y} textAnchor="middle" dominantBaseline="central" className={clsx('text-xs font-semibold', BADGE[badgeTone].text)}>{edge.badge.text}</text>
            </g>
          )}
          {isSel && editable && selected.length === 1 && bendable(edge) && (
            <g data-bend={edge.id} className="cursor-move">
              <circle cx={mid.x} cy={mid.y} r={(touchTargets ? TOUCH_TARGET / 2 : 8) / vp.zoom} className="fill-transparent stroke-none" />
              <circle cx={mid.x} cy={mid.y} r={5 / vp.zoom} className="fill-surface-0 stroke-primary-text" strokeWidth={1.5 / vp.zoom} />
            </g>
          )}
        </g>
      )
    })}
    {connectLine && <path d={connectLine} className="fill-none stroke-primary-text" strokeWidth={2} strokeDasharray="4 3" markerEnd={`url(#${uid}-arrow-primary)`} />}
  </svg>
  )

  return (
    <section
      aria-label={label}
      className={clsx('relative isolate flex min-h-0 overflow-hidden bg-surface-0', className)}
      onKeyDown={handleKey}
      onKeyUp={handleKeyUp}
    >
      <div
        ref={surface}
        role="group"
        aria-roledescription="canvas"
        aria-label={`${label}: ${nodeCount} ${nodeCount === 1 ? 'node' : 'nodes'}, ${edgeCount} ${edgeCount === 1 ? 'connection' : 'connections'}`}
        aria-describedby={`${uid}-help`}
        tabIndex={0}
        className={clsx('relative min-h-0 flex-1 touch-none overflow-hidden outline-none select-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus', cursor)}
        style={showGrid ? {
          backgroundImage: 'radial-gradient(circle, var(--line-strong) 1px, transparent 1.2px)',
          backgroundSize: `${gridPx}px ${gridPx}px`,
          backgroundPosition: `${vp.x - gridPx / 2}px ${vp.y - gridPx / 2}px`,
        } : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={(e) => { pointers.current.delete(e.pointerId); pinch.current = null; cancelLongPress(); setLiveBend(null); endDrag() }}
        onDoubleClick={(e) => {
          // A drag captures the pointer, so the browser aims the double-click at the surface: look under the pointer for the node.
          const under = (el: Element | null | undefined) => el?.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId
          const id = under(e.target as Element) ?? (document.elementsFromPoint?.(e.clientX, e.clientY) ?? []).map(under).find(Boolean)
          if (id) return activate(id)
          const t = e.target as Element
          const marker = t.closest<HTMLElement>('[data-marker-id]')?.dataset.markerId
          if (marker) return onActivate?.(marker)
          // Empty canvas: a new node there. A double-tap already did this on touch.
          if (t.closest('[data-edge-id], [data-resize], input') || (e.timeStamp || Date.now()) - touchCreatedAt.current < 600) return
          createAt(e.clientX, e.clientY)
        }}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSpaceDown(false) }}
      >
        <p id={`${uid}-help`} className="sr-only">
          {movable ? 'Tab moves between nodes. Arrow keys move the selected nodes.' : 'Tab goes to the nodes, then arrow keys move to the nearest one and Page Down and Page Up to the next and the one before.'} Enter opens a node. Press question mark for every shortcut.
        </p>

        {/* Regions (groups), behind everything. */}
        <div className="absolute top-0 left-0" style={worldStyle}>
          {regions.map((r) => (
            <div key={r.id} role="group" aria-label={r.description ? `${r.label}, ${r.description}` : r.label} className="absolute rounded-lg border border-dashed border-line-strong bg-surface-1/60" style={{ left: r.x, top: r.y, width: r.w, height: r.h }}>
              <div className="flex h-7 items-center gap-1.5 px-2">
                <Truncated><span className="truncate text-2xs font-semibold tracking-wide text-fg-muted uppercase">{r.label}</span></Truncated>
                {r.description && <Truncated><span className="truncate text-2xs text-fg-muted">{r.description}</span></Truncated>}
                <span className="ml-auto flex items-center">{r.actions}</span>
              </div>
            </div>
          ))}
        </div>

        {!edgesAbove && edgesLayer}

        {/* Nodes. */}
        <div role="listbox" aria-label={`${label}: nodes`} aria-multiselectable="true" className="absolute top-0 left-0" style={worldStyle}>
          {ordered.map((n) => {
            const r = rectOf(n)
            const isSel = selectedSet.has(n.id)
            const isTarget = hoverTarget === n.id
            const canConnect = connectable && n.connectable !== false && !n.passThrough
            return (
              <div
                key={n.id}
                ref={(el) => { if (el) nodeEls.current.set(n.id, el); else nodeEls.current.delete(n.id) }}
                role="option"
                aria-selected={isSel}
                aria-label={nodeName(n as CanvasNode)}
                tabIndex={movable || n.id === stopId ? 0 : -1}
                data-node-id={n.id}
                onFocus={() => { setLastStop(n.id); reveal(n.id) }}
                className={clsx(
                  'group/node absolute outline-offset-2',
                  renderNode ? 'rounded-md' : SHAPE_ROUND[n.shape ?? 'box'],
                  n.passThrough && 'pointer-events-none',
                  // The selection box replaces the ring on nodes it resizes.
                  isSel && !n.passThrough && !(selectionBox && n.resizable !== false) && 'ring-2 ring-primary ring-offset-2 ring-offset-surface-0',
                  isTarget && 'ring-2 ring-success ring-offset-2 ring-offset-surface-0',
                  !isSel && highlighted.has(n.id) && 'outline-2 outline-dashed outline-primary',
                  movable && n.movable !== false && tool === 'select' && 'cursor-move',
                )}
                style={{ left: r.x, top: r.y, width: r.w, height: r.h }}
              >
                {renderNode ? renderNode(n, { selected: isSel, zoom: vp.zoom, connecting: drag?.kind === 'connect', rectOf: liveRect }) : <DefaultNode node={n as CanvasNode} selected={isSel} />}
                {canConnect && tool !== 'draw' && SIDES.map((s) => {
                  const q = portPoint({ x: 0, y: 0, w: r.w, h: r.h }, s)
                  const shown = isSel || drag?.kind === 'connect'
                  return (
                    <span key={s} aria-hidden>
                      {/* On touch, a 44 px target round a shown port, whatever the zoom. */}
                      {touchTargets && shown && (
                        <span data-port={s} className="absolute -translate-x-1/2 -translate-y-1/2 cursor-crosshair rounded-full" style={{ left: q.x, top: q.y, width: TOUCH_TARGET / vp.zoom, height: TOUCH_TARGET / vp.zoom }} />
                      )}
                      <span
                        data-port={s}
                        className={clsx(
                          'absolute size-3 -translate-x-1/2 -translate-y-1/2 cursor-crosshair rounded-full border-2 border-primary bg-surface-0 transition-opacity duration-(--duration-fast)',
                          shown ? 'opacity-100' : 'opacity-0 group-hover/node:opacity-100',
                        )}
                        style={{ left: q.x, top: q.y }}
                      />
                    </span>
                  )
                })}
              </div>
            )
          })}
          {markers.map((m) => {
            const isSel = selectedSet.has(m.id)
            const size = Math.max(40, touchTargets ? TOUCH_TARGET / vp.zoom : 0)
            const turn = m.direction === 'ccw' ? 'anticlockwise' : 'clockwise'
            return (
              <div
                key={m.id}
                role="option"
                aria-selected={isSel}
                aria-label={`${m.label}, ${turn} loop${m.description ? `, ${m.description}` : ''}`}
                tabIndex={0}
                data-marker-id={m.id}
                className={clsx('absolute flex items-center justify-center rounded-full outline-offset-2', isSel && 'ring-2 ring-primary ring-offset-2 ring-offset-surface-0')}
                style={{ left: m.x - size / 2, top: m.y - size / 2, width: size, height: size }}
              >
                <span className="relative size-10">
                  <MarkerGlyph direction={m.direction ?? 'cw'} tone={isSel ? 'primary' : m.tone ?? 'default'} />
                  <span aria-hidden className="absolute inset-0 flex items-center justify-center text-2xs font-semibold text-fg">{m.label}</span>
                </span>
              </div>
            )
          })}
        </div>

        {edgesAbove && edgesLayer}

        {selectionBox && (
          // The bounding box round the resizable selection: drag an edge (the whole edge, not just its middle) or a corner.
          <div className="pointer-events-none absolute top-0 left-0" data-selection-box="">
            <div
              aria-hidden
              className="absolute border border-primary"
              style={{ left: selectionBox.x * vp.zoom + vp.x, top: selectionBox.y * vp.zoom + vp.y, width: selectionBox.w * vp.zoom, height: selectionBox.h * vp.zoom }}
            />
            {RESIZE_HANDLES.map((h) => {
              const sx = selectionBox.x * vp.zoom + vp.x, sy = selectionBox.y * vp.zoom + vp.y, sw = selectionBox.w * vp.zoom, sh = selectionBox.h * vp.zoom
              const x = h.includes('w') ? sx : h.includes('e') ? sx + sw : sx + sw / 2
              const y = h.includes('n') ? sy : h.includes('s') ? sy + sh : sy + sh / 2
              const corner = h.length === 2
              const t = touchTargets ? TOUCH_TARGET : 8
              const edgeHit = !corner && (h === 'n' || h === 's' ? { left: sx, top: y - t / 2, width: sw, height: t } : { left: x - t / 2, top: sy, width: t, height: sh })
              return (
                <span key={h}>
                  {edgeHit && <span aria-hidden data-resize={h} className={clsx('pointer-events-auto absolute', RESIZE_CURSOR[h])} style={edgeHit} />}
                  {corner && touchTargets && <span aria-hidden data-resize={h} className={clsx('pointer-events-auto absolute', RESIZE_CURSOR[h])} style={{ left: x - t / 2, top: y - t / 2, width: t, height: t }} />}
                  <span
                    aria-hidden
                    data-resize={h}
                    className={clsx('pointer-events-auto absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-xs border border-primary bg-surface-0', RESIZE_CURSOR[h])}
                    style={{ left: x, top: y }}
                  />
                </span>
              )
            })}
          </div>
        )}

        {renaming && byId.get(renaming.id) && (() => {
          const r = rectOf(byId.get(renaming.id)!)
          return (
            <div className="absolute top-0 left-0" style={worldStyle}>
              <div className="absolute flex items-center px-1" style={{ left: r.x, top: r.y, width: r.w, height: r.h }}>
                <TextInput
                  size="sm"
                  className="w-full bg-surface-1"
                  aria-label={`Rename ${byId.get(renaming.id)!.label}`}
                  value={renaming.value}
                  autoFocus
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => setRenaming({ id: renaming.id, value: e.currentTarget.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); commitRename(true) }
                    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); commitRename(false) }
                  }}
                  onBlur={() => commitRename(true)}
                />
              </div>
            </div>
          )
        })()}

        {overlay && <div className="absolute top-0 left-0" style={worldStyle}>{overlay}</div>}

        {marquee && (
          <div
            aria-hidden
            className="pointer-events-none absolute rounded-xs border border-primary bg-primary-soft"
            style={{ left: marquee.x * vp.zoom + vp.x, top: marquee.y * vp.zoom + vp.y, width: marquee.w * vp.zoom, height: marquee.h * vp.zoom }}
          />
        )}

        {!nodes.length && empty && <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">{empty}</div>}
      </div>

      {/* View controls: one stack, top right, as Map's zoom buttons are. A short canvas scrolls it. */}
      <div role="group" aria-label="View" className={clsx('absolute top-2 right-2 flex max-h-[calc(100%-1rem)] flex-col overflow-x-hidden overflow-y-auto rounded-sm border border-line bg-surface-1', touchTargets ? 'w-11' : 'w-10')}>
        <IconButton label="Zoom in" icon={Plus} size="sm" onClick={() => zoomAround(vp.zoom * 1.25)} disabled={vp.zoom >= MAX_ZOOM} className={control} />
        <IconButton label="Zoom out" icon={Minus} size="sm" onClick={() => zoomAround(vp.zoom / 1.25)} disabled={vp.zoom <= MIN_ZOOM} className={control} />
        <Button variant="secondary" size="sm" onClick={() => zoomAround(1)} aria-label={`Zoom ${Math.round(vp.zoom * 100)}%. Reset to 100%`} className={clsx(control, 'border-0! text-2xs!')}>
          <span data-numeric>{Math.round(vp.zoom * 100)}%</span>
        </Button>
        <IconButton label="Fit to view" icon={Maximize} size="sm" onClick={() => fit()} className={control} />
        <IconButton label={outlineOpen ? 'Hide outline' : 'Show outline'} icon={ListTree} size="sm" active={outlineOpen} aria-expanded={outlineOpen} aria-controls={`${uid}-outline`} onClick={() => setOutlineOpen((o) => !o)} className={control} />
        <IconButton label="Keyboard shortcuts" icon={Keyboard} size="sm" onClick={() => setHelpOpen(true)} className={control} />
      </div>

      {minimap && !outlineOpen && size.w > 520 && nodes.length > 0 && <Minimap beside={size.h < (touchTargets ? 400 : 310)} nodes={nodes} regions={regions} markers={markers} vp={vp} size={size} onPan={(c) => setVp({ ...vpRef.current, x: size.w / 2 - c.x * vpRef.current.zoom, y: size.h / 2 - c.y * vpRef.current.zoom })} />}

      {outlineOpen && (
        <nav id={`${uid}-outline`} aria-label={`${label}: outline`} className={clsx('absolute top-2 bottom-2 flex w-72 flex-col overflow-hidden rounded-md border border-line bg-surface-3 shadow-elevation-2', touchTargets ? 'right-15 max-w-[calc(100%-4.25rem)]' : 'right-14 max-w-[calc(100%-4rem)]')}>
          <div className="flex h-8 shrink-0 items-center gap-2 border-b border-line px-2">
            <h3 className="flex-1 text-xs font-semibold text-fg">Outline</h3>
            <span className="text-2xs text-fg-muted" data-numeric>{nodeCount} nodes, {edgeCount} connections</span>
            <IconButton label="Close outline" icon={X} size="sm" onClick={() => setOutlineOpen(false)} />
          </div>
          <ul className="min-h-0 flex-1 overflow-auto p-1 text-xs">
            {[...nodes].sort((a, b) => a.x - b.x || a.y - b.y).map((n) => {
              const outs = edges.filter((e) => e.from === n.id && byId.has(e.to))
              const ins = edges.filter((e) => e.to === n.id && byId.has(e.from))
              return (
                <li key={n.id} className="py-0.5">
                  <button
                    type="button"
                    aria-current={selectedSet.has(n.id) || undefined}
                    className={clsx('flex w-full flex-col items-start rounded-sm px-1.5 py-1 text-left hover:bg-surface-hover', selectedSet.has(n.id) && 'bg-primary-soft')}
                    onClick={() => { setSelected([n.id]); centerOn(n.id); requestAnimationFrame(() => nodeEls.current.get(n.id)?.focus({ preventScroll: true })) }}
                  >
                    <span className="font-medium text-fg">{n.label}</span>
                    {n.value && <span data-outline-value="" className="text-2xs text-fg-muted">{nodeValueText(n.value)}</span>}
                    {n.description && <span className="text-2xs text-fg-muted">{n.description}</span>}
                  </button>
                  {(outs.length > 0 || ins.length > 0) && (
                    <ul aria-label={`Connections of ${n.label}`} className="ml-3 border-l border-line pl-2">
                      {ins.map((e) => <li key={`in-${e.id}`} className="py-0.5 text-2xs text-fg-muted">From {byId.get(e.from)!.label}</li>)}
                      {outs.map((e) => (
                        <li key={e.id}>
                          <button
                            type="button"
                            aria-current={selectedSet.has(e.id) || undefined}
                            className={clsx('w-full rounded-sm px-1 py-0.5 text-left text-2xs text-fg-muted hover:bg-surface-hover hover:text-fg', selectedSet.has(e.id) && 'bg-primary-soft text-fg')}
                            onClick={() => { setSelected([e.id]); say(`Selected the connection from ${n.label} to ${byId.get(e.to)!.label}.${editable || onDelete ? ' Press Delete to remove it.' : ''}`) }}
                          >
                            {edgeText(e, byId.get(e.to)!.label)}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
            {!nodes.length && <li className="p-2 text-fg-muted">Nothing on the canvas yet.</li>}
            {markers.length > 0 && (
              <li className="mt-1 border-t border-line pt-1">
                <span className="px-1.5 text-2xs font-semibold text-fg-muted">Loops</span>
                <ul aria-label="Loops">
                  {markers.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        aria-current={selectedSet.has(m.id) || undefined}
                        className={clsx('flex w-full flex-col items-start rounded-sm px-1.5 py-1 text-left hover:bg-surface-hover', selectedSet.has(m.id) && 'bg-primary-soft')}
                        onClick={() => { setSelected([m.id]); say(`Selected ${m.label}.`) }}
                      >
                        <span className="font-medium text-fg">{m.label}</span>
                        {m.description && <span className="text-2xs text-fg-muted">{m.description}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            )}
          </ul>
        </nav>
      )}

      {notice && (
        <div className="pointer-events-none absolute inset-x-0 top-2 flex justify-center px-2">
          <p className={clsx('pointer-events-auto flex max-w-lg items-start gap-2 rounded-md border px-3 py-2 text-xs shadow-elevation-2', notice.tone === 'danger' ? 'border-danger bg-surface-3 text-fg' : 'border-line bg-surface-3 text-fg')}>
            <span className={clsx('font-semibold', notice.tone === 'danger' ? 'text-danger-text' : 'text-fg')}>{notice.tone === 'danger' ? 'Not connected:' : 'Note:'}</span>
            <span>{notice.text}</span>
            <button type="button" aria-label="Dismiss" className="ml-1 text-fg-muted hover:text-fg" onClick={() => setNotice(null)}><X size={13} aria-hidden /></button>
          </p>
        </div>
      )}
      <p role="status" aria-live="polite" className="sr-only">{announcement}</p>

      <Dialog open={helpOpen} onOpenChange={setHelpOpen} title="Keyboard shortcuts" icon={Keyboard} width={520}>
        <table className="w-full text-xs">
          <caption className="sr-only">Canvas keyboard shortcuts</caption>
          <thead><tr><th scope="col" className="pb-1 text-left text-2xs font-medium text-fg-muted">Keys</th><th scope="col" className="pb-1 text-left text-2xs font-medium text-fg-muted">Does</th></tr></thead>
          <tbody>
            {shortcutRows.map(([keys, what]) => (
              <tr key={keys} className="border-t border-line">
                <td className="py-1.5 pr-3 align-top whitespace-nowrap">{keys.split(/(?<=\S) \/ (?=\S)|, /).map((part, i) => <Kbd key={i} className="mr-1">{part}</Kbd>)}</td>
                <td className="py-1.5 text-fg">{what}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Dialog>
    </section>
  )
}

function Minimap<D>({ beside, nodes, regions, markers, vp, size, onPan }: { /** On a short canvas: left of the view controls, not under them. */ beside: boolean; nodes: CanvasNode<D>[]; regions: CanvasRegion[]; markers: CanvasMarker[]; vp: CanvasViewport; size: { w: number; h: number }; onPan: (centre: Point) => void }) {
  const W = 160, H = 104
  const view: Rect = { x: -vp.x / vp.zoom, y: -vp.y / vp.zoom, w: size.w / vp.zoom, h: size.h / vp.zoom }
  const b = boundsOf([...nodes, ...regions, view])!
  const pad = 20
  const scale = Math.min(W / (b.w + pad * 2), H / (b.h + pad * 2))
  const ox = (W - b.w * scale) / 2 - b.x * scale, oy = (H - b.h * scale) / 2 - b.y * scale
  const dragging = useRef(false)
  const at = (e: ReactPointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    onPan({ x: (e.clientX - box.left - ox) / scale, y: (e.clientY - box.top - oy) / scale })
  }
  return (
    <svg
      aria-hidden
      width={W}
      height={H}
      className={clsx('absolute bottom-2 cursor-pointer touch-none rounded-md border border-line bg-surface-1', beside ? 'right-15' : 'right-2')}
      onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture?.(e.pointerId); at(e) }}
      onPointerMove={(e) => dragging.current && at(e)}
      onPointerUp={() => { dragging.current = false }}
    >
      {/* The view first, so its tint never hides what's in it (some brands' tints are opaque). */}
      <rect x={view.x * scale + ox} y={view.y * scale + oy} width={view.w * scale} height={view.h * scale} className="fill-primary-soft stroke-none" strokeWidth={1.5} />
      {regions.map((r) => <rect key={r.id} x={r.x * scale + ox} y={r.y * scale + oy} width={r.w * scale} height={r.h * scale} rx={2} className="fill-none stroke-line-strong" />)}
      {markers.map((m) => <circle key={m.id} cx={m.x * scale + ox} cy={m.y * scale + oy} r={Math.max(2, 20 * scale)} className="fill-none stroke-fg-subtle" />)}
      {nodes.map((n) => <rect key={n.id} x={n.x * scale + ox} y={n.y * scale + oy} width={Math.max(2, n.w * scale)} height={Math.max(2, n.h * scale)} rx={1} className={n.container ? 'fill-none stroke-fg-subtle' : 'fill-fg-subtle'} />)}
      <rect x={view.x * scale + ox} y={view.y * scale + oy} width={view.w * scale} height={view.h * scale} className="fill-none stroke-primary-text" strokeWidth={1.5} />
    </svg>
  )
}
