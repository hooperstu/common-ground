/**
 * Workspace (FB-043): the page an analyst works in. One workspace belongs to
 * one person and one set of compartments; it holds folders, notebooks and
 * files, runs kernels, and stops itself when idle.
 *
 * - Side bar: a file browser (Tree) with New notebook, New folder, Upload
 *   (a dialog with FileInput, or drop files on a folder), Download (through
 *   the download hook), Rename, Move by drag, Delete with Undo, and a filter;
 *   a Kernels list with Restart and Shut down; and the app's own panels.
 * - Main area: open documents as tabs, with a dirty marker, close with
 *   confirm when unsaved, reopen the last closed, and keys to switch. It
 *   splits (FB-072) into up to four groups side by side or stacked, each with
 *   its own tab strip, by menu, keys or dragging a tab to an edge; dividers
 *   resize; one strip again on a narrow screen, with the layout kept.
 * - Header: the compartments (a MarkingTag each, the highest as the
 *   MarkingBanner), the state (starting, running, stopping, stopped) and the
 *   idle stop ("Stops when idle in 25 min").
 * - A status bar, with a slot for the app's own items.
 *
 * The app owns every piece of data: files, which documents are open, what is
 * unsaved, kernels and state come in as props, and every action goes out as a
 * callback. Noodle keeps nothing between visits except, with `autoSaveId`,
 * the side bar's width and (unless the app controls `layout`) the splits.
 */
import { Truncated } from './Tooltip'
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import { dragHasFiles } from './FilePicker'
import {
  ArrowLeft, ArrowRight, CircleCheck, CircleDashed, CircleStop, Columns2, Download, Ellipsis, File as FileIcon, FilePlus2, FileText, Folder, FolderOpen, FolderPlus, NotebookPen, Pencil, Play,
  RotateCcw, RotateCw, Rows2, Power, SquareX, Trash2, Upload, X, type LucideIcon,
} from 'lucide-react'
import clsx from 'clsx'
import { createPortal } from 'react-dom'
import { Button, IconButton } from './Button'
import { Callout, NonIdealState } from './Callout'
import { FileInput } from './FileInput'
import { FilePreview } from './FilePreview'
import { TextInput } from './Input'
import { MarkingBanner, MarkingTag, highestMarking } from './MarkingBanner'
import { KernelStatus, type KernelState } from './Notebook'
import { ConfirmDialog, ContextMenu, Dialog, Menu, MenuItem, MenuSeparator, TabPanel, Tabs } from './Overlays'
import { PanelGroup, PanelResizeHandle, ResizablePanel } from './Panel'
import { Tag } from './Tag'
import { useToast } from './Toast'
import { Tree, type TreeHandle, type TreeNode } from './Tree'
import { useDownload } from './download'
import { formatBytes } from './format'
import { safeStorage } from './storage'
import {
  WORKSPACE_MAX_SPLITS, addWorkspaceTab, closeWorkspaceGroup, isWorkspaceLayout, moveWorkspaceTab, reconcileWorkspaceLayout, removeWorkspaceTab,
  resizeWorkspaceSplit, splitWorkspaceGroup, workspaceActiveDocument, workspaceGroups, workspaceNodeId, workspaceOpenDocuments,
  type WorkspaceGroup, type WorkspaceLayout, type WorkspaceLayoutNode, type WorkspaceSplitSide,
} from './workspaceLayout'
import type { FileRef } from './record/types'
import type { Intent } from './intent'

/* ---- Types --------------------------------------------------------------- */

export type WorkspaceFileKind = 'folder' | 'notebook' | 'file'

/** One entry in the workspace: a folder, a notebook or any other file. */
export type WorkspaceFile = {
  id: string
  /** The name shown and renamed, with its extension ("pipeline-runs.ipynb"). */
  name: string
  kind: WorkspaceFileKind
  /** The folder it is in; null at the top. */
  parentId: string | null
  /** Bytes, shown in the tree. */
  size?: number
  /** MIME type, for FilePreview. */
  type?: string
  /** This person can't rename, move or delete it, or (a folder) put anything in it: a shared folder. */
  locked?: boolean
}

/** The workspace's machine: what it is doing. */
export type WorkspaceState = 'starting' | 'running' | 'stopping' | 'stopped'

/** A compartment the workspace can read, and its marking. */
export type WorkspaceCompartment = { id: string; label: string; marking: string; caveats?: string[] }

/** A running kernel and the notebook it serves. */
export type WorkspaceKernel = { id: string; fileId: string; name: string; state: KernelState }

/** Which view of a document renderDocument is drawing: the group (split) it is in, and how many splits show it. */
export type WorkspaceView = { group: string; views: number }

/** A side bar panel of the app's own (Data, Parameters), beside Files and Kernels. */
export type WorkspacePanel = { id: string; label: string; icon?: LucideIcon; count?: number; content: ReactNode }

export type WorkspaceProps = {
  /** The workspace's name: the heading and the accessible name. */
  name: string
  files: WorkspaceFile[]
  /** Ids of the open documents, in tab order. Controlled with onOpenChange. */
  open: string[]
  /** The document shown. */
  active: string | null
  /** Open, close, reorder or switch: the next tabs and the active one. */
  onOpenChange: (open: string[], active: string | null) => void
  /** Ids of open documents with unsaved changes: a dot on the tab, a confirm on close. */
  dirty?: string[]
  /**
   * The open document's view: a Notebook for a notebook, your viewer for a file. Return null for the default (FilePreview with `fileUrl`).
   * A document open in two splits is drawn twice, once per `view.group`: two views of the one document and its state.
   */
  renderDocument: (file: WorkspaceFile, view: WorkspaceView) => ReactNode
  /**
   * Draw each open document once and keep it mounted while its tab moves between splits (FB-122), so
   * a notebook's kernel channel, outputs, scroll and unsaved edits survive a move. One split holds
   * its live view: the focused split when it shows it, else the first showing it. Any other split
   * showing it says where it is. renderDocument is then called once per document, with views 1.
   */
  keepMounted?: boolean
  /**
   * The split document area as data: groups of tabs, splits and sizes (see workspaceLayout). Controlled with
   * onLayoutChange, so the app can save and restore it per workspace. Leave it out and Workspace keeps it (under autoSaveId).
   */
  layout?: WorkspaceLayout
  /** Every split, move, close, resize and change of focus, as the next layout. `open`/`active` still come through onOpenChange. */
  onLayoutChange?: (layout: WorkspaceLayout) => void
  /** Where a file can be read from, for the default FilePreview (a URL your server serves, or an object URL). */
  fileUrl?: (file: WorkspaceFile) => string | undefined
  /** Save a document: offered as "Save and close" when closing it unsaved. */
  onSave?: (file: WorkspaceFile) => void | Promise<void>

  /** New notebook and New folder: the name the person gave, in this folder. Return the new id to open a new notebook. */
  onCreate?: (kind: 'notebook' | 'folder', name: string, parentId: string | null) => string | void | Promise<string | void>
  /** Files chosen in Upload or dropped on a folder (or on the tree, for the top). */
  onUpload?: (files: File[], parentId: string | null) => void | Promise<void>
  /** A file's contents, for Download. Noodle saves it through the download hook (DownloadProvider). */
  onDownload?: (file: WorkspaceFile) => Blob | string | Promise<Blob | string>
  onRename?: (id: string, name: string) => void | Promise<void>
  /** Moved by drag (or cut and paste in the tree) into a folder, or the top (null). */
  onMove?: (id: string, parentId: string | null) => void | Promise<void>
  /** Delete these entries: the one chosen and everything inside it. */
  onDelete?: (ids: string[]) => void | Promise<void>
  /** Undo a delete: put these entries back, as they were. Without it there is no Undo. */
  onRestore?: (files: WorkspaceFile[]) => void | Promise<void>

  /** The compartments the workspace can read: a MarkingTag each, the highest as the banner. */
  compartments?: WorkspaceCompartment[]
  state: WorkspaceState
  /** Start a stopped workspace. */
  onStart?: () => void
  /** Stop a running one (asks first: kernels shut down). */
  onStop?: () => void
  /** When the workspace stops if nobody uses it. Shown as "Stops when idle in 25 min" while running. */
  idleStopAt?: Date | number
  /** Keep it running: shown when the idle stop is under 5 minutes away. */
  onKeepRunning?: () => void

  /** Running kernels, for the Kernels list. */
  kernels?: WorkspaceKernel[]
  onRestartKernel?: (kernel: WorkspaceKernel) => void
  /** Shut a kernel down (asks first: its variables go). */
  onShutdownKernel?: (kernel: WorkspaceKernel) => void

  /** Side bar panels of your own, after Files and Kernels. */
  panels?: WorkspacePanel[]
  /**
   * false: no Files tab. The side bar opens on your first panel (a library to
   * build from), then Kernels. For apps where documents are opened from
   * elsewhere and the workspace's folders aren't managed here. Default true.
   */
  fileTree?: boolean
  /** Actions of your own in the header. */
  actions?: ReactNode
  /** Items of your own in the status bar (last saved, connection). */
  status?: ReactNode
  /** Accepted upload types, as for <input accept>. */
  accept?: string
  /** Keeps the side bar's width, and the splits when `layout` isn't given, between visits (localStorage), under this key. */
  autoSaveId?: string
  className?: string
}

