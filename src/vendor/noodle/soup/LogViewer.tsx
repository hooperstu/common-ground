/**
 * LogViewer: one run's log (FB-034 item 4). Lines with a time, a level (word
 * and icon, never colour alone) and an optional step, under the marking of the
 * data the run touched. Follows the tail while lines stream in, unless the
 * person scrolls up or presses Pause; then "N new lines, jump to latest".
 * Level filter, search with next and previous, jump to the first error,
 * relative or UTC times, wrap, copy all and download (the marking first).
 * Virtualised, so a 100,000-line log scrolls like a short one. ANSI colour
 * codes are drawn with the ds token colours (ansi.tsx).
 *
 * The viewer never fetches: the parent appends lines (from SSE or a "Check
 * again" button) and sets `streaming` while more may come.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  ArrowDownToLine, Bug, ChevronDown, ChevronUp, CircleAlert, Copy, Download, Info, Pause, Play, Radio, Search, TriangleAlert, WrapText, type LucideIcon,
} from 'lucide-react'
import clsx from 'clsx'
import { ansiClass, ansiLines, stripAnsi, type AnsiSpan } from '../ansi'
import { Button, ButtonGroup, IconButton } from '../Button'
import { useDownload } from '../download'
import { TextInput } from '../Input'
import { MarkingTag } from '../MarkingBanner'
import { formatUtc } from '../time'

/* ---- Types --------------------------------------------------------------- */

/** How serious a line is. */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

/** One line of a run's log. */
export type LogLine = {
  /** When it was written. */
  at: Date
  level: LogLevel
  /** The message. May hold ANSI colour codes. */
  text: string
  /** The pipeline step that wrote it ("load", "validate"). */
  step?: string
}

export type LogViewerProps = {
  /** The lines so far, oldest first. While streaming, pass a longer array as lines arrive. */
  lines: LogLine[]
  /** The marking of the data the run read or wrote. Shown first in the header, and the first line of copies and downloads. */
  marking: string
  /** Heading: "Log of run 4812". Default "Log". */
  title?: string
  /** More lines may arrive: follows the tail and offers Pause. */
  streaming?: boolean
  /** The run's start, for relative times. Default: the first line's time. */
  startedAt?: Date
  /** Download file name. Default "run.log". */
  filename?: string
  /** Height of the lines area. Default 420. */
  height?: number | string
  /** Levels shown at first. Default all four. */
  defaultLevels?: LogLevel[]
  /** Times relative to the start ("+00:03.214") or absolute UTC ("09:00:03.214"). Default 'relative'. */
  defaultTime?: 'relative' | 'utc'
  /** Wrap long lines at first. Default false (scroll sideways). */
  defaultWrap?: boolean
  className?: string
}

/* ---- Pure helpers -------------------------------------------------------- */

const LEVELS: LogLevel[] = ['debug', 'info', 'warn', 'error']
const LEVEL: Record<LogLevel, { word: string; name: string; icon: LucideIcon; className: string }> = {
  debug: { word: 'DEBUG', name: 'Debug', icon: Bug, className: 'text-fg-subtle' },
  info: { word: 'INFO', name: 'Info', icon: Info, className: 'text-fg-muted' },
  warn: { word: 'WARN', name: 'Warnings', icon: TriangleAlert, className: 'text-warning-text' },
  error: { word: 'ERROR', name: 'Errors', icon: CircleAlert, className: 'text-danger-text' },
}

const LEVEL_WORDS: Record<string, LogLevel> = {
  TRACE: 'debug', DEBUG: 'debug', INFO: 'info', NOTICE: 'info', WARN: 'warn', WARNING: 'warn', ERROR: 'error', FATAL: 'error', CRITICAL: 'error',
}
const LINE = /^(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)\s+\[?(TRACE|DEBUG|INFO|NOTICE|WARN|WARNING|ERROR|FATAL|CRITICAL)\]?:?\s*(?:\[([^\]]+)\]\s?)?(.*)$/i

/**
 * Plain log text ("2026-12-06T09:00:00Z INFO [load] Reading drop") as lines.
 * Levels TRACE, NOTICE, WARNING, FATAL and CRITICAL map to the four levels; a
 * `[step]` after the level becomes `step`. A line without a timestamp (a stack
 * trace) continues the line before it: same time, level and step. A first
 * line starting with "# " (the marking line of a download) is skipped.
 */
