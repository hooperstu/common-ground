/**
 * A terminal screen model: what a shell and the programs it runs draw, kept
 * as rows of styled cells. Noodle's `Terminal` draws any `TerminalModel`; this
 * file ships one (`createTerminalScreen`) so an app only has to feed it bytes.
 *
 * It understands the part of xterm that bash, readline, less, top, vim and
 * pagers use:
 *
 * - printing with auto-wrap, CR, LF (also VT, FF), BS, TAB (stops every 8)
 * - cursor movement (CSI A B C D E F G H f d e a ` I Z, ESC 7/8, CSI s/u)
 * - erase in line and display (CSI K, J incl. 3 = scrollback, X)
 * - insert and delete characters and lines (CSI @ P L M), repeat (CSI b)
 * - scroll region (DECSTBM, CSI r), index and reverse index, CSI S/T
 * - the alternate screen (?47, ?1047, ?1049), origin (?6), auto-wrap (?7),
 *   cursor visibility (?25), application cursor keys (DECCKM, ?1), bracketed
 *   paste (?2004), insert mode (4), cursor shape (DECSCUSR, CSI Ps SP q)
 * - SGR: bold, dim, italic, underline, inverse, hidden, strike, and 16, 256
 *   and true colours
 * - the DEC line-drawing set (ESC ( 0), window title (OSC 0 and 2), device
 *   status and attributes (CSI 5n, 6n, c) answered through `onReply`
 *
 * Colours are never kept as raw values. 256-colour and true-colour codes are
 * snapped to the nearest of the 16 terminal colours (by hue, or by lightness
 * for greys), and the 16 map to Noodle tokens that pass contrast in every
 * brand and theme (see `Terminal`).
 *
 * Not handled, on purpose: reflowing wrapped lines on resize (lines are cut
 * or padded), double-width characters (each code point is one cell), mouse
 * reporting, and tab stops other than every 8 columns.
 */

/** The style of a cell. Colours are the 16 terminal colours, 0-15 (0 black … 7 white, 8-15 bright). */
export type TerminalStyle = {
  fg?: number
  bg?: number
  bold?: boolean
  dim?: boolean
  italic?: boolean
  underline?: boolean
  inverse?: boolean
  strike?: boolean
  hidden?: boolean
}

/** One character cell. `ch` is one code point (a space when blank). */
export type TerminalCell = { ch: string; style: TerminalStyle }

/** A row of cells. `wrapped`: the text carries on in the next row (auto-wrap), so copying joins them. */
export type TerminalLine = { cells: TerminalCell[]; wrapped?: boolean }

/** The modes a program sets that change how the terminal draws or what keys send. */
export type TerminalModes = {
  /** DECCKM (CSI ?1h): arrow keys send ESC O A rather than ESC [ A. */
  applicationCursor: boolean
  /** CSI ?2004h: pasted text is wrapped in ESC [200~ … ESC [201~. */
  bracketedPaste: boolean
  /** The alternate screen (full-screen programs): there is no scrollback while it is shown. */
  alternate: boolean
  /** CSI ?25h / ?25l. */
  cursorVisible: boolean
  /** Set by the program (DECSCUSR); the Terminal's `cursor` prop wins when given. */
  cursorShape?: 'block' | 'bar' | 'underline'
}

/**
 * What `Terminal` draws. Implement it to feed the component from your own
 * screen model; `createTerminalScreen` returns one.
 *
 * Lines are numbered from the oldest scrollback line (0) to the last screen
 * row (`scrollbackLength + rows - 1`).
 */
export interface TerminalModel {
  readonly rows: number
  readonly cols: number
  /** Goes up on every change; `Terminal` redraws when it does. */
  readonly version: number
  /** Lines above the screen the person can scroll back to (0 on the alternate screen). */
  readonly scrollbackLength: number
  /** Lines dropped from the start of the scrollback so far, so a selection stays put as old lines go. */
  readonly dropped?: number
  /** Scrollback line, then screen row. */
  line(index: number): TerminalLine | undefined
  /** The cursor, on the screen (row 0 is the top screen row). */
  readonly cursor: { row: number; col: number }
  readonly modes: TerminalModes
  /** Called by `Terminal` when its box changes size. */
  resize(size: { rows: number; cols: number }): void
  /** Called on every change; returns an unsubscribe. */
  subscribe(listener: () => void): () => void
}

