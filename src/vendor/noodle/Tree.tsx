import { Truncated } from './Tooltip'
import {
  useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState,
  type DragEvent, type KeyboardEvent, type MouseEvent, type ReactNode, type Ref,
} from 'react'
import { defaultRangeExtractor, useVirtualizer } from '@tanstack/react-virtual'
import { ChevronRight, RotateCw, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { Spinner } from './Spinner'
import { useSize } from './theme'

/* ---- Types --------------------------------------------------------------- */

export type TreeNode<T = unknown> = {
  /** Unique across the whole tree. */
  id: string
  /** Plain text: the accessible name, what type-ahead and rename use. */
  label: string
  icon?: LucideIcon
  /** Icon while expanded (FolderOpen beside Folder). */
  openIcon?: LucideIcon
  /** Loaded children. Leave undefined with `hasChildren` to load them on first expand. */
  children?: TreeNode<T>[]
  /** A branch whose children aren't known yet (lazy), or an empty folder. Defaults to `children !== undefined`. */
  hasChildren?: boolean
  /** Can't be selected, renamed or moved; still focusable, so it's announced. */
  disabled?: boolean
  /** Shown at the end of the row: a count, a tag. Keep it short. */
  meta?: ReactNode
  /** Your own data, handed back in callbacks. */
  data?: T
}

export type TreeSelectionMode = 'none' | 'single' | 'multiple'

/** Imperative handle, via `handle`. */
export type TreeHandle = {
  /** Move focus to a node (it must be visible: its ancestors expanded). */
  focus: (id: string) => void
  /** Forget lazily loaded children of `id` (or all) and load them again if expanded. */
  reload: (id?: string) => void
  /** Start renaming a node, as F2 does. */
  rename: (id: string) => void
}

type Row<T> =
  | { kind: 'node'; key: string; node: TreeNode<T>; level: number; posinset: number; setsize: number; parentId: string | null; branch: boolean; expanded: boolean }
  | { kind: 'loading'; key: string; level: number; parentId: string }
  | { kind: 'empty'; key: string; level: number; parentId: string }
  | { kind: 'error'; key: string; level: number; parentId: string; message: string }

/* ---- Controlled-or-not state --------------------------------------------- */

function useSetState(value: ReadonlySet<string> | undefined, initial: Iterable<string> | undefined, onChange: ((next: Set<string>) => void) | undefined) {
  const [own, setOwn] = useState<ReadonlySet<string>>(() => new Set(initial ?? []))
  const current = value ?? own
  const ref = useRef(current)
  ref.current = current
  const set = useCallback(
    (next: Set<string>) => {
      if (value === undefined) setOwn(next)
      onChange?.(next)
    },
    [value, onChange],
  )
  return [current, set, ref] as const
}

/* ---- Component ----------------------------------------------------------- */

/**
 * A hierarchy people browse and act on: a file browser, a catalogue
 * (compartment › schema › dataset). Follows the WAI-ARIA tree pattern with
 * roving focus. Rows are virtualised (only what's on screen is rendered), so
 * give it a height (`className="h-80"`) for large trees.
 *
 * Children can load lazily (`loadChildren`), expansion and selection can be
 * controlled or not, rows can be renamed in place (`onRename`) and moved by
 * drag or by cut and paste on the keyboard (`onMove`).
 */
export function Tree<T = unknown>({
  nodes, label, labelledBy,
  expanded: expandedProp, defaultExpanded, onExpandedChange,
  selectionMode = 'single', selected: selectedProp, defaultSelected, onSelectedChange,
  onActivate, loadChildren, onRename, canRename, onMove, canMove,
  empty, handle, className,
}: {
  nodes: TreeNode<T>[]
  /** Accessible name. Or `labelledBy`. */
  label?: string
  labelledBy?: string
  /** Expanded node ids (controlled). */
  expanded?: ReadonlySet<string>
  defaultExpanded?: Iterable<string>
  onExpandedChange?: (next: Set<string>) => void
  /** 'single' (default), 'multiple' (Shift/Ctrl/⌘ click, Space toggles) or 'none' (navigation only). */
  selectionMode?: TreeSelectionMode
  /** Selected node ids (controlled). */
  selected?: ReadonlySet<string>
  defaultSelected?: Iterable<string>
  onSelectedChange?: (next: Set<string>) => void
  /** Enter, or double-click when rename is off: open the node. */
  onActivate?: (node: TreeNode<T>) => void
  /** Children of a node with `hasChildren` and no `children`, fetched on first expand. */
  loadChildren?: (node: TreeNode<T>) => Promise<TreeNode<T>[]>
  /** Turns on rename in place (F2, double-click). Update your nodes; a rejected promise keeps the old name. */
  onRename?: (node: TreeNode<T>, name: string) => void | Promise<void>
  canRename?: (node: TreeNode<T>) => boolean
  /** Turns on moving: drag a row onto a branch, or ⌘/Ctrl+X then ⌘/Ctrl+V. `newParentId` null is the top level. */
  onMove?: (nodeId: string, newParentId: string | null) => void | Promise<void>
  canMove?: (nodeId: string, newParentId: string | null) => boolean
  /** Shown when there are no nodes. */
  empty?: ReactNode
  /** Imperative handle: focus, reload, rename. */
  handle?: Ref<TreeHandle>
  /** Size (a height for large trees) and layout. */
  className?: string
}) {
  const rowH = useSize('row')
  const [expanded, setExpanded, expandedRef] = useSetState(expandedProp, defaultExpanded, onExpandedChange)
  const [selected, setSelected] = useSetState(selectedProp, defaultSelected, onSelectedChange)
  const [loaded, setLoaded] = useState<ReadonlyMap<string, TreeNode<T>[]>>(new Map())
  const [loading, setLoading] = useState<ReadonlySet<string>>(new Set())
  const [errors, setErrors] = useState<ReadonlyMap<string, string>>(new Map())
  const [focusKey, setFocusKey] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [cut, setCut] = useState<string | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null | undefined>(undefined) // null = top level
  const [announce, setAnnounce] = useState('')
  const anchor = useRef<string | null>(null)
  const typeahead = useRef({ text: '', at: 0 })
  const scrollRef = useRef<HTMLDivElement>(null)
  const pending = useRef(new Set<string>())

  const childrenOf = useCallback((n: TreeNode<T>) => n.children ?? loaded.get(n.id), [loaded])
  const isBranch = (n: TreeNode<T>) => n.hasChildren ?? n.children !== undefined

  /* Lazy loading */
  const load = useCallback(
    (n: TreeNode<T>) => {
      if (!loadChildren || n.children || pending.current.has(n.id)) return
      pending.current.add(n.id)
      setLoading((s) => new Set(s).add(n.id))
      setErrors((m) => { const x = new Map(m); x.delete(n.id); return x })
      setAnnounce(`Loading ${n.label}…`)
      loadChildren(n)
        .then((kids) => {
          setLoaded((m) => new Map(m).set(n.id, kids))
          setAnnounce(`${n.label}: ${kids.length} ${kids.length === 1 ? 'item' : 'items'} loaded`)
        })
        .catch((e: unknown) => {
          setErrors((m) => new Map(m).set(n.id, e instanceof Error ? e.message : 'Couldn’t load'))
          setAnnounce(`Couldn’t load ${n.label}`)
        })
        .finally(() => {
          pending.current.delete(n.id)
          setLoading((s) => { const x = new Set(s); x.delete(n.id); return x })
        })
    },
    [loadChildren],
  )

  /* Flatten what's visible */
  const { rows, byId } = useMemo(() => {
    const rows: Row<T>[] = []
    const byId = new Map<string, { node: TreeNode<T>; parentId: string | null; index: number }>()
    const walk = (list: TreeNode<T>[], level: number, parentId: string | null) => {
      list.forEach((node, i) => {
        const branch = isBranch(node)
        const open = branch && expanded.has(node.id)
        byId.set(node.id, { node, parentId, index: rows.length })
        rows.push({ kind: 'node', key: node.id, node, level, posinset: i + 1, setsize: list.length, parentId, branch, expanded: open })
        if (!open) return
        const kids = childrenOf(node)
        if (kids) {
          if (kids.length) walk(kids, level + 1, node.id)
          else rows.push({ kind: 'empty', key: `${node.id}::empty`, level: level + 1, parentId: node.id })
        } else if (errors.has(node.id)) {
          rows.push({ kind: 'error', key: `${node.id}::error`, level: level + 1, parentId: node.id, message: errors.get(node.id)! })
        } else if (loadChildren) {
          rows.push({ kind: 'loading', key: `${node.id}::loading`, level: level + 1, parentId: node.id })
        }
      })
    }
    walk(nodes, 1, null)
    return { rows, byId }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, expanded, childrenOf, errors, loadChildren])

  // Expanded lazy branches with nothing loaded yet: load them (covers defaultExpanded and controlled expansion).
  useEffect(() => {
    rows.forEach((r) => { if (r.kind === 'loading' && !loading.has(r.parentId)) load(byId.get(r.parentId)!.node) })
  }, [rows, byId, load, loading])

  const focusable = useMemo(() => rows.map((r, i) => (r.kind === 'node' || r.kind === 'error' ? i : -1)).filter((i) => i >= 0), [rows])
  const focusIndex = useMemo(() => {
    const i = focusKey === null ? -1 : rows.findIndex((r) => r.key === focusKey)
    return i >= 0 ? i : (focusable[0] ?? -1)
  }, [rows, focusKey, focusable])

  // If the focused row disappears (its parent collapsed), focus falls back to the nearest visible ancestor.
  useEffect(() => {
    if (focusKey === null || rows.some((r) => r.key === focusKey)) return
    const parentKey = focusKey.includes('::') ? focusKey.split('::')[0] : null
    if (parentKey && byId.has(parentKey)) setFocusKey(parentKey)
  }, [rows, focusKey, byId])

  /* Virtualiser: the focused row is always rendered, so roving focus survives scrolling. */
  const focusIndexRef = useRef(focusIndex)
  focusIndexRef.current = focusIndex
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowH,
    overscan: 8,
    getItemKey: (i) => rows[i].key,
    rangeExtractor: (range) => {
      const out = defaultRangeExtractor(range)
      const f = focusIndexRef.current
      if (f >= 0 && f < range.count && !out.includes(f)) { out.push(f); out.sort((a, b) => a - b) }
      return out
    },
  })
  useLayoutEffect(() => { virtualizer.measure() }, [rowH, virtualizer])

  const rowEls = useRef(new Map<string, HTMLDivElement>())
  const wantFocus = useRef(false)
  const moveFocus = (index: number) => {
    const r = rows[index]
    if (!r) return
    wantFocus.current = true
    setFocusKey(r.key)
    virtualizer.scrollToIndex(index, { align: 'auto' })
  }
  useEffect(() => {
    if (!wantFocus.current) return
    const el = focusKey ? rowEls.current.get(focusKey) : null
    if (el) { el.focus({ preventScroll: true }); wantFocus.current = false }
  })

  /* Actions */
  const toggle = (n: TreeNode<T>, open?: boolean) => {
    const next = new Set(expandedRef.current)
    const willOpen = open ?? !next.has(n.id)
    if (willOpen) next.add(n.id)
    else next.delete(n.id)
    setExpanded(next)
    if (willOpen && !childrenOf(n)) load(n)
  }

  const nodeRows = () => rows.filter((r): r is Extract<Row<T>, { kind: 'node' }> => r.kind === 'node')
  const selectable = (n: TreeNode<T>) => !n.disabled && selectionMode !== 'none'

  const select = (n: TreeNode<T>, how: 'replace' | 'toggle' | 'range') => {
    if (!selectable(n)) return
    if (selectionMode === 'single' || how === 'replace') {
      setSelected(new Set([n.id]))
      anchor.current = n.id
      return
    }
    if (how === 'toggle') {
      const next = new Set(selected)
      if (next.has(n.id)) next.delete(n.id)
      else next.add(n.id)
      setSelected(next)
      anchor.current = n.id
      return
    }
    const list = nodeRows()
    const a = list.findIndex((r) => r.key === (anchor.current ?? n.id))
    const b = list.findIndex((r) => r.key === n.id)
    const [lo, hi] = a < 0 ? [b, b] : [Math.min(a, b), Math.max(a, b)]
    setSelected(new Set(list.slice(lo, hi + 1).filter((r) => selectable(r.node)).map((r) => r.key)))
  }

  const renamable = (n: TreeNode<T>) => !!onRename && !n.disabled && (canRename?.(n) ?? true)
  const startRename = (id: string) => {
    const e = byId.get(id)
    if (e && renamable(e.node)) { setFocusKey(id); setEditing(id) }
  }
  const commitRename = async (n: TreeNode<T>, name: string) => {
    setEditing(null)
    wantFocus.current = true
    const v = name.trim()
    if (!v || v === n.label || !onRename) return
    try {
      await onRename(n, v)
      // Lazily loaded nodes live here, not in the app's `nodes`: patch our copy.
      setLoaded((m) => {
        const x = new Map(m)
        for (const [k, list] of x) if (list.some((c) => c.id === n.id)) x.set(k, list.map((c) => (c.id === n.id ? { ...c, label: v } : c)))
        return x
      })
      setAnnounce(`Renamed to ${v}`)
    } catch {
      setAnnounce(`Couldn’t rename ${n.label}`)
    }
  }

  /** Where a drop on/paste at this node goes: a branch takes it, a leaf passes to its parent. */
  const targetFor = (id: string | null): string | null => {
    if (id === null) return null
    const e = byId.get(id)
    if (!e) return null
    return isBranch(e.node) ? id : e.parentId
  }
  const isDescendant = (id: string, of: string) => {
    for (let p = byId.get(id)?.parentId ?? null; p; p = byId.get(p)?.parentId ?? null) if (p === of) return true
    return false
  }
  const moveAllowed = (nodeId: string, parentId: string | null) =>
    !!onMove && nodeId !== parentId && !(parentId && isDescendant(parentId, nodeId)) && byId.get(nodeId)?.parentId !== parentId && (canMove?.(nodeId, parentId) ?? true)
  const doMove = async (nodeId: string, parentId: string | null) => {
    if (!moveAllowed(nodeId, parentId)) { setAnnounce('Can’t move there'); return }
    const from = byId.get(nodeId)?.parentId ?? null
    const name = byId.get(nodeId)?.node.label ?? nodeId
    try {
      await onMove!(nodeId, parentId)
      // Lazily loaded lists on either side are stale now.
      setLoaded((m) => { const x = new Map(m); if (from) x.delete(from); if (parentId) x.delete(parentId); return x })
      if (parentId) setExpanded(new Set(expandedRef.current).add(parentId))
      setAnnounce(`Moved ${name} to ${parentId ? byId.get(parentId)?.node.label : 'top level'}`)
    } catch {
      setAnnounce(`Couldn’t move ${name}`)
    }
  }

  useImperativeHandle(handle, () => ({
    focus: (id) => { const i = rows.findIndex((r) => r.key === id); if (i >= 0) moveFocus(i) },
    reload: (id) => {
      setErrors(new Map())
      setLoaded((m) => { if (!id) return new Map(); const x = new Map(m); x.delete(id); return x })
    },
    rename: startRename,
  }))

  /* Keyboard */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (editing || focusIndex < 0) return
    const row = rows[focusIndex]
    const pos = focusable.indexOf(focusIndex)
    const mod = e.metaKey || e.ctrlKey
    const multi = selectionMode === 'multiple'
    const step = (to: number) => {
      const idx = focusable[Math.max(0, Math.min(focusable.length - 1, to))]
      moveFocus(idx)
      if (e.shiftKey && multi && rows[idx].kind === 'node') select((rows[idx] as Extract<Row<T>, { kind: 'node' }>).node, 'range')
    }
    let handled = true
    switch (e.key) {
      case 'ArrowDown': step(pos + 1); break
      case 'ArrowUp': step(pos - 1); break
      case 'Home': step(0); break
      case 'End': step(focusable.length - 1); break
      case 'ArrowRight':
        if (row.kind === 'node' && row.branch) {
          if (!row.expanded) toggle(row.node, true)
          else if (rows[focusIndex + 1] && rows[focusIndex + 1].level > row.level && focusable.includes(focusIndex + 1)) moveFocus(focusIndex + 1)
        }
        break
      case 'ArrowLeft':
        if (row.kind === 'node' && row.expanded) toggle(row.node, false)
        else if (row.parentId) moveFocus(rows.findIndex((r) => r.key === row.parentId))
        break
      case 'Enter':
        if (row.kind === 'error') { load(byId.get(row.parentId)!.node); break }
        if (row.kind === 'node') {
          if (!row.node.disabled) { if (selectionMode !== 'none' && !multi) select(row.node, 'replace'); onActivate?.(row.node) }
        }
        break
      case ' ':
        if (row.kind === 'node') select(row.node, multi && !e.shiftKey ? 'toggle' : multi ? 'range' : 'replace')
        break
      case 'F2':
        if (row.kind === 'node') startRename(row.key)
        break
      case '*': {
        if (row.kind !== 'node') break
        const next = new Set(expandedRef.current)
        nodeRows().filter((r) => r.parentId === row.parentId && r.branch).forEach((r) => { next.add(r.key); if (!childrenOf(r.node)) load(r.node) })
        setExpanded(next)
        break
      }
      case 'Escape':
        if (cut) { setCut(null); setAnnounce('Move cancelled') } else handled = false
        break
      default:
        if (mod && e.key.toLowerCase() === 'a' && multi) {
          setSelected(new Set(nodeRows().filter((r) => selectable(r.node)).map((r) => r.key)))
        } else if (mod && e.key.toLowerCase() === 'x' && onMove && row.kind === 'node' && !row.node.disabled) {
          setCut(row.key)
          setAnnounce(`${row.node.label} ready to move. Go to a folder and press ${navigator.platform.includes('Mac') ? 'Command' : 'Control'} V. Escape cancels.`)
        } else if (mod && e.key.toLowerCase() === 'v' && cut && row.kind === 'node') {
          const c = cut
          setCut(null)
          void doMove(c, targetFor(row.key))
        } else if (e.key.length === 1 && !mod && !e.altKey && /\S/.test(e.key)) {
          // Type-ahead: jump to the next row whose label starts with what was typed.
          const now = Date.now()
          const t = typeahead.current
          t.text = now - t.at > 600 ? e.key.toLowerCase() : t.text + e.key.toLowerCase()
          t.at = now
          const list = nodeRows()
          const from = list.findIndex((r) => r.key === row.key)
          const order = [...list.slice(from + (t.text.length === 1 ? 1 : 0)), ...list.slice(0, from + 1)]
          const hit = order.find((r) => r.node.label.toLowerCase().startsWith(t.text))
          if (hit) moveFocus(rows.findIndex((r) => r.key === hit.key))
        } else handled = false
    }
    if (handled) { e.preventDefault(); e.stopPropagation() }
  }

  /* Pointer */
  const onRowClick = (e: MouseEvent, r: Extract<Row<T>, { kind: 'node' }>) => {
    setFocusKey(r.key)
    if (selectionMode === 'multiple' && e.shiftKey) select(r.node, 'range')
    else if (selectionMode === 'multiple' && (e.metaKey || e.ctrlKey)) select(r.node, 'toggle')
    else select(r.node, 'replace')
  }
  const onRowDoubleClick = (r: Extract<Row<T>, { kind: 'node' }>) => {
    if (renamable(r.node)) startRename(r.key)
    else if (!r.node.disabled) onActivate?.(r.node)
  }

  const dnd = (r: Row<T> | null) => {
    if (!onMove) return {}
    const target = r ? targetFor(r.kind === 'node' ? r.key : r.parentId) : null
    return {
      onDragOver: (e: DragEvent) => {
        if (!dragId || !moveAllowed(dragId, target)) return
        e.preventDefault()
        e.stopPropagation()
        e.dataTransfer.dropEffect = 'move'
        if (dropTarget !== target) setDropTarget(target)
      },
      onDrop: (e: DragEvent) => {
        if (!dragId) return
        e.preventDefault()
        e.stopPropagation()
        const id = dragId
        setDragId(null)
        setDropTarget(undefined)
        void doMove(id, target)
      },
    }
  }

  if (nodes.length === 0 && empty) return <div className={className}>{empty}</div>

  const items = virtualizer.getVirtualItems()
  const tabStop = rows[focusIndex]?.key
  return (
    <>
      <div
        ref={scrollRef}
        role="tree"
        aria-label={label}
        aria-labelledby={labelledBy}
        aria-multiselectable={selectionMode === 'multiple' || undefined}
        onKeyDown={onKeyDown}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setDropTarget(undefined) }}
        {...dnd(null)}
        className={clsx('relative min-h-0 overflow-auto text-xs outline-none', dropTarget === null && 'bg-surface-hover', className)}
      >
        <div role="none" className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
          {items.map((v) => {
            const r = rows[v.index]
            const indent = { paddingLeft: `calc(${(r.level - 1) * 14}px + 0.25rem)` }
            const pos = { transform: `translateY(${v.start}px)`, height: rowH }
            const base = 'absolute top-0 left-0 flex w-full items-center gap-1 pr-2 select-none'
            if (r.kind === 'loading' || r.kind === 'empty') {
              return (
                <div key={v.key} role="none" aria-hidden className={clsx(base, 'text-fg-subtle')} style={{ ...pos, ...indent }}>
                  <span className="w-4 shrink-0" />
                  {r.kind === 'loading' ? <><Spinner size={12} /> Loading…</> : <span className="italic">Empty</span>}
                </div>
              )
            }
            if (r.kind === 'error') {
              return (
                <div
                  key={v.key}
                  ref={(el) => { if (el) rowEls.current.set(r.key, el); else rowEls.current.delete(r.key) }}
                  role="treeitem"
                  aria-level={r.level}
                  tabIndex={tabStop === r.key ? 0 : -1}
                  onClick={() => { setFocusKey(r.key); load(byId.get(r.parentId)!.node) }}
                  onFocus={() => setFocusKey(r.key)}
                  className={clsx(base, 'cursor-default text-danger-text hover:bg-surface-hover')}
                  style={{ ...pos, ...indent }}
                >
                  <span className="w-4 shrink-0" />
                  <RotateCw size={12} aria-hidden className="shrink-0" />
                  <Truncated><span className="truncate">{r.message}. Retry (Enter)</span></Truncated>
                </div>
              )
            }
            const n = r.node
            const Icon = r.expanded && n.openIcon ? n.openIcon : n.icon
            const isSel = selectionMode !== 'none' && selected.has(n.id)
            const busy = loading.has(n.id)
            return (
              <div
                key={v.key}
                ref={(el) => { if (el) rowEls.current.set(r.key, el); else rowEls.current.delete(r.key) }}
                role="treeitem"
                data-node-id={n.id}
                aria-level={r.level}
                aria-posinset={r.posinset}
                aria-setsize={r.setsize}
                aria-expanded={r.branch ? r.expanded : undefined}
                aria-selected={selectionMode === 'none' ? undefined : isSel}
                aria-disabled={n.disabled || undefined}
                aria-busy={busy || undefined}
                aria-keyshortcuts={renamable(n) ? 'F2' : undefined}
                tabIndex={tabStop === r.key ? 0 : -1}
                draggable={!!onMove && !n.disabled && editing !== n.id}
                onDragStart={(e) => { setDragId(n.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', n.label) }}
                onDragEnd={() => { setDragId(null); setDropTarget(undefined) }}
                {...dnd(r)}
                onClick={(e) => onRowClick(e, r)}
                onDoubleClick={() => onRowDoubleClick(r)}
                onFocus={(e) => { if (e.target === e.currentTarget) setFocusKey(r.key) }}
                className={clsx(
                  base,
                  'cursor-default rounded-sm',
                  isSel ? 'bg-primary-soft text-fg' : 'text-fg hover:bg-surface-hover',
                  n.disabled && 'opacity-45',
                  (cut === n.id || dragId === n.id) && 'opacity-60',
                  dropTarget === n.id && 'bg-surface-active ring-1 ring-primary ring-inset',
                )}
                style={{ ...pos, ...indent }}
              >
                <span
                  aria-hidden
                  onClick={(e) => { if (r.branch) { e.stopPropagation(); setFocusKey(r.key); toggle(n) } }}
                  className="flex size-4 shrink-0 items-center justify-center text-fg-subtle hover:text-fg"
                >
                  {r.branch && (busy ? <Spinner size={11} /> : <ChevronRight size={12} className={clsx('transition-transform duration-(--duration-fast) motion-reduce:transition-none', r.expanded && 'rotate-90')} />)}
                </span>
                {Icon && <Icon size={14} aria-hidden className={clsx('shrink-0', isSel ? 'text-primary-text' : 'text-fg-muted')} />}
                {editing === n.id ? (
                  <RenameInput initial={n.label} onDone={(v) => (v === null ? (setEditing(null), (wantFocus.current = true)) : commitRename(n, v))} />
                ) : (
                  <Truncated><span className="min-w-0 flex-1 truncate">{n.label}</span></Truncated>
                )}
                {cut === n.id && <span className="sr-only"> (cut)</span>}
                {n.meta && editing !== n.id && <span className="shrink-0 text-2xs text-fg-subtle" data-numeric>{n.meta}</span>}
              </div>
            )
          })}
        </div>
      </div>
      <div role="status" aria-live="polite" className="sr-only">{announce}</div>
    </>
  )
}

function RenameInput({ initial, onDone }: { initial: string; onDone: (value: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const done = useRef(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus()
    // Select the name without its extension, as file browsers do.
    const dot = initial.lastIndexOf('.')
    el.setSelectionRange(0, dot > 0 ? dot : initial.length)
  }, [initial])
  const finish = (v: string | null) => {
    if (done.current) return
    done.current = true
    onDone(v)
  }
  return (
    <input
      ref={ref}
      aria-label="Rename"
      defaultValue={initial}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') { e.preventDefault(); finish(e.currentTarget.value) }
        if (e.key === 'Escape') { e.preventDefault(); finish(null) }
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
      className="h-[calc(100%-4px)] min-w-0 flex-1 rounded-sm border border-field-focus-edge bg-field px-1 text-xs text-fg outline-2 -outline-offset-3 outline-solid outline-field-focus"
    />
  )
}