export function parseLog(text: string): LogLine[] {
  const raw = text.replace(/\r\n?/g, '\n').split('\n')
  if (raw.length && raw[raw.length - 1] === '') raw.pop()
  if (raw.length && raw[0].startsWith('# ')) raw.shift()
  const out: LogLine[] = []
  const pending: string[] = []
  for (const line of raw) {
    const m = LINE.exec(line)
    const at = m ? new Date(m[1].replace(' ', 'T')) : null
    if (m && at && !Number.isNaN(at.getTime())) {
      for (const p of pending.splice(0)) out.push({ at, level: 'info', text: p })
      out.push({ at, level: LEVEL_WORDS[m[2].toUpperCase()], text: m[4], ...(m[3] ? { step: m[3] } : {}) })
    } else if (out.length) {
      const prev = out[out.length - 1]
      out.push({ at: prev.at, level: prev.level, text: line, ...(prev.step ? { step: prev.step } : {}) })
    } else pending.push(line)
  }
  for (const p of pending) out.push({ at: new Date(0), level: 'info', text: p })
  return out
}

/** A line as plain text, the way parseLog reads it back. */
function formatLine(l: LogLine) {
  return `${l.at.toISOString()} ${LEVEL[l.level].word}${l.step ? ` [${l.step}]` : ''} ${stripAnsi(l.text)}`
}