export type TerminalScreenOptions = {
  rows?: number
  cols?: number
  /** Lines kept above the screen. Default 1000. */
  scrollback?: number
  /** Answers the program asks for (cursor position, device attributes): send them back to it. */
  onReply?: (bytes: string) => void
}

/** The model Noodle ships: feed it the program's output with `write`. */
export interface TerminalScreen extends TerminalModel {
  /** Bytes (UTF-8, split anywhere) or text from the program. */
  write(data: string | Uint8Array): void
  /** Back to a blank screen (RIS), keeping the size and the scrollback. */
  reset(): void
  /** The window title the program set (OSC 0 or 2). */
  readonly title: string
}

/* ---- Pens: a style as a number, interned -------------------------------------- */

const FG = 0x1f // colour + 1, 0 = default
const BG_SHIFT = 5
const BG = 0x1f << BG_SHIFT
const BOLD = 1 << 10
const DIM = 1 << 11
const ITALIC = 1 << 12
const UNDERLINE = 1 << 13
const INVERSE = 1 << 14
const STRIKE = 1 << 15
const HIDDEN = 1 << 16

const styles = new Map<number, TerminalStyle>()
function styleOf(pen: number): TerminalStyle {
  let s = styles.get(pen)
  if (s) return s
  const o: TerminalStyle = {}
  if (pen & FG) o.fg = (pen & FG) - 1
  if (pen & BG) o.bg = ((pen & BG) >> BG_SHIFT) - 1
  if (pen & BOLD) o.bold = true
  if (pen & DIM) o.dim = true
  if (pen & ITALIC) o.italic = true
  if (pen & UNDERLINE) o.underline = true
  if (pen & INVERSE) o.inverse = true
  if (pen & STRIKE) o.strike = true
  if (pen & HIDDEN) o.hidden = true
  s = Object.freeze(o)
  styles.set(pen, s)
  return s
}

/* ---- Colour snapping ------------------------------------------------------------ */

/**
 * The nearest of the 16 terminal colours (0-15) to a 24-bit colour. Greys go
 * by lightness (black, bright black, white, bright white); colours by hue
 * (orange counts as yellow), bright when light. The Terminal draws the 16 as
 * tokens, so a true colour is never painted as itself.
 */
export function snapTerminalColour(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  const chroma = max - min
  const light = (max + min) / 2
  if (chroma < 48) return light < 64 ? 0 : light < 160 ? 8 : light < 224 ? 7 : 15
  let h: number
  if (max === r) h = ((g - b) / chroma) % 6
  else if (max === g) h = (b - r) / chroma + 2
  else h = (r - g) / chroma + 4
  h = (h * 60 + 360) % 360
  const base = h < 20 || h >= 330 ? 1 : h < 75 ? 3 : h < 165 ? 2 : h < 200 ? 6 : h < 260 ? 4 : 5
  return light > 160 ? base + 8 : base
}

const CUBE = [0, 95, 135, 175, 215, 255]
/** A 256-colour index as one of the 16: 0-15 as they are, the colour cube and grey ramp snapped. */
function snap256(n: number): number {
  if (!(n >= 0 && n <= 255)) return -1
  if (n < 16) return n
  if (n >= 232) {
    const v = 8 + (n - 232) * 10
    return snapTerminalColour(v, v, v)
  }
  const i = n - 16
  return snapTerminalColour(CUBE[Math.floor(i / 36)], CUBE[Math.floor(i / 6) % 6], CUBE[i % 6])
}

/* ---- DEC special graphics (line drawing) ---------------------------------------- */

const DEC_GRAPHICS: Record<string, string> = {
  '`': '◆', a: '▒', f: '°', g: '±', j: '┘', k: '┐', l: '┌', m: '└', n: '┼', o: '⎺', p: '⎻', q: '─', r: '⎼', s: '⎽',
  t: '├', u: '┤', v: '┴', w: '┬', x: '│', y: '≤', z: '≥', '{': 'π', '|': '≠', '}': '£', '~': '·',
}

/* ---- The screen ------------------------------------------------------------------ */

const S = { Ground: 0, Esc: 1, Csi: 2, Str: 3, StrEsc: 4, Skip1: 5, Charset: 6 } as const

class Screen implements TerminalScreen {
  rows: number
  cols: number
  version = 0
  dropped = 0
  title = ''
  cursor = { row: 0, col: 0 }
  modes: TerminalModes = { applicationCursor: false, bracketedPaste: false, alternate: false, cursorVisible: true }

