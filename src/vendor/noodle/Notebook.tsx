import { Truncated } from './Tooltip'
import { useEffect, useId, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import {
  ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight, CircleAlert, CircleCheck, CircleDashed, CirclePlay, CircleSlash, ClipboardPaste, Code2, Copy, CopyPlus, Download,
  Ellipsis, Eraser, Tag as Tag_, Tags, EyeOff, FileText, FolderOpen, GripVertical, Keyboard, ListTree, Lock, Merge, Play, Plus, RotateCcw, Save, Scissors, Search, Square, Trash2, Variable, X,
  type LucideIcon,
} from 'lucide-react'
import clsx from 'clsx'
import { Button, IconButton } from './Button'
import { Dialog, Drawer, Menu, MenuCheckboxItem, MenuItem, MenuLabel, MenuSeparator, Submenu } from './Overlays'
import { CodeEditor, type CodeCompletion, type CodeCompletionContext, type CodeLanguage, type CodeSignature, type CodeSignatureContext, type CodeTokenizer } from './CodeEditor'
import { TextInput } from './Input'
import { Markdown } from './Markdown'
import { Spinner } from './Spinner'
import { Table } from './Table'
import { Tag } from './Tag'
import { useDownload } from './download'
import { toIpynb, fromIpynb, cellsFromText } from './notebookFormat'
import { FieldInput } from './record/fields'
import { OutputView, OutputsWithheld, type NotebookOutput, type OutputRenderer } from './OutputView'
import { limitOutputs } from './notebookOutputs'
import { safeStorage } from './storage'
export { OutputView, DEFAULT_RENDERERS, MIME_ORDER, TABLE_MIME } from './OutputView'
import type { Intent } from './intent'

/* ---- Types ------------------------------------------------------------------ */

export type { NotebookOutput, NotebookTable, OutputRenderer } from './OutputView'

/** Code runs; Markdown renders; raw is kept as typed (for nbconvert). */
export type NotebookCellKind = 'code' | 'markdown' | 'raw'

/** Where a code cell is in its run: never run or done (idle), waiting, running, or failed. */
export type NotebookCellState = 'idle' | 'queued' | 'running' | 'error'

export type NotebookCell = {
  /** Stable and unique: React key, drag and drop, focus. */
  id: string
  kind: NotebookCellKind
  source: string
  /** Code cells: what the last run produced. */
  outputs?: NotebookOutput[]
  /** Code cells: the kernel's run counter for the last run; null when never run. */
  executionCount?: number | null
  state?: NotebookCellState
  /** When the last run finished and how long it took. */
  lastRun?: { at: number; ms: number }
  /** Outputs folded away (kept). */
  outputsCollapsed?: boolean
  /** Source folded away (kept), e.g. setup code. */
  inputCollapsed?: boolean
  /**
   * Code cells: one of your `cellTypes` ("sql", "chart"), when the cell isn't
   * the notebook's own language. Saved in .ipynb as VS Code does
   * (`metadata.vscode.languageId`).
   */
  language?: string
  /** Kept as the cell's .ipynb metadata (Jupyter's `tags` live here). */
  metadata?: Record<string, unknown>
  /** The outputs are out of date: something the cell reads has changed since it ran. */
  stale?: boolean
  /** Jupyter's clear_output(wait=True) is pending: the next output replaces the rest (see appendOutput). */
  clearPending?: boolean
  /**
   * The outputs aren't shown, and why ("Your access to the Finance lake ended
   * on 8 November 2026"): kept for the record, withheld from this person.
   */
  outputsWithheld?: string
}

/**
 * A kind of code cell of your own, offered beside Code and Markdown: a SQL cell,
 * a chart cell, an input. The kernel gets the cell (with `language` set to the
 * type's id) through onRun like any other.
 */
export type NotebookCellType = {
  /** Stored on the cell as `language`. */
  id: string
  /** "SQL": on the add buttons and in Cell type. */
  label: string
  icon?: LucideIcon
  /** Short word in the cell's gutter ("SQL"). Default: the label. */
  badge?: string
  /** The source editor's language, and your tokenizer and completions for it. */
  editorLanguage?: CodeLanguage
  tokenize?: CodeTokenizer
  complete?: (context: CodeCompletionContext) => Promise<CodeCompletion[] | null>
  /** Characters that open this type's completions as they are typed. Default: the notebook's. */
  completeTriggers?: string[]
  signature?: (context: CodeSignatureContext) => Promise<CodeSignature | null>
  placeholder?: string
  /**
   * One key that makes the selected cells this type in command mode, as Y and M
   * do ("p" for Python, "s" for SQL). Keys Jupyter uses are refused.
   */
  shortcut?: string
  /** What a new cell of this type starts with. */
  template?: string | (() => string)
  /**
   * Draw the cell's input yourself (a form, a chart builder) instead of the
   * source editor. `update` changes the cell, `run` runs it.
   */
  render?: (cell: NotebookCell, api: NotebookCellApi) => ReactNode
  /** A strip above the source editor (a SQL cell's result name, its data source). Not with `render`. */
  header?: (cell: NotebookCell, api: NotebookCellApi) => ReactNode
  /**
   * `false`: nobody adds this type by hand. A cell of it renders when a file
   * contains it, but the type is left out of the add buttons, More, Cell type,
   * its shortcut key and the shortcuts list. Default true.
   */
  addable?: boolean
  /**
   * `false`: the cell never runs. Run, Run all, Run above and below and
   * Restart and run all skip it (onRun never gets it), it has no Run control,
   * and it shows no execution count, run state or "Ran in" line; its prompt
   * reads "Doesn't run". Default true.
   */
  runnable?: boolean
}

/** What a custom cell's `render` can do. */
export type NotebookCellApi = {
  /** Change the cell; with `run`, run it as changed (an input that drives later cells). */
  update: (patch: Partial<NotebookCell>, opts?: { run?: boolean }) => void
  run: () => void
  readOnly: boolean
  /** "Cell 3 of 9": prefix for the accessible names of controls inside. */
  name: string
}

/** A side panel of your own, beside Outline and Variables (data, comments). */
export type NotebookPanel = {
  id: string
  label: string
  icon: LucideIcon
  content: ReactNode
  /** Wide panels (a data browser) get more room. */
  wide?: boolean
  /** A number on its button (3 comments, 2 parameters). */
  count?: number
}

/**
 * Things dragged in from outside the notebook (a Palette of templates). A drag
 * that carries `type` shows the drop line between cells; the drop calls
 * `onDrop` with the index the new cells go at and the dragged data.
 */
export type NotebookDrop = {
  /** The drag data type to accept (a Palette's `dragType`), or several: charts from one Palette, tables from another. */
  type: string | string[]
  /** `type` is the accepted type the drag carried, as you wrote it. */
  onDrop: (at: number, data: string, type: string) => void
}

/** Why a notebook is read-only, shown and announced above the cells. */
export type NotebookReadOnly = { reason: ReactNode }

/** The side panel's width in pixels: start, narrowest and widest. */
export type NotebookPanelSize = { default?: number; min?: number; max?: number }

/** The kernel is waiting for a line of text (Python's `input()` and `getpass()`, R's `readline()`). */
export type NotebookInputRequest = { cellId: string; prompt: string; password?: boolean }


/** A kernel variable, for the Variables panel. */
export type NotebookVariable = { name: string; type: string; value: string; size?: string }


/* ---- Kernel status ---------------------------------------------------------- */

export type KernelState = 'idle' | 'busy' | 'starting' | 'restarting' | 'dead' | 'disconnected'

const KERNEL: Record<KernelState, { word: string; intent: Intent; icon?: LucideIcon; spin?: boolean }> = {
  idle: { word: 'Idle', intent: 'none', icon: CircleDashed },
  busy: { word: 'Busy', intent: 'primary', spin: true },
  starting: { word: 'Starting', intent: 'none', spin: true },
  restarting: { word: 'Restarting', intent: 'warning', spin: true },
  dead: { word: 'Dead', intent: 'danger', icon: CircleSlash },
  disconnected: { word: 'Disconnected', intent: 'warning', icon: CircleAlert },
}

/** The kernel's state as a word, an icon and a live region, so a change is announced. */
export function KernelStatus({ state, name, className }: { state: KernelState; name?: string; className?: string }) {
  const k = KERNEL[state]
  return (
    <span role="status" className={clsx('inline-flex items-center gap-1.5 text-2xs text-fg-muted', className)}>
      {name && <span className="text-fg">{name}</span>}
      <Tag intent={k.intent} icon={k.spin ? undefined : k.icon}>
        {k.spin && <Spinner size={11} className="mr-1 -ml-0.5" />}
        <span className="sr-only">Kernel </span>{k.word}
      </Tag>
    </span>
  )
}

/* ---- Shortcuts ---------------------------------------------------------------- */

const COMMAND_KEYS: [string, string][] = [
  ['Enter', 'Edit the cell'],
  ['Shift+Enter', 'Run, select the next cell (adds one at the end)'],
  ['Ctrl+Enter', 'Run in place'],
  ['Alt+Enter', 'Run, add a cell below'],
  ['↑ / ↓ or K / J', 'Previous / next cell'],
  ['Shift+↑ / Shift+↓', 'Extend the selection'],
  ['Ctrl+A', 'Select all cells'],
  ['Alt+↑ / Alt+↓', 'Move the cell up / down'],
  ['A / B', 'Add a cell above / below'],
  ['Y / M / R', 'Make it code / Markdown / raw'],
  ['C / X / V', 'Copy / cut / paste below (Shift+V above)'],
  ['D D', 'Delete'],
  ['Z', 'Undo the last delete'],
  ['Shift+M', 'Merge selected cells (or with the one below)'],
  ['O', 'Show or hide output'],
  ['I', 'Show or hide input'],
  ['L', 'Line numbers on or off'],
  ['Ctrl+F', 'Find and replace'],
  ['Ctrl+S', 'Save'],
  ['H', 'This list'],
  ['0 0', 'Restart the kernel'],
  ['I I', 'Interrupt the kernel'],
]
const EDIT_KEYS: [string, string][] = [
  ['Escape', 'Back to command mode'],
  ['Shift+Enter', 'Run, select the next cell'],
  ['Ctrl+Enter', 'Run in place'],
  ['Ctrl+Shift+−', 'Split the cell at the cursor'],
  ['Ctrl+/', 'Comment or uncomment'],
  ['Ctrl+Space', 'Completions'],
  ['Ctrl+F', 'Find in the cell'],
]

/* ---- Notebook ---------------------------------------------------------------- */

export type NotebookProps = {
  cells: NotebookCell[]
  /** Every edit, insert, move, delete, kind change and fold. Controlled. */
  onCellsChange: (cells: NotebookCell[]) => void
  /**
   * Run these code cells, in order. Mark them queued and running, and report
   * outputs, executionCount and lastRun through onCellsChange as the kernel answers.
   */
  onRun: (cells: NotebookCell[]) => void
  /** Stop the running cell (and the queue). Without it there is no Interrupt. */
  onInterrupt?: () => void
  /** Restart the kernel: its variables are gone. Without it there is no Restart. */
  onRestart?: () => void
  /** Save. Ctrl+S too. With `dirty`, the toolbar says whether there are unsaved changes. */
  onSave?: () => void
  dirty?: boolean
  /** Accessible name ("Notebook: arrivals by port"). */
  label: string
  /** Shown at the left of the toolbar: the notebook's name. */
  title?: ReactNode
  /** Code cells' language: comments and indentation. */
  language?: CodeLanguage
  tokenize?: CodeTokenizer
  complete?: (context: CodeCompletionContext) => Promise<CodeCompletion[] | null>
  /**
   * Characters that open completions in code cells as they are typed (CodeEditor
   * completeTriggers), e.g. ['.', '"', "'", '$', '['] so table and column names
   * come up inside strings and column access. Default ['.']. Tab completes in
   * code cells, as in Jupyter.
   */
  completeTriggers?: string[]
  signature?: (context: CodeSignatureContext) => Promise<CodeSignature | null>
  /** The kernel, shown in the toolbar and the status bar. */
  kernel?: { state: KernelState; name?: string }
  /** The kernel's variables, for the Variables panel. Without it there is no panel. */
  variables?: NotebookVariable[]
  /** Your output renderers by MIME type, over the built-in ones. */
  renderers?: Record<string, OutputRenderer>
  /**
   * Read and navigate, change and run nothing (a published notebook). Give a
   * reason (`{ reason: 'Your access to this workspace has ended.' }`) and the
   * notebook shows it above the cells as a live status, so it is announced
   * when it appears, and adds it to the notebook's description.
   */
  readOnly?: boolean | NotebookReadOnly
  /** File name for Download (".ipynb" added). Without it there is no Download. */
  fileName?: string
  /** Notebook metadata written into the .ipynb (kernelspec, language_info). */
  metadata?: Record<string, unknown>
  /** Opening a .ipynb file: replaces the cells. Without it there is no Open. */
  onOpen?: (cells: NotebookCell[], metadata: Record<string, unknown>) => void
  /** Your own toolbar items, before the kernel. */
  toolbar?: ReactNode
  /** Kinds of code cell of your own (SQL, chart, input), offered beside Code and Markdown. */
  cellTypes?: NotebookCellType[]
  /** Small things under a cell's prompt (a comment count, a "parameter" tag). */
  cellBadges?: (cell: NotebookCell) => ReactNode
  /** Buttons of your own in the selected cell's toolbar (Comment). */
  cellActions?: (cell: NotebookCell) => ReactNode
  /** Side panels of your own, beside Outline and Variables. */
  panels?: NotebookPanel[]
  /**
   * Accept things dragged in from outside (a Palette in one of your panels):
   * drop between cells, above the first or below the last. Give a button for
   * the same job too (Palette's Add), so it works without a mouse.
   */
  drop?: NotebookDrop
  /** The open side panel ('outline', 'variables' or one of yours). Controlled with onPanelChange. */
  panel?: string | null
  onPanelChange?: (panel: string | null) => void
  /**
   * The side panel's width in pixels: where it starts, and how narrow and wide
   * a person may drag it (or size it with the arrow keys on its handle).
   * Default { default: 256 (352 for a wide panel), min: 200, max: 640 }.
   */
  panelSize?: NotebookPanelSize
  /** Keeps the side panel's width between visits (localStorage, per panel), under this key. Unique per notebook layout. */
  autoSaveId?: string
  /** The selected cell changed. */
  onActiveChange?: (id: string | null) => void
  /** The selected cells changed (Shift+click, Shift+↑/↓): their ids, in notebook order. */
  onSelectionChange?: (ids: string[]) => void
  /**
   * What a new cell starts with, over the blank one: a code cell in the
   * notebook's default language (`{ language: 'r' }`), metadata, a template.
   * Not for cells of your `cellTypes`, which have their own `template`.
   */
  newCell?: (kind: NotebookCellKind) => Partial<NotebookCell>
  /** Tags offered in Cell properties (stored in `metadata.tags`, as Jupyter does). Default: parameters, hide-input, hide-output, skip. */
  cellTags?: string[]
  /** Fields of your own in Cell properties, under the tags ("Result name"). */
  cellProperties?: (cell: NotebookCell, api: NotebookCellApi) => ReactNode
  /**
   * Notices above the cells ("This notebook is open in another window"), as
   * Callouts or Banners. Pair one that stops editing with `readOnly`.
   */
  banner?: ReactNode
  /** The notebook's marking beside the title (a MarkingTag), and anything else that belongs there (scope). */
  marking?: ReactNode
  /** Items of your own in the status bar ("Last saved 2 min ago", a RunProgress). */
  status?: ReactNode
  /** The kernel is asking for input: a field shows under that cell's output, focused. */
  inputRequest?: NotebookInputRequest | null
  /** The person answered the input request (Enter). */
  onInput?: (value: string) => void
  /**
   * Text pasted in command mode, as cells, or null to let the built-in reading
   * try (Jupyter JSON, `# %%` scripts). For formats of your own (R Markdown).
   */
  onPasteCells?: (text: string) => NotebookCell[] | null
  /** Lines of a long stream or text before it folds to the first and last ("Show all"). 0: no cap. Default MAX_OUTPUT_LINES. */
  maxLines?: number
  /** Outputs of one cell before the middle ones fold away (a loop of display() calls). 0: no cap. Default 100. */
  maxOutputs?: number
  className?: string
}

/** The tags Cell properties offers by default. Jupyter and nbconvert read these. */
export const NOTEBOOK_TAGS = ['parameters', 'hide-input', 'hide-output', 'skip']
/** Tags of a cell (`metadata.tags`). */
export const cellTagsOf = (c: NotebookCell): string[] => (Array.isArray(c.metadata?.tags) ? (c.metadata.tags as unknown[]).filter((t): t is string => typeof t === 'string') : [])
/** The drop target past the last cell. */
const END = '\u0000end'
const RESERVED_KEYS = new Set(['a', 'b', 'c', 'd', 'h', 'i', 'j', 'k', 'l', 'm', 'o', 'r', 'v', 'x', 'y', 'z', '0'])

/** Below the md breakpoint the side panel opens as a drawer. */
function useNarrow() {
  const q = '(max-width: 47.99rem)'
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches)
  useEffect(() => {
    const m = window.matchMedia?.(q)
    if (!m) return
    const on = () => setNarrow(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return narrow
}

let seq = 0
const newId = () => `cell-${Date.now().toString(36)}-${(seq++).toString(36)}`
const blank = (kind: NotebookCellKind, source = ''): NotebookCell => ({ id: newId(), kind, source, ...(kind === 'code' ? { outputs: [], executionCount: null, state: 'idle' as const } : {}) })
const typed = (t: NotebookCellType): NotebookCell => {
  const c: NotebookCell = { ...blank('code', typeof t.template === 'function' ? t.template() : t.template ?? ''), language: t.id }
  return t.runnable === false ? { ...c, executionCount: undefined, state: undefined } : c
}
const KIND_WORD: Record<NotebookCellKind, string> = { code: 'code', markdown: 'Markdown', raw: 'raw' }

/** "[5]", "[*]" or "[ ]": Jupyter's prompt, with words for screen readers. */
function Prompt({ cell, runnable = true }: { cell: NotebookCell; runnable?: boolean }) {
  if (cell.kind === 'code' && !runnable) return <span className="font-mono text-2xs text-fg-subtle"><span aria-hidden>–</span><span className="sr-only">Doesn't run</span></span>
  if (cell.kind !== 'code') return <span className="font-mono text-2xs text-fg-subtle" aria-hidden>{cell.kind === 'raw' ? 'raw' : 'md'}</span>
  const busy = cell.state === 'running' || cell.state === 'queued'
  return (
    <span data-numeric className={clsx('font-mono text-2xs', cell.state === 'error' ? 'text-danger-text' : 'text-fg-muted')}>
      <span aria-hidden>[{busy ? '*' : cell.executionCount ?? ' '}]</span>
      <span className="sr-only">
        {cell.state === 'running' ? 'Running' : cell.state === 'queued' ? 'Queued' : cell.executionCount ? `Run ${cell.executionCount}` : 'Not run'}
        {cell.state === 'error' ? ', failed' : ''}
      </span>
    </span>
  )
}

const duration = (ms: number) => (ms < 1000 ? `${Math.max(1, Math.round(ms))}ms` : ms < 60000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`)
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'UTC' })

/**
 * The side panel's left edge: a focusable separator (WAI-ARIA window
 * splitter). Drag it, or use ← and → (Shift for bigger steps), Home and End
 * for the narrowest and widest, Enter for the starting width.
 */
function PanelEdge({ label, width, min, max, defaultWidth, onResize }: { label: string; width: number; min: number; max: number; defaultWidth: number; onResize: (w: number) => void }) {
  const drag = useRef<{ x: number; w: number } | null>(null)
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 64 : 16
    const next = e.key === 'ArrowLeft' ? width + step : e.key === 'ArrowRight' ? width - step : e.key === 'Home' ? min : e.key === 'End' ? max : e.key === 'Enter' ? defaultWidth : null
    if (next === null) return
    e.preventDefault()
    e.stopPropagation()
    onResize(next)
  }
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuetext={`${width} pixels wide`}
      tabIndex={0}
      onKeyDown={onKey}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture?.(e.pointerId)
        drag.current = { x: e.clientX, w: width }
      }}
      onPointerMove={(e) => { if (drag.current) onResize(drag.current.w + drag.current.x - e.clientX) }}
      onPointerUp={(e) => { drag.current = null; e.currentTarget.releasePointerCapture?.(e.pointerId) }}
      onPointerCancel={() => { drag.current = null }}
      className={clsx(
        'absolute inset-y-0 -left-1 w-2 cursor-col-resize touch-none',
        'after:absolute after:inset-y-0 after:left-[3px] after:w-0.5 after:transition-colors after:duration-(--duration-fast) hover:after:bg-primary focus-visible:after:bg-primary motion-reduce:after:transition-none',
        'focus-visible:outline-2 focus-visible:outline-focus',
      )}
    />
  )
}

/** Headings of Markdown cells: the notebook's outline. */
function outline(cells: NotebookCell[]) {
  const out: { id: string; level: number; text: string }[] = []
  for (const c of cells) {
    if (c.kind !== 'markdown') continue
    let fence = false
    for (const line of c.source.split('\n')) {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence
      const m = !fence && /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line)
      if (m) out.push({ id: c.id, level: m[1].length, text: m[2].replace(/[*_`]/g, '') })
    }
  }
  return out
}

