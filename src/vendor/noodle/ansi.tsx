import { Fragment, type ReactNode } from 'react'
import clsx from 'clsx'

/**
 * Terminal text: ANSI colour codes and the carriage return (\r) and backspace
 * (\b) that progress bars use to redraw a line. Kernels send both in streams
 * and tracebacks.
 *
 * - foldConsole folds \r, \b and "erase line" the way a terminal does, keeping
 *   the colour codes, so a progress bar that redrew itself 10,000 times is one
 *   line. Its result folds to itself, and it keeps where the cursor was, so a
 *   chunk that ends in \r still redraws the line when the next chunk arrives
 *   (joinStream).
 * - ansiLines reads the text into lines of styled spans; AnsiText draws them.
 *
 * Colours map to Noodle tokens, so they meet WCAG AA in both themes: red is
 * danger-text, green success-text, yellow warning-text, blue primary-text,
 * magenta and cyan are mixes of those (in OKLCH), black and bright white are
 * fg, white is fg-muted and bright black (grey) is fg-subtle. Bright colours
 * are their normal colour; bold is bold. Background colours, 256-colour and
 * true-colour codes are read and ignored, so text keeps its contrast.
 */

/** One of the 16 terminal colours. */
export type AnsiColour =
  | 'black' | 'red' | 'green' | 'yellow' | 'blue' | 'magenta' | 'cyan' | 'white'
  | 'bright-black' | 'bright-red' | 'bright-green' | 'bright-yellow' | 'bright-blue' | 'bright-magenta' | 'bright-cyan' | 'bright-white'

/** A run of text in one style. */
export type AnsiSpan = { text: string; colour?: AnsiColour; bold?: boolean; dim?: boolean; italic?: boolean; underline?: boolean }

/** The 16 terminal colours in SGR order (30-37, then 90-97). */
export const ANSI_COLOURS: AnsiColour[] = [
  'black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white',
  'bright-black', 'bright-red', 'bright-green', 'bright-yellow', 'bright-blue', 'bright-magenta', 'bright-cyan', 'bright-white',
]

// A pen is the style as a number: colour index + 1 in the low 5 bits (0 = default), then flags.
const COLOUR = 0b11111
const BOLD = 1 << 5
const DIM = 1 << 6
const ITALIC = 1 << 7
const UNDERLINE = 1 << 8

/** Apply one SGR (ESC[…m) parameter list to a pen. */
function sgr(pen: number, params: string): number {
  const ps = params === '' ? [0] : params.split(/[;:]/).map((p) => (p === '' ? 0 : Number(p)))
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i]
    if (p === 0) pen = 0
    else if (p === 1) pen |= BOLD
    else if (p === 2) pen |= DIM
    else if (p === 3) pen |= ITALIC
    else if (p === 4) pen |= UNDERLINE
    else if (p === 22) pen &= ~(BOLD | DIM)
    else if (p === 23) pen &= ~ITALIC
    else if (p === 24) pen &= ~UNDERLINE
    else if (p >= 30 && p <= 37) pen = (pen & ~COLOUR) | (p - 29)
    else if (p >= 90 && p <= 97) pen = (pen & ~COLOUR) | (p - 81)
    else if (p === 39) pen &= ~COLOUR
    else if (p === 38 || p === 48) {
      // 256-colour (5;n) and true colour (2;r;g;b). The first 16 of 256 are the terminal colours; the rest are left at the default.
      if (ps[i + 1] === 5) {
        const n = ps[i + 2]
        if (p === 38) pen = (pen & ~COLOUR) | (n >= 0 && n < 16 ? n + 1 : 0)
        i += 2
      } else if (ps[i + 1] === 2) i += 4
    }
  }
  return pen
}

/** The SGR sequence that sets exactly this pen. */
function penCode(pen: number): string {
  let s = '\x1b[0'
  if (pen & BOLD) s += ';1'
  if (pen & DIM) s += ';2'
  if (pen & ITALIC) s += ';3'
  if (pen & UNDERLINE) s += ';4'
  const c = pen & COLOUR
  if (c) s += `;${c <= 8 ? 29 + c : 81 + c}`
  return s + 'm'
}

/* ---- The terminal ------------------------------------------------------------ */

type Seg = { t: string; p: number }
/**
 * A line starts as runs of one pen, which is cheap to append to. The first
 * overwrite or erase turns it into one entry per character, changed in place
 * from then on, so a line of backspaces costs its length and not its square
 * (FB-305). A missing entry is a blank.
 */