  private max: number
  private onReply?: (bytes: string) => void
  private sb: TerminalLine[] = []
  private grid: TerminalLine[]
  private main: TerminalLine[] | null = null
  private pen = 0
  private saved = { row: 0, col: 0, pen: 0 }
  private top = 0
  private bottom: number
  private wrapPending = false
  private autowrap = true
  private origin = false
  private insert = false
  private state: number = S.Ground
  private params = ''
  private inter = ''
  private str = ''
  private strKind = ''
  private charsetSlot = 0
  private g = ['B', 'B']
  private gl = 0
  private last = ''
  private decoder = new TextDecoder()
  private listeners = new Set<() => void>()

  constructor(o: TerminalScreenOptions) {
    this.rows = Math.max(1, Math.floor(o.rows ?? 24))
    this.cols = Math.max(1, Math.floor(o.cols ?? 80))
    this.max = Math.max(0, o.scrollback ?? 1000)
    this.onReply = o.onReply
    this.bottom = this.rows - 1
    this.grid = this.blankRows(this.rows)
  }

  get scrollbackLength() { return this.modes.alternate ? 0 : this.sb.length }

  line(i: number): TerminalLine | undefined {
    const n = this.scrollbackLength
    return i < n ? this.sb[i] : this.grid[i - n]
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  private changed() {
    this.version++
    for (const fn of this.listeners) fn()
  }

  write(data: string | Uint8Array) {
    const text = typeof data === 'string' ? data : this.decoder.decode(data, { stream: true })
    if (!text) return
    for (const ch of text) this.feed(ch)
    this.changed()
  }

  reset() {
    this.hardReset()
    this.changed()
  }

  resize({ rows, cols }: { rows: number; cols: number }) {
    rows = Math.max(1, Math.floor(rows))
    cols = Math.max(1, Math.floor(cols))
    if (rows === this.rows && cols === this.cols) return
    this.cols = cols // new blank lines take the new width
    const fitCols = (l: TerminalLine) => {
      if (l.cells.length > cols) l.cells.length = cols
      while (l.cells.length < cols) l.cells.push(this.blank(0))
    }
    const fitRows = (g: TerminalLine[], isMain: boolean, cursorRow: number): [TerminalLine[], number] => {
      if (g.length > rows) {
        // Drop blank rows below the cursor first, then rows off the top (to the scrollback on the main screen).
        while (g.length > rows && g.length - 1 > cursorRow && isBlank(g[g.length - 1])) g.pop()
        const drop = g.length - rows
        if (drop > 0) {
          const gone = g.splice(0, drop)
          if (isMain) this.pushScrollback(gone)
          cursorRow -= drop
        }
      } else if (g.length < rows) {
        // Bring lines back from the scrollback, as xterm does, then pad.
        if (isMain) {
          const back = Math.min(rows - g.length, this.sb.length)
          if (back) {
            g.unshift(...this.sb.splice(this.sb.length - back, back))
            cursorRow += back
          }
        }
        while (g.length < rows) g.push(this.blankLine(0))
      }
      return [g, Math.max(0, cursorRow)]
    }
    for (const l of this.sb) if (l.cells.length > cols) l.cells.length = cols
    if (this.main) {
      for (const l of this.main) fitCols(l)
      ;[this.main] = fitRows(this.main, true, this.saved.row)
      for (const l of this.grid) fitCols(l)
      ;[this.grid, this.cursor.row] = fitRows(this.grid, false, this.cursor.row)
    } else {
      for (const l of this.grid) fitCols(l)
      ;[this.grid, this.cursor.row] = fitRows(this.grid, true, this.cursor.row)
    }
    this.rows = rows
    this.top = 0
    this.bottom = rows - 1
    this.cursor.row = Math.min(this.cursor.row, rows - 1)
    this.cursor.col = Math.min(this.cursor.col, cols - 1)
    this.saved.row = Math.min(this.saved.row, rows - 1)
    this.saved.col = Math.min(this.saved.col, cols - 1)
    this.wrapPending = false
    this.changed()
  }

  /* ---- cells and lines ---- */

  private blank(pen: number): TerminalCell { return { ch: ' ', style: styleOf(pen & BG) } }
  private blankLine(pen: number): TerminalLine { return { cells: Array.from({ length: this.cols }, () => this.blank(pen)) } }
  private blankRows(n: number): TerminalLine[] { return Array.from({ length: n }, () => this.blankLine(0)) }

  private pushScrollback(lines: TerminalLine[]) {
    if (this.max === 0) return
    this.sb.push(...lines)
    const over = this.sb.length - this.max
    if (over > 0) {
      this.sb.splice(0, over)
      this.dropped += over
    }
  }

  private hardReset() {
    this.grid = this.blankRows(this.rows)
    this.main = null
    this.modes = { applicationCursor: false, bracketedPaste: false, alternate: false, cursorVisible: true }
    this.cursor = { row: 0, col: 0 }
    this.saved = { row: 0, col: 0, pen: 0 }
    this.pen = 0
    this.top = 0
    this.bottom = this.rows - 1
    this.wrapPending = false
    this.autowrap = true
    this.origin = false
    this.insert = false
    this.g = ['B', 'B']
    this.gl = 0
  }

  /* ---- the parser ---- */

  private feed(ch: string) {
    switch (this.state) {
      case S.Esc: return this.escape(ch)
      case S.Csi: {
        const c = ch.charCodeAt(0)
        if (c >= 0x30 && c <= 0x3f) this.params += ch
        else if (c >= 0x20 && c <= 0x2f) this.inter += ch
        else if (c >= 0x40 && c <= 0x7e) { this.state = S.Ground; this.csi(ch) }
        else if (c === 0x1b) this.state = S.Esc
        else if (c < 0x20) this.control(ch)
        else this.state = S.Ground
        return
      }
      case S.Str:
        if (ch === '\x07') this.endString()
        else if (ch === '\x1b') this.state = S.StrEsc
        else if (this.str.length < 4096) this.str += ch
        return
      case S.StrEsc:
        if (ch === '\\') this.endString()
        else { this.state = S.Str; if (this.str.length < 4096) this.str += ch }
        return
      case S.Skip1: this.state = S.Ground; return
      case S.Charset: this.g[this.charsetSlot] = ch; this.state = S.Ground; return
    }
    const c = ch.charCodeAt(0)
    if (c < 0x20 || c === 0x7f) return this.control(ch)
    this.print(ch)
  }

  private control(ch: string) {
    switch (ch) {
      case '\x1b': this.state = S.Esc; return
      case '\r': this.cursor.col = 0; this.wrapPending = false; return
      case '\n': case '\x0b': case '\x0c': this.lineFeed(); return
      case '\b':
        if (this.cursor.col > 0) this.cursor.col--
        this.wrapPending = false
        return
      case '\t': this.cursor.col = Math.min(this.cols - 1, (Math.floor(this.cursor.col / 8) + 1) * 8); return
      case '\x0e': this.gl = 1; return
      case '\x0f': this.gl = 0; return
    }
  }

  private print(ch: string) {
    if (this.g[this.gl] === '0' && DEC_GRAPHICS[ch]) ch = DEC_GRAPHICS[ch]
    this.last = ch
    if (this.wrapPending) {
      if (this.autowrap) {
        this.grid[this.cursor.row].wrapped = true
        this.cursor.col = 0
        this.lineFeed()
      }
      this.wrapPending = false
    }
    const cells = this.grid[this.cursor.row].cells
    const cell = { ch: this.pen & HIDDEN ? ' ' : ch, style: styleOf(this.pen) }
    if (this.insert) {
      cells.splice(this.cursor.col, 0, cell)
      cells.length = this.cols
    } else cells[this.cursor.col] = cell
    if (this.cursor.col === this.cols - 1) this.wrapPending = true
    else this.cursor.col++
  }

  private escape(ch: string) {
    this.state = S.Ground
    switch (ch) {
      case '[': this.state = S.Csi; this.params = ''; this.inter = ''; return
      case ']': case 'P': case 'X': case '^': case '_': this.state = S.Str; this.str = ''; this.strKind = ch; return
      case '(': case ')': this.state = S.Charset; this.charsetSlot = ch === '(' ? 0 : 1; return
      case '*': case '+': case '-': case '.': case '/': case '#': case '%': case ' ': this.state = S.Skip1; return
      case '7': this.saveCursor(); return
      case '8': this.restoreCursor(); return
      case 'D': this.lineFeed(); return
      case 'E': this.cursor.col = 0; this.lineFeed(); return
      case 'M': this.reverseIndex(); return
      case 'c': this.hardReset(); return
    }
  }

  private endString() {
    this.state = S.Ground
    if (this.strKind === ']') {
      const m = /^([02]);(.*)$/s.exec(this.str)
      if (m) this.title = m[2]
    }
  }

  private saveCursor() { this.saved = { row: this.cursor.row, col: this.cursor.col, pen: this.pen } }
  private restoreCursor() {
    this.cursor.row = Math.min(this.saved.row, this.rows - 1)
    this.cursor.col = Math.min(this.saved.col, this.cols - 1)
    this.pen = this.saved.pen
    this.wrapPending = false
  }

  private lineFeed() {
    this.wrapPending = false
    if (this.cursor.row === this.bottom) this.scrollUp(1, true)
    else if (this.cursor.row < this.rows - 1) this.cursor.row++
  }

  private reverseIndex() {
    this.wrapPending = false
    if (this.cursor.row === this.top) this.scrollDown(1)
    else if (this.cursor.row > 0) this.cursor.row--
  }

  /** Scroll the region up; lines leaving the top of the main screen go to the scrollback when `keep`. */
  private scrollUp(n: number, keep = false) {
    n = Math.min(n, this.bottom - this.top + 1)
    for (let i = 0; i < n; i++) {
      const [gone] = this.grid.splice(this.top, 1)
      if (keep && this.top === 0 && !this.main) this.pushScrollback([gone])
      this.grid.splice(this.bottom, 0, this.blankLine(this.pen))
    }
  }

  private scrollDown(n: number) {
    n = Math.min(n, this.bottom - this.top + 1)
    for (let i = 0; i < n; i++) {
      this.grid.splice(this.bottom, 1)
      this.grid.splice(this.top, 0, this.blankLine(this.pen))
    }
  }

  private csi(final: string) {
    const raw = this.params
    const prefix = /^[<=>?]/.test(raw) ? raw[0] : ''
    const body = prefix ? raw.slice(1) : raw
    if (final === 'm' && !prefix && !this.inter) return this.sgr(body)
    const ps = body.split(';').map((p) => (p === '' ? NaN : Number(p.split(':')[0])))
    const n = (i = 0, def = 1) => (Number.isFinite(ps[i]) && ps[i] > 0 ? ps[i] : def)
    const p0 = Number.isFinite(ps[0]) ? ps[0] : 0
    const cur = this.cursor
    const clampCol = (c: number) => Math.max(0, Math.min(this.cols - 1, c))
    if (this.inter) {
      if (this.inter === ' ' && final === 'q') {
        const shape = p0 <= 2 ? 'block' : p0 <= 4 ? 'underline' : 'bar'
        this.modes = { ...this.modes, cursorShape: shape }
      }
      return
    }
    if (prefix === '?') {
      if (final === 'h' || final === 'l') this.privateMode(ps, final === 'h')
      return
    }
    if (prefix === '>') {
      if (final === 'c') this.onReply?.('\x1b[>0;276;0c')
      return
    }
    if (prefix) return
    const row = this.grid[cur.row].cells
    this.wrapPending = false
    switch (final) {
      case 'A': cur.row = Math.max(cur.row >= this.top ? this.top : 0, cur.row - n()); return
      case 'B': case 'e': cur.row = Math.min(cur.row <= this.bottom ? this.bottom : this.rows - 1, cur.row + n()); return
      case 'C': case 'a': cur.col = clampCol(cur.col + n()); return
      case 'D': cur.col = clampCol(cur.col - n()); return
      case 'E': cur.row = Math.min(cur.row <= this.bottom ? this.bottom : this.rows - 1, cur.row + n()); cur.col = 0; return
      case 'F': cur.row = Math.max(cur.row >= this.top ? this.top : 0, cur.row - n()); cur.col = 0; return
      case 'G': case '`': cur.col = clampCol(n() - 1); return
      case 'd': cur.row = this.rowFor(n() - 1); return
      case 'H': case 'f': cur.row = this.rowFor(n(0) - 1); cur.col = clampCol(n(1) - 1); return
      case 'I': for (let i = 0; i < n(); i++) cur.col = Math.min(this.cols - 1, (Math.floor(cur.col / 8) + 1) * 8); return
      case 'Z': for (let i = 0; i < n(); i++) cur.col = Math.max(0, (Math.ceil(cur.col / 8) - 1) * 8); return
      case 'J': {
        const pen = this.pen
        if (p0 === 0) {
          this.eraseCells(row, cur.col, this.cols)
          for (let r = cur.row + 1; r < this.rows; r++) this.grid[r] = this.blankLine(pen)
        } else if (p0 === 1) {
          this.eraseCells(row, 0, cur.col + 1)
          for (let r = 0; r < cur.row; r++) this.grid[r] = this.blankLine(pen)
        } else if (p0 === 2) {
          for (let r = 0; r < this.rows; r++) this.grid[r] = this.blankLine(pen)
        } else if (p0 === 3) {
          this.dropped += this.sb.length
          this.sb = []
        }
        return
      }
      case 'K':
        if (p0 === 0) this.eraseCells(row, cur.col, this.cols)
        else if (p0 === 1) this.eraseCells(row, 0, cur.col + 1)
        else if (p0 === 2) this.eraseCells(row, 0, this.cols)
        this.grid[cur.row].wrapped = false
        return
      case 'X': this.eraseCells(row, cur.col, Math.min(this.cols, cur.col + n())); return
      case 'P': {
        const k = Math.min(n(), this.cols - cur.col)
        row.splice(cur.col, k)
        while (row.length < this.cols) row.push(this.blank(this.pen))
        return
      }
      case '@': {
        const k = Math.min(n(), this.cols - cur.col)
        row.splice(cur.col, 0, ...Array.from({ length: k }, () => this.blank(this.pen)))
        row.length = this.cols
        return
      }
      case 'L': case 'M': {
        if (cur.row < this.top || cur.row > this.bottom) return
        const top = this.top
        this.top = cur.row
        if (final === 'L') this.scrollDown(n())
        else this.scrollUp(n())
        this.top = top
        cur.col = 0
        return
      }
      case 'S': this.scrollUp(n()); return
      case 'T': this.scrollDown(n()); return
      case 'b': if (this.last) for (let i = 0, k = Math.min(n(), this.cols * this.rows); i < k; i++) this.print(this.last); return
      case 'r': {
        const t = n(0) - 1
        const b = n(1, this.rows) - 1
        if (t < b && b < this.rows) {
          this.top = t
          this.bottom = b
          cur.row = this.origin ? t : 0
          cur.col = 0
        }
        return
      }
      case 's': if (!body) this.saveCursor(); return
      case 'u': this.restoreCursor(); return
      case 'h': case 'l': if (ps.includes(4)) this.insert = final === 'h'; return
      case 'n':
        if (p0 === 5) this.onReply?.('\x1b[0n')
        else if (p0 === 6) this.onReply?.(`\x1b[${(this.origin ? cur.row - this.top : cur.row) + 1};${cur.col + 1}R`)
        return
      case 'c': if (p0 === 0) this.onReply?.('\x1b[?1;2c'); return
    }
  }

  /** A row number from the program (0-based), inside the scroll region in origin mode. */
  private rowFor(r: number) {
    if (this.origin) return Math.max(this.top, Math.min(this.bottom, this.top + r))
    return Math.max(0, Math.min(this.rows - 1, r))
  }

  private eraseCells(cells: TerminalCell[], from: number, to: number) {
    for (let c = Math.max(0, from); c < Math.min(to, cells.length); c++) cells[c] = this.blank(this.pen)
  }

  private privateMode(ps: number[], on: boolean) {
    for (const p of ps) {
      switch (p) {
        case 1: this.modes = { ...this.modes, applicationCursor: on }; break
        case 6: this.origin = on; this.cursor.row = on ? this.top : 0; this.cursor.col = 0; break
        case 7: this.autowrap = on; break
        case 25: this.modes = { ...this.modes, cursorVisible: on }; break
        case 2004: this.modes = { ...this.modes, bracketedPaste: on }; break
        case 1048: if (on) this.saveCursor(); else this.restoreCursor(); break
        case 47: case 1047: case 1049:
          if (on && !this.main) {
            if (p === 1049) this.saveCursor()
            this.main = this.grid
            this.grid = this.blankRows(this.rows)
            this.modes = { ...this.modes, alternate: true }
          } else if (!on && this.main) {
            this.grid = this.main
            this.main = null
            this.modes = { ...this.modes, alternate: false }
            if (p === 1049) this.restoreCursor()
          }
          this.top = 0
          this.bottom = this.rows - 1
          this.wrapPending = false
          break
      }
    }
  }

  private sgr(body: string) {
    const parts = body === '' ? ['0'] : body.split(';')
    let pen = this.pen
    const colour = (which: number, c: number) => {
      if (c < 0) return
      if (which === 38) pen = (pen & ~FG) | (c + 1)
      else if (which === 48) pen = (pen & ~BG) | ((c + 1) << BG_SHIFT)
    }
    const fromValues = (which: number, mode: number, v: number[]) => {
      if (mode === 5) colour(which, snap256(v[0]))
      else if (mode === 2 && v.length >= 3 && v.slice(-3).every((x) => x >= 0 && x <= 255)) colour(which, snapTerminalColour(v[v.length - 3], v[v.length - 2], v[v.length - 1]))
    }
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]
      if (part.includes(':')) {
        // Colon forms: 38:5:n, 38:2::r:g:b (or 38:2:r:g:b), 4:0-5 (underline styles).
        const sub = part.split(':').map((x) => (x === '' ? NaN : Number(x)))
        const p = sub[0]
        if (p === 38 || p === 48) {
          const mode = sub[1]
          const values = sub.slice(2).filter((x) => Number.isFinite(x))
          fromValues(p, mode, mode === 2 ? values.slice(-3) : values)
        } else if (p === 4) pen = sub[1] === 0 ? pen & ~UNDERLINE : pen | UNDERLINE
        continue
      }
      const p = part === '' ? 0 : Number(part)
      if (p === 0) pen = 0
      else if (p === 1) pen |= BOLD
      else if (p === 2) pen |= DIM
      else if (p === 3) pen |= ITALIC
      else if (p === 4 || p === 21) pen |= UNDERLINE
      else if (p === 7) pen |= INVERSE
      else if (p === 8) pen |= HIDDEN
      else if (p === 9) pen |= STRIKE
      else if (p === 22) pen &= ~(BOLD | DIM)
      else if (p === 23) pen &= ~ITALIC
      else if (p === 24) pen &= ~UNDERLINE
      else if (p === 27) pen &= ~INVERSE
      else if (p === 28) pen &= ~HIDDEN
      else if (p === 29) pen &= ~STRIKE
      else if (p >= 30 && p <= 37) colour(38, p - 30)
      else if (p >= 40 && p <= 47) colour(48, p - 40)
      else if (p >= 90 && p <= 97) colour(38, p - 90 + 8)
      else if (p >= 100 && p <= 107) colour(48, p - 100 + 8)
      else if (p === 39) pen &= ~FG
      else if (p === 49) pen &= ~BG
      else if (p === 38 || p === 48 || p === 58) {
        const mode = Number(parts[i + 1])
        if (mode === 5) {
          if (p !== 58) fromValues(p, 5, [Number(parts[i + 2])])
          i += 2
        } else if (mode === 2) {
          if (p !== 58) fromValues(p, 2, [Number(parts[i + 2]), Number(parts[i + 3]), Number(parts[i + 4])])
          i += 4
        }
      }
    }
    this.pen = pen
  }
}

