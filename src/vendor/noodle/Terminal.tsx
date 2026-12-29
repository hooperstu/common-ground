import { Truncated } from './Tooltip'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import clsx from 'clsx'
import { ChevronDown, ChevronUp, ClipboardPaste, Copy, RotateCw, Search, Speech, X } from 'lucide-react'
import { Button, IconButton } from './Button'
import { TextInput } from './Input'
import { Spinner } from './Spinner'
import { StatusTag } from './status'
import { ANSI_COLOURS, ansiClass } from './ansi'
import {
  terminalFit, terminalKeyBytes, terminalPasteBytes, terminalText,
  type TerminalModel, type TerminalPoint, type TerminalStyle,
} from './terminalScreen'

/**
 * Terminal: draws a terminal screen and hands the person's keys, pastes and
 * size to the app as bytes. Noodle draws; the app owns the byte stream (a
 * WebSocket, a pty, a recording) and feeds a `TerminalModel`, usually one
 * from `createTerminalScreen`.
 *
 * Colours are tokens only. The 16 terminal colours use the same tokens as
 * OutputView (`ansiClass`), so text passes 4.5:1 on the terminal's surface in
 * every brand and theme; 256 and true colours arrive already snapped to the
 * 16 by the model. On a background colour the text is `fg` on a soft tint;
 * inverse paints the text colour as the background with `surface-1` text
 * (the same pair, the other way round, so the same contrast).
 *
 * The screen is not a live region: a program can redraw it hundreds of times
 * a second. The status region speaks only when the connection changes, when
 * the person asks ("Read the last lines", Ctrl+Shift+L), and for search,
 * copy and selection-mode messages.
 */

export type TerminalState = 'connecting' | 'connected' | 'ended'
export type TerminalCursor = 'block' | 'bar' | 'underline'

export type TerminalProps = {
  /** The screen to draw: `createTerminalScreen()` or your own model. */
  screen: TerminalModel
  /** Accessible name: what this terminal is connected to ("Shell on ana-01"). */
  label: string
  /** Bytes from the keyboard and pastes, to send to the program. */
  onData?: (bytes: string) => void
  /** The rows and columns that fit, after the screen has been resized: tell the program (TIOCSWINSZ). */
  onResize?: (size: { rows: number; cols: number }) => void
  /** Default 'connected'. Keys and pastes are only sent while connected. */
  state?: TerminalState
  /** Why it ended ("The shell exited with code 0"), shown and announced. */
  endedReason?: string
  /** Shows Reconnect when ended. */
  onReconnect?: () => void
  /** Cursor shape; by default what the program asked for (DECSCUSR), else a block. */
  cursor?: TerminalCursor
  /** Blink the cursor. Off by default, and never under reduced motion. */
  cursorBlink?: boolean
  /** Draw only: no keys or pastes are sent (a replay, a finished log). */
  readOnly?: boolean
  /** Show the bar with the state, search, copy, paste and read-aloud. Default true. */
  toolbar?: boolean
  /** Extra buttons at the end of the bar. */
  actions?: ReactNode
  /** Called with the text whenever the person copies. */
  onCopy?: (text: string) => void
  autoFocus?: boolean
  className?: string
}

/* ---- Colour classes ----------------------------------------------------------------- */

// Inverse: the text's colour becomes the fill and the text is surface-1. Same pair as text on surface-1, so the same ratio.
const MAGENTA_FILL = 'bg-[color-mix(in_oklch,var(--danger-text),var(--primary-text))]'
const CYAN_FILL = 'bg-[color-mix(in_oklch,var(--success-text),var(--primary-text))]'
const BASE_FILL = ['bg-fg', 'bg-danger-text', 'bg-success-text', 'bg-warning-text', 'bg-primary-text', MAGENTA_FILL, CYAN_FILL, 'bg-fg-muted']
const INVERSE_FILL = [...BASE_FILL, 'bg-fg-subtle', ...BASE_FILL.slice(1, 7), 'bg-fg']
// Background colours: a soft tint of the nearest intent (greys: surface-3), with fg text on it.
const BASE_TINT = ['bg-surface-3', 'bg-danger-soft', 'bg-success-soft', 'bg-warning-soft', 'bg-primary-soft', 'bg-danger-soft', 'bg-primary-soft', 'bg-surface-3']
const TINT = [...BASE_TINT, ...BASE_TINT]

