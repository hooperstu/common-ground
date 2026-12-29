import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { MessageSquarePlus } from 'lucide-react'
import clsx from 'clsx'
import { Button } from './Button'
import { usePortalContainer } from './portal'

/* ---- Types --------------------------------------------------------------- */

/** One inline comment anchored to text in the rendered content. */
export type Annotation = {
  id: string
  /** The exact text it is anchored to, as rendered (whitespace is normalised when matching). */
  quote: string
  /** Which match of quote, counting from 0 in document order. Default 0. */
  occurrence?: number
  /** The annotation the reader is looking at (its thread is open): drawn stronger. */
  active?: boolean
  /** Resolved annotations are not highlighted. */
  resolved?: boolean
}

export type AnnotationsProps = {
  /** The rendered document (a MarkdownDocument, a report body). */
  children: ReactNode
  annotations: Annotation[]
  /** The reader asked to comment on the selected text. Without it, no Comment button appears. */
  onAnnotate?: (sel: { quote: string; occurrence: number }) => void
  /** The reader clicked highlighted text. */
  onSelect?: (id: string) => void
  /** The floating button's label. Default "Comment". */
  label?: string
  /** On the wrapper: layout only. */
  className?: string
}

/* ---- Text model ---------------------------------------------------------- */

/** Elements whose edges separate words even when the source has no space between them. */
const BLOCK = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'BR', 'DD', 'DETAILS', 'DIV', 'DL', 'DT', 'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER',
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'SUMMARY', 'TABLE', 'TBODY',
  'TD', 'TFOOT', 'TH', 'THEAD', 'TR', 'UL',
])

const normalise = (s: string) => s.replace(/\s+/g, ' ').trim()

/**
 * The root's text with whitespace collapsed (block edges count as a space),
 * and for every character the text node and offset it came from.
 */
function textModel(root: Node) {
  let text = ''
  const at: { node: Text; offset: number }[] = []
  let gap = false
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      const t = n as Text
      const s = t.data
      for (let i = 0; i < s.length; i++) {
        if (/\s/.test(s[i])) { gap = true; continue }
        if (gap && text) { text += ' '; at.push({ node: t, offset: i }) }
        gap = false
        text += s[i]
        at.push({ node: t, offset: i })
      }
      return
    }
    if (n.nodeType !== 1 && n.nodeType !== 11 && n.nodeType !== 9) return
    const el = n as Element
    const block = n.nodeType === 1 && BLOCK.has(el.tagName)
    if (block) gap = true
    for (let c = n.firstChild; c; c = c.nextSibling) walk(c)
    if (block) gap = true
  }
  walk(root)
  return { text, at }
}

function matches(text: string, quote: string) {
  const out: number[] = []
  if (!quote) return out
  for (let i = text.indexOf(quote); i >= 0; i = text.indexOf(quote, i + 1)) out.push(i)
  return out
}

/**
 * A Range over the occurrence-th match of quote in root's text, matching
 * across element boundaries with whitespace normalised; null if not found.
 */
export function findTextRange(root: Node, quote: string, occurrence = 0): Range | null {
  const q = normalise(quote)
  if (!q) return null
  const { text, at } = textModel(root)
  const start = matches(text, q)[occurrence]
  if (start === undefined) return null
  const a = at[start]
  const b = at[start + q.length - 1]
  const doc = root.ownerDocument ?? (root as Document)
  const r = doc.createRange()
  r.setStart(a.node, a.offset)
  r.setEnd(b.node, b.offset + 1)
  return r
}