/* ---- Helpers ------------------------------------------------------------- */

const STATE: Record<WorkspaceState, { label: string; intent: Intent; icon: LucideIcon; busy?: boolean }> = {
  starting: { label: 'Starting', intent: 'primary', icon: RotateCw, busy: true },
  running: { label: 'Running', intent: 'success', icon: CircleCheck },
  stopping: { label: 'Stopping', intent: 'warning', icon: RotateCw, busy: true },
  stopped: { label: 'Stopped', intent: 'none', icon: CircleDashed },
}

const ICON: Record<WorkspaceFileKind, LucideIcon> = { folder: Folder, notebook: NotebookPen, file: FileText }

/** The one strip a narrow screen shows, standing in for every split. */
const NARROW = 'narrow'
/** What a dragged tab carries (the document id). */
const TAB_DRAG = 'application/x-noodle-workspace-tab'
const DROP_ZONE = { center: 'inset-1', left: 'inset-y-1 left-1 w-1/2', right: 'inset-y-1 right-1 w-1/2', up: 'inset-x-1 top-1 h-1/2', down: 'inset-x-1 bottom-1 h-1/2' } as const

/** An entry and everything inside it, the entry first. */
export function workspaceDescendants(files: WorkspaceFile[], id: string): WorkspaceFile[] {
  const out: WorkspaceFile[] = []
  const walk = (pid: string) => {
    const f = files.find((x) => x.id === pid)
    if (!f) return
    out.push(f)
    for (const c of files) if (c.parentId === pid) walk(c.id)
  }
  walk(id)
  return out
}

/** Why a name can't be used in this folder, or null when it can. */
export function workspaceNameProblem(files: WorkspaceFile[], name: string, parentId: string | null, exceptId?: string): string | null {
  const n = name.trim()
  if (!n) return 'Enter a name.'
  if (/[/\\]/.test(n)) return 'A name can’t contain / or \\.'
  if (n === '.' || n === '..') return 'Choose another name.'
  if (files.some((f) => f.parentId === parentId && f.id !== exceptId && f.name.toLowerCase() === n.toLowerCase())) return `There is already “${n}” in this folder.`
  return null
}

const sortFiles = (a: WorkspaceFile, b: WorkspaceFile) => (a.kind === 'folder') === (b.kind === 'folder') ? a.name.localeCompare(b.name, 'en-GB', { numeric: true }) : a.kind === 'folder' ? -1 : 1

function minutesLeft(at: Date | number, now: number) {
  return Math.max(0, Math.ceil(((typeof at === 'number' ? at : at.getTime()) - now) / 60000))
}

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

/** A clock that ticks every `ms` (for "in 25 min"). */
function useTick(on: boolean, ms = 15000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [on, ms])
  return now
}

const messageOf = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong.')

/* ---- Component ----------------------------------------------------------- */

/**
 * A workspace page: file browser, open documents as tabs, kernels, the
 * workspace's compartments and state. Give it a height (it fills its parent).
 */