/** The token classes for a cell's style: colour, then weight and decoration. */
export function terminalCellClass(s: TerminalStyle): string {
  let colour: string
  if (s.inverse) colour = clsx(s.fg === undefined ? 'bg-fg' : INVERSE_FILL[s.fg], 'text-surface-1')
  else if (s.bg !== undefined) colour = clsx(TINT[s.bg], 'text-fg')
  else colour = ansiClass({ colour: s.fg === undefined ? undefined : ANSI_COLOURS[s.fg], dim: s.dim })
  return clsx(colour, s.bold && 'font-bold', s.italic && 'italic', s.underline && 'underline', s.strike && 'line-through')
}

const decoration = (s: TerminalStyle) => clsx(s.bold && 'font-bold', s.italic && 'italic', s.underline && 'underline', s.strike && 'line-through')

/* ---- Points ----------------------------------------------------------------------------- */

const cmp = (a: TerminalPoint, b: TerminalPoint) => a.line - b.line || a.col - b.col
type Range = { start: TerminalPoint; end: TerminalPoint }
const ordered = (a: TerminalPoint, b: TerminalPoint): Range => (cmp(a, b) <= 0 ? { start: a, end: b } : { start: b, end: a })
const inRange = (r: Range | null, line: number, col: number) =>
  !!r && cmp({ line, col }, r.start) >= 0 && cmp({ line, col }, r.end) < 0

