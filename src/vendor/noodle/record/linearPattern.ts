/**
 * Patterns written by someone else (a form's author, a server's field
 * descriptor), matched in time that grows with the answer and not
 * exponentially (FB-307). The browser's own RegExp backtracks, so `(\w+\s?)+`
 * against ordinary text can freeze the page. This runs every state of the
 * pattern side by side instead, as RE2 does, and supports what RE2 supports:
 * no lookaround and no back-references.
 */

/** Tests a whole answer. One longer than `maxLength` can't be checked quickly, and never matches. */
export type LinearPattern = { test: (text: string) => boolean; maxLength: number }

type Assert = '^' | '$' | 'b' | 'B'
type State =
  | { op: 'char'; test: (ch: string) => boolean; next: number }
  | { op: 'split'; to: number[] }
  | { op: 'assert'; what: Assert; next: number }
  | { op: 'end' }

type Node =
  | { t: 'char'; test: (ch: string) => boolean }
  | { t: 'assert'; what: Assert }
  | { t: 'seq'; of: Node[] }
  | { t: 'alt'; of: Node[] }
  | { t: 'repeat'; of: Node; min: number; max: number }

/** More states than this (from counts such as {1,5000}) is refused. */
const MAX_STATES = 2000
const MAX_DEPTH = 100
/** States × characters one test may cost. */
const MAX_WORK = 5_000_000

class Unsupported extends Error {}

/** One character's test, by the browser's own rules for that atom (`\d`, `[^,]`, `\p{L}`, `.`). */
function atom(source: string, flags: string) {
  const re = new RegExp(`^${source}$`, flags)
  const seen = new Map<string, boolean>()
  return (ch: string) => {
    let ok = seen.get(ch)
    if (ok === undefined) seen.set(ch, (ok = re.test(ch)))
    return ok
  }
}

/** Reads a pattern the browser has already accepted, so only what is unsupported needs refusing. */
function parse(src: string, flags: string): Node {
  let i = 0
  const alternatives = (depth: number): Node => {
    if (depth > MAX_DEPTH) throw new Unsupported()
    const of = [sequence(depth)]
    while (src[i] === '|') { i++; of.push(sequence(depth)) }
    return of.length === 1 ? of[0] : { t: 'alt', of }
  }
  const sequence = (depth: number): Node => {
    const of: Node[] = []
    while (i < src.length && src[i] !== '|' && src[i] !== ')') of.push(quantified(single(depth)))
    return { t: 'seq', of }
  }
  const quantified = (node: Node): Node => {
    const m = /^(?:([*+?])|\{(\d+)(,(\d*))?\})\??/.exec(src.slice(i, i + 40))
    if (!m) return node
    i += m[0].length
    const min = m[1] ? (m[1] === '+' ? 1 : 0) : Number(m[2])
    const max = m[1] ? (m[1] === '?' ? 1 : Infinity) : !m[3] ? min : m[4] ? Number(m[4]) : Infinity
    return { t: 'repeat', of: node, min, max }
  }
  const take = (re: RegExp) => {
    re.lastIndex = i
    const m = re.exec(src)
    if (!m) throw new Unsupported()
    i += m[0].length
    return m[0]
  }
  const single = (depth: number): Node => {
    const ch = src[i]
    if (ch === '(') {
      if (src[i + 1] === '?') take(/\(\?(?::|<[^=!>][^>]*>)/y)
      else i++
      const inner = alternatives(depth + 1)
      i++
      return inner
    }
    if (ch === '^' || ch === '$') { i++; return { t: 'assert', what: ch } }
    if (ch === '[') return { t: 'char', test: atom(take(/\[(?:\\[^]|[^\]\\])*\]/y), flags) }
    if (ch === '\\') {
      const e = src[i + 1]
      if (e === 'b' || e === 'B') { i += 2; return { t: 'assert', what: e } }
      if (/[1-9k]/.test(e)) throw new Unsupported()
      return {
        t: 'char',
        test: atom(take(/\\(?:u\{[0-9a-fA-F]+\}|u[dD][89abAB][0-9a-fA-F]{2}\\u[dD][c-fC-F][0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|c[a-zA-Z]|[pP]\{[^}]*\}|[^])/y), flags),
      }
    }
    const lit = flags ? String.fromCodePoint(src.codePointAt(i)!) : ch
    i += lit.length
    return { t: 'char', test: lit === '.' ? atom('.', flags) : (c) => c === lit }
  }
  const node = alternatives(0)
  if (i < src.length) throw new Unsupported()
  return node
}