/** The whole log as text, the marking first. */
function logText(marking: string, lines: LogLine[]) {
  return [`# ${marking.replace(/[\r\n]+/g, ' ').trim().toUpperCase()}`, ...lines.map(formatLine)].join('\n') + '\n'
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

/** "+00:03.214", "+1:02:03.000". */
function relative(ms: number) {
  const sign = ms < 0 ? '−' : '+'
  const t = Math.abs(ms)
  const h = Math.floor(t / 3600000)
  const m = Math.floor((t % 3600000) / 60000)
  const s = Math.floor((t % 60000) / 1000)
  const rest = `${pad(m)}:${pad(s)}.${pad(t % 1000, 3)}`
  return `${sign}${h ? `${h}:` : ''}${rest}`
}

const utcTime = (d: Date) => d.toISOString().slice(11, 23)

const count = (n: number) => n.toLocaleString('en-GB')
const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`

/** Plain text of each line, cached so a stream of appends doesn't re-read old lines. */
const plainCache = new WeakMap<LogLine, string>()
function plainOf(l: LogLine) {
  let p = plainCache.get(l)
  if (p === undefined) plainCache.set(l, (p = stripAnsi(l.text)))
  return p
}

/** A line's styled spans, with matches of `query` wrapped in <mark>. */
function highlighted(text: string, query: string): ReactNode {
  const spans: AnsiSpan[] = ansiLines(text).flatMap((l, i) => (i ? [{ text: '\n' }, ...l] : l))
  const plain = spans.map((s) => s.text).join('')
  const ranges: [number, number][] = []
  if (query) {
    const hay = plain.toLowerCase()
    for (let i = hay.indexOf(query); i >= 0; i = hay.indexOf(query, i + query.length)) ranges.push([i, i + query.length])
  }
  const out: ReactNode[] = []
  let pos = 0
  let r = 0
  spans.forEach((s, si) => {
    const cls = ansiClass(s) || undefined
    let from = 0
    while (from < s.text.length) {
      const abs = pos + from
      while (r < ranges.length && ranges[r][1] <= abs) r++
      const range = ranges[r]
      if (range && range[0] <= abs) {
        const end = Math.min(s.text.length, range[1] - pos)
        out.push(<mark key={`${si}-${from}`} className={clsx('rounded-xs bg-warning-soft text-fg', cls)}>{s.text.slice(from, end)}</mark>)
        from = end
      } else {
        const end = Math.min(s.text.length, range ? range[0] - pos : s.text.length)
        out.push(cls ? <span key={`${si}-${from}`} className={cls}>{s.text.slice(from, end)}</span> : s.text.slice(from, end))
        from = end
      }
    }
    pos += s.text.length
  })
  return out
}

/* ---- Component ----------------------------------------------------------- */

/** How long the live region waits between "N new lines" announcements. */
const ANNOUNCE_EVERY = 10000
const ROW = 20

const typing = (t: EventTarget) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)

/**
 * A run's log: see the file comment. Keys (when focus is inside the viewer,
 * never global): / search, g top, G bottom, e next error, E previous error,
 * n and N next and previous match.
 */
export function LogViewer({
  lines, marking, title = 'Log', streaming = false, startedAt, filename = 'run.log', height = 420,
  defaultLevels = LEVELS, defaultTime = 'relative', defaultWrap = false, className,
}: LogViewerProps) {
  const [levels, setLevels] = useState<ReadonlySet<LogLevel>>(() => new Set(defaultLevels))
  const [query, setQuery] = useState('')
  const [matchPos, setMatchPos] = useState(0)
  const [time, setTime] = useState(defaultTime)
  const [wrap, setWrap] = useState(defaultWrap)
  const [paused, setPaused] = useState(false)
  const [pinned, setPinned] = useState(true)
  const [seen, setSeen] = useState(lines.length)
  const [current, setCurrent] = useState<number | null>(null)
  const [announce, setAnnounce] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const start = startedAt ?? lines[0]?.at
  const following = streaming && pinned && !paused

  /* What is shown: line indices that pass the level filter. */
  const visible = useMemo(() => {
    const out: number[] = []
    for (let i = 0; i < lines.length; i++) if (levels.has(lines[i].level)) out.push(i)
    return out
  }, [lines, levels])
  const counts = useMemo(() => {
    const c: Record<LogLevel, number> = { debug: 0, info: 0, warn: 0, error: 0 }
    for (const l of lines) c[l.level]++
    return c
  }, [lines])
  const q = query.trim().toLowerCase()
  const matches = useMemo(() => (q ? visible.filter((i) => plainOf(lines[i]).toLowerCase().includes(q)) : []), [q, visible, lines])

  const virtualizer = useVirtualizer({
    count: visible.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW,
    getItemKey: (i) => visible[i],
    overscan: 20,
    // jsdom and unwrapped rows report no height: keep the estimate.
    measureElement: (el) => (wrap ? el.getBoundingClientRect().height || ROW : ROW),
  })
  useEffect(() => { virtualizer.measure() }, [wrap, virtualizer])

  /** Scroll a line (by its index in `lines`) into view and make it current. */
  const goTo = useCallback((abs: number, align: 'center' | 'start' | 'end' = 'center') => {
    const pos = visible.indexOf(abs)
    if (pos < 0) return
    setCurrent(abs)
    setPinned(false)
    virtualizer.scrollToIndex(pos, { align })
  }, [visible, virtualizer])

  const toLatest = useCallback(() => {
    setPinned(true)
    setPaused(false)
    setSeen(lines.length)
    setCurrent(null)
    if (visible.length) virtualizer.scrollToIndex(visible.length - 1, { align: 'end' })
  }, [lines.length, visible.length, virtualizer])

  /* Follow the tail as lines arrive. */
  useEffect(() => {
    if (!following) return
    setSeen(lines.length)
    if (visible.length) virtualizer.scrollToIndex(visible.length - 1, { align: 'end' })
  }, [following, lines.length, visible.length, virtualizer])

  const unseen = Math.max(0, lines.length - seen)

  /* Announce new lines sparingly: at most once every ten seconds, with any errors among them. */
  const pending = useRef({ lines: 0, errors: 0, last: lines.length, timer: undefined as ReturnType<typeof setTimeout> | undefined })
  useEffect(() => {
    const p = pending.current
    if (lines.length <= p.last) { p.last = lines.length; return }
    for (let i = p.last; i < lines.length; i++) if (lines[i].level === 'error') p.errors++
    p.lines += lines.length - p.last
    p.last = lines.length
    if (p.timer) return
    p.timer = setTimeout(() => {
      setAnnounce(`${plural(p.lines, 'new line')}${p.errors ? `, ${plural(p.errors, 'error')}` : ''}`)
      p.lines = 0
      p.errors = 0
      p.timer = undefined
    }, ANNOUNCE_EVERY)
  }, [lines])
  useEffect(() => () => clearTimeout(pending.current.timer), [])
  const wasStreaming = useRef(streaming)
  useEffect(() => {
    if (wasStreaming.current && !streaming) setAnnounce(`Log complete: ${plural(lines.length, 'line')}`)
    wasStreaming.current = streaming
  }, [streaming, lines.length])

  /* Search moves to the first match as you type. */
  useEffect(() => {
    setMatchPos(0)
    if (matches.length) goTo(matches[0])
    // Only when the query changes, not on every appended line.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  const step = (dir: 1 | -1) => {
    if (!matches.length) return
    const next = (matchPos + dir + matches.length) % matches.length
    setMatchPos(next)
    goTo(matches[next])
  }

  const errorLines = useMemo(() => lines.reduce<number[]>((a, l, i) => (l.level === 'error' && a.push(i), a), []), [lines])
  // After the level filter changes, scroll once the row is in the list (goTo reads the new list).
  const goToRef = useRef(goTo)
  goToRef.current = goTo
  const jumpError = (which: 'first' | 'next' | 'prev') => {
    if (!errorLines.length) { setAnnounce('No errors in this log'); return }
    const from = current ?? -1
    const abs =
      which === 'first' ? errorLines[0] :
      which === 'next' ? (errorLines.find((i) => i > from) ?? errorLines[0]) :
      ([...errorLines].reverse().find((i) => i < from) ?? errorLines[errorLines.length - 1])
    if (levels.has('error')) goTo(abs)
    else {
      setLevels((s) => new Set([...s, 'error']))
      setCurrent(abs)
      setPinned(false)
      requestAnimationFrame(() => goToRef.current(abs))
    }
    setAnnounce(`Error at line ${count(abs + 1)}: ${plainOf(lines[abs])}`)
  }

  const onScroll = () => {
    const el = scrollRef.current
    if (!el) return
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 8
    if (atBottom !== pinned) setPinned(atBottom)
    if (atBottom) setSeen(lines.length)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
    const k = e.key
    if (k === '/') { e.preventDefault(); searchRef.current?.focus(); return }
    if (k === 'g') { e.preventDefault(); if (visible.length) goTo(visible[0], 'start'); return }
    if (k === 'G') { e.preventDefault(); toLatest(); return }
    if (k === 'e') { e.preventDefault(); jumpError('next'); return }
    if (k === 'E') { e.preventDefault(); jumpError('prev'); return }
    if (k === 'n' && matches.length) { e.preventDefault(); step(1); return }
    if (k === 'N' && matches.length) { e.preventDefault(); step(-1) }
  }

  const copyAll = () => {
    void navigator.clipboard?.writeText(logText(marking, lines)).catch(() => undefined)
    setAnnounce(`Copied ${plural(lines.length, 'line')}`)
  }
  const downloads = useDownload()
  const download = () => {
    void downloads.save(filename, logText(marking, lines), 'text/plain;charset=utf-8').then((r) => { if (!r.error) setAnnounce(`Downloaded ${filename}`) })
  }

  const toggleLevel = (l: LogLevel) => setLevels((s) => {
    const next = new Set(s)
    if (next.has(l)) next.delete(l)
    else next.add(l)
    return next
  })

  const items = virtualizer.getVirtualItems()

  return (
    <section
      aria-label={title}
      onKeyDown={onKeyDown}
      className={clsx('flex min-w-0 flex-col rounded-sm border border-line bg-surface-1', className)}
    >
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line px-2 py-1.5">
        <MarkingTag marking={marking} />
        <h3 className="text-xs font-semibold text-fg">{title}</h3>
        <span className="text-2xs text-fg-muted">
          {plural(lines.length, 'line')}
          {counts.warn > 0 && <>, {plural(counts.warn, 'warning')}</>}
          {counts.error > 0 && <>, {plural(counts.error, 'error')}</>}
          {start && start.getTime() > 0 && <>. Started {formatUtc(start, { time: true, seconds: true })}</>}
        </span>
        <span className="flex-1" />
        {streaming && (
          <span className="inline-flex items-center gap-1 text-2xs text-fg-muted">
            {following ? <><Radio size={12} aria-hidden className="text-success-text" />Live, following</> : paused ? <><Pause size={12} aria-hidden />Paused</> : <><Radio size={12} aria-hidden />Live</>}
          </span>
        )}
        {streaming && (paused
          ? <Button size="sm" variant="secondary" icon={Play} onClick={toLatest}>Resume</Button>
          : <Button size="sm" variant="secondary" icon={Pause} onClick={() => setPaused(true)}>Pause</Button>)}
        <IconButton size="sm" label="Copy all lines" icon={Copy} onClick={copyAll} disabled={!lines.length} />
        {!downloads.off && <IconButton size="sm" label={`Download ${filename}`} icon={Download} onClick={download} disabled={!lines.length} />}
      </header>
      {downloads.alert && <div className="border-b border-line px-2 py-1.5">{downloads.alert}</div>}

      <div className="flex flex-wrap items-center gap-2 border-b border-line px-2 py-1.5" role="toolbar" aria-label="Log view">
        <ButtonGroup>
          {LEVELS.map((l) => {
            const L = LEVEL[l]
            return (
              <Button key={l} size="sm" variant="secondary" icon={L.icon} active={levels.has(l)} onClick={() => toggleLevel(l)} aria-label={`${L.name}, ${count(counts[l])}`}>
                <span aria-hidden>{L.name} {count(counts[l])}</span>
              </Button>
            )
          })}
        </ButtonGroup>
        <TextInput
          size="sm"
          ref={searchRef}
          aria-label="Search the log"
          placeholder="Search  /"
          leftIcon={Search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1) }
            if (e.key === 'Escape') {
              if (query) { e.preventDefault(); setQuery('') }
              else scrollRef.current?.focus()
            }
          }}
          className="w-56 max-w-full"
          rightElement={q ? (
            <>
              <span className="px-1 text-2xs text-fg-muted tabular-nums" aria-live="polite">
                {matches.length ? `${count(matchPos + 1)} of ${count(matches.length)}` : 'No matches'}
              </span>
              <IconButton size="sm" label="Previous match" icon={ChevronUp} onClick={() => step(-1)} disabled={!matches.length} tooltip={false} />
              <IconButton size="sm" label="Next match" icon={ChevronDown} onClick={() => step(1)} disabled={!matches.length} tooltip={false} />
            </>
          ) : undefined}
        />
        <Button size="sm" variant="minimal" icon={CircleAlert} onClick={() => jumpError('first')} disabled={!errorLines.length}>First error</Button>
        <span className="flex-1" />
        <ButtonGroup>
          <Button size="sm" variant="secondary" active={time === 'relative'} onClick={() => setTime('relative')}>Relative</Button>
          <Button size="sm" variant="secondary" active={time === 'utc'} onClick={() => setTime('utc')}>UTC</Button>
        </ButtonGroup>
        <Button size="sm" variant="secondary" icon={WrapText} active={wrap} onClick={() => setWrap((w) => !w)}>Wrap</Button>
      </div>

      <div className="relative">
        <div
          ref={scrollRef}
          role="region"
          aria-label={`${title}, lines`}
          tabIndex={0}
          onScroll={onScroll}
          className="overflow-auto font-mono text-xs leading-5 focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-focus"
          style={{ height }}
        >
          {visible.length === 0 ? (
            <p className="p-3 font-sans text-fg-muted">{lines.length ? 'No lines at the chosen levels.' : streaming ? 'Waiting for the first line.' : 'This log is empty.'}</p>
          ) : (
            <div role="list" aria-label={title} className={clsx('relative', wrap ? 'w-full' : 'w-max min-w-full')} style={{ height: virtualizer.getTotalSize() }}>
              {items.map((v) => {
                const abs = visible[v.index]
                const l = lines[abs]
                const L = LEVEL[l.level]
                const isCurrent = abs === current
                return (
                  <div
                    key={v.key}
                    role="listitem"
                    aria-posinset={v.index + 1}
                    aria-setsize={visible.length}
                    aria-current={isCurrent || undefined}
                    data-index={v.index}
                    data-line={abs + 1}
                    ref={virtualizer.measureElement}
                    className={clsx(
                      'absolute left-0 flex w-full gap-2 border-l-2 pr-2 pl-1',
                      isCurrent ? 'border-primary bg-surface-active' : 'border-transparent hover:bg-surface-hover',
                    )}
                    style={{ transform: `translateY(${v.start}px)` }}
                  >
                    <time dateTime={l.at.toISOString()} title={formatUtc(l.at, { time: true, seconds: true })} className="shrink-0 text-fg-subtle tabular-nums">
                      {time === 'utc' || !start ? utcTime(l.at) : relative(l.at.getTime() - start.getTime())}
                    </time>
                    <span className={clsx('inline-flex w-14 shrink-0 items-center gap-1 font-semibold', L.className)}>
                      <L.icon size={12} aria-hidden className="shrink-0" />{L.word}
                    </span>
                    {l.step && <span className="shrink-0 text-fg-muted">[{l.step}]</span>}
                    <span className={clsx('min-w-0 text-fg', wrap ? 'break-all whitespace-pre-wrap' : 'whitespace-pre')}>{highlighted(l.text, q)}</span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
        {!following && unseen > 0 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center">
            <Button size="sm" intent="primary" icon={ArrowDownToLine} onClick={toLatest} className="pointer-events-auto shadow-elevation-2">
              {plural(unseen, 'new line')}, jump to latest
            </Button>
          </div>
        )}
      </div>
      <div role="status" aria-live="polite" className="sr-only">{announce}</div>
    </section>
  )
}