type Line = { segs: Seg[]; len: number; cells?: Cells }
/** `blankTo`: every character before it is already blank. */
type Cells = { chars: string[]; pens: number[]; blankTo: number }

const codePoints = (s: string) => {
  let n = 0
  for (const _ of s) n++
  return n
}

function append(line: Line, text: string, pen: number) {
  const last = line.segs[line.segs.length - 1]
  if (last && last.p === pen) last.t += text
  else line.segs.push({ t: text, p: pen })
}

function cellsOf(line: Line): Cells {
  if (line.cells) return line.cells
  const chars: string[] = []
  const pens: number[] = []
  for (const s of line.segs) for (const ch of s.t) { chars.push(ch); pens.push(s.p) }
  line.segs = []
  return (line.cells = { chars, pens, blankTo: 0 })
}

/** The line's runs, once everything is written. */
function settle(line: Line) {
  const { cells } = line
  if (!cells) return
  line.cells = undefined
  for (let i = 0; i < line.len; i++) append(line, cells.chars[i] ?? ' ', cells.pens[i] ?? 0)
}

/** Write text at the cursor: append at the end, overwrite before it, pad with spaces past it. */
function write(line: Line, pos: number, text: string, pen: number): number {
  if (!line.cells && pos === line.len) {
    append(line, text, pen)
    return (line.len += codePoints(text))
  }
  const c = cellsOf(line)
  c.blankTo = Math.min(c.blankTo, pos)
  for (const ch of text) { c.chars[pos] = ch; c.pens[pos] = pen; pos++ }
  line.len = Math.max(line.len, pos)
  return pos
}

function erase(line: Line, pos: number, mode: number) {
  const c = cellsOf(line)
  if (mode === 0 || mode === 2) {
    line.len = mode === 2 ? 0 : Math.min(line.len, pos)
    c.chars.length = Math.min(c.chars.length, line.len)
    c.pens.length = c.chars.length
    if (c.blankTo >= line.len) c.blankTo = Infinity
  } else if (mode === 1) {
    const end = Math.min(pos + 1, line.len)
    for (let i = c.blankTo; i < end; i++) { c.chars[i] = ' '; c.pens[i] = 0 }
    c.blankTo = Math.max(c.blankTo, end)
  }
}

type Screen = { lines: Line[]; pos: number; pen: number }

// ESC sequences (CSI with its parameters, OSC up to its terminator, any other two-byte escape), line controls, or plain text.
const TOKEN = /\x1b\[([0-9;:?<=>]*)[ -/]*([@-~])|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|\x1b[@-Z\\-_]?|\r|\n|\x08|[^\x1b\r\n\x08]+/g

/** Run text through a terminal that starts with this pen. */
function run(text: string, pen = 0): Screen {
  const lines: Line[] = [{ segs: [], len: 0 }]
  let line = lines[0]
  let pos = 0
  TOKEN.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = TOKEN.exec(text))) {
    const tok = m[0]
    const ch = tok.charCodeAt(0)
    if (ch === 0x1b) {
      if (m[2] === 'm') pen = sgr(pen, m[1] ?? '')
      else if (m[2] === 'K') erase(line, pos, Number(m[1] || 0))
      continue
    }
    if (tok === '\n') {
      line = { segs: [], len: 0 }
      lines.push(line)
      pos = 0
    } else if (tok === '\r') pos = 0
    else if (tok === '\x08') pos = Math.max(0, pos - 1)
    else pos = write(line, pos, tok, pen)
  }
  lines.forEach(settle)
  return { lines, pos, pen }
}

/** The pen after reading every colour code in the text (cheap: no layout). */
function penAfter(text: string, pen = 0): number {
  const re = /\x1b\[([0-9;:]*)m/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) pen = sgr(pen, m[1])
  return pen
}

function serialise({ lines, pos, pen }: Screen, pen0: number): string {
  let out = ''
  let cur = pen0
  lines.forEach((line, i) => {
    if (i) out += '\n'
    for (const s of line.segs) {
      if (s.p !== cur) {
        out += penCode(s.p)
        cur = s.p
      }
      out += s.t
    }
  })
  if (pen !== cur) out += penCode(pen)
  // Keep the cursor, so the next chunk carries on where this one stopped.
  const last = lines[lines.length - 1]
  if (pos < last.len) out += pos === 0 ? '\r' : '\x08'.repeat(last.len - pos)
  return out
}