function build(root: Node): { states: State[]; start: number } {
  const states: State[] = [{ op: 'end' }]
  const add = (s: State) => {
    if (states.length >= MAX_STATES) throw new Unsupported()
    return states.push(s) - 1
  }
  let emitted = 0
  /** Adds the states for a node that then go on to `next`; returns where it starts. */
  const emit = (n: Node, next: number): number => {
    // Counts of nothing, nested (`((){2000}){2000}`), add no states but still take time.
    if (++emitted > MAX_STATES * 10) throw new Unsupported()
    switch (n.t) {
      case 'char': return add({ op: 'char', test: n.test, next })
      case 'assert': return add({ op: 'assert', what: n.what, next })
      case 'seq': return n.of.reduceRight((to, child) => emit(child, to), next)
      case 'alt': return add({ op: 'split', to: n.of.map((child) => emit(child, next)) })
      case 'repeat': {
        if (n.min > MAX_STATES || (n.max !== Infinity && n.max > MAX_STATES)) throw new Unsupported()
        let at = next
        if (n.max === Infinity) {
          const loop: State = { op: 'split', to: [next] }
          at = add(loop)
          loop.to.unshift(emit(n.of, at))
        } else for (let k = n.min; k < n.max; k++) at = add({ op: 'split', to: [emit(n.of, at), next] })
        for (let k = 0; k < n.min; k++) at = emit(n.of, at)
        return at
      }
    }
  }
  return { start: emit(root, 0), states }
}

const word = (ch: string | undefined) => ch !== undefined && /^\w$/.test(ch)

/**
 * A pattern that must match the whole answer, or null when it isn't a regular
 * expression or uses something that can't be checked in linear time.
 */
export function linearPattern(pattern: string, { unicode = false }: {
  /**
   * Only unicode-mode patterns (RegExp's `u` flag), as a form definition's
   * `pattern` always was and as servers checking the same form read it
   * (FB-316). Default: a pattern the u flag refuses is read without it.
   */
  unicode?: boolean
} = {}): LinearPattern | null {
  let flags = 'u'
  try {
    new RegExp(`^(?:${pattern})$`, flags)
  } catch {
    if (unicode) return null
    // Older patterns escape characters the u flag won't take (`\-`).
    flags = ''
    try { new RegExp(`^(?:${pattern})$`) } catch { return null }
  }
  let nfa: ReturnType<typeof build>
  try {
    nfa = build(parse(pattern, flags))
  } catch {
    return null
  }
  const { states, start } = nfa
  const maxLength = Math.floor(MAX_WORK / states.length)
  return {
    maxLength,
    test: (text) => {
      if (text.length > maxLength) return false
      const chars = flags ? Array.from(text) : text.split('')
      const mark = new Int32Array(states.length).fill(-1)
      /** Every state reachable from these without reading a character. */
      const settle = (from: number[], at: number) => {
        const out: number[] = []
        const stack = from
        while (stack.length) {
          const id = stack.pop()!
          if (mark[id] === at) continue
          mark[id] = at
          const s = states[id]
          if (s.op === 'split') stack.push(...s.to)
          else if (s.op === 'assert') {
            const edge = word(chars[at - 1]) !== word(chars[at])
            if (s.what === '^' ? at === 0 : s.what === '$' ? at === chars.length : s.what === 'b' ? edge : !edge) stack.push(s.next)
          } else out.push(id)
        }
        return out
      }
      let now = settle([start], 0)
      for (let at = 0; at < chars.length && now.length; at++) {
        const next: number[] = []
        for (const id of now) {
          const s = states[id]
          if (s.op === 'char' && s.test(chars[at])) next.push(s.next)
        }
        now = settle(next, at + 1)
      }
      return now.some((id) => states[id].op === 'end')
    },
  }
}