const isBlank = (l: TerminalLine) => l.cells.every((c) => c.ch === ' ' && c.style.bg === undefined)

/** A screen model to feed with the program's output. */
export function createTerminalScreen(options: TerminalScreenOptions = {}): TerminalScreen {
  return new Screen(options)
}

/* ---- Text out of a model ----------------------------------------------------------- */

/** A place between cells: `line` counts from the first line ever kept (model.dropped + index), `col` is the boundary before that column. */
export type TerminalPoint = { line: number; col: number }

const before = (a: TerminalPoint, b: TerminalPoint) => a.line < b.line || (a.line === b.line && a.col < b.col)

/**
 * The text between two points (either order), as a person copying it expects:
 * trailing spaces trimmed, rows joined by a newline unless the first wrapped
 * into the next. With no points, every line (scrollback and screen).
 */
export function terminalText(model: TerminalModel, from?: TerminalPoint, to?: TerminalPoint): string {
  const base = model.dropped ?? 0
  const total = model.scrollbackLength + model.rows
  let a = from ?? { line: base, col: 0 }
  let b = to ?? { line: base + total - 1, col: Infinity }
  if (before(b, a)) [a, b] = [b, a]
  let out = ''
  for (let L = Math.max(a.line, base); L <= Math.min(b.line, base + total - 1); L++) {
    const line = model.line(L - base)
    if (!line) continue
    const start = L === a.line ? a.col : 0
    const end = L === b.line ? b.col : Infinity
    const last = L === b.line
    let s = line.cells.slice(start, end === Infinity ? undefined : end).map((c) => c.ch).join('')
    const joins = line.wrapped && !last && end === Infinity
    if (!joins) s = s.replace(/ +$/, '')
    out += s + (last || joins ? '' : '\n')
  }
  return out
}