const NEEDS_FOLD = /[\r\x08]|\x1b\[[0-2]?K/

/**
 * Fold \r (back to the start of the line), \b (one back) and ESC[K (erase
 * line) the way a terminal does, keeping colour codes. Text without them is
 * returned as it is. The result folds to itself.
 */
export function foldConsole(text: string): string {
  if (!NEEDS_FOLD.test(text)) return text
  return serialise(run(text), 0)
}

/**
 * One stream's text with the next chunk added, folded: a chunk that starts
 * with \r redraws the last line, as in a terminal. Only the last line is
 * re-read, so a long stream joins in time proportional to the chunk.
 */
export function joinStream(prev: string, next: string): string {
  const cut = prev.lastIndexOf('\n') + 1
  const tail = prev.slice(cut)
  if (!NEEDS_FOLD.test(next) && !NEEDS_FOLD.test(tail)) return prev + next
  const head = prev.slice(0, cut)
  const pen0 = head.includes('\x1b') ? penAfter(head) : 0
  return head + serialise(run(tail + next, pen0), pen0)
}

/** Remove ANSI escape codes (colours, cursor moves, titles). Leaves \r and \b. */
export function stripAnsi(text: string): string {
  return text.replace(/\x1b\[[0-9;:?<=>]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|\x1b[@-Z\\-_]?/g, '')
}

function spanOf(t: string, pen: number): AnsiSpan {
  const s: AnsiSpan = { text: t }
  const c = pen & COLOUR
  if (c) s.colour = ANSI_COLOURS[c - 1]
  if (pen & BOLD) s.bold = true
  if (pen & DIM) s.dim = true
  if (pen & ITALIC) s.italic = true
  if (pen & UNDERLINE) s.underline = true
  return s
}

/**
 * Text as a terminal shows it: lines of styled spans, with \r and \b folded.
 * A final newline doesn't make an empty last line.
 */
export function ansiLines(text: string): AnsiSpan[][] {
  if (!/[\x1b\r\x08]/.test(text)) {
    const lines = text.split('\n')
    if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
    return lines.map((l) => (l ? [{ text: l }] : []))
  }
  const { lines } = run(text)
  if (lines.length > 1 && lines[lines.length - 1].len === 0) lines.pop()
  return lines.map((l) => l.segs.map((s) => spanOf(s.t, s.p)))
}

/* ---- Drawing ------------------------------------------------------------------ */

/*
 * Each colour is a text token, or (magenta, cyan) an OKLCH mix of two text
 * tokens, which lands between them in lightness and so keeps their contrast.
 * Checked in every brand and theme by src/ds/__tests__/ansi.test.ts.
 */
const MAGENTA = 'text-[color:color-mix(in_oklch,var(--danger-text),var(--primary-text))]'
const CYAN = 'text-[color:color-mix(in_oklch,var(--success-text),var(--primary-text))]'
const COLOUR_CLASS: Record<AnsiColour, string> = {
  black: 'text-fg', red: 'text-danger-text', green: 'text-success-text', yellow: 'text-warning-text',
  blue: 'text-primary-text', magenta: MAGENTA, cyan: CYAN, white: 'text-fg-muted',
  'bright-black': 'text-fg-subtle', 'bright-red': 'text-danger-text', 'bright-green': 'text-success-text', 'bright-yellow': 'text-warning-text',
  'bright-blue': 'text-primary-text', 'bright-magenta': MAGENTA, 'bright-cyan': CYAN, 'bright-white': 'text-fg',
}

/** The token classes for a span's style ('' for plain text). */
export function ansiClass(s: Omit<AnsiSpan, 'text'>): string {
  return clsx(
    s.colour ? COLOUR_CLASS[s.colour] : s.dim && 'text-fg-muted',
    s.bold && 'font-bold',
    s.italic && 'italic',
    s.underline && 'underline',
  )
}

/** One line of spans. */
export function AnsiLine({ spans }: { spans: AnsiSpan[] }): ReactNode {
  return spans.map((s, i) => {
    const cls = ansiClass(s)
    return cls ? <span key={i} className={cls}>{s.text}</span> : <Fragment key={i}>{s.text}</Fragment>
  })
}

/**
 * Terminal text drawn with token colours, \r and \b folded. Put it inside a
 * `<pre>` (or anything with white-space: pre-wrap).
 */
export function AnsiText({ text }: { text: string }) {
  const lines = ansiLines(text)
  return (
    <>
      {lines.map((l, i) => (
        <Fragment key={i}>
          {i > 0 && '\n'}
          <AnsiLine spans={l} />
        </Fragment>
      ))}
    </>
  )
}