const WORD = /[\p{L}\p{N}_./~:@%+=#-]/u
const MEASURE = 'W'.repeat(32)
const OVERSCAN = 30

type Match = { line: number; start: number; end: number }

/* ---- The component ------------------------------------------------------------------------ */

export function Terminal({
  screen, label, onData, onResize, state = 'connected', endedReason, onReconnect, cursor, cursorBlink = false,
  readOnly = false, toolbar = true, actions, onCopy, autoFocus, className,
}: TerminalProps) {
  const subscribe = useCallback((fn: () => void) => screen.subscribe(fn), [screen])
  const version = useSyncExternalStore(subscribe, () => screen.version, () => screen.version)
  const viewport = useRef<HTMLDivElement>(null)
  const measure = useRef<HTMLSpanElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const follow = useRef(true)
  const reported = useRef('')
  const composing = useRef(false)
  const onResizeRef = useRef(onResize)
  onResizeRef.current = onResize

  const [cell, setCell] = useState({ w: 0, h: 0 })
  const [view, setView] = useState({ top: 0, height: 0 })
  const [anchor, setAnchor] = useState<TerminalPoint | null>(null)
  const [focusPt, setFocusPt] = useState<TerminalPoint | null>(null)
  const [caret, setCaret] = useState<TerminalPoint | null>(null) // selection mode
  const [markAnchor, setMarkAnchor] = useState<TerminalPoint | null>(null)
  const [focused, setFocused] = useState(false)
  const [search, setSearch] = useState<{ open: boolean; query: string; index: number }>({ open: false, query: '', index: -1 })
  const [said, setSaid] = useState({ text: '', n: 0 })
  const helpId = useId()

  const say = useCallback((text: string) => setSaid((s) => ({ text, n: s.n + 1 })), [])
  const base = screen.dropped ?? 0
  const total = screen.scrollbackLength + screen.rows
  const canType = state === 'connected' && !readOnly

  /* ---- size ---- */

  useLayoutEffect(() => {
    const vp = viewport.current
    if (!vp) return
    const fit = (w?: number, h?: number) => {
      const m = measure.current?.getBoundingClientRect()
      const cw = m ? m.width / MEASURE.length : 0
      const ch = m ? m.height : 0
      if (!cw || !ch) return
      setCell((c) => (c.w === cw && c.h === ch ? c : { w: cw, h: ch }))
      const width = vp.clientWidth || w || 0
      const height = vp.clientHeight || h || 0
      if (!width || !height) return
      setView((v) => (v.height === height ? v : { ...v, height }))
      const size = terminalFit({ width, height }, { width: cw, height: ch })
      if (size.rows !== screen.rows || size.cols !== screen.cols) screen.resize(size)
      const key = `${size.rows}x${size.cols}`
      if (reported.current !== key) {
        reported.current = key
        onResizeRef.current?.(size)
      }
    }
    fit()
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      fit(r?.width, r?.height)
    })
    ro.observe(vp)
    return () => ro.disconnect()
  }, [screen])

  /* ---- follow the output ---- */

  useLayoutEffect(() => {
    const vp = viewport.current
    if (vp && follow.current) vp.scrollTop = vp.scrollHeight
  }, [version, cell.h, total])

  const onScroll = () => {
    const vp = viewport.current
    if (!vp) return
    follow.current = vp.scrollTop + vp.clientHeight >= vp.scrollHeight - Math.max(2, cell.h / 2)
    setView((v) => ({ ...v, top: vp.scrollTop }))
  }

  const scrollToLine = useCallback((line: number) => {
    const vp = viewport.current
    if (!vp || !cell.h) return
    const y = (line - base) * cell.h
    if (y < vp.scrollTop || y + cell.h > vp.scrollTop + vp.clientHeight) {
      follow.current = false
      vp.scrollTop = Math.max(0, y - vp.clientHeight / 2)
    }
  }, [base, cell.h])

  const scrollBy = (lines: number) => {
    const vp = viewport.current
    if (!vp) return
    vp.scrollTop += lines * (cell.h || 16)
    onScroll()
  }

  /* ---- state announcements ---- */

  const firstState = useRef(true)
  useEffect(() => {
    if (firstState.current && state === 'connected') { firstState.current = false; return }
    firstState.current = false
    say(state === 'connecting' ? 'Connecting' : state === 'connected' ? 'Connected' : `Session ended${endedReason ? `: ${endedReason}` : ''}`)
  }, [state, endedReason, say])

  useEffect(() => { if (autoFocus) input.current?.focus() }, [autoFocus])

  /* ---- selection ---- */

  const selection: Range | null = useMemo(() => {
    if (caret && markAnchor) {
      const r = ordered(markAnchor, caret)
      return { start: r.start, end: { line: r.end.line, col: r.end.col + 1 } }
    }
    if (!anchor || !focusPt || cmp(anchor, focusPt) === 0) return null
    return ordered(anchor, focusPt)
  }, [anchor, focusPt, caret, markAnchor])

  // Blank rows at the end of a selection (an empty screen below the prompt) are not copied.
  const selectedText = useCallback(() => (selection ? terminalText(screen, selection.start, selection.end).replace(/\n+$/, '') : ''), [selection, screen])

  const select = (start: TerminalPoint | null, end: TerminalPoint | null) => {
    setAnchor(start)
    setFocusPt(end)
  }

  const copyText = useCallback((text: string) => {
    if (!text) return
    navigator.clipboard?.writeText(text).catch(() => {})
    onCopy?.(text)
    const lines = text.split('\n').length
    say(lines > 1 ? `Copied ${lines} lines` : `Copied ${text.length} characters`)
  }, [onCopy, say])

  const lineText = (line: number) => (screen.line(line - base)?.cells ?? []).map((c) => c.ch).join('')

  const pointAt = (clientX: number, clientY: number) => {
    const vp = viewport.current
    if (!vp || !cell.w || !cell.h) return null
    const r = vp.getBoundingClientRect()
    const idx = Math.max(0, Math.min(total - 1, Math.floor((clientY - r.top + vp.scrollTop) / cell.h)))
    const x = (clientX - r.left) / cell.w
    return { line: base + idx, col: Math.max(0, Math.min(screen.cols, Math.round(x))), cell: Math.max(0, Math.min(screen.cols - 1, Math.floor(x))) }
  }

  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    input.current?.focus()
    setCaret(null)
    setMarkAnchor(null)
    const p = pointAt(e.clientX, e.clientY)
    if (!p) return
    if (e.detail === 2) {
      const text = lineText(p.line)
      if (!WORD.test(text[p.cell] ?? '')) return select(null, null)
      let s = p.cell, t = p.cell + 1
      while (s > 0 && WORD.test(text[s - 1])) s--
      while (t < text.length && WORD.test(text[t])) t++
      return select({ line: p.line, col: s }, { line: p.line, col: t })
    }
    if (e.detail >= 3) return select({ line: p.line, col: 0 }, { line: p.line, col: screen.cols })
    const start = e.shiftKey && anchor ? anchor : { line: p.line, col: p.col }
    select(start, { line: p.line, col: p.col })
    const move = (ev: MouseEvent) => {
      const q = pointAt(ev.clientX, ev.clientY)
      if (q) setFocusPt({ line: q.line, col: q.col })
    }
    const up = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  const selectAll = () => {
    setCaret(null)
    setMarkAnchor(null)
    select({ line: base, col: 0 }, { line: base + total - 1, col: screen.cols })
    say('Selected everything, scrollback and screen')
  }

  /* ---- search ---- */

  const matches = useMemo<Match[]>(() => {
    const q = search.query.toLowerCase()
    if (!search.open || !q) return []
    const out: Match[] = []
    for (let i = 0; i < total && out.length < 1000; i++) {
      const text = (screen.line(i)?.cells ?? []).map((c) => c.ch).join('').toLowerCase()
      for (let at = text.indexOf(q); at >= 0 && out.length < 1000; at = text.indexOf(q, at + 1)) out.push({ line: base + i, start: at, end: at + q.length })
    }
    return out
    // version: the screen's lines change in place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.open, search.query, version, total, base, screen])

  const matchLines = useMemo(() => {
    const m = new Map<number, Match[]>()
    for (const x of matches) m.set(x.line, [...(m.get(x.line) ?? []), x])
    return m
  }, [matches])

  const goToMatch = (index: number) => {
    if (!matches.length) return
    const i = ((index % matches.length) + matches.length) % matches.length
    const m = matches[i]
    setSearch((s) => ({ ...s, index: i }))
    select({ line: m.line, col: m.start }, { line: m.line, col: m.end })
    scrollToLine(m.line)
    say(`Match ${i + 1} of ${matches.length}`)
  }

  const [findAsked, setFindAsked] = useState(0)
  const openSearch = () => {
    setSearch((s) => ({ ...s, open: true }))
    setFindAsked((n) => n + 1)
  }
  useLayoutEffect(() => { if (findAsked) searchInput.current?.select() }, [findAsked])
  const closeSearch = () => {
    setSearch({ open: false, query: '', index: -1 })
    input.current?.focus()
  }

  /* ---- read aloud on request ---- */

  const readLastLines = () => {
    const lines: string[] = []
    for (let i = total - 1; i >= 0 && lines.length < 5; i--) {
      const t = (screen.line(i)?.cells ?? []).map((c) => c.ch).join('').trimEnd()
      if (t) lines.unshift(t)
    }
    say(lines.length ? `Last lines: ${lines.join('\n')}` : 'The screen is empty')
  }

  /* ---- keys ---- */

  const send = (bytes: string) => {
    if (!canType || !bytes) return
    select(null, null)
    follow.current = true
    onData?.(bytes)
  }

  const markKey = (e: React.KeyboardEvent) => {
    const c = caret!
    const last = base + total - 1
    let next = c
    switch (e.key) {
      case 'ArrowLeft': next = { ...c, col: Math.max(0, c.col - 1) }; break
      case 'ArrowRight': next = { ...c, col: Math.min(screen.cols - 1, c.col + 1) }; break
      case 'ArrowUp': next = { ...c, line: Math.max(base, c.line - 1) }; break
      case 'ArrowDown': next = { ...c, line: Math.min(last, c.line + 1) }; break
      case 'Home': next = { ...c, col: 0 }; break
      case 'End': next = { ...c, col: Math.max(0, lineText(c.line).trimEnd().length - 1) }; break
      case 'PageUp': next = { ...c, line: Math.max(base, c.line - screen.rows) }; break
      case 'PageDown': next = { ...c, line: Math.min(last, c.line + screen.rows) }; break
      case 'Enter': copyText(selectedText()); setCaret(null); setMarkAnchor(null); return
      case 'Escape': setCaret(null); setMarkAnchor(null); say('Left selection mode'); return
      default: return
    }
    if (e.shiftKey) setMarkAnchor((a) => a ?? c)
    else setMarkAnchor(null)
    setCaret(next)
    scrollToLine(next.line)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.key === 'Process' || e.key === 'Dead') return
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
    const ctrlShift = e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey
    const meta = e.metaKey && !e.ctrlKey && !e.altKey
    const handled = () => { e.preventDefault(); e.stopPropagation() }
    if ((ctrlShift || (meta && !e.shiftKey)) && k === 'f') return handled(), openSearch()
    if (ctrlShift && k === 'c') return handled(), copyText(selectedText())
    if ((ctrlShift || (meta && !e.shiftKey)) && k === 'a') return handled(), selectAll()
    if (ctrlShift && k === 'l') return handled(), readLastLines()
    if (ctrlShift && k === 'm') {
      handled()
      if (caret) { setCaret(null); setMarkAnchor(null); say('Left selection mode'); return }
      const start = { line: base + screen.scrollbackLength + screen.cursor.row, col: screen.cursor.col }
      setCaret(start)
      setMarkAnchor(null)
      select(null, null)
      say('Selection mode. Arrows move, Shift and arrows select, Enter copies, Escape leaves.')
      return
    }
    if (e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && (e.key === 'PageUp' || e.key === 'PageDown')) return handled(), scrollBy((e.key === 'PageUp' ? -1 : 1) * Math.max(1, screen.rows - 1))
    if (ctrlShift && (e.key === 'Home' || e.key === 'End')) {
      handled()
      const vp = viewport.current
      if (vp) { vp.scrollTop = e.key === 'Home' ? 0 : vp.scrollHeight; onScroll() }
      return
    }
    if (caret) return handled(), markKey(e)
    if (e.metaKey) return // the system's own shortcuts: copy and paste arrive as events
    if (ctrlShift && k === 'v') return // the browser pastes: see onPaste
    const bytes = terminalKeyBytes(e, screen.modes)
    if (bytes === null) return
    handled()
    send(bytes)
  }

  /* ---- drawing ---- */

  const cursorRow = screen.modes.cursorVisible ? base + screen.scrollbackLength + screen.cursor.row : -1
  const shape: TerminalCursor = cursor ?? screen.modes.cursorShape ?? 'block'
  const rowsInView = cell.h && view.height ? Math.ceil(view.height / cell.h) : total
  let first = 0, last = total
  if (cell.h && view.height) {
    const top = follow.current ? Math.max(0, total - rowsInView) : Math.floor(view.top / cell.h)
    first = Math.max(0, top - OVERSCAN)
    last = Math.min(total, top + rowsInView + OVERSCAN)
  }

  const rows: ReactNode[] = []
  for (let i = first; i < last; i++) {
    const L = base + i
    const line = screen.line(i)
    const cells = line?.cells ?? []
    const lineMatches = matchLines.get(L)
    const out: ReactNode[] = []
    let runClass: string | null = null
    let run = ''
    const flush = () => {
      if (run) out.push(runClass ? <span key={out.length} className={runClass}>{run}</span> : run)
      run = ''
    }
    for (let c = 0; c < cells.length; c++) {
      const { ch, style } = cells[c]
      const selected = inRange(selection, L, c)
      const matched = !selected && lineMatches?.some((m) => c >= m.start && c < m.end)
      const isCursor = L === cursorRow && c === screen.cursor.col
      const isCaret = caret && L === caret.line && c === caret.col
      const cls = selected ? clsx('bg-primary text-primary-fg', decoration(style))
        : matched ? clsx('bg-warning text-warning-fg', decoration(style))
        : terminalCellClass(style)
      if (isCursor || isCaret) {
        flush()
        runClass = null
        const block = isCursor && shape === 'block'
        out.push(
          <span
            key={out.length}
            data-cursor={isCursor ? shape : undefined}
            data-caret={isCaret ? '' : undefined}
            className={clsx(
              'relative',
              block && focused && !selected ? clsx('bg-fg text-surface-1', decoration(style)) : cls,
              block && !focused && 'outline outline-1 -outline-offset-1 outline-fg',
              isCaret && 'outline outline-2 -outline-offset-2 outline-focus',
              isCursor && cursorBlink && 'motion-safe:animate-pulse',
            )}
          >
            {ch}
            {isCursor && shape === 'bar' && <span aria-hidden className="absolute inset-y-0 left-0 w-0.5 bg-fg" />}
            {isCursor && shape === 'underline' && <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-fg" />}
          </span>,
        )
        continue
      }
      const key = cls || null
      if (key !== runClass) { flush(); runClass = key }
      run += ch
    }
    flush()
    rows.push(<div key={L} data-line={L} className="whitespace-pre">{out.length ? out : ' '}</div>)
  }

  const stateTag = readOnly && state === 'connected' ? <StatusTag status="closed" label="Read only" />
    : state === 'connecting' ? <StatusTag status="starting" label="Connecting" />
    : state === 'connected' ? <StatusTag status="active" label="Connected" />
    : <StatusTag status="closed" label="Ended" />

  // createTerminalScreen keeps the window title a program sets (OSC 0/2); other models may too.
  const rawTitle = (screen as { title?: unknown }).title
  const title = typeof rawTitle === 'string' ? rawTitle : ''
  const inputTop = (screen.scrollbackLength + screen.cursor.row) * cell.h
  const inputLeft = screen.cursor.col * cell.w

  return (
    <div role="group" aria-label={label} aria-roledescription="terminal" className={clsx('flex min-h-0 flex-col overflow-hidden rounded-md border border-line bg-surface-1', className)}>
      {toolbar && (
        <div className="@container flex h-bar shrink-0 items-center gap-1 border-b border-line px-2">
          <span className={clsx('flex shrink-0', search.open && '@max-md:hidden')}>{stateTag}</span>
          {title && !search.open && <Truncated><span className="min-w-0 truncate text-2xs text-fg-muted">{title}</span></Truncated>}
          {!search.open && <span className="flex-1" />}
          {search.open && (
            <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
              <TextInput
                ref={searchInput}
                size="sm"
                aria-label="Find in terminal"
                placeholder="Find"
                value={search.query}
                onChange={(e) => setSearch({ open: true, query: e.target.value, index: -1 })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); goToMatch(search.index + (e.shiftKey ? -1 : 1)) }
                  else if (e.key === 'Escape') { e.preventDefault(); closeSearch() }
                }}
                className="w-36 min-w-16 shrink"
              />
              <span className="shrink-0 text-2xs whitespace-nowrap text-fg-muted" data-numeric>
                {search.query ? (!matches.length ? 'No matches' : search.index >= 0 ? `${search.index + 1} of ${matches.length}` : matches.length === 1 ? '1 match' : `${matches.length} matches`) : ''}
              </span>
              <IconButton size="sm" icon={ChevronUp} label="Previous match" disabled={!matches.length} onClick={() => goToMatch(search.index - 1)} />
              <IconButton size="sm" icon={ChevronDown} label="Next match" disabled={!matches.length} onClick={() => goToMatch(search.index + 1)} />
              <IconButton size="sm" icon={X} label="Close find" onClick={closeSearch} />
            </div>
          )}
          {!search.open && <IconButton size="sm" icon={Search} label="Find (Ctrl+Shift+F)" onClick={openSearch} />}
          <IconButton size="sm" icon={Copy} label="Copy selection (Ctrl+Shift+C)" disabled={!selection} onClick={() => copyText(selectedText())} />
          {!readOnly && (
            <IconButton
              size="sm"
              icon={ClipboardPaste}
              label="Paste (Ctrl+Shift+V)"
              disabled={!canType}
              onClick={() => {
                const read = navigator.clipboard?.readText?.()
                if (!read) return say('Paste with Ctrl+Shift+V or Cmd+V')
                read.then((t) => send(terminalPasteBytes(t, screen.modes.bracketedPaste))).catch(() => say('Paste with Ctrl+Shift+V or Cmd+V'))
                input.current?.focus()
              }}
            />
          )}
          <IconButton size="sm" icon={Speech} label="Read the last lines (Ctrl+Shift+L)" onClick={readLastLines} />
          {actions}
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col py-1 pl-2 focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-solid focus-within:outline-focus">
      <div
        ref={viewport}
        onScroll={onScroll}
        onMouseDown={onMouseDown}
        className="relative min-h-0 flex-1 cursor-text overflow-x-hidden overflow-y-auto font-mono text-xs text-fg select-none [scrollbar-gutter:stable]"
      >
        <span ref={measure} aria-hidden className="invisible absolute top-0 left-0 whitespace-pre">{MEASURE}</span>
        {first > 0 && <div aria-hidden style={{ height: first * cell.h }} />}
        {rows}
        {last < total && <div aria-hidden style={{ height: (total - last) * cell.h }} />}
        <textarea
          ref={input}
          aria-label={`${label}: keyboard`}
          aria-describedby={helpId}
          readOnly={!canType}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          rows={1}
          className="absolute h-4 w-1 resize-none overflow-hidden border-0 bg-transparent p-0 text-transparent caret-transparent opacity-0 outline-none"
          style={{ top: inputTop, left: inputLeft }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={onKeyDown}
          onCompositionStart={() => { composing.current = true }}
          onCompositionEnd={(e) => {
            composing.current = false
            const t = e.currentTarget.value || e.data
            e.currentTarget.value = ''
            send(t)
          }}
          onInput={(e) => {
            if (composing.current) return
            const t = e.currentTarget.value
            e.currentTarget.value = ''
            send(t)
          }}
          onPaste={(e) => {
            e.preventDefault()
            const t = e.clipboardData.getData('text/plain')
            if (t) send(terminalPasteBytes(t, screen.modes.bracketedPaste))
          }}
          onCopy={(e) => {
            const t = selectedText()
            if (!t) return
            e.preventDefault()
            e.clipboardData.setData('text/plain', t)
            onCopy?.(t)
            say(`Copied ${t.length} characters`)
          }}
        />
      </div>
      </div>
      {state === 'connecting' && (
        <div className="flex h-bar shrink-0 items-center gap-2 border-t border-line bg-surface-2 px-2 text-xs text-fg-muted">
          <Spinner size={12} />
          Connecting…
        </div>
      )}
      {state === 'ended' && (
        <div className="flex min-h-bar shrink-0 flex-wrap items-center gap-2 border-t border-line bg-surface-2 px-2 py-1 text-xs text-fg">
          <span className="min-w-0 flex-1">Session ended.{endedReason ? ` ${endedReason}` : ''}</span>
          {onReconnect && <Button size="sm" variant="secondary" icon={RotateCw} onClick={onReconnect}>Reconnect</Button>}
        </div>
      )}
      <p id={helpId} className="sr-only">
        {readOnly ? 'Read only. ' : state !== 'connected' ? 'Not connected: keys are not sent. ' : 'Keys go to the program. '}
        Ctrl+Shift+C copies, Ctrl+Shift+V pastes, Ctrl+Shift+F finds, Ctrl+Shift+M selects with the keyboard, Ctrl+Shift+L reads the last lines, Shift+Page Up and Page Down scroll.
      </p>
      <div role="status" className="sr-only">{said.text}{said.n % 2 ? '​' : ''}</div>
    </div>
  )
}