/** Index in the text model of the first character at or after a boundary point. */
function indexOf(at: { node: Text; offset: number }[], node: Node, offset: number): number {
  const doc = node.ownerDocument ?? (node as Document)
  const p = doc.createRange()
  p.setStart(node, offset)
  let lo = 0
  let hi = at.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (p.comparePoint(at[mid].node, at[mid].offset) < 0) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** The quote and occurrence of a selection inside root, or null. */
function describe(root: Node, range: Range): { quote: string; occurrence: number } | null {
  const { text, at } = textModel(root)
  let s = indexOf(at, range.startContainer, range.startOffset)
  const e = indexOf(at, range.endContainer, range.endOffset)
  while (s < e && text[s] === ' ') s++
  const quote = text.slice(s, e).trim()
  if (!quote) return null
  const occurrence = matches(text, quote).filter((i) => i < s).length
  return { quote, occurrence }
}

/* ---- Shared highlight registry ------------------------------------------- */

const BASE = 'noodle-annotation'
const ACTIVE = 'noodle-annotation-active'

type Entry = { id: string; range: Range; active: boolean }
const registry = new Map<string, Entry[]>()

const supported = () => typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight === 'function'

/** Rebuild the two shared highlights from every mounted Annotations, so instances never clobber each other. */
function syncHighlights() {
  if (!supported()) return
  const base = new Highlight()
  const active = new Highlight()
  active.priority = 1
  for (const entries of registry.values()) for (const e of entries) (e.active ? active : base).add(e.range)
  if (base.size) CSS.highlights.set(BASE, base)
  else CSS.highlights.delete(BASE)
  if (active.size) CSS.highlights.set(ACTIVE, active)
  else CSS.highlights.delete(ACTIVE)
}

/* ---- Component ----------------------------------------------------------- */

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

/**
 * Inline comments on rendered content, Confluence style. Highlights each
 * unresolved annotation's quote without changing the DOM (CSS Custom
 * Highlight API; no highlight where unsupported), offers a Comment button
 * when the reader selects text, and reports clicks on highlighted text.
 * Highlights are invisible to screen readers: list the annotations (quote and
 * thread) elsewhere too, such as a side panel.
 */
export function Annotations({ children, annotations, onAnnotate, onSelect, label = 'Comment', className }: AnnotationsProps) {
  const key = useId()
  const root = useRef<HTMLDivElement>(null)
  const entries = useRef<Entry[]>([])
  const [pending, setPending] = useState<{ quote: string; occurrence: number; range: Range; top: number; left: number } | null>(null)
  const container = usePortalContainer()

  // Build this instance's ranges, then the shared highlights. Content can
  // re-render without this component re-rendering, so a MutationObserver rebuilds too.
  const rebuild = useCallback(() => {
    const el = root.current
    if (!el) return
    entries.current = annotations.flatMap((a) => {
      if (a.resolved) return []
      const range = findTextRange(el, a.quote, a.occurrence ?? 0)
      return range ? [{ id: a.id, range, active: !!a.active }] : []
    })
    registry.set(key, entries.current)
    syncHighlights()
  }, [annotations, key])

  useLayoutEffect(() => {
    rebuild()
  }, [rebuild, children])

  useEffect(() => {
    const el = root.current
    if (!el || typeof MutationObserver === 'undefined') return
    let frame = 0
    const mo = new MutationObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(rebuild)
    })
    mo.observe(el, { childList: true, subtree: true, characterData: true })
    return () => {
      mo.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [rebuild])

  useEffect(
    () => () => {
      registry.delete(key)
      syncHighlights()
    },
    [key],
  )

  // Track the reader's selection: a Comment button near its end while it lies wholly inside the content.
  const place = useCallback((range: Range) => {
    const rects = typeof range.getClientRects === 'function' ? Array.from(range.getClientRects()) : []
    const last = rects[rects.length - 1] ?? (typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : root.current?.getBoundingClientRect())
    const w = typeof window !== 'undefined' ? window.innerWidth : 0
    const left = Math.max(8, Math.min((last?.right ?? 0) - 4, w - 120))
    return { top: (last?.bottom ?? 0) + 6, left }
  }, [])

  useEffect(() => {
    if (!onAnnotate) return
    const onChange = () => {
      const el = root.current
      const sel = document.getSelection()
      if (!el || !sel || sel.isCollapsed || !sel.rangeCount) return setPending(null)
      const range = sel.getRangeAt(0)
      if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) return setPending(null)
      const d = describe(el, range)
      if (!d) return setPending(null)
      setPending({ ...d, range: range.cloneRange(), ...place(range) })
    }
    document.addEventListener('selectionchange', onChange)
    return () => document.removeEventListener('selectionchange', onChange)
  }, [onAnnotate, place])

  const annotate = useCallback(() => {
    if (!pending || !onAnnotate) return
    onAnnotate({ quote: pending.quote, occurrence: pending.occurrence })
    setPending(null)
    document.getSelection()?.removeAllRanges()
  }, [pending, onAnnotate])

  // While a selection is pending: Ctrl/Cmd+Alt+M comments, Escape hides the button; scrolling moves it.
  useEffect(() => {
    if (!pending) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPending(null)
        return
      }
      if (e.altKey && (e.ctrlKey || e.metaKey) && e.code === 'KeyM') {
        e.preventDefault()
        annotate()
      }
    }
    const onMove = () => setPending((p) => (p ? { ...p, ...place(p.range) } : p))
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onMove, true)
    window.addEventListener('resize', onMove)
    return () => {
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onMove, true)
      window.removeEventListener('resize', onMove)
    }
  }, [pending, annotate, place])

  // A click on highlighted text selects that annotation (the smallest, if they overlap).
  const onClick = (e: MouseEvent) => {
    if (!onSelect || !entries.current.length) return
    const sel = document.getSelection()
    if (sel && !sel.isCollapsed) return
    const hit = hitTest(entries.current, e.clientX, e.clientY)
    if (hit) onSelect(hit)
  }

  const mod = isMac() ? '⌘' : 'Ctrl'
  return (
    <div ref={root} data-annotations="" className={clsx('min-w-0', className)} onClick={onClick}>
      {children}
      {pending &&
        onAnnotate &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed z-(--layer-popover) rounded-sm bg-surface-3 shadow-elevation-2" style={{ top: pending.top, left: pending.left }}>
            <Button
              size="sm"
              variant="secondary"
              icon={MessageSquarePlus}
              aria-keyshortcuts="Control+Alt+M Meta+Alt+M"
              title={`${label} (${mod}+Alt+M)`}
              // Keep the selection: a mouse press on the button must not collapse it first.
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                // The portal is still this component's React subtree: don't let the click reach the hit test.
                e.stopPropagation()
                annotate()
              }}
            >
              {label}
            </Button>
          </div>,
          container ?? document.body,
        )}
    </div>
  )
}

function hitTest(entries: Entry[], x: number, y: number): string | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
    caretRangeFromPoint?: (x: number, y: number) => Range | null
  }
  let point: { node: Node; offset: number } | null = null
  if (typeof doc.caretPositionFromPoint === 'function') {
    const p = doc.caretPositionFromPoint(x, y)
    if (p) point = { node: p.offsetNode, offset: p.offset }
  } else if (typeof doc.caretRangeFromPoint === 'function') {
    const r = doc.caretRangeFromPoint(x, y)
    if (r) point = { node: r.startContainer, offset: r.startOffset }
  }
  const hits = entries.filter((e) => {
    // Caret hit-testing is the precise check; client rects catch the caret landing just past the end.
    if (point) {
      try {
        if (e.range.isPointInRange(point.node, point.offset) && !(point.node === e.range.endContainer && point.offset === e.range.endOffset)) return true
      } catch {
        /* the point is in another document or a detached node */
      }
    }
    if (typeof e.range.getClientRects !== 'function') return false
    return Array.from(e.range.getClientRects()).some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)
  })
  if (!hits.length) return null
  hits.sort((a, b) => a.range.toString().length - b.range.toString().length)
  return hits[0].id
}