/* ---- Keys and paste to bytes -------------------------------------------------------- */

/** The parts of a keyboard event the key map reads. */
export type TerminalKeyEvent = { key: string; code?: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean; shiftKey: boolean }

const CURSOR_KEYS: Record<string, string> = { ArrowUp: 'A', ArrowDown: 'B', ArrowRight: 'C', ArrowLeft: 'D', Home: 'H', End: 'F' }
const TILDE_KEYS: Record<string, number> = {
  Insert: 2, Delete: 3, PageUp: 5, PageDown: 6,
  F5: 15, F6: 17, F7: 18, F8: 19, F9: 20, F10: 21, F11: 23, F12: 24,
}
const SS3_F: Record<string, string> = { F1: 'P', F2: 'Q', F3: 'R', F4: 'S' }

/**
 * What a key press sends, as xterm sends it, or null for keys the terminal
 * leaves to the page (Cmd/Meta shortcuts, Ctrl+Shift+C and V, bare
 * modifiers). Ctrl+letter sends the control character, Alt prefixes ESC,
 * arrows send ESC O x in application cursor mode, and modified arrows,
 * Home/End, Insert/Delete/PageUp/PageDown and F1-F12 carry xterm's modifier
 * number (ESC [1;5A for Ctrl+Up).
 */
