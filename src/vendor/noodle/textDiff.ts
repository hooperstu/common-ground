/**
 * Line diffs and three-way merges, for DiffView and MergeView. Pure functions,
 * no dependencies: the app can run them on its own data (a server-side check,
 * a test) and get the same answer the views show.
 */

/** One line of a two-way diff. `old` and `new` are 1-based line numbers on each side. */
export type DiffLine =
  | { kind: 'same'; text: string; old: number; new: number }
  | { kind: 'del'; text: string; old: number }
  | { kind: 'add'; text: string; new: number }

/** Lines of a file: split on \n, a trailing newline doesn't add an empty last line. */
export function splitLines(text: string): string[] {
  if (text === '') return []
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  return lines
}

/**
 * How different two texts may be before the diff stops looking for the lines
 * they share (FB-308): edits, and lines compared. The work and memory grow
 * with the square of the edits, so without a limit two unrelated 10,000-line
 * files need gigabytes.
 */
const MAX_EDITS = 4000
const MAX_COMPARED = 50_000_000

/**
 * Shortest edit script between two lists (Myers, O((n+m)·d)): for each item,
 * 0 kept, -1 removed from a, +1 added from b, in output order. `coarse` when
 * they were too different to compare: all of a's middle removed, all of b's
 * added, which is still a true diff but not the shortest.
 */
function editScript(a: readonly string[], b: readonly string[]): { ops: (0 | 1 | -1)[]; coarse: boolean } {
  // Common prefix and suffix cost nothing and keep d small.
  let pre = 0
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++
  let suf = 0
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++
  // Lines as numbers, so comparing two long ones costs the same as two short ones.
  const ids = new Map<string, number>()
  const number = (l: string) => {
    let id = ids.get(l)
    if (id === undefined) ids.set(l, (id = ids.size))
    return id
  }
  const A = a.slice(pre, a.length - suf).map(number)
  const B = b.slice(pre, b.length - suf).map(number)
  const n = A.length
  const m = B.length
  let middle: (0 | 1 | -1)[] = []
  let coarse = false
  if (n === 0) for (let i = 0; i < m; i++) middle.push(1)
  else if (m === 0) for (let i = 0; i < n; i++) middle.push(-1)
  else {
    const max = Math.min(n + m, MAX_EDITS)
    const off = max + 1
    const v = new Int32Array(2 * max + 3)
    /** The frontier before step d, for diagonals -d to d only. */
    const trace: Int32Array[] = []
    let found = false
    let compared = 0
    for (let d = 0; d <= max && !found && compared <= MAX_COMPARED; d++) {
      trace.push(v.slice(off - d, off + d + 1))
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1
        let y = x - k
        const from = x
        while (x < n && y < m && A[x] === B[y]) { x++; y++ }
        compared += x - from + 1
        v[off + k] = x
        if (x >= n && y >= m) { found = true; break }
      }
    }
    if (!found) {
      coarse = true
      trace.length = 0
    }
    // Walk back through the saved frontiers.
    let x = n
    let y = m
    const rev: (0 | 1 | -1)[] = []
    if (coarse) {
      for (; y > 0; y--) rev.push(1)
      for (; x > 0; x--) rev.push(-1)
    }
    for (let d = trace.length - 1; d > 0; d--) {
      const vd = trace[d]
      const k = x - y
      const prevK = k === -d || (k !== d && vd[d + k - 1] < vd[d + k + 1]) ? k + 1 : k - 1
      const prevX = vd[d + prevK]
      const prevY = prevX - prevK
      while (x > prevX && y > prevY) { rev.push(0); x--; y-- }
      if (x === prevX) { rev.push(1); y-- } else { rev.push(-1); x-- }
    }
    while (x > 0 && y > 0) { rev.push(0); x--; y-- }
    middle = rev.reverse()
  }
  return { ops: Array<0 | 1 | -1>(pre).fill(0).concat(middle, Array<0>(suf).fill(0)), coarse }
}

/**
 * A line diff of two texts. Removed lines come before the added lines that
 * replace them. Texts too different to compare line by line come back as all
 * the old lines removed and all the new ones added.
 */
export const diffLines = (before: string, after: string): DiffLine[] => compareLines(before, after).lines

/** diffLines, and whether the texts were too different to compare line by line. */
export function compareLines(before: string, after: string): { lines: DiffLine[]; coarse: boolean } {
  const a = splitLines(before)
  const b = splitLines(after)
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  let dels: DiffLine[] = []
  let adds: DiffLine[] = []
  const flush = () => {
    for (const l of dels) out.push(l)
    for (const l of adds) out.push(l)
    dels = []
    adds = []
  }
  const { ops, coarse } = editScript(a, b)
  for (const op of ops) {
    if (op === 0) {
      flush()
      out.push({ kind: 'same', text: a[i], old: ++i, new: ++j })
    } else if (op === -1) dels.push({ kind: 'del', text: a[i], old: ++i })
    else adds.push({ kind: 'add', text: b[j], new: ++j })
  }
  flush()
  return { lines: out, coarse }
}

/** Added and removed line counts. */
export function diffStats(lines: readonly DiffLine[]): { added: number; removed: number } {
  let added = 0
  let removed = 0
  for (const l of lines) {
    if (l.kind === 'add') added++
    else if (l.kind === 'del') removed++
  }
  return { added, removed }
}