export function Workspace({
  name, files, open, active, onOpenChange, dirty = [], renderDocument, fileUrl, onSave,
  onCreate, onUpload, onDownload, onRename, onMove, onDelete, onRestore,
  compartments = [], state, onStart, onStop, idleStopAt, onKeepRunning,
  kernels = [], onRestartKernel, onShutdownKernel, panels = [], fileTree = true, actions, status, accept, autoSaveId, className,
  layout: layoutProp, onLayoutChange, keepMounted = false,
}: WorkspaceProps) {
  const id = useId()
  const toast = useToast()
  const download = useDownload()
  // Downloads off (FB-251): no Download anywhere in the workspace.
  const canDownload = !!onDownload && !download.off
  const narrow = useNarrow()
  const tree = useRef<TreeHandle>(null)
  const tabRefs = useRef(new Map<string, HTMLButtonElement>())
  const [side, setSide] = useState(() => (fileTree || !panels.length ? (fileTree ? 'files' : 'kernels') : `panel:${panels[0].id}`))
  const [filter, setFilter] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [closed, setClosed] = useState<string[]>([])
  const [confirmClose, setConfirmClose] = useState<{ fid: string; gid: string | null } | null>(null)
  const [tabMenu, setTabMenu] = useState<{ gid: string; fid: string; at: { x: number; y: number } } | null>(null)
  const [drag, setDrag] = useState<{ gid: string; fid: string } | null>(null)
  const [dropOn, setDropOn] = useState<{ gid: string; zone: 'strip' | 'center' | WorkspaceSplitSide; index?: number } | null>(null)
  // The splits, when the app doesn't control `layout`: kept here, and under autoSaveId between visits.
  const storeKey = autoSaveId ? `${autoSaveId}:documents` : null
  const [ownLayout, setOwnLayout] = useState<WorkspaceLayout | null>(() => {
    if (!storeKey) return null
    try {
      const saved: unknown = JSON.parse(safeStorage.getItem(storeKey) ?? 'null')
      return isWorkspaceLayout(saved) ? saved : null
    } catch {
      return null
    }
  })
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [confirmStop, setConfirmStop] = useState(false)
  const [confirmShutdown, setConfirmShutdown] = useState<WorkspaceKernel | null>(null)
  const [create, setCreate] = useState<{ kind: 'notebook' | 'folder'; parentId: string | null; name: string; tried: boolean } | null>(null)
  const [upload, setUpload] = useState<{ parentId: string | null; files: FileRef[] } | null>(null)
  const [dropAt, setDropAt] = useState<string | null | undefined>(undefined) // null = top level
  const [announce, setAnnounce] = useState('')
  const [busy, setBusy] = useState(false)
  // Re-renders every 15 s while there is an idle stop to count down to.
  useTick(idleStopAt !== undefined && state === 'running')

  const byId = useMemo(() => new Map(files.map((f) => [f.id, f])), [files])
  const dirtySet = useMemo(() => new Set(dirty), [dirty])
  const kernelOf = useMemo(() => new Map(kernels.map((k) => [k.fileId, k])), [kernels])
  const pathOf = (f: WorkspaceFile): string => {
    const parts = [f.name]
    for (let p = f.parentId ? byId.get(f.parentId) : undefined; p; p = p.parentId ? byId.get(p.parentId) : undefined) parts.unshift(p.name)
    return parts.join('/')
  }
  const folderName = (pid: string | null) => (pid ? byId.get(pid)?.name ?? 'the folder' : 'the top level')

  // Tabs whose file is gone (deleted, or the app dropped it) aren't shown.
  const tabs = open.filter((x) => byId.has(x))
  const tabsKey = tabs.join('\u0000')
  // eslint-disable-next-line react-hooks/exhaustive-deps -- tabs is new each render; tabsKey is its value
  const layout = useMemo(() => reconcileWorkspaceLayout(layoutProp ?? ownLayout, tabs, active), [layoutProp, ownLayout, tabsKey, active])
  const groups = workspaceGroups(layout)
  const focusedGroup = groups.find((g) => g.id === layout.focused) ?? groups[0]
  // keepMounted: each open document draws into its own element, held here, which the split
  // showing its live view adopts.
  const hosts = useRef(new Map<string, HTMLDivElement>())
  const hostOf = (fid: string) => {
    let el = hosts.current.get(fid)
    if (!el) {
      el = document.createElement('div')
      el.className = 'h-full min-h-0'
      hosts.current.set(fid, el)
    }
    return el
  }
  if (keepMounted) for (const fid of [...hosts.current.keys()]) if (!tabs.includes(fid)) hosts.current.delete(fid)
  /** The split holding a document's live view: the focused one if it shows it, else the first showing it, else the first with its tab. */
  const liveGroupOf = (fid: string) => {
    const having = groups.filter((g) => g.tabs.includes(fid))
    const showing = having.filter((g) => (g.active && g.tabs.includes(g.active) ? g.active : g.tabs[0]) === fid)
    return (showing.find((g) => g.id === layout.focused) ?? showing[0] ?? having[0])?.id ?? null
  }
  /** More than one split on screen (a narrow screen shows one strip, the layout kept). */
  const split = groups.length > 1 && !narrow
  const current = focusedGroup.active
  const selectedId = [...selected][0] ?? null
  const selectedFile = selectedId ? byId.get(selectedId) : undefined
  /** Where New and Upload put things: the selected folder, or the selected file's folder. */
  const targetFolder = selectedFile ? (selectedFile.kind === 'folder' ? selectedFile.id : selectedFile.parentId) : null
  const nameOf = (fid: string | null | undefined) => (fid ? byId.get(fid)?.name ?? 'the document' : 'the document')
  const place = (l: WorkspaceLayout, gid: string) => `split ${workspaceGroups(l).findIndex((g) => g.id === gid) + 1} of ${workspaceGroups(l).length}`

  /** Every change to the document area: the next layout out, and open/active when they move. */
  const commit = (next: WorkspaceLayout) => {
    if (!layoutProp) {
      setOwnLayout(next)
      if (storeKey) safeStorage.setItem(storeKey, JSON.stringify(next))
    }
    onLayoutChange?.(next)
    const nextOpen = workspaceOpenDocuments(next, tabs)
    const nextActive = workspaceActiveDocument(next)
    if (nextOpen.join('\u0000') !== tabsKey || nextActive !== current) onOpenChange(nextOpen, nextActive)
  }

  /* -- Opening and closing documents -- */

  /** The group showing a document: the focused one if it has it, else the first that does. */
  const groupOf = (fid: string) => (focusedGroup.tabs.includes(fid) ? focusedGroup : groups.find((g) => g.tabs.includes(fid)))
  /** Focus a tab once the change has rendered (it may be in a split that doesn't exist yet). */
  const focusTab = (gid: string, fid: string | null) => { if (fid) focusNext.current = `${narrow ? NARROW : gid}\u0000${fid}` }
  const openFile = (f: WorkspaceFile) => {
    if (f.kind === 'folder') return
    commit(addWorkspaceTab(layout, groupOf(f.id)?.id ?? layout.focused, f.id))
  }
  /** Open to the side: in the split after the focused one, or a new split on its right. */
  const openToSide = (f: WorkspaceFile) => {
    const next = groups[groups.findIndex((g) => g.id === layout.focused) + 1]
    const made = next ? addWorkspaceTab(layout, next.id, f.id) : splitWorkspaceGroup(layout, layout.focused, 'right', f.id) ?? addWorkspaceTab(layout, layout.focused, f.id)
    commit(made)
    focusTab(made.focused, f.id)
    setAnnounce(`Opened ${f.name} in ${place(made, made.focused)}`)
  }
  /** Show a tab of a strip; on a narrow screen's one strip, in the split that holds it. */
  const activate = (gid: string, fid: string, focus = false) => {
    const home = gid === NARROW ? groupOf(fid)?.id ?? layout.focused : gid
    commit(addWorkspaceTab(layout, home, fid))
    if (focus) focusTab(home, fid)
  }
  /** Close a document's tab in one split (gid), or every view of it (null). */
  const closeNow = (fid: string, gid: string | null) => {
    let next = layout
    for (const g of groups) if ((gid === null || g.id === gid) && g.tabs.includes(fid)) next = removeWorkspaceTab(next, g.id, fid)
    const still = workspaceGroups(next).some((g) => g.tabs.includes(fid))
    commit(next)
    if (still) {
      setAnnounce(`Closed a view of ${nameOf(fid)}. It is still open in another split.`)
    } else {
      setClosed((c) => [...c.filter((x) => x !== fid), fid].slice(-20))
      setAnnounce(`Closed ${nameOf(fid)}`)
    }
  }
  /** Asks first only when this is the document's last view and it is unsaved. */
  const close = (fid: string, gid: string | null) => {
    const elsewhere = gid !== null && groups.some((g) => g.id !== gid && g.tabs.includes(fid))
    if (dirtySet.has(fid) && !elsewhere) setConfirmClose({ fid, gid })
    else closeNow(fid, gid)
  }
  const closeCurrent = () => { if (current) close(current, narrow ? null : layout.focused) }
  const reopenable = closed.filter((x) => byId.has(x) && !tabs.includes(x))
  const lastClosed = reopenable[reopenable.length - 1]
  const reopen = () => {
    if (!lastClosed) return
    setClosed((c) => c.filter((x) => x !== lastClosed))
    commit(addWorkspaceTab(layout, layout.focused, lastClosed))
    setAnnounce(`Reopened ${byId.get(lastClosed)?.name}`)
  }
  const strip = narrow ? tabs : focusedGroup.tabs
  const step = (by: number) => {
    if (!strip.length) return
    const at = current ? strip.indexOf(current) : 0
    activate(narrow ? NARROW : layout.focused, strip[(at + by + strip.length) % strip.length], true)
  }

  /* -- Splits -- */

  const canSplit = !narrow && groups.length < WORKSPACE_MAX_SPLITS
  /** A second view of the document in a new split beside this one. */
  const splitView = (gid: string, fid: string | null, side: 'right' | 'down') => {
    const next = fid && !narrow ? splitWorkspaceGroup(layout, gid, side, fid) : null
    if (!next) return
    commit(next)
    focusTab(next.focused, fid)
    setAnnounce(`Split ${side}: ${nameOf(fid)} in ${place(next, next.focused)}`)
  }
  const canMove = (gid: string, by: 1 | -1) => {
    const at = groups.findIndex((g) => g.id === gid)
    return !narrow && (!!groups[at + by] || (by === 1 && groups.length < WORKSPACE_MAX_SPLITS && (groups[at]?.tabs.length ?? 0) > 1))
  }
  /** Move a tab to the next or previous split; past the last one, into a new split on the right. */
  const moveBy = (gid: string, fid: string | null, by: 1 | -1) => {
    if (!fid || !canMove(gid, by)) return
    const target = groups[groups.findIndex((g) => g.id === gid) + by]
    const next = target ? moveWorkspaceTab(layout, gid, fid, target.id) : splitWorkspaceGroup(layout, gid, 'right', fid, { from: gid })
    if (!next) return
    commit(next)
    focusTab(next.focused, fid)
    setAnnounce(`Moved ${nameOf(fid)} to ${place(next, next.focused)}`)
  }
  /** Close a split; nothing closes with it: its documents join the split before it (or after). */
  const closeSplit = (gid: string) => {
    if (!split) return
    const next = closeWorkspaceGroup(layout, gid)
    commit(next)
    focusTab(next.focused, workspaceActiveDocument(next))
    setAnnounce(`Closed the split. Its documents moved to ${place(next, next.focused)}.`)
  }
  const focusSplit = (by: 1 | -1) => {
    const at = groups.findIndex((g) => g.id === layout.focused)
    const g = groups[(at + by + groups.length) % groups.length]
    commit({ ...layout, focused: g.id })
    focusTab(g.id, g.active)
  }
  const focusGroup = (gid: string) => { if (!narrow && gid !== layout.focused && groups.some((g) => g.id === gid)) commit({ ...layout, focused: gid }) }

  /** Drop a dragged tab: on a strip (at a place) or the middle of a split moves it there; on an edge, into a new split there. */
  const dropTab = (to: string, zone: 'strip' | 'center' | WorkspaceSplitSide, index?: number) => {
    const d = drag
    setDrag(null)
    setDropOn(null)
    if (!d) return
    const next = zone === 'strip' || zone === 'center' ? moveWorkspaceTab(layout, d.gid, d.fid, to, index) : splitWorkspaceGroup(layout, to, zone, d.fid, { from: d.gid })
    if (!next) return
    commit(next)
    setAnnounce(`Moved ${nameOf(d.fid)} to ${place(next, next.focused)}`)
  }

  const focusNext = useRef<string | null>(null)
  useEffect(() => {
    if (!focusNext.current) return
    const el = tabRefs.current.get(focusNext.current)
    if (el) { focusNext.current = null; el.focus() }
  })

  // Keep the tree's selection on the document shown.
  useEffect(() => {
    if (current) setSelected((s) => (s.has(current) && s.size === 1 ? s : new Set([current])))
  }, [current])

  /** Keys anywhere in the workspace: switch, close and reopen documents; split, move, focus and close splits. */
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const only = (alt: boolean, ctrl: boolean, shift: boolean) => e.altKey === alt && e.ctrlKey === ctrl && e.shiftKey === shift && !e.metaKey
    if (e.ctrlKey && e.shiftKey && !e.altKey && (e.code === 'BracketRight' || e.code === 'BracketLeft')) {
      e.preventDefault()
      step(e.code === 'BracketRight' ? 1 : -1)
    } else if (only(true, false, false) && e.code === 'KeyW' && current) {
      e.preventDefault()
      closeCurrent()
    } else if (only(true, false, true) && e.code === 'KeyT') {
      e.preventDefault()
      reopen()
    } else if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'Backslash' || e.code === 'IntlBackslash') && current && canSplit) {
      e.preventDefault()
      splitView(layout.focused, current, e.shiftKey ? 'down' : 'right')
    } else if (only(true, true, false) && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && current && !narrow) {
      e.preventDefault()
      moveBy(layout.focused, current, e.key === 'ArrowRight' ? 1 : -1)
    } else if (e.key === 'F6' && !e.altKey && !e.ctrlKey && !e.metaKey && split) {
      e.preventDefault()
      focusSplit(e.shiftKey ? -1 : 1)
    } else if (only(true, false, true) && e.code === 'KeyW' && split) {
      e.preventDefault()
      closeSplit(layout.focused)
    }
  }

  /** Keys on a tab strip (WAI-ARIA tabs, automatic activation), Delete to close, Shift+F10 or the menu key for its menu. */
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, gid: string, list: string[], fid: string) => {
    const at = list.indexOf(fid)
    const to = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : null
    if (to !== null && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      activate(gid, list[(to + list.length) % list.length], true)
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      close(fid, gid === NARROW ? null : gid)
    } else if ((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') {
      e.preventDefault()
      const r = e.currentTarget.getBoundingClientRect()
      setTabMenu({ gid, fid, at: { x: r.left + 8, y: r.bottom } })
    }
  }

  /* -- File actions -- */

  const attempt = async (what: () => unknown, ok?: string) => {
    setBusy(true)
    try {
      await what()
      if (ok) setAnnounce(ok)
      return true
    } catch (e) {
      toast({ title: 'That didn’t work', description: messageOf(e), intent: 'danger' })
      return false
    } finally {
      setBusy(false)
    }
  }

  const startCreate = (kind: 'notebook' | 'folder') => setCreate({ kind, parentId: targetFolder, name: kind === 'notebook' ? 'Untitled.ipynb' : 'New folder', tried: false })
  const createName = create ? (create.kind === 'notebook' && !/\.ipynb$/i.test(create.name.trim()) ? `${create.name.trim()}.ipynb` : create.name.trim()) : ''
  const createProblem = create ? workspaceNameProblem(files, createName, create.parentId) : null
  const submitCreate = async () => {
    if (!create || !onCreate) return
    if (createProblem) { setCreate({ ...create, tried: true }); return }
    const c = create
    let made: string | undefined
    const ok = await attempt(async () => { made = (await onCreate(c.kind, createName, c.parentId)) || undefined }, `Created ${createName}`)
    if (!ok) return
    setCreate(null)
    if (c.parentId) setExpanded((s) => new Set(s).add(c.parentId!))
    const fresh = made as string | undefined
    if (fresh && c.kind === 'notebook') commit(addWorkspaceTab(layout, layout.focused, fresh))
  }

  const submitUpload = async () => {
    if (!upload || !onUpload) return
    const chosen = upload.files.map((f) => f.file).filter((f): f is File => f instanceof File)
    if (!chosen.length) return
    const u = upload
    if (await attempt(() => onUpload(chosen, u.parentId), `Uploaded ${chosen.length} ${chosen.length === 1 ? 'file' : 'files'} to ${folderName(u.parentId)}`)) setUpload(null)
  }

  const save = async (f: WorkspaceFile) => {
    if (!onDownload) return
    try {
      const contents = await onDownload(f)
      const res = await download.save(f.name, contents, f.type ?? 'application/octet-stream')
      if (res.error) toast({ title: `${f.name} wasn’t downloaded`, description: res.error, intent: 'danger' })
    } catch (e) {
      toast({ title: `${f.name} wasn’t downloaded`, description: messageOf(e), intent: 'danger' })
    }
  }

  const doDelete = async (fid: string) => {
    const f = byId.get(fid)
    if (!f || !onDelete) return
    const removed = workspaceDescendants(files, fid)
    const ids = removed.map((x) => x.id)
    const ok = await attempt(() => onDelete(ids))
    setConfirmDelete(null)
    if (!ok) return
    let next = layout
    for (const x of ids) for (const g of workspaceGroups(next)) if (g.tabs.includes(x)) next = removeWorkspaceTab(next, g.id, x)
    if (next !== layout) commit(next)
    setSelected(new Set())
    toast({
      title: `Deleted ${f.name}`,
      description: removed.length > 1 ? `And the ${removed.length - 1} ${removed.length === 2 ? 'item' : 'items'} in it.` : undefined,
      action: onRestore ? { label: 'Undo', onClick: () => { void attempt(() => onRestore(removed), `Restored ${f.name}`) } } : undefined,
    })
  }

  /* -- Tree -- */

  const q = filter.trim().toLowerCase()
  const { nodes, matchCount, shownExpanded } = useMemo(() => {
    const kids = new Map<string | null, WorkspaceFile[]>()
    for (const f of files) kids.set(f.parentId, [...(kids.get(f.parentId) ?? []), f])
    let count = 0
    const openFolders = new Set<string>()
    const build = (pid: string | null): TreeNode<WorkspaceFile>[] =>
      (kids.get(pid) ?? []).slice().sort(sortFiles).flatMap((f) => {
        const children = f.kind === 'folder' ? build(f.id) : undefined
        const hit = !q || f.name.toLowerCase().includes(q)
        if (q && hit) count++
        if (q && !hit && !(children && children.length)) return []
        if (q && children?.length) openFolders.add(f.id)
        const k = kernelOf.get(f.id)
        const meta = [
          dirtySet.has(f.id) && tabs.includes(f.id) ? 'Unsaved' : null,
          k ? 'Kernel' : null,
          f.kind === 'file' && f.size !== undefined ? formatBytes(f.size) : null,
        ].filter(Boolean).join(' · ')
        return [{ id: f.id, label: f.name, icon: ICON[f.kind], openIcon: f.kind === 'folder' ? FolderOpen : undefined, children, meta: meta || undefined, data: f }]
      })
    const nodes = build(null)
    return { nodes, matchCount: count, shownExpanded: q ? openFolders : expanded }
  }, [files, q, kernelOf, dirtySet, tabs, expanded])

  const folderAt = (e: DragEvent): string | null => {
    const row = (e.target as HTMLElement).closest?.('[data-node-id]')
    const f = row ? byId.get(row.getAttribute('data-node-id')!) : undefined
    return f ? (f.kind === 'folder' ? f.id : f.parentId) : null
  }
  const hasFiles = (e: DragEvent) => !!onUpload && dragHasFiles(e)

  /* -- Render -- */

  const banner = highestMarking(...compartments.map((c) => c.marking))
  const s = STATE[state]
  const left = idleStopAt !== undefined && state === 'running' ? minutesLeft(idleStopAt, Date.now()) : null
  const soon = left !== null && left <= 5
  const busyKernels = kernels.filter((k) => k.state === 'busy').length
  const unsaved = tabs.filter((x) => dirtySet.has(x)).length
  const closeTarget = confirmClose ? byId.get(confirmClose.fid) : undefined
  const deleteTarget = confirmDelete ? byId.get(confirmDelete) : undefined
  const deleteCount = deleteTarget ? workspaceDescendants(files, deleteTarget.id).length - 1 : 0
  const deleteUnsaved = deleteTarget ? workspaceDescendants(files, deleteTarget.id).filter((x) => dirtySet.has(x.id) && tabs.includes(x.id)) : []

  const filesPanel = (
    <div className="flex h-full min-h-0 flex-col">
      <div role="toolbar" aria-label="Files" className="flex h-bar shrink-0 items-center gap-0.5 border-b border-line px-1.5">
        {onCreate && <IconButton size="sm" icon={FilePlus2} label="New notebook" onClick={() => startCreate('notebook')} />}
        {onCreate && <IconButton size="sm" icon={FolderPlus} label="New folder" onClick={() => startCreate('folder')} />}
        {onUpload && <IconButton size="sm" icon={Upload} label="Upload files" onClick={() => setUpload({ parentId: targetFolder, files: [] })} />}
        <span className="flex-1" />
        <Menu align="end" trigger={<IconButton size="sm" icon={Ellipsis} label={selectedFile ? `Actions for ${selectedFile.name}` : 'File actions'} disabled={!selectedFile} />}>
          {selectedFile && selectedFile.kind !== 'folder' && <MenuItem icon={FileIcon} onClick={() => openFile(selectedFile)}>Open</MenuItem>}
          {selectedFile && selectedFile.kind !== 'folder' && !narrow && (
            <MenuItem icon={Columns2} disabled={!canSplit && groups.findIndex((g) => g.id === layout.focused) === groups.length - 1} onClick={() => openToSide(selectedFile)}>Open to the side</MenuItem>
          )}
          {selectedFile && canDownload && selectedFile.kind !== 'folder' && <MenuItem icon={Download} onClick={() => void save(selectedFile)}>Download</MenuItem>}
          {selectedFile && onRename && <MenuItem icon={Pencil} shortcut="F2" disabled={selectedFile.locked} onClick={() => requestAnimationFrame(() => tree.current?.rename(selectedFile.id))}>Rename</MenuItem>}
          {selectedFile && onDelete && (
            <>
              <MenuSeparator />
              <MenuItem icon={Trash2} intent="danger" disabled={selectedFile.locked} onClick={() => setConfirmDelete(selectedFile.id)}>Delete…</MenuItem>
            </>
          )}
        </Menu>
      </div>
      <div className="shrink-0 border-b border-line p-1.5">
        <TextInput
          type="search"
          size="sm"
          aria-label="Filter files"
          placeholder="Filter files"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape' && filter) { e.preventDefault(); setFilter('') } }}
        />
        {q && <p role="status" className="mt-1 text-2xs text-fg-muted" data-numeric>{matchCount === 0 ? 'No files match.' : `${matchCount} ${matchCount === 1 ? 'match' : 'matches'}`}</p>}
      </div>
      <div
        className={clsx('relative min-h-0 flex-1 overflow-hidden', dropAt === null && 'bg-surface-hover')}
        onDragOver={(e) => {
          if (!hasFiles(e)) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
          const at = folderAt(e)
          if (at !== dropAt) setDropAt(at)
        }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropAt(undefined) }}
        onDrop={(e) => {
          if (!hasFiles(e)) return
          e.preventDefault()
          const at = folderAt(e)
          setDropAt(undefined)
          const dropped = Array.from(e.dataTransfer.files)
          if (dropped.length && onUpload) void attempt(() => onUpload(dropped, at), `Uploaded ${dropped.length} ${dropped.length === 1 ? 'file' : 'files'} to ${folderName(at)}`)
        }}
      >
        <Tree<WorkspaceFile>
          handle={tree}
          label={`Files in ${name}`}
          nodes={nodes}
          expanded={shownExpanded}
          onExpandedChange={(next) => { if (!q) setExpanded(next) }}
          selected={selected}
          onSelectedChange={(next) => {
            setSelected(next)
            const f = byId.get([...next][0] ?? '')
            if (f && f.kind !== 'folder') openFile(f)
          }}
          onActivate={(n) => { if (n.data) openFile(n.data) }}
          onRename={onRename ? (n, v) => {
            const problem = workspaceNameProblem(files, v, n.data?.parentId ?? null, n.id)
            if (problem) { toast({ title: `Couldn’t rename ${n.label}`, description: problem, intent: 'danger' }); return Promise.reject(new Error(problem)) }
            return Promise.resolve(onRename(n.id, v.trim())).catch((e: unknown) => { toast({ title: `Couldn’t rename ${n.label}`, description: messageOf(e), intent: 'danger' }); throw e })
          } : undefined}
          canRename={(n) => !n.data?.locked}
          onMove={onMove ? (nid, pid) => Promise.resolve(onMove(nid, pid)).catch((e: unknown) => { toast({ title: 'Couldn’t move it', description: messageOf(e), intent: 'danger' }); throw e }) : undefined}
          canMove={(nid, pid) => !byId.get(nid)?.locked && (pid === null || (byId.get(pid)?.kind === 'folder' && !byId.get(pid)?.locked)) && !workspaceNameProblem(files, byId.get(nid)?.name ?? '', pid, nid)}
          empty={
            <NonIdealState
              icon={Folder}
              title={q ? 'No files match' : 'No files yet'}
              description={q ? 'Try another name.' : onUpload ? 'Make a notebook, or drop files here to upload them.' : 'Make a notebook to start.'}
            />
          }
          className={clsx('h-full p-1', dropAt && '[&_[data-node-id]]:transition-none')}
        />
        {dropAt !== undefined && (
          <p aria-hidden className="pointer-events-none absolute inset-x-1 bottom-1 rounded-sm border border-primary bg-surface-1 px-2 py-1 text-2xs text-fg shadow-elevation-1">
            Drop to upload to {folderName(dropAt)}
          </p>
        )}
      </div>
    </div>
  )

  const kernelsPanel = (
    <div className="h-full min-h-0 overflow-auto p-1.5">
      {kernels.length === 0 ? (
        <p className="p-2 text-2xs text-fg-muted">No kernels running. Run a notebook to start one.</p>
      ) : (
        <ul aria-label="Running kernels" className="flex flex-col">
          {kernels.map((k) => {
            const f = byId.get(k.fileId)
            const fname = f?.name ?? 'A closed notebook'
            return (
              <li key={k.id} className="flex min-h-row flex-wrap items-center gap-x-2 gap-y-1 border-b border-line py-1 last:border-b-0">
                <Truncated><button type="button" disabled={!f} onClick={() => f && openFile(f)} className="min-w-0 flex-1 truncate rounded-sm text-left text-xs text-fg hover:underline focus-visible:outline-2 focus-visible:outline-focus disabled:no-underline">
                  {fname}
                </button></Truncated>
                <KernelStatus state={k.state} name={k.name} />
                <span className="flex items-center">
                  {onRestartKernel && <IconButton size="sm" icon={RotateCcw} label={`Restart the kernel of ${fname}`} onClick={() => onRestartKernel(k)} />}
                  {onShutdownKernel && <IconButton size="sm" icon={Power} label={`Shut down the kernel of ${fname}`} onClick={() => setConfirmShutdown(k)} />}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )

  const sidebar = (
    <Tabs
      value={side}
      onValueChange={setSide}
      className="h-full bg-surface-1"
      tabs={fileTree ? [
        { value: 'files', label: 'Files' },
        { value: 'kernels', label: 'Kernels', count: kernels.length },
        ...panels.map((p) => ({ value: `panel:${p.id}`, label: p.label, icon: p.icon, count: p.count })),
      ] : [
        ...panels.map((p) => ({ value: `panel:${p.id}`, label: p.label, icon: p.icon, count: p.count })),
        { value: 'kernels', label: 'Kernels', count: kernels.length },
      ]}
    >
      {fileTree && <TabPanel value="files" className="min-h-0">{filesPanel}</TabPanel>}
      <TabPanel value="kernels" className="min-h-0">{kernelsPanel}</TabPanel>
      {panels.map((p) => <TabPanel key={p.id} value={`panel:${p.id}`} className="min-h-0 overflow-auto">{p.content}</TabPanel>)}
    </Tabs>
  )

  /** Where on a split a dragged tab would land: an edge (a new split there) or the middle (this split). */
  const zoneAt = (e: DragEvent<HTMLElement>, gid: string): 'center' | WorkspaceSplitSide => {
    const r = e.currentTarget.getBoundingClientRect()
    if (!r.width || !r.height || !drag) return 'center'
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
    const [d, side] = ([[x, 'left'], [1 - x, 'right'], [y, 'up'], [1 - y, 'down']] as const).reduce((a, b) => (b[0] < a[0] ? b : a))
    if (d > 0.25) return 'center'
    const from = groups.find((g) => g.id === drag.gid)
    const leaves = from?.tabs.length === 1
    if (leaves && drag.gid === gid) return 'center'
    return groups.length - (leaves ? 1 : 0) < WORKSPACE_MAX_SPLITS ? side : 'center'
  }

  const renderGroup = (g: WorkspaceGroup): ReactNode => {
    const gid = g.id
    const isNarrow = gid === NARROW
    const n = groups.findIndex((x) => x.id === gid)
    const label = split ? `Open documents, split ${n + 1} of ${groups.length}` : 'Open documents'
    const shown = g.active && g.tabs.includes(g.active) ? g.active : g.tabs[0] ?? null
    const closeIn = isNarrow ? null : gid
    const drop = dropOn?.gid === gid ? dropOn : null
    const dropping = !!drag && !isNarrow
    return (
      <div
        data-split={isNarrow ? undefined : gid}
        data-focused={split && gid === layout.focused ? '' : undefined}
        onFocus={() => focusGroup(gid)}
        onMouseDown={() => focusGroup(gid)}
        className="relative flex h-full min-h-0 flex-col bg-surface-0"
      >
        {g.tabs.length > 0 && (
          <div className="flex h-header shrink-0 items-stretch border-b border-line bg-surface-1">
            <div
              role="tablist"
              aria-label={label}
              onDragOver={(e) => {
                if (!dropping) return
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
                const over = (e.target as HTMLElement).closest?.<HTMLElement>('[data-tab]')
                const others = g.tabs.filter((t) => t !== drag.fid)
                let index = others.length
                if (over) {
                  const r = over.getBoundingClientRect()
                  const at = others.indexOf(over.dataset.tab!)
                  index = at < 0 ? g.tabs.indexOf(drag.fid) : at + (r.width && e.clientX > r.left + r.width / 2 ? 1 : 0)
                }
                if (drop?.zone !== 'strip' || drop.index !== index) setDropOn({ gid, zone: 'strip', index })
              }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropOn(null) }}
              onDrop={(e) => { if (!dropping) return; e.preventDefault(); dropTab(gid, 'strip', drop?.zone === 'strip' ? drop.index : undefined) }}
              className={clsx('flex min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', drop?.zone === 'strip' && 'bg-surface-hover')}
            >
              {g.tabs.map((fid) => {
                const f = byId.get(fid)!
                const on = fid === shown
                const isDirty = dirtySet.has(fid)
                const Icon = ICON[f.kind]
                return (
                  <button
                    key={fid}
                    ref={(el) => { const k = `${gid}\u0000${fid}`; if (el) tabRefs.current.set(k, el); else tabRefs.current.delete(k) }}
                    type="button"
                    role="tab"
                    id={`${id}-tab-${gid}-${fid}`}
                    aria-selected={on}
                    aria-controls={`${id}-doc-${gid}-${fid}`}
                    aria-keyshortcuts="Delete Shift+F10"
                    title={pathOf(f)}
                    tabIndex={on ? 0 : -1}
                    data-tab={fid}
                    draggable={!isNarrow}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(TAB_DRAG, fid)
                      e.dataTransfer.effectAllowed = 'move'
                      setDrag({ gid, fid })
                    }}
                    onDragEnd={() => { setDrag(null); setDropOn(null) }}
                    onClick={() => activate(gid, fid)}
                    onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); close(fid, closeIn) } }}
                    onContextMenu={(e) => { e.preventDefault(); setTabMenu({ gid, fid, at: { x: e.clientX, y: e.clientY } }) }}
                    onKeyDown={(e) => onTabKey(e, gid, g.tabs, fid)}
                    className={clsx(
                      'group relative flex max-w-56 shrink-0 items-center gap-1.5 border-r border-line pr-1 pl-2.5 text-xs whitespace-nowrap select-none',
                      'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
                      on ? 'bg-surface-0 text-fg after:absolute after:inset-x-0 after:bottom-[-1px] after:h-0.5 after:bg-primary' : 'text-fg-muted hover:bg-surface-hover hover:text-fg',
                      drag?.gid === gid && drag.fid === fid && 'opacity-60',
                    )}
                  >
                    <Icon size={13} aria-hidden className="shrink-0" />
                    <Truncated><span className="min-w-0 truncate">{f.name}</span></Truncated>
                    {isDirty && <span className="sr-only">, unsaved changes</span>}
                    {/* Not a second control inside the tab: Delete, Alt+W and the menu close it from the keyboard. */}
                    <span
                      aria-hidden
                      onClick={(e) => { e.stopPropagation(); close(fid, closeIn) }}
                      className="flex size-5 shrink-0 items-center justify-center rounded-sm text-fg-subtle hover:bg-surface-active hover:text-fg"
                    >
                      {isDirty ? <span className="size-2 rounded-full bg-fg-muted group-hover:hidden" /> : null}
                      <X size={12} className={clsx(isDirty && 'hidden group-hover:block', !on && !isDirty && 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')} />
                    </span>
                  </button>
                )
              })}
            </div>
            <div className="flex shrink-0 items-center border-l border-line px-1">
              <Menu align="end" trigger={<IconButton size="sm" icon={Ellipsis} label={split ? `Documents in split ${n + 1}` : 'Documents'} />}>
                <MenuItem icon={X} shortcut="Alt+W" disabled={!shown} onClick={() => shown && close(shown, closeIn)}>Close {shown ? nameOf(shown) : 'document'}</MenuItem>
                <MenuItem icon={RotateCcw} shortcut="Alt+Shift+T" disabled={!lastClosed} onClick={reopen}>{lastClosed ? `Reopen ${byId.get(lastClosed)?.name}` : 'Reopen closed document'}</MenuItem>
                <MenuSeparator />
                <MenuItem shortcut="Ctrl+Shift+]" disabled={g.tabs.length < 2} onClick={() => { focusGroup(gid); step(1) }}>Next document</MenuItem>
                <MenuItem shortcut="Ctrl+Shift+[" disabled={g.tabs.length < 2} onClick={() => { focusGroup(gid); step(-1) }}>Previous document</MenuItem>
                {!isNarrow && (
                  <>
                    <MenuSeparator />
                    {splitItems(gid, shown)}
                  </>
                )}
              </Menu>
            </div>
          </div>
        )}
        <div
          className="relative min-h-0 flex-1"
          onDragOver={(e) => {
            if (!dropping) return
            e.preventDefault()
            e.dataTransfer.dropEffect = 'move'
            const zone = zoneAt(e, gid)
            if (drop?.zone !== zone) setDropOn({ gid, zone })
          }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropOn(null) }}
          onDrop={(e) => { if (!dropping) return; e.preventDefault(); dropTab(gid, zoneAt(e, gid)) }}
        >
          {g.tabs.length === 0 && (
            <NonIdealState
              icon={NotebookPen}
              title="No document open"
              description={lastClosed ? `Open a file from the side bar, or reopen ${byId.get(lastClosed)?.name}.` : 'Open a file from the side bar.'}
              action={
                <div className="flex gap-2">
                  {lastClosed && <Button size="sm" variant="secondary" icon={RotateCcw} onClick={reopen}>Reopen</Button>}
                  {onCreate && <Button size="sm" variant="secondary" icon={FilePlus2} onClick={() => startCreate('notebook')}>New notebook</Button>}
                </div>
              }
            />
          )}
          {g.tabs.map((fid) => {
            const f = byId.get(fid)!
            const home = isNarrow ? groupOf(fid)?.id ?? layout.focused : gid
            const views = isNarrow ? 1 : groups.filter((x) => x.tabs.includes(fid)).length
            const view = keepMounted
              ? (isNarrow || liveGroupOf(fid) === home
                  ? <Adopt el={hostOf(fid)} />
                  : <div className="p-4"><Callout intent="none" title={`${f.name} is showing in another split`}>Edit it there, or click into this split to bring it here.</Callout></div>)
              : renderDocument(f, { group: home, views }) ?? <DefaultView file={f} url={fileUrl?.(f)} onDownload={canDownload ? () => void save(f) : undefined} />
            return (
              <div
                key={fid}
                id={`${id}-doc-${gid}-${fid}`}
                role="tabpanel"
                aria-labelledby={`${id}-tab-${gid}-${fid}`}
                hidden={fid !== shown}
                className="absolute inset-0 overflow-auto"
              >
                {view}
              </div>
            )
          })}
          {drop && drop.zone !== 'strip' && (
            <div aria-hidden className={clsx('pointer-events-none absolute rounded-sm border-2 border-primary bg-primary-soft opacity-80', DROP_ZONE[drop.zone])} />
          )}
        </div>
        {/* The focused split, when there is more than one: a ring around it. */}
        {split && gid === layout.focused && <div aria-hidden data-split-ring className="pointer-events-none absolute inset-0 border-2 border-focus" />}
      </div>
    )
  }

  /** Split, move and close-split items, for the Documents menu and a tab's own menu. */
  const splitItems = (gid: string, fid: string | null) => (
    <>
      <MenuItem icon={Columns2} shortcut="Alt+\" disabled={!canSplit || !fid} onClick={() => splitView(gid, fid, 'right')}>Split right</MenuItem>
      <MenuItem icon={Rows2} shortcut="Alt+Shift+\" disabled={!canSplit || !fid} onClick={() => splitView(gid, fid, 'down')}>Split down</MenuItem>
      <MenuItem icon={ArrowRight} shortcut="Ctrl+Alt+→" disabled={!fid || !canMove(gid, 1)} onClick={() => moveBy(gid, fid, 1)}>Move to the next split</MenuItem>
      <MenuItem icon={ArrowLeft} shortcut="Ctrl+Alt+←" disabled={!fid || !canMove(gid, -1)} onClick={() => moveBy(gid, fid, -1)}>Move to the previous split</MenuItem>
      <MenuItem icon={SquareX} shortcut="Alt+Shift+W" disabled={!split} onClick={() => closeSplit(gid)}>Close split</MenuItem>
    </>
  )

  /** A split's sizes: a PanelGroup per split, remade when its children change; resizing writes the sizes back. */
  const renderNode = (node: WorkspaceLayoutNode): ReactNode => {
    if (node.kind === 'group') return renderGroup(node)
    const dir = node.direction === 'row' ? 'horizontal' : 'vertical'
    const ids = node.children.map(workspaceNodeId)
    const sizes = node.sizes ?? ids.map(() => 100 / ids.length)
    const sid = workspaceNodeId(node)
    return (
      <PanelGroup
        key={ids.join('|')}
        orientation={dir}
        className="h-full w-full"
        defaultLayout={Object.fromEntries(ids.map((x, i) => [`${id}-${x}`, sizes[i]]))}
        onLayoutChanged={(l) => {
          const next = ids.map((x) => l[`${id}-${x}`])
          if (next.every((v) => typeof v === 'number') && next.some((v, i) => Math.abs(v - sizes[i]) > 0.5)) commit(resizeWorkspaceSplit(layout, sid, next))
        }}
      >
        {node.children.map((c, i) => (
          <Fragment key={ids[i]}>
            {i > 0 && <PanelResizeHandle direction={dir} label={dir === 'horizontal' ? 'Resize splits side by side' : 'Resize stacked splits'} />}
            <ResizablePanel id={`${id}-${ids[i]}`} minSize="6rem">{renderNode(c)}</ResizablePanel>
          </Fragment>
        ))}
      </PanelGroup>
    )
  }

  const documents = narrow
    ? renderGroup({ kind: 'group', id: NARROW, tabs, active: current })
    : renderNode(layout.root)

  return (
    <div role="region" aria-label={`Workspace: ${name}`} onKeyDown={onKey} className={clsx('flex h-full min-h-0 flex-col bg-surface-0', className)}>
      {banner && <MarkingBanner marking={banner} sticky={false} />}
      <div data-workspace-header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line bg-surface-1 px-3 py-2">
        <Truncated><h1 className="min-w-0 truncate text-sm font-semibold text-fg">{name}</h1></Truncated>
        <Tag intent={s.intent} icon={s.icon} className={clsx(s.busy && '[&>svg:first-child]:animate-spin motion-reduce:[&>svg:first-child]:animate-none')}>
          <span className="sr-only">Workspace </span>{s.label}
        </Tag>
        {compartments.length > 0 && (
          <ul aria-label="Compartments this workspace can read" className="flex flex-wrap items-center gap-1">
            {compartments.map((c) => (
              <li key={c.id} className="flex items-center gap-1 text-2xs text-fg-muted">
                <span className="text-fg">{c.label}</span>
                <MarkingTag marking={c.marking} caveats={c.caveats} />
              </li>
            ))}
          </ul>
        )}
        {left !== null && (
          <span className={clsx('flex items-center gap-1.5 text-2xs', soon ? 'text-warning-text' : 'text-fg-muted')} data-numeric>
            {left === 0 ? 'Stopping when idle now' : `Stops when idle in ${left} min`}
            {soon && onKeepRunning && <Button size="sm" variant="secondary" onClick={onKeepRunning}>Keep running</Button>}
          </span>
        )}
        <span className="flex-1" />
        {actions}
        {state === 'stopped' && onStart && <Button size="sm" variant="secondary" icon={Play} onClick={onStart}>Start</Button>}
        {state === 'running' && onStop && <Button size="sm" variant="secondary" icon={CircleStop} onClick={() => setConfirmStop(true)}>Stop</Button>}
      </div>
      {soon && <IdleWarning minutes={left!} />}

      <PanelGroup orientation={narrow ? 'vertical' : 'horizontal'} autoSaveId={autoSaveId ? `${autoSaveId}${narrow ? ':narrow' : ''}` : undefined} className="min-h-0 flex-1">
        <ResizablePanel id="workspace-side" defaultSize={narrow ? '40%' : '24%'} minSize={narrow ? '20%' : '12rem'} maxSize="60%" collapsible collapsedSize={0}>
          {sidebar}
        </ResizablePanel>
        <PanelResizeHandle direction={narrow ? 'vertical' : 'horizontal'} label="Resize side bar" />
        <ResizablePanel id="workspace-main" minSize="20%">
          {documents}
        </ResizablePanel>
      </PanelGroup>

      <div data-workspace-status className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-surface-1 px-3 py-1 text-2xs text-fg-muted">
        <span>Workspace: <span className="text-fg">{s.label}</span></span>
        <span data-numeric>{kernels.length} {kernels.length === 1 ? 'kernel' : 'kernels'}{busyKernels ? `, ${busyKernels} busy` : ''}</span>
        {unsaved > 0 && <span data-numeric>{unsaved} unsaved</span>}
        {status}
        <span className="flex-1" />
        {busy && <span>Working…</span>}
      </div>
      <div role="status" aria-live="polite" className="sr-only">{announce}</div>

      <ContextMenu
        open={!!tabMenu}
        onOpenChange={(o) => { if (!o) setTabMenu(null) }}
        at={tabMenu?.at ?? null}
        label={`Actions for ${nameOf(tabMenu?.fid)}`}
      >
        {tabMenu && (
          <>
            <MenuItem icon={X} shortcut="Delete" onClick={() => close(tabMenu.fid, tabMenu.gid === NARROW ? null : tabMenu.gid)}>Close</MenuItem>
            {tabMenu.gid !== NARROW && (
              <>
                <MenuSeparator />
                {splitItems(tabMenu.gid, tabMenu.fid)}
              </>
            )}
          </>
        )}
      </ContextMenu>

      {/* Dialogs */}
      <ConfirmDialog
        open={!!closeTarget}
        onOpenChange={(o) => { if (!o) setConfirmClose(null) }}
        title={`Close ${closeTarget?.name ?? ''} without saving?`}
        description="It has unsaved changes. If you close it now, they will be lost."
        confirmLabel="Close without saving"
        intent="danger"
        onConfirm={() => { const c = confirmClose; setConfirmClose(null); if (c) closeNow(c.fid, c.gid) }}
      >
        {onSave && closeTarget && (
          <Button size="sm" variant="secondary" onClick={async () => {
            const f = closeTarget
            const gid = confirmClose?.gid ?? null
            setConfirmClose(null)
            if (await attempt(() => onSave(f), `Saved ${f.name}`)) closeNow(f.id, gid)
          }}>Save and close</Button>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => { if (!o) setConfirmDelete(null) }}
        title={`Delete ${deleteTarget?.name ?? ''}?`}
        description={`${deleteTarget?.kind === 'folder' && deleteCount ? `The folder and the ${deleteCount} ${deleteCount === 1 ? 'item' : 'items'} in it will be deleted.` : 'It will be deleted from the workspace.'}${onRestore ? ' You can undo this straight after.' : ''}`}
        confirmLabel={`Delete ${deleteTarget?.name ?? ''}`}
        intent="danger"
        loading={busy}
        onConfirm={() => { if (confirmDelete) void doDelete(confirmDelete) }}
      >
        {deleteUnsaved.length > 0 && <Callout intent="warning">Unsaved changes in {deleteUnsaved.map((x) => x.name).join(', ')} will be lost.</Callout>}
      </ConfirmDialog>
      <ConfirmDialog
        open={confirmStop}
        onOpenChange={setConfirmStop}
        title={`Stop ${name}?`}
        description={`${kernels.length ? `Its ${kernels.length} running ${kernels.length === 1 ? 'kernel shuts' : 'kernels shut'} down and their variables are lost. ` : ''}Files stay. You can start it again.`}
        confirmLabel="Stop the workspace"
        intent="warning"
        onConfirm={() => { setConfirmStop(false); onStop?.() }}
      >
        {unsaved > 0 && <Callout intent="warning">{unsaved} open {unsaved === 1 ? 'document has' : 'documents have'} unsaved changes. Save first to keep them.</Callout>}
      </ConfirmDialog>
      <ConfirmDialog
        open={!!confirmShutdown}
        onOpenChange={(o) => { if (!o) setConfirmShutdown(null) }}
        title="Shut down this kernel?"
        description={`The kernel of ${confirmShutdown ? byId.get(confirmShutdown.fileId)?.name ?? 'the notebook' : ''} stops and its variables are lost. The notebook and its outputs stay.`}
        confirmLabel="Shut down"
        intent="warning"
        onConfirm={() => { const k = confirmShutdown; setConfirmShutdown(null); if (k) onShutdownKernel?.(k) }}
      />
      <Dialog
        open={!!create}
        onOpenChange={(o) => { if (!o) setCreate(null) }}
        title={create?.kind === 'folder' ? 'New folder' : 'New notebook'}
        icon={create?.kind === 'folder' ? FolderPlus : FilePlus2}
        width={420}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreate(null)}>Cancel</Button>
            <Button intent="primary" loading={busy} onClick={() => void submitCreate()}>{create?.kind === 'folder' ? 'Create folder' : 'Create notebook'}</Button>
          </>
        }
      >
        {create && (
          <form onSubmit={(e) => { e.preventDefault(); void submitCreate() }} className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-create`} className="text-xs font-medium text-fg">Name</label>
            <TextInput
              id={`${id}-create`}
              autoFocus
              value={create.name}
              onChange={(e) => setCreate({ ...create, name: e.target.value })}
              aria-invalid={create.tried && !!createProblem}
              aria-describedby={`${id}-create-help`}
            />
            <p id={`${id}-create-help`} className={clsx('text-2xs', create.tried && createProblem ? 'text-danger-text' : 'text-fg-muted')}>
              {create.tried && createProblem ? createProblem : `In ${folderName(create.parentId)}.${create.kind === 'notebook' ? ' .ipynb is added if you leave it off.' : ''}`}
            </p>
          </form>
        )}
      </Dialog>
      <Dialog
        open={!!upload}
        onOpenChange={(o) => { if (!o) setUpload(null) }}
        title="Upload files"
        icon={Upload}
        width={460}
        footer={
          <>
            <Button variant="secondary" onClick={() => setUpload(null)}>Cancel</Button>
            <Button intent="primary" loading={busy} disabled={!upload?.files.length} onClick={() => void submitUpload()}>
              {upload?.files.length ? `Upload ${upload.files.length} ${upload.files.length === 1 ? 'file' : 'files'}` : 'Upload'}
            </Button>
          </>
        }
      >
        {upload && (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-fg-muted">To {folderName(upload.parentId)}. You can also drop files on a folder in the side bar.</p>
            <FileInput label="Files to upload" accept={accept} value={upload.files} onValueChange={(next) => setUpload({ ...upload, files: next })} addLabel="Choose files" />
          </div>
        )}
      </Dialog>
      {keepMounted && tabs.map((fid) => {
        const f = byId.get(fid)!
        const view = renderDocument(f, { group: liveGroupOf(fid) ?? layout.focused, views: 1 }) ?? <DefaultView file={f} url={fileUrl?.(f)} onDownload={canDownload ? () => void save(f) : undefined} />
        return <Fragment key={fid}>{createPortal(view, hostOf(fid))}</Fragment>
      })}
    </div>
  )
}

/** Puts a kept document's own element in the split showing it; it leaves again when the split lets go. */
function Adopt({ el }: { el: HTMLDivElement }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const b = box.current
    if (!b) return
    b.appendChild(el)
    return () => { if (el.parentNode === b) b.removeChild(el) }
  }, [el])
  return <div ref={box} className="h-full min-h-0" />
}

/** Under five minutes to the idle stop: said once, politely, when it gets there. */
function IdleWarning({ minutes }: { minutes: number }) {
  // Filled after mounting, so the live region exists first and the words are announced once.
  const [said, setSaid] = useState('')
  const first = useRef(minutes)
  useEffect(() => { setSaid(`The workspace stops when idle in ${first.current} ${first.current === 1 ? 'minute' : 'minutes'}.`) }, [])
  return <div role="status" className="sr-only">{said}</div>
}

/** A file with no view of the app's own: FilePreview when it can be read, else a download. */
function DefaultView({ file, url, onDownload }: { file: WorkspaceFile; url?: string; onDownload?: () => void }) {
  if (url) return <div className="p-3"><FilePreview src={url} name={file.name} type={file.type} download={false} actions={onDownload && <Button size="sm" variant="secondary" icon={Download} onClick={onDownload}>Download</Button>} /></div>
  return (
    <NonIdealState
      icon={FileText}
      title={file.name}
      description="This file has no preview here."
      action={onDownload && <Button size="sm" variant="secondary" icon={Download} onClick={onDownload}>Download</Button>}
    />
  )
}