export function terminalKeyBytes(e: TerminalKeyEvent, modes: { applicationCursor?: boolean } = {}): string | null {
  if (e.metaKey) return null
  const mod = 1 + (e.shiftKey ? 1 : 0) + (e.altKey ? 2 : 0) + (e.ctrlKey ? 4 : 0)
  const k = e.key
  if (CURSOR_KEYS[k]) {
    const f = CURSOR_KEYS[k]
    if (mod > 1) return `\x1b[1;${mod}${f}`
    return (modes.applicationCursor ? '\x1bO' : '\x1b[') + f
  }
  if (SS3_F[k]) return mod > 1 ? `\x1b[1;${mod}${SS3_F[k]}` : `\x1bO${SS3_F[k]}`
  if (TILDE_KEYS[k]) return mod > 1 ? `\x1b[${TILDE_KEYS[k]};${mod}~` : `\x1b[${TILDE_KEYS[k]}~`
  const esc = e.altKey ? '\x1b' : ''
  switch (k) {
    case 'Enter': return esc + '\r'
    case 'Backspace': return esc + (e.ctrlKey ? '\x08' : '\x7f')
    case 'Tab': return e.shiftKey ? '\x1b[Z' : esc + '\t'
    case 'Escape': return esc + '\x1b'
  }
  if ([...k].length !== 1) return null
  if (e.ctrlKey) {
    if (e.shiftKey && /^[cv]$/i.test(k)) return null // copy and paste, as in terminal apps
    const c = k.toUpperCase()
    const code = c.charCodeAt(0)
    if (code >= 64 && code <= 95) return esc + String.fromCharCode(code - 64) // @ A-Z [ \ ] ^ _
    if (k === ' ' || k === '2') return esc + '\x00'
    if (k === '3') return esc + '\x1b'
    if (k === '4') return esc + '\x1c'
    if (k === '5') return esc + '\x1d'
    if (k === '6') return esc + '\x1e'
    if (k === '7' || k === '/' || k === '-') return esc + '\x1f'
    if (k === '8' || k === '?') return esc + '\x7f'
    return null
  }
  return esc + k
}

/**
 * Pasted text as the bytes to send: line ends as CR (what Enter sends), and
 * wrapped in ESC [200~ … ESC [201~ when the program asked for bracketed
 * paste. An end marker inside the text is removed, so a paste can't break
 * out of the bracket and run as typed keys.
 */
export function terminalPasteBytes(text: string, bracketed: boolean): string {
  const t = text.replace(/\r?\n/g, '\r')
  if (!bracketed) return t
  return `\x1b[200~${t.replace(/\x1b\[20[01]~/g, '')}\x1b[201~`
}

/** How many rows and columns fit a box, given one cell's size in pixels (at least 1 × 1). */
export function terminalFit(box: { width: number; height: number }, cell: { width: number; height: number }): { rows: number; cols: number } {
  return {
    rows: Math.max(1, Math.floor(box.height / cell.height)),
    cols: Math.max(1, Math.floor(box.width / cell.width)),
  }
}