/**
 * A diff cut into what to show: changes with `context` unchanged lines around
 * them, and the unchanged runs between as `gap`s (which a view can expand).
 */
export type DiffBlock =
  | { kind: 'change'; lines: DiffLine[]; index: number }
  | { kind: 'context'; lines: DiffLine[] }
  | { kind: 'gap'; lines: DiffLine[] }

export function diffBlocks(lines: readonly DiffLine[], context = 3): DiffBlock[] {
  const out: DiffBlock[] = []
  let index = 0
  let i = 0
  while (i < lines.length) {
    if (lines[i].kind !== 'same') {
      const start = i
      while (i < lines.length && lines[i].kind !== 'same') i++
      out.push({ kind: 'change', lines: lines.slice(start, i), index: index++ })
      continue
    }
    const start = i
    while (i < lines.length && lines[i].kind === 'same') i++
    const run = lines.slice(start, i)
    const before = start > 0 ? context : 0
    const after = i < lines.length ? context : 0
    if (run.length <= before + after + 1) {
      out.push({ kind: 'context', lines: run })
      continue
    }
    if (before) out.push({ kind: 'context', lines: run.slice(0, before) })
    out.push({ kind: 'gap', lines: run.slice(before, run.length - after) })
    if (after) out.push({ kind: 'context', lines: run.slice(run.length - after) })
  }
  return out
}

/* ---- Three-way merge -------------------------------------------------------- */

/**
 * A piece of a three-way merge. `clean` lines merged without a question
 * (`from` says whose change it carries: none, ours, theirs, or both made the
 * same one); a `conflict` is where both sides changed the same base lines
 * differently. Line arrays never share storage with the input.
 */
export type MergeChunk =
  | { kind: 'clean'; lines: string[]; from: 'base' | 'ours' | 'theirs' | 'both' }
  | { kind: 'conflict'; base: string[]; ours: string[]; theirs: string[]; index: number }

/** For each line of a, the index of the same line in b, or -1. */
function matchMap(a: readonly string[], b: readonly string[]): Int32Array {
  const map = new Int32Array(a.length).fill(-1)
  let i = 0
  let j = 0
  for (const op of editScript(a, b).ops) {
    if (op === 0) map[i++] = j++
    else if (op === -1) i++
    else j++
  }
  return map
}

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((l, i) => l === b[i])

/**
 * diff3: lines of base kept by both sides anchor the merge; between anchors a
 * side that left base alone takes the other side's change, identical changes
 * merge once, and different changes are a conflict.
 */
export function merge3(base: string, ours: string, theirs: string): MergeChunk[] {
  const O = splitLines(base)
  const A = splitLines(ours)
  const B = splitLines(theirs)
  const toA = matchMap(O, A)
  const toB = matchMap(O, B)
  const out: MergeChunk[] = []
  let conflicts = 0
  const push = (chunk: MergeChunk) => {
    const last = out[out.length - 1]
    if (chunk.kind === 'clean' && last?.kind === 'clean' && last.from === chunk.from) for (const l of chunk.lines) last.lines.push(l)
    else out.push(chunk)
  }
  let o = 0
  let a = 0
  let b = 0
  const region = (o1: number, a1: number, b1: number) => {
    const base = O.slice(o, o1)
    const our = A.slice(a, a1)
    const their = B.slice(b, b1)
    if (base.length || our.length || their.length) {
      if (same(our, base)) { if (their.length) push({ kind: 'clean', lines: their, from: 'theirs' }) }
      else if (same(their, base)) { if (our.length) push({ kind: 'clean', lines: our, from: 'ours' }) }
      else if (same(our, their)) { if (our.length) push({ kind: 'clean', lines: our, from: 'both' }) }
      else push({ kind: 'conflict', base, ours: our, theirs: their, index: conflicts++ })
    }
  }
  for (let i = 0; i < O.length; i++) {
    if (toA[i] < 0 || toB[i] < 0) continue
    region(i, toA[i], toB[i])
    push({ kind: 'clean', lines: [O[i]], from: 'base' })
    o = i + 1
    a = toA[i] + 1
    b = toB[i] + 1
  }
  region(O.length, A.length, B.length)
  return out
}

/** How one conflict was settled: a side, or edited text. */
export type MergeResolution = { pick: 'ours' | 'theirs' } | { pick: 'edit'; text: string }

/**
 * The merged text: clean chunks as they are, each conflict by its resolution.
 * Returns null while any conflict is unresolved. Ends with a newline when any
 * input did.
 */
export function applyMerge(chunks: readonly MergeChunk[], resolutions: Readonly<Record<number, MergeResolution | undefined>>, trailingNewline = true): string | null {
  const lines: string[] = []
  for (const c of chunks) {
    if (c.kind === 'clean') { for (const l of c.lines) lines.push(l); continue }
    const r = resolutions[c.index]
    if (!r) return null
    for (const l of r.pick === 'edit' ? splitLines(r.text) : c[r.pick]) lines.push(l)
  }
  const text = lines.join('\n')
  return trailingNewline && lines.length ? `${text}\n` : text
}

/** Number of conflicts in a merge. */
export const conflictCount = (chunks: readonly MergeChunk[]) => chunks.filter((c) => c.kind === 'conflict').length