/**
 * A notebook in the Jupyter mould: code, Markdown and raw cells with their
 * outputs; command and edit modes with Jupyter's keys; run one, all, above or
 * below; interrupt and restart; multi-select, copy, cut, paste, merge, split,
 * move and drag; delete with undo; fold input and output; find and replace;
 * an outline and a variables panel; open and download .ipynb. You run the
 * code: onRun gets the cells, and you report back through onCellsChange.
 */
export function Notebook({
  cells, onCellsChange, onRun, onInterrupt, onRestart, onSave, dirty, label, title, language = 'python', tokenize, complete, completeTriggers, signature, kernel, variables, renderers,
  readOnly: readOnlyProp, fileName, metadata, onOpen, toolbar, cellTypes = [], cellBadges, cellActions, panels = [], drop: dropIn, panel: panelProp, onPanelChange, panelSize, autoSaveId, onActiveChange, onSelectionChange,
  newCell, cellTags = NOTEBOOK_TAGS, cellProperties, banner, marking, status, inputRequest, onInput, onPasteCells, maxLines, maxOutputs = 100, className,
}: NotebookProps) {
  const readOnly = !!readOnlyProp
  const readOnlyReason = typeof readOnlyProp === 'object' && readOnlyProp ? readOnlyProp.reason : undefined
  const [active, setActive] = useState<string | null>(cells[0]?.id ?? null)
  const [anchor, setAnchor] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  // Z undoes the last delete or paste.
  const [deleted, setDeleted] = useState<({ cells: NotebookCell[]; at: number; pasted?: false } | { pasted: true; ids: string[] })[]>([])
  const [props, setProps] = useState<string | null>(null)
  const [answer, setAnswer] = useState('')
  const [allOutputs, setAllOutputs] = useState<Set<string>>(new Set())
  const narrow = useNarrow()
  const [clipboard, setClipboard] = useState<NotebookCell[]>([])
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<{ id: string; after: boolean } | null>(null)
  const [announce, setAnnounce] = useState('')
  const [lineNumbers, setLineNumbers] = useState(false)
  const [ownPanel, setOwnPanel] = useState<string | null>(null)
  // Side panel widths by panel id, kept under autoSaveId when there is one.
  const [widths, setWidths] = useState<Record<string, number>>(() => {
    if (!autoSaveId) return {}
    try {
      const saved = JSON.parse(safeStorage.getItem(`noodle-notebook-panels:${autoSaveId}`) ?? '{}') as unknown
      return saved && typeof saved === 'object' ? Object.fromEntries(Object.entries(saved).filter((e): e is [string, number] => typeof e[1] === 'number')) : {}
    } catch {
      return {}
    }
  })
  const panel = panelProp !== undefined ? panelProp : ownPanel
  const setPanel = (p: string | null | ((p: string | null) => string | null)) => {
    const next = typeof p === 'function' ? p(panel) : p
    setOwnPanel(next)
    onPanelChange?.(next)
  }
  const typeOf = (c: NotebookCell) => (c.kind === 'code' && c.language ? cellTypes.find((t) => t.id === c.language) : undefined)
  /** A code cell that runs: not one of a `runnable: false` type. */
  const runs = (c: NotebookCell) => c.kind === 'code' && typeOf(c)?.runnable !== false
  /** The types a person may add by hand (`addable: false` ones only render). */
  const addTypes = cellTypes.filter((t) => t.addable !== false)
  const [find, setFind] = useState<{ q: string; r: string; open: boolean; at: number }>({ q: '', r: '', open: false, at: 0 })
  const [help, setHelp] = useState(false)
  const [openError, setOpenError] = useState<string | null>(null)
  const lastKey = useRef<{ key: string; t: number } | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const findInput = useRef<HTMLInputElement>(null)
  const pendingFocus = useRef<string | null>(null)
  const helpId = useId()

  const latest = useRef(cells)
  latest.current = cells
  const set = (next: NotebookCell[]) => onCellsChange(next)
  const patch = (ids: string | string[], p: Partial<NotebookCell> | ((c: NotebookCell) => Partial<NotebookCell>)) => {
    const s = new Set(typeof ids === 'string' ? [ids] : ids)
    set(latest.current.map((c) => (s.has(c.id) ? { ...c, ...(typeof p === 'function' ? p(c) : p) } : c)))
  }
  const indexOf = (id: string | null) => (id ? latest.current.findIndex((c) => c.id === id) : -1)
  const running = cells.some((c) => c.state === 'running' || c.state === 'queued')

  /** The selection: the range from anchor to active (one cell without an anchor). */
  const selectedIds = useMemo(() => {
    const a = cells.findIndex((c) => c.id === active)
    if (a < 0) return [] as string[]
    const b = anchor ? cells.findIndex((c) => c.id === anchor) : a
    const [lo, hi] = b < 0 ? [a, a] : [Math.min(a, b), Math.max(a, b)]
    return cells.slice(lo, hi + 1).map((c) => c.id)
  }, [cells, active, anchor])
  const selectedSet = new Set(selectedIds)
  const selectedCells = () => latest.current.filter((c) => selectedSet.has(c.id))

  // Find: which cells match, in order.
  const matches = useMemo(() => {
    if (!find.open || !find.q) return [] as string[]
    const q = find.q.toLowerCase()
    return cells.filter((c) => c.source.toLowerCase().includes(q)).map((c) => c.id)
  }, [cells, find.open, find.q])

  // Focus follows the active cell: the cell box in command mode, its editor in edit mode.
  useEffect(() => {
    const id = pendingFocus.current
    if (!id) return
    pendingFocus.current = null
    const box = root.current?.querySelector<HTMLElement>(`[data-cell="${CSS.escape(id)}"]`)
    if (!box) return
    if (editing === id) {
      const ed = box.querySelector<HTMLElement>('[contenteditable="true"]') ?? box.querySelector<HTMLElement>('[data-cell-input] :is(input, select, textarea, button, [tabindex="0"])')
      if (ed) { ed.focus(); return }
    }
    box.focus()
    box.scrollIntoView?.({ block: 'nearest' })
  })
  // An input request is announced; its field takes focus (autoFocus) and the cell scrolls into view.
  useEffect(() => {
    if (!inputRequest) return
    setAnnounce(`Cell ${indexOf(inputRequest.cellId) + 1} is asking for input: ${inputRequest.prompt || 'a line of text'}`)
    const box = root.current?.querySelector(`[data-cell="${CSS.escape(inputRequest.cellId)}"]`)
    box?.scrollIntoView?.({ block: 'nearest' })
    // After the focus that follows the selection (Ctrl+Enter keeps the cell selected), so the field wins.
    box?.querySelector<HTMLInputElement>('[data-input-request] input')?.focus()
  }, [inputRequest?.cellId, inputRequest?.prompt]) // eslint-disable-line react-hooks/exhaustive-deps
  const onActiveRef = useRef(onActiveChange)
  onActiveRef.current = onActiveChange
  useEffect(() => { onActiveRef.current?.(active) }, [active])
  const onSelectionRef = useRef(onSelectionChange)
  onSelectionRef.current = onSelectionChange
  const selectionKey = selectedIds.join('\u0000')
  useEffect(() => { onSelectionRef.current?.(selectedIds) }, [selectionKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (active && !cells.some((c) => c.id === active)) setActive(cells[0]?.id ?? null)
    if (anchor && !cells.some((c) => c.id === anchor)) setAnchor(null)
  }, [cells, active, anchor])

  const select = (id: string | null, opts: { edit?: boolean; extend?: boolean } = {}) => {
    if (opts.extend) setAnchor((a) => a ?? active)
    else setAnchor(null)
    setActive(id)
    setEditing(opts.edit && !readOnly ? id : null)
    pendingFocus.current = id
  }
  const make = (kind: NotebookCellKind) => { const b = blank(kind); return { ...b, ...newCell?.(kind), id: b.id } }
  const insert = (at: number, kind: NotebookCellKind | NotebookCellType, edit = true, made?: NotebookCell[]) => {
    if (readOnly) return
    const add = made ?? [typeof kind === 'string' ? make(kind) : typed(kind)]
    const next = [...latest.current]
    next.splice(at, 0, ...add)
    set(next)
    if (made) setDeleted((d) => [...d, { pasted: true, ids: add.map((c) => c.id) }])
    select(add[0].id, { edit: edit && add.length === 1 })
    const word = typeof kind === 'string' ? (kind === 'code' ? 'Code' : kind === 'markdown' ? 'Markdown' : 'Raw') : kind.label
    setAnnounce(made ? `${add.length} ${add.length === 1 ? 'cell' : 'cells'} added. Press Z to undo.` : `${word} cell added, ${at + 1} of ${next.length}.`)
  }
  const move = (id: string, to: number) => {
    const from = indexOf(id)
    if (readOnly || from < 0 || to < 0 || to >= latest.current.length || to === from) return
    const next = [...latest.current]
    const [c] = next.splice(from, 1)
    next.splice(to, 0, c)
    set(next)
    pendingFocus.current = id
    setAnnounce(`Moved to ${to + 1} of ${next.length}.`)
  }
  const remove = (ids: string[]) => {
    if (readOnly || !ids.length) return
    const first = indexOf(ids[0])
    const gone = latest.current.filter((c) => ids.includes(c.id))
    const next = latest.current.filter((c) => !ids.includes(c.id))
    set(next)
    setDeleted((d) => [...d, { cells: gone, at: first }])
    select(next[Math.min(first, next.length - 1)]?.id ?? null)
    setAnnounce(`${gone.length === 1 ? 'Cell' : `${gone.length} cells`} deleted. Press Z to undo.`)
  }
  const undoDelete = () => {
    const last = deleted[deleted.length - 1]
    if (!last || readOnly) return
    if (last.pasted) {
      const gone = new Set(last.ids)
      const at = latest.current.findIndex((c) => gone.has(c.id))
      const next = latest.current.filter((c) => !gone.has(c.id))
      set(next)
      setDeleted((d) => d.slice(0, -1))
      select(next[Math.max(0, Math.min(at - 1, next.length - 1))]?.id ?? null)
      setAnnounce(`${last.ids.length === 1 ? 'Cell' : `${last.ids.length} cells`} taken out again.`)
      return
    }
    const next = [...latest.current]
    next.splice(Math.min(last.at, next.length), 0, ...last.cells)
    set(next)
    setDeleted((d) => d.slice(0, -1))
    select(last.cells[0].id)
    setAnnounce(`${last.cells.length === 1 ? 'Cell' : `${last.cells.length} cells`} restored.`)
  }
  const copy = (cut: boolean) => {
    const cs = selectedCells()
    setClipboard(cs.map((c) => ({ ...c })))
    if (cut) remove(cs.map((c) => c.id))
    else setAnnounce(`${cs.length === 1 ? 'Cell' : `${cs.length} cells`} copied.`)
  }
  const paste = (above: boolean) => {
    if (!clipboard.length) return
    const at = indexOf(active)
    insert(above ? Math.max(0, at) : at + 1, 'code', false, clipboard.map((c) => ({ ...c, id: newId() })))
  }
  /** Text pasted in command mode: notebook JSON or a script with cell markers become cells below. */
  const pasteText = (text: string) => {
    if (readOnly) return false
    const read = onPasteCells?.(text) ?? cellsFromText(text)
    if (!read?.length) return false
    const at = indexOf(active)
    insert(at + 1, 'code', false, read.map((c) => ({ ...c, id: newId() })))
    return true
  }
  const typeByKey = (k: string) => addTypes.find((t) => t.shortcut && t.shortcut.toLowerCase() === k && !RESERVED_KEYS.has(k))
  const duplicate = () => {
    const cs = selectedCells()
    const at = indexOf(selectedIds[selectedIds.length - 1])
    insert(at + 1, 'code', false, cs.map((c) => ({ ...c, id: newId() })))
  }
  const merge = () => {
    if (readOnly) return
    let cs = selectedCells()
    if (cs.length === 1) {
      const next = latest.current[indexOf(cs[0].id) + 1]
      if (!next) return
      cs = [cs[0], next]
    }
    const first = cs[0]
    const joined: NotebookCell = { ...first, source: cs.map((c) => c.source).join('\n\n'), outputs: first.kind === 'code' ? [] : undefined, executionCount: first.kind === 'code' ? null : undefined, state: first.kind === 'code' ? 'idle' : undefined }
    const drop = new Set(cs.slice(1).map((c) => c.id))
    set(latest.current.filter((c) => !drop.has(c.id)).map((c) => (c.id === first.id ? joined : c)))
    select(first.id)
    setAnnounce(`${cs.length} cells merged.`)
  }
  const split = (id: string, before: string, after: string) => {
    const at = indexOf(id)
    const c = latest.current[at]
    if (!c || readOnly) return
    const second = { ...blank(c.kind, after), language: c.language, metadata: c.metadata }
    const next = [...latest.current]
    next.splice(at, 1, { ...c, source: before }, second)
    set(next)
    select(second.id, { edit: true })
    setAnnounce('Cell split.')
  }
  const codeLanguage = () => newCell?.('code').language
  const setKind = (ids: string[], kind: NotebookCellKind) =>
    patch(ids, (c) => (c.kind === kind ? (c.language && c.language !== codeLanguage() ? { language: codeLanguage(), outputs: [], executionCount: null, state: 'idle' } : {}) : kind === 'code' ? { kind, outputs: [], executionCount: null, state: 'idle', language: codeLanguage() } : { kind, outputs: undefined, executionCount: undefined, state: undefined, language: undefined, stale: undefined }))
  const setType = (ids: string[], t: NotebookCellType) =>
    patch(ids, (c) => (c.language === t.id ? {} : { kind: 'code', language: t.id, outputs: [], executionCount: t.runnable === false ? undefined : null, state: t.runnable === false ? undefined : 'idle', lastRun: t.runnable === false ? undefined : c.lastRun, stale: undefined, source: c.source.trim() ? c.source : typed(t).source }))
  const runCells = (cs: NotebookCell[]) => {
    const code = cs.filter(runs)
    if (readOnly || !code.length) return
    onRun(code)
  }
  /** Run (or render) the selection; then stay, advance, or add a cell below. */
  const run = (then: 'stay' | 'advance' | 'insert') => {
    const cs = selectedCells()
    if (!cs.length) return
    runCells(cs)
    const last = cs[cs.length - 1]
    const at = indexOf(last.id)
    if (then === 'stay') select(active)
    else if (then === 'insert') insert(at + 1, 'code', true)
    else if (latest.current[at + 1]) select(latest.current[at + 1].id)
    else insert(at + 1, 'code', true)
  }
  const cellApi = (c: NotebookCell, name: string): NotebookCellApi => ({
    update: (p, opts) => {
      patch(c.id, p)
      if (opts?.run) { const now = latest.current.find((x) => x.id === c.id); if (now) runCells([{ ...now, ...p }]) }
    },
    run: () => runCells([latest.current.find((x) => x.id === c.id) ?? c]),
    readOnly: !!readOnly,
    name,
  })
  const runAll = () => runCells(latest.current)
  const runAbove = () => runCells(latest.current.slice(0, Math.max(0, indexOf(active))))
  const runBelow = () => runCells(latest.current.slice(Math.max(0, indexOf(active))))
  const clearOutputs = (ids?: string[]) => patch(ids ?? latest.current.map((c) => c.id), (c) => (c.kind === 'code' ? { outputs: [], executionCount: null, state: 'idle', lastRun: undefined, stale: undefined, clearPending: undefined } : {}))
  const restart = (then?: 'run' | 'clear') => {
    if (!onRestart) return
    onRestart()
    if (then === 'clear') clearOutputs()
    if (then === 'run') runAll()
    setAnnounce(then === 'run' ? 'Kernel restarted; running all cells.' : 'Kernel restarted.')
  }
  const downloads = useDownload()
  const download = () => {
    if (!fileName) return
    const blob = new Blob([JSON.stringify(toIpynb(latest.current, metadata), null, 1)], { type: 'application/x-ipynb+json' })
    void downloads.save(fileName.endsWith('.ipynb') ? fileName : `${fileName}.ipynb`, blob)
  }
  const open = async (file: File) => {
    try {
      const { cells: read, metadata: meta } = fromIpynb(await file.text())
      setOpenError(null)
      onOpen?.(read, meta)
      select(read[0]?.id ?? null)
      setAnnounce(`Opened ${file.name}: ${read.length} cells.`)
    } catch (e) {
      setOpenError(`${file.name}: ${(e as Error).message}`)
    }
  }
  const openFind = () => {
    setFind((f) => ({ ...f, open: true }))
    setTimeout(() => findInput.current?.select(), 0)
  }
  const goMatch = (dir: 1 | -1) => {
    if (!matches.length) return
    const at = (find.at + dir + matches.length) % matches.length
    setFind((f) => ({ ...f, at }))
    setActive(matches[at])
    setAnchor(null)
    root.current?.querySelector(`[data-cell="${CSS.escape(matches[at])}"]`)?.scrollIntoView?.({ block: 'center' })
  }
  const replaceAll = () => {
    if (readOnly || !find.q) return
    const q = find.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    let n = 0
    set(latest.current.map((c) => {
      const re = new RegExp(q, 'gi')
      const hits = c.source.match(re)?.length ?? 0
      n += hits
      return hits ? { ...c, source: c.source.replace(re, () => find.r) } : c
    }))
    setAnnounce(`Replaced ${n} ${n === 1 ? 'match' : 'matches'}.`)
  }

  // Keys anywhere in the notebook: save and find.
  const onRootKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const mod = e.ctrlKey || e.metaKey
    if (mod && e.key.toLowerCase() === 's' && onSave) { e.preventDefault(); onSave() }
    else if (mod && e.key.toLowerCase() === 'f' && !editing) { e.preventDefault(); openFind() }
  }

  const onCellKey = (c: NotebookCell, i: number) => (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return // keys inside the editor or an output are theirs
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
    const prev = lastKey.current
    const twice = (key: string) => prev?.key === key && Date.now() - prev.t < 600
    lastKey.current = { key: k, t: Date.now() }
    const mod = e.ctrlKey || e.metaKey
    const done = () => { e.preventDefault(); e.stopPropagation() }
    if (k === 'ArrowDown' && e.altKey) { done(); move(c.id, i + 1) }
    else if (k === 'ArrowUp' && e.altKey) { done(); move(c.id, i - 1) }
    else if ((k === 'ArrowDown' || k === 'j') && !mod) { done(); if (cells[i + 1]) select(cells[i + 1].id, { extend: e.shiftKey }) }
    else if ((k === 'ArrowUp' || k === 'k') && !mod) { done(); if (cells[i - 1]) select(cells[i - 1].id, { extend: e.shiftKey }) }
    else if (k === 'Home') { done(); select(cells[0].id, { extend: e.shiftKey }) }
    else if (k === 'End') { done(); select(cells[cells.length - 1].id, { extend: e.shiftKey }) }
    else if (k === 'a' && mod) { done(); setAnchor(cells[0].id); setActive(cells[cells.length - 1].id) }
    else if (k === 'Enter' && e.shiftKey) { done(); run('advance') }
    else if (k === 'Enter' && mod) { done(); run('stay') }
    else if (k === 'Enter' && e.altKey) { done(); run('insert') }
    else if (k === 'Enter') { done(); if (!readOnly) { if (c.inputCollapsed) patch(c.id, { inputCollapsed: false }); select(c.id, { edit: true }) } }
    else if (k === 'Escape') { done(); setAnchor(null) }
    else if (k === 'h' && !mod) { done(); setHelp(true) }
    else if (k === 'l' && !mod) { done(); setLineNumbers((v) => !v) }
    else if (k === 'o' && !mod) { done(); patch(selectedIds, { outputsCollapsed: !c.outputsCollapsed }) }
    else if (k === 'c' && !mod) { done(); copy(false) }
    else if (mod || e.altKey || readOnly) return
    else if (k === 'i' && twice('i')) { done(); lastKey.current = null; onInterrupt?.() }
    else if (k === 'i') { done(); patch(selectedIds, { inputCollapsed: !c.inputCollapsed }) }
    else if (k === '0' && twice('0')) { done(); lastKey.current = null; restart() }
    else if (k === 'a') { done(); insert(i, 'code', false) }
    else if (k === 'b') { done(); insert(i + 1, 'code', false) }
    else if (k === 'm' && e.shiftKey) { done(); merge() }
    else if (k === 'm') { done(); setKind(selectedIds, 'markdown') }
    else if (k === 'y') { done(); setKind(selectedIds, 'code') }
    else if (k === 'r') { done(); setKind(selectedIds, 'raw') }
    else if (typeByKey(k)) { done(); setType(selectedIds, typeByKey(k)!) }
    else if (k === 'x') { done(); copy(true) }
    else if (k === 'v') { done(); paste(e.shiftKey) }
    else if (k === 'z') { done(); undoDelete() }
    else if (k === 'd' && twice('d')) { done(); lastKey.current = null; remove(selectedIds) }
  }

  /** A drag from outside that this notebook takes (dropIn's type). */
  const dropType = (e: DragEvent) => {
    if (readOnly || !dropIn) return undefined
    const carried = Array.from(e.dataTransfer.types)
    const type = [dropIn.type].flat().find((t) => carried.includes(t.toLowerCase()))
    // Something inside a cell takes this drag itself (a VisualBuilder takes a table): it isn't a new cell.
    return type && !(e.target as Element).closest?.(`[data-takes-drop="${CSS.escape(type.toLowerCase())}"]`) ? type : undefined
  }
  const takes = (e: DragEvent) => dropType(e) !== undefined
  const dragOver = (c: NotebookCell) => (e: DragEvent<HTMLDivElement>) => {
    if (!dragging && !takes(e)) { setOver(null); return }
    e.preventDefault()
    if (!dragging) e.dataTransfer.dropEffect = 'copy'
    const r = e.currentTarget.getBoundingClientRect()
    setOver({ id: c.id, after: e.clientY > r.top + r.height / 2 })
  }
  /** Over the end of the notebook (or an empty one): a drop goes after the last cell. */
  const dragOverEnd = (e: DragEvent<HTMLDivElement>) => {
    if (!takes(e) && !dragging) return
    e.preventDefault()
    if (!dragging) e.dataTransfer.dropEffect = 'copy'
    setOver({ id: END, after: true })
  }
  const drop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    const dropped = dropType(e)
    if (dragging && over) {
      const from = indexOf(dragging)
      let to = over.id === END ? cells.length : indexOf(over.id) + (over.after ? 1 : 0)
      if (from < to) to--
      move(dragging, to)
    } else if (!dragging && over && dropIn && dropped) {
      const at = over.id === END ? cells.length : indexOf(over.id) + (over.after ? 1 : 0)
      dropIn.onDrop(at, e.dataTransfer.getData(dropped.toLowerCase()), dropped)
    }
    setDragging(null)
    setOver(null)
  }
  /** The drag left the cells altogether: no drop line. */
  const dragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null)
  }
  const onCellMouseDown = (c: NotebookCell) => (e: MouseEvent) => {
    if (e.shiftKey && active && active !== c.id) {
      e.preventDefault()
      setAnchor((a) => a ?? active)
      setActive(c.id)
      setEditing(null)
      return
    }
    if (active !== c.id || anchor) { setActive(c.id); setAnchor(null) }
  }

  // Called, not rendered as a component: one declared here would be rebuilt on every redraw, losing a click or the focus (FB-384).
  const addBetween = (at: number) =>
    readOnly ? <div className="h-2" /> : (
      <div className="group/add relative flex h-4 items-center justify-center">
        <div className="flex gap-1 opacity-0 transition-opacity group-hover/add:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
          <Button size="sm" variant="secondary" icon={Plus} className="h-5 bg-surface-1 px-1.5 text-2xs" onClick={() => insert(at, 'code')}>Code</Button>
          <Button size="sm" variant="secondary" icon={Plus} className="h-5 bg-surface-1 px-1.5 text-2xs" onClick={() => insert(at, 'markdown')}>Markdown</Button>
          {addTypes.map((t) => <Button key={t.id} size="sm" variant="secondary" icon={Plus} className="h-5 bg-surface-1 px-1.5 text-2xs" onClick={() => insert(at, t)}>{t.label}</Button>)}
        </div>
      </div>
    )

  const heads = useMemo(() => outline(cells), [cells])
  const activeIndex = cells.findIndex((c) => c.id === active)
  const activeCell = cells[activeIndex]
  const mode = editing ? 'Edit' : 'Command'
  const ownPanelOf = (id: string) => panels.find((p) => p.id === id)
  const panelLabel = panel ? ownPanelOf(panel)?.label ?? (panel === 'outline' ? 'Outline' : 'Variables') : ''
  const size = {
    min: panelSize?.min ?? 200,
    max: Math.max(panelSize?.max ?? 640, panelSize?.min ?? 200),
    default: panelSize?.default ?? (panel && ownPanelOf(panel)?.wide ? 352 : 256),
  }
  const clampWidth = (w: number) => Math.round(Math.min(size.max, Math.max(size.min, w)))
  const panelWidth = clampWidth((panel && widths[panel]) || size.default)
  const resizePanel = (w: number) => {
    if (!panel) return
    const next = { ...widths, [panel]: clampWidth(w) }
    setWidths(next)
    if (autoSaveId) safeStorage.setItem(`noodle-notebook-panels:${autoSaveId}`, JSON.stringify(next))
  }

  return (
    <div
      ref={root}
      role="region"
      aria-label={label}
      aria-describedby={readOnlyReason ? `${helpId} ${helpId}-readonly` : helpId}
      onKeyDown={onRootKey}
      onPaste={(e) => {
        // Command mode only: in an editor or a field, paste is theirs.
        const t = e.target as HTMLElement
        if (editing || t.closest('[contenteditable="true"], input, textarea, select, [data-cell-input]')) return
        if (pasteText(e.clipboardData.getData('text/plain'))) e.preventDefault()
      }}
      className={clsx('flex min-w-0 flex-col rounded-md border border-line bg-surface-0', className)}>
      <p id={helpId} className="sr-only">Notebook. Arrow keys move between cells, Enter edits, Escape stops editing, Shift+Enter runs. Press H for every shortcut.</p>

      {/* Toolbar */}
      <div role="toolbar" aria-label="Notebook" className="sticky top-0 z-(--layer-sticky) flex flex-wrap items-center gap-1 rounded-t-md border-b border-line bg-surface-1 px-2 py-1.5">
        {title && <Truncated><div className="min-w-0 truncate text-xs font-semibold text-fg">{title}</div></Truncated>}
        {marking && <div className="flex shrink-0 items-center gap-1">{marking}</div>}
        {(title || marking) && <span className="mr-1" />}
        {onSave && !readOnly && (
          <Button size="sm" variant="minimal" icon={dirty ? Save : Check} onClick={onSave} aria-label={dirty ? 'Save (unsaved changes)' : 'Saved'}>
            {dirty ? 'Save' : 'Saved'}
          </Button>
        )}
        {(fileName || onOpen) && (
          <Menu trigger={<Button size="sm" variant="minimal" rightIcon={ChevronDown}>File</Button>}>
            {onOpen && !readOnly && <MenuItem icon={FolderOpen} onClick={() => fileInput.current?.click()}>Open .ipynb…</MenuItem>}
            {fileName && !downloads.off && <MenuItem icon={Download} onClick={download}>Download .ipynb</MenuItem>}
          </Menu>
        )}
        {!readOnly && (
          <>
            <Menu trigger={<Button size="sm" variant="minimal" rightIcon={ChevronDown}>Edit</Button>}>
              <MenuItem icon={Scissors} shortcut="X" disabled={!selectedIds.length} onClick={() => copy(true)}>Cut cells</MenuItem>
              <MenuItem icon={Copy} shortcut="C" disabled={!selectedIds.length} onClick={() => copy(false)}>Copy cells</MenuItem>
              <MenuItem icon={ClipboardPaste} shortcut="V" disabled={!clipboard.length} onClick={() => paste(false)}>Paste cells below</MenuItem>
              <MenuItem icon={ClipboardPaste} shortcut="⇧V" disabled={!clipboard.length} onClick={() => paste(true)}>Paste cells above</MenuItem>
              <MenuItem icon={CopyPlus} disabled={!selectedIds.length} onClick={duplicate}>Duplicate</MenuItem>
              <MenuItem icon={Merge} shortcut="⇧M" disabled={!selectedIds.length} onClick={merge}>Merge cells</MenuItem>
              <MenuItem icon={Trash2} intent="danger" shortcut="D D" disabled={!selectedIds.length} onClick={() => remove(selectedIds)}>Delete cells</MenuItem>
              <MenuItem icon={RotateCcw} shortcut="Z" disabled={!deleted.length} onClick={undoDelete}>Undo delete</MenuItem>
              <MenuSeparator />
              <MenuItem icon={Search} shortcut="Ctrl+F" onClick={openFind}>Find and replace</MenuItem>
              <MenuItem icon={Eraser} onClick={() => clearOutputs()}>Clear all outputs</MenuItem>
            </Menu>
            {/* As Jupyter: + adds below the selected cell. The row under the last cell adds at the end. */}
            <Button size="sm" variant="minimal" icon={Plus} aria-label="Add code cell below" onClick={() => insert(activeIndex + 1, 'code')}>Code</Button>
            <Button size="sm" variant="minimal" icon={Plus} aria-label="Add Markdown cell below" onClick={() => insert(activeIndex + 1, 'markdown')}>Markdown</Button>
            {addTypes.length > 0 && (
              <Menu trigger={<Button size="sm" variant="minimal" icon={Plus} rightIcon={ChevronDown} aria-label="Add another kind of cell below">More</Button>}>
                <MenuLabel>Add below</MenuLabel>
                {addTypes.map((t) => <MenuItem key={t.id} icon={t.icon ?? Code2} onClick={() => insert(activeIndex + 1, t)}>{t.label}</MenuItem>)}
                <MenuItem icon={FileText} onClick={() => insert(activeIndex + 1, 'raw')}>Raw</MenuItem>
              </Menu>
            )}
            <Button size="sm" variant="minimal" icon={Play} disabled={!selectedCells().some(runs)} onClick={() => run('advance')}>Run</Button>
            <Menu trigger={<Button size="sm" variant="minimal" rightIcon={ChevronDown}>Run</Button>}>
              <MenuItem icon={Play} shortcut="⇧↵" onClick={() => run('advance')}>Run selected cells</MenuItem>
              <MenuItem icon={CirclePlay} onClick={runAll}>Run all</MenuItem>
              <MenuItem icon={ArrowUp} onClick={runAbove}>Run all above</MenuItem>
              <MenuItem icon={ArrowDown} onClick={runBelow}>Run selected and below</MenuItem>
            </Menu>
            {onInterrupt && <Button size="sm" variant="minimal" icon={Square} disabled={!running} onClick={onInterrupt}>Interrupt</Button>}
            {onRestart && (
              <Menu trigger={<Button size="sm" variant="minimal" rightIcon={ChevronDown}>Kernel</Button>}>
                <MenuItem icon={RotateCcw} shortcut="0 0" onClick={() => restart()}>Restart</MenuItem>
                <MenuItem icon={RotateCcw} onClick={() => restart('clear')}>Restart and clear outputs</MenuItem>
                <MenuItem icon={CirclePlay} onClick={() => restart('run')}>Restart and run all</MenuItem>
              </Menu>
            )}
          </>
        )}
        <Menu trigger={<Button size="sm" variant="minimal" rightIcon={ChevronDown}>View</Button>}>
          <MenuCheckboxItem checked={lineNumbers} onCheckedChange={setLineNumbers}>Line numbers</MenuCheckboxItem>
          <MenuCheckboxItem checked={panel === 'outline'} onCheckedChange={(v) => setPanel(v ? 'outline' : null)}>Outline</MenuCheckboxItem>
          {variables && <MenuCheckboxItem checked={panel === 'variables'} onCheckedChange={(v) => setPanel(v ? 'variables' : null)}>Variables</MenuCheckboxItem>}
          {panels.map((p) => <MenuCheckboxItem key={p.id} checked={panel === p.id} onCheckedChange={(v) => setPanel(v ? p.id : null)}>{p.label}{p.count ? ` (${p.count})` : ''}</MenuCheckboxItem>)}
          <MenuSeparator />
          <MenuItem onClick={() => patch(cells.map((c) => c.id), { outputsCollapsed: true })}>Hide all outputs</MenuItem>
          <MenuItem onClick={() => patch(cells.map((c) => c.id), { outputsCollapsed: false, inputCollapsed: false })}>Show all inputs and outputs</MenuItem>
          <MenuSeparator />
          <MenuItem icon={Keyboard} shortcut="H" onClick={() => setHelp(true)}>Keyboard shortcuts</MenuItem>
        </Menu>
        {toolbar}
        <span className="flex-1" />
        <IconButton size="sm" icon={Search} label="Find and replace" onClick={openFind} />
        <IconButton size="sm" icon={ListTree} label="Outline" active={panel === 'outline'} aria-pressed={panel === 'outline'} onClick={() => setPanel((p) => (p === 'outline' ? null : 'outline'))} />
        {variables && <IconButton size="sm" icon={Variable} label="Variables" active={panel === 'variables'} aria-pressed={panel === 'variables'} onClick={() => setPanel((p) => (p === 'variables' ? null : 'variables'))} />}
        {panels.map((p) => (
          <span key={p.id} className="relative inline-flex">
            <IconButton size="sm" icon={p.icon} label={p.count ? `${p.label} (${p.count})` : p.label} active={panel === p.id} aria-pressed={panel === p.id} onClick={() => setPanel((q) => (q === p.id ? null : p.id))} />
            {!!p.count && <span aria-hidden data-numeric className="pointer-events-none absolute -top-1 -right-1 min-w-3.5 rounded-full bg-primary px-1 text-center text-2xs font-semibold text-primary-fg">{p.count > 99 ? '99+' : p.count}</span>}
          </span>
        ))}
        {kernel && <KernelStatus state={kernel.state} name={kernel.name} />}
      </div>

      {onOpen && <input ref={fileInput} type="file" accept=".ipynb,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void open(f); e.target.value = '' }} />}
      {openError && (
        <div role="alert" className="flex items-center gap-2 border-b border-line bg-danger-soft px-3 py-1.5 text-xs text-fg">
          <CircleAlert size={14} aria-hidden className="text-danger-text" />
          <span className="flex-1">Couldn't open {openError}</span>
          <IconButton size="sm" icon={X} label="Dismiss" onClick={() => setOpenError(null)} />
        </div>
      )}
      {downloads.alert && <div className="border-b border-line px-3 py-1.5">{downloads.alert}</div>}

      {/* Find and replace */}
      {find.open && (
        <div role="search" aria-label="Find in notebook" className="flex flex-wrap items-center gap-1.5 border-b border-line bg-surface-1 px-2 py-1.5">
          <TextInput
            ref={findInput}
            aria-label="Find"
            placeholder="Find"
            value={find.q}
            onChange={(e) => setFind((f) => ({ ...f, q: e.target.value, at: 0 }))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); goMatch(e.shiftKey ? -1 : 1) }
              if (e.key === 'Escape') { e.preventDefault(); setFind((f) => ({ ...f, open: false })); pendingFocus.current = active }
            }}
            className="w-44"
          />
          {!readOnly && <TextInput aria-label="Replace with" placeholder="Replace with" value={find.r} onChange={(e) => setFind((f) => ({ ...f, r: e.target.value }))} className="w-44" />}
          <span role="status" data-numeric className="text-2xs text-fg-muted">
            {find.q ? (matches.length ? `${find.at + 1} of ${matches.length} ${matches.length === 1 ? 'cell' : 'cells'}` : 'No matches') : ''}
          </span>
          <IconButton size="sm" icon={ArrowUp} label="Previous match" disabled={!matches.length} onClick={() => goMatch(-1)} />
          <IconButton size="sm" icon={ArrowDown} label="Next match" disabled={!matches.length} onClick={() => goMatch(1)} />
          {!readOnly && <Button size="sm" variant="secondary" disabled={!matches.length} onClick={replaceAll}>Replace all</Button>}
          <span className="flex-1" />
          <IconButton size="sm" icon={X} label="Close find" onClick={() => { setFind((f) => ({ ...f, open: false })); pendingFocus.current = active }} />
        </div>
      )}

      <div aria-live="polite" className="sr-only">{announce}</div>
      {/* The read-only reason is a live status: it is announced when it appears, and it describes the notebook. */}
      <div role="status" className={clsx(readOnlyReason && 'border-b border-line bg-surface-1 px-3 py-2')}>
        {readOnlyReason && (
          <p id={`${helpId}-readonly`} className="flex items-start gap-2 text-xs text-fg">
            <Lock size={14} aria-hidden className="mt-0.5 shrink-0 text-fg-muted" />
            <span><strong className="font-semibold">Read only.</strong> {readOnlyReason}</span>
          </p>
        )}
      </div>
      {banner && <div className="flex flex-col gap-2 border-b border-line px-3 py-2">{banner}</div>}

      <div className="flex min-h-0 min-w-0 flex-1">
        {/* Cells */}
        <div className="min-w-0 flex-1 px-2 pt-1 pb-6 sm:px-3" onDragLeave={dragLeave}>
          {cells.length === 0 && (
            <div onDragOver={dragOverEnd} onDrop={drop} className={clsx('m-2 flex flex-col items-center gap-2 rounded-md border border-dashed p-6 text-xs text-fg-muted', over?.id === END ? 'border-primary bg-surface-1' : 'border-line-strong')}>
              Empty notebook.
              {!readOnly && <div className="flex gap-2"><Button size="sm" variant="secondary" icon={Code2} onClick={() => insert(0, 'code')}>Add code</Button><Button size="sm" variant="secondary" icon={FileText} onClick={() => insert(0, 'markdown')}>Add Markdown</Button></div>}
            </div>
          )}
          {addBetween(0)}
          {cells.map((c, i) => {
            const isActive = c.id === active
            const isSel = selectedSet.has(c.id)
            const isEdit = c.id === editing
            const isMatch = matches.includes(c.id)
            const type = typeOf(c)
            const name = `Cell ${i + 1} of ${cells.length}, ${type ? type.label : KIND_WORD[c.kind]}${c.stale ? ', out of date' : ''}${isSel && selectedIds.length > 1 ? ', selected' : ''}`
            const outputs = c.kind === 'code' ? c.outputs ?? [] : []
            const showToolbar = isActive && !readOnly
            return (
              <div key={c.id}>
                <div
                  data-cell={c.id}
                  tabIndex={isActive && !isEdit ? 0 : -1}
                  aria-label={name}
                  aria-current={isActive ? 'true' : undefined}
                  onKeyDown={onCellKey(c, i)}
                  onFocus={(e) => { if (e.target === e.currentTarget) { setActive(c.id); if (editing === c.id) setEditing(null) } }}
                  onMouseDown={onCellMouseDown(c)}
                  onDragOver={dragOver(c)}
                  onDrop={drop}
                  className={clsx(
                    'group/cell relative grid grid-cols-[3rem_minmax(0,1fr)] rounded-md border focus-visible:outline-2 focus-visible:outline-offset-1',
                    isSel ? 'border-line-strong bg-surface-1' : 'border-transparent hover:border-line',
                    isSel && selectedIds.length > 1 && 'bg-surface-active',
                    dragging === c.id && 'opacity-50',
                    over?.id === c.id && (over.after ? 'after:absolute after:inset-x-0 after:-bottom-2 after:h-0.5 after:bg-primary' : 'before:absolute before:inset-x-0 before:-top-2 before:h-0.5 before:bg-primary'),
                  )}
                >
                  {/* Selection edge: primary in command mode, success while editing (as Jupyter), plus the border, so it isn't colour alone. */}
                  <span aria-hidden className={clsx('absolute inset-y-0 left-0 w-1 rounded-l-md', isEdit ? 'bg-success' : isSel ? 'bg-primary' : 'bg-transparent')} />
                  <div className="flex flex-col items-end gap-1 pt-2 pr-1.5 pl-1">
                    <div className="flex items-center gap-0.5">
                      {!readOnly && (
                        <span
                          draggable
                          title="Drag to move"
                          onDragStart={(e) => {
                            setDragging(c.id)
                            e.dataTransfer.effectAllowed = 'move'
                            e.dataTransfer.setData('text/plain', c.id)
                            const box = e.currentTarget.closest<HTMLElement>('[data-cell]')
                            if (box) e.dataTransfer.setDragImage(box, 16, 16)
                          }}
                          onDragEnd={() => { setDragging(null); setOver(null) }}
                          className="cursor-grab text-fg-subtle opacity-0 group-hover/cell:opacity-100 hover:text-fg active:cursor-grabbing pointer-coarse:opacity-100"
                        >
                          <GripVertical size={13} aria-hidden />
                        </span>
                      )}
                      {c.state === 'running' && runs(c) ? <Spinner size={12} label="Running" /> : <Prompt cell={c} runnable={!type || type.runnable !== false} />}
                    </div>
                    {type && <span className="font-mono text-2xs text-fg-muted" aria-hidden>{type.badge ?? type.label}</span>}
                    {cellBadges?.(c)}
                    {isMatch && <Tag intent="primary" className="mt-0.5">Match</Tag>}
                  </div>
                  <div className="min-w-0 py-1.5 pr-1.5">
                    {showToolbar && (
                      <div className="absolute -top-3 right-2 z-(--layer-sticky) flex items-center gap-0.5 rounded-sm border border-line bg-surface-1 shadow-elevation-1">
                        {runs(c) && <IconButton size="sm" icon={Play} label="Run cell" onClick={() => { runCells([c]); select(c.id) }} />}
                        {cellActions?.(c)}
                        <IconButton size="sm" icon={CopyPlus} label="Duplicate cell" onClick={duplicate} />
                        <IconButton size="sm" icon={ArrowUp} label="Move cell up" disabled={i === 0} onClick={() => move(c.id, i - 1)} />
                        <IconButton size="sm" icon={ArrowDown} label="Move cell down" disabled={i === cells.length - 1} onClick={() => move(c.id, i + 1)} />
                        <Menu align="end" trigger={<IconButton size="sm" icon={Ellipsis} label={`More for cell ${i + 1}`} />}>
                          <MenuItem icon={Plus} shortcut="A" onClick={() => insert(i, 'code', false)}>Add cell above</MenuItem>
                          <MenuItem icon={Plus} shortcut="B" onClick={() => insert(i + 1, 'code', false)}>Add cell below</MenuItem>
                          <Submenu label="Cell type">
                            <MenuLabel>Cell type</MenuLabel>
                            <MenuItem icon={Code2} shortcut="Y" onClick={() => setKind(selectedIds, 'code')}>Code</MenuItem>
                            <MenuItem icon={FileText} shortcut="M" onClick={() => setKind(selectedIds, 'markdown')}>Markdown</MenuItem>
                            <MenuItem icon={FileText} shortcut="R" onClick={() => setKind(selectedIds, 'raw')}>Raw</MenuItem>
                            {addTypes.map((t) => <MenuItem key={t.id} icon={t.icon ?? Code2} shortcut={t.shortcut && !RESERVED_KEYS.has(t.shortcut.toLowerCase()) ? t.shortcut.toUpperCase() : undefined} onClick={() => setType(selectedIds, t)}>{t.label}</MenuItem>)}
                          </Submenu>
                          <MenuItem icon={Tags} onClick={() => setProps(c.id)}>Tags and properties…</MenuItem>
                          <MenuSeparator />
                          <MenuItem icon={EyeOff} shortcut="I" onClick={() => patch(c.id, { inputCollapsed: !c.inputCollapsed })}>{c.inputCollapsed ? 'Show input' : 'Hide input'}</MenuItem>
                          {c.kind === 'code' && <MenuItem icon={EyeOff} shortcut="O" onClick={() => patch(c.id, { outputsCollapsed: !c.outputsCollapsed })}>{c.outputsCollapsed ? 'Show output' : 'Hide output'}</MenuItem>}
                          {c.kind === 'code' && <MenuItem icon={Eraser} onClick={() => clearOutputs([c.id])}>Clear output</MenuItem>}
                          <MenuItem icon={Merge} shortcut="⇧M" disabled={i === cells.length - 1 && selectedIds.length < 2} onClick={merge}>Merge with cell below</MenuItem>
                          <MenuItem icon={Scissors} shortcut="X" onClick={() => copy(true)}>Cut</MenuItem>
                          <MenuItem icon={Copy} shortcut="C" onClick={() => copy(false)}>Copy</MenuItem>
                          <MenuSeparator />
                          <MenuItem icon={Trash2} intent="danger" shortcut="D D" onClick={() => remove(selectedIds.includes(c.id) ? selectedIds : [c.id])}>Delete</MenuItem>
                        </Menu>
                      </div>
                    )}
                    {cellTagsOf(c).length > 0 && (
                      <ul aria-label="Tags" className="mb-1 flex flex-wrap gap-1">
                        {cellTagsOf(c).map((t) => <li key={t}><Tag icon={Tag_}>{t}</Tag></li>)}
                      </ul>
                    )}
                    {c.inputCollapsed ? (
                      <button type="button" onClick={() => patch(c.id, { inputCollapsed: false })} className="flex w-full items-center gap-1 rounded-sm border border-dashed border-line px-2 py-1 text-left text-2xs text-fg-muted hover:text-fg">
                        <ChevronRight size={12} aria-hidden /> Input hidden: {c.source.split('\n')[0].slice(0, 60) || 'empty'}{c.source.includes('\n') ? '…' : ''}
                      </button>
                    ) : type?.render ? (
                      <div
                        data-cell-input
                        onFocus={() => { setActive(c.id); setAnchor(null) }}
                        onKeyDown={(e) => {
                          // As in the editor: Escape back to command mode, Shift/Ctrl+Enter run.
                          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); select(c.id) }
                          else if (e.key === 'Enter' && (e.shiftKey || e.ctrlKey || e.metaKey)) {
                            e.preventDefault(); e.stopPropagation()
                            runCells([latest.current.find((x) => x.id === c.id) ?? c])
                            const next = latest.current[indexOf(c.id) + 1]
                            if (e.shiftKey && next) select(next.id)
                          }
                        }}
                      >
                        {type.render(c, cellApi(c, name))}
                      </div>
                    ) : c.kind === 'markdown' && !isEdit ? (
                      <div onDoubleClick={() => !readOnly && select(c.id, { edit: true })} className="min-h-8 px-2 py-1">
                        {c.source.trim() ? <Markdown source={c.source} /> : <p className="text-xs text-fg-subtle">{readOnly ? 'Empty' : 'Empty Markdown cell. Double-click or press Enter to write.'}</p>}
                      </div>
                    ) : (
                      <>
                      {type?.header && (
                        <div className="mb-1">
                          {type.header(c, cellApi(c, name))}
                        </div>
                      )}
                      <CodeEditor
                        aria-label={`${name}, source`}
                        value={c.source}
                        onChange={(v) => patch(c.id, { source: v })}
                        language={c.kind === 'markdown' ? 'markdown' : c.kind === 'raw' ? 'plain' : type ? type.editorLanguage ?? 'plain' : language}
                        tokenize={c.kind === 'code' ? (type ? type.tokenize : tokenize) : undefined}
                        complete={c.kind === 'code' ? (type ? type.complete : complete) : undefined}
                        completeTriggers={c.kind === 'code' ? (type ? type.completeTriggers : completeTriggers) : undefined}
                        tabCompletes={c.kind === 'code'}
                        signature={c.kind === 'code' ? (type ? type.signature : signature) : undefined}
                        readOnly={readOnly}
                        lineNumbers={lineNumbers}
                        autoFocus={isEdit}
                        tabStop={isEdit}
                        onFocus={() => { setActive(c.id); setAnchor(null); if (!readOnly) setEditing(c.id) }}
                        onRun={() => run('advance')}
                        onRunInPlace={() => run('stay')}
                        onSplit={(before, after) => split(c.id, before, after)}
                        onEscape={() => select(c.id)}
                        placeholder={c.kind === 'markdown' ? 'Markdown' : c.kind === 'raw' ? 'Raw text' : type?.placeholder}
                        className={c.kind === 'raw' ? 'bg-surface-2' : undefined}
                      />
                      </>
                    )}
                    {runs(c) && (c.lastRun || c.state === 'queued' || c.stale) && (
                      <p data-numeric className="mt-0.5 flex items-center justify-end gap-1 text-2xs text-fg-muted">
                        {c.stale && c.state !== 'queued' && c.state !== 'running' && <Tag intent="warning" icon={CircleAlert} className="mr-1">Out of date</Tag>}
                        {c.state === 'queued' ? 'Queued' : c.lastRun && (
                          <>
                            {c.state === 'error' ? <CircleAlert size={11} aria-hidden className="text-danger-text" /> : <CircleCheck size={11} aria-hidden className="text-success-text" />}
                            {c.state === 'error' ? 'Failed' : 'Ran'} in {duration(c.lastRun.ms)} at {clock.format(c.lastRun.at)} UTC
                          </>
                        )}
                      </p>
                    )}
                    {c.kind === 'code' && c.outputsWithheld !== undefined && <OutputsWithheld reason={c.outputsWithheld || undefined} count={outputs.length || undefined} className="mt-1" />}
                    {outputs.length > 0 && c.outputsWithheld === undefined && (
                      <div className="mt-1 flex items-start gap-1">
                        <button
                          type="button"
                          aria-expanded={!c.outputsCollapsed}
                          aria-label={c.outputsCollapsed ? `Show output of cell ${i + 1}` : `Hide output of cell ${i + 1}`}
                          onClick={() => patch(c.id, { outputsCollapsed: !c.outputsCollapsed })}
                          className="mt-1 rounded-sm text-fg-muted hover:bg-surface-hover hover:text-fg"
                        >
                          {c.outputsCollapsed ? <ChevronRight size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
                        </button>
                        {c.outputsCollapsed ? (
                          <button type="button" onClick={() => patch(c.id, { outputsCollapsed: false })} className="mt-0.5 text-2xs text-fg-muted hover:text-fg hover:underline">
                            Output hidden ({outputs.length} {outputs.length === 1 ? 'item' : 'items'})
                          </button>
                        ) : (
                          <div role="group" aria-label={`Output of cell ${i + 1}${c.stale ? ' (out of date)' : ''}`} className={clsx('max-h-[32rem] min-w-0 flex-1 overflow-auto rounded-sm border bg-surface-1', c.stale ? 'border-dashed border-warning' : 'border-line')}>
                            {(() => {
                              // Many outputs (a loop of display() calls): the first and last, and how many between.
                              const all = allOutputs.has(c.id)
                              const { head, tail, hidden, tailStart } = limitOutputs(outputs, all ? 0 : maxOutputs)
                              const one = (o: NotebookOutput, j: number) => (
                                <div key={j} className="flex">
                                  {o.type === 'data' && o.result && c.executionCount && runs(c) ? <span aria-hidden className="shrink-0 pt-2 pl-2 font-mono text-2xs text-fg-subtle">Out[{c.executionCount}]</span> : null}
                                  <div className="min-w-0 flex-1"><OutputView output={o} renderers={renderers} cellId={c.id} maxLines={maxLines} label={`Output ${j + 1} of cell ${i + 1}`} /></div>
                                </div>
                              )
                              return (
                                <>
                                  {head.map(one)}
                                  {hidden > 0 && (
                                    <div className="flex items-center gap-2 border-y border-dashed border-line px-3 py-1 text-2xs text-fg-muted">
                                      <span data-numeric>{hidden.toLocaleString()} more {hidden === 1 ? 'output' : 'outputs'} not shown.</span>
                                      <Button size="sm" variant="secondary" onClick={() => setAllOutputs((s) => new Set(s).add(c.id))}>Show all {outputs.length.toLocaleString()}</Button>
                                    </div>
                                  )}
                                  {tail.map((o, k) => one(o, tailStart + k))}
                                </>
                              )
                            })()}
                          </div>
                        )}
                      </div>
                    )}
                    {inputRequest?.cellId === c.id && (
                      <form
                        data-input-request
                        className="mt-1 flex flex-wrap items-center gap-2 rounded-sm border border-primary bg-surface-1 px-3 py-2"
                        onSubmit={(e) => { e.preventDefault(); onInput?.(answer); setAnswer(''); setAnnounce('Input sent.'); pendingFocus.current = c.id }}
                      >
                        <label htmlFor={`${helpId}-input`} className="font-mono text-2xs text-fg">{inputRequest.prompt || 'Input'}</label>
                        <TextInput
                          id={`${helpId}-input`}
                          type={inputRequest.password ? 'password' : 'text'}
                          autoComplete="off"
                          autoFocus
                          size="sm"
                          value={answer}
                          onChange={(e) => setAnswer(e.target.value)}
                          className="min-w-40 flex-1 font-mono"
                          aria-describedby={`${helpId}-input-help`}
                        />
                        <span id={`${helpId}-input-help`} className="text-2xs text-fg-muted">The cell is waiting for this. Press Enter to send.</span>
                      </form>
                    )}
                  </div>
                </div>
                {i < cells.length - 1 && addBetween(i + 1)}
              </div>
            )
          })}
          {/* The end of the notebook, where the next cell usually goes: always visible, as JupyterLab's "Click to add a cell". */}
          {!readOnly && cells.length > 0 && (
            <div onDragOver={dragOverEnd} onDrop={drop} className={clsx('relative mt-2 flex gap-2 pt-1 pb-4 pl-12', over?.id === END && 'before:absolute before:inset-x-0 before:-top-1 before:h-0.5 before:bg-primary')}>
              <Button size="sm" variant="secondary" icon={Code2} onClick={() => insert(cells.length, 'code')}>Add code</Button>
              <Button size="sm" variant="secondary" icon={FileText} onClick={() => insert(cells.length, 'markdown')}>Add Markdown</Button>
              {addTypes.map((t) => <Button key={t.id} size="sm" variant="secondary" icon={t.icon ?? Code2} onClick={() => insert(cells.length, t)}>Add {t.label}</Button>)}
            </div>
          )}
        </div>

        {/* Side panel */}
        {panel && (panel === 'outline' || (panel === 'variables' && variables) || ownPanelOf(panel)) && (() => {
          const body = (
              <div className="min-h-0 overflow-auto p-1.5">
                {ownPanelOf(panel) ? ownPanelOf(panel)!.content : panel === 'outline' ? (
                  heads.length ? (
                    <ul className="flex flex-col">
                      {heads.map((h, j) => (
                        <li key={j}>
                          <Truncated><button
                            type="button"
                            onClick={() => select(h.id)}
                            style={{ paddingLeft: `${0.5 + (h.level - 1) * 0.75}rem` }}
                            className={clsx('w-full truncate rounded-sm py-1 pr-2 text-left text-xs hover:bg-surface-hover', h.id === active ? 'font-semibold text-fg' : 'text-fg-muted')}
                          >
                            {h.text}
                          </button></Truncated>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="p-2 text-2xs text-fg-muted">Headings in Markdown cells appear here.</p>
                ) : variables?.length ? (
                  <Table
                    label="Variables"
                    stackBelow={0}
                    rows={variables}
                    rowKey={(v) => v.name}
                    columns={[
                      { key: 'name', header: 'Name', mono: true, cell: (v) => v.name },
                      { key: 'type', header: 'Type', fit: 'hug', cell: (v) => v.type },
                      { key: 'value', header: 'Value', cell: (v) => <Truncated><span className="line-clamp-2 font-mono text-2xs break-all">{v.value}</span></Truncated> },
                    ]}
                  />
                ) : <p className="p-2 text-2xs text-fg-muted">No variables yet. Run a cell.</p>}
              </div>
          )
          // Narrow screens: the same panel, as a drawer over the cells.
          if (narrow) return <Drawer open onOpenChange={(o) => { if (!o) setPanel(null) }} side="right" title={panelLabel}>{body}</Drawer>
          return (
          <aside aria-label={panelLabel} className="relative shrink-0 border-l border-line bg-surface-1" style={{ width: panelWidth }}>
            <div className="sticky top-12 flex max-h-[calc(100vh-6rem)] flex-col">
              <div className="flex min-h-header items-center gap-2 border-b border-line px-3">
                <h2 className="flex-1 text-xs font-semibold text-fg">{panelLabel}</h2>
                <IconButton size="sm" icon={X} label={`Close ${panelLabel.toLowerCase()}`} onClick={() => setPanel(null)} />
              </div>
              {body}
            </div>
            <PanelEdge label={`Resize ${panelLabel.toLowerCase()}`} width={panelWidth} min={size.min} max={size.max} defaultWidth={size.default} onResize={resizePanel} />
          </aside>
          )
        })()}
      </div>

      {/* Status bar */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-b-md border-t border-line bg-surface-1 px-3 py-1 text-2xs text-fg-muted">
        <span>Mode: <span className="text-fg">{readOnly ? 'Read only' : mode}</span></span>
        {activeCell && <span data-numeric>Cell {activeIndex + 1} of {cells.length}{selectedIds.length > 1 ? ` · ${selectedIds.length} selected` : ''}</span>}
        {running && <span data-numeric>{cells.filter((c) => c.state === 'queued' || c.state === 'running').length} running or queued</span>}
        {status}
        <span className="flex-1" />
        {onSave && !readOnly && <span>{dirty ? 'Unsaved changes' : 'All changes saved'}</span>}
        <button type="button" onClick={() => setHelp(true)} className="hover:text-fg hover:underline">Shortcuts (H)</button>
      </div>

      {(() => {
        const at = props ? cells.findIndex((x) => x.id === props) : -1
        const pc = cells[at]
        if (!pc) return null
        const tags = cellTagsOf(pc)
        const setTags = (next: unknown) => {
          const list = Array.isArray(next) ? [...new Set(next.map(String).map((t) => t.trim()).filter(Boolean))] : []
          const { tags: _old, ...rest } = pc.metadata ?? {}
          patch(pc.id, { metadata: list.length ? { ...rest, tags: list } : Object.keys(rest).length ? rest : undefined })
        }
        return (
          <Dialog open onOpenChange={(o) => { if (!o) { setProps(null); pendingFocus.current = pc.id } }} title={`Cell ${at + 1}: tags and properties`} icon={Tags} width={480}>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <span id={`${helpId}-tags`} className="text-xs font-medium text-fg">Tags</span>
                <FieldInput field={{ key: 'tags', label: 'Tags', kind: 'labels', value: () => null, suggestions: cellTags } as never} value={tags} onChange={setTags} label="Tags" />
                <div className="flex flex-wrap gap-1" aria-label="Suggested tags" role="group">
                  {cellTags.filter((t) => !tags.includes(t)).map((t) => (
                    <Button key={t} size="sm" variant="secondary" icon={Plus} disabled={readOnly} onClick={() => setTags([...tags, t])}>{t}</Button>
                  ))}
                </div>
                <p className="text-2xs text-fg-muted">Saved in the cell's metadata, where Jupyter, papermill and nbconvert read them.</p>
              </div>
              {cellProperties?.(pc, cellApi(pc, `Cell ${at + 1} of ${cells.length}`))}
            </div>
          </Dialog>
        )
      })()}

      <Dialog open={help} onOpenChange={setHelp} title="Keyboard shortcuts" icon={Keyboard} width={560}>
        <div className="grid gap-4 sm:grid-cols-2">
          {([['Command mode (a cell selected)', [...COMMAND_KEYS, ...addTypes.filter((t) => t.shortcut && !RESERVED_KEYS.has(t.shortcut.toLowerCase())).map((t): [string, string] => [t.shortcut!.toUpperCase(), `Make it ${t.label}`]), ['Ctrl+V', 'Paste a notebook or a script with # %% cells']]], ['Edit mode (typing in a cell)', EDIT_KEYS]] as const).map(([h, keys]) => (
            <section key={h}>
              <h3 className="mb-1.5 text-xs font-semibold text-fg">{h}</h3>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-2xs">
                {keys.map(([k, d]) => (
                  <div key={k} className="contents">
                    <dt><kbd className="rounded-sm border border-line bg-surface-2 px-1 font-mono text-fg">{k}</kbd></dt>
                    <dd className="text-fg-muted">{d}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </Dialog>
    </div>
  )
}
