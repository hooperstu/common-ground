/**
 * Unified diff (patch) text, read into hunks for DiffView. Pure functions, no
 * dependencies. Parsing never throws: a patch it can't read comes back with
 * `error` set and whatever hunks were read before the problem.
 */
import type { DiffLine } from './textDiff'

/** What happened to a file. `modified` is the default when nothing says otherwise. */
export type DiffFileStatus = 'modified' | 'added' | 'removed' | 'renamed' | 'binary'

/** One `@@ -a,b +c,d @@ section` block of a patch. Line numbers come from the header. */
export type PatchHunk = {
  /** The header line as written ("@@ -12,7 +12,8 @@ select"). */
  header: string
  oldStart: number
  oldCount: number
  newStart: number
  newCount: number
  /** Text after the second @@ (often the enclosing function or heading), trimmed. */
  section: string
  lines: DiffLine[]
  /** A "\ No newline at end of file" marker followed the last old or new line. */
  noNewline: { old: boolean; new: boolean }
}

export type ParsedPatch = {
  hunks: PatchHunk[]
  /** Status the patch's own headers give (new file, deleted file, rename, binary), if any. */
  status?: DiffFileStatus
  /** Old path, from `rename from`, `--- a/…` or `diff --git a/… b/…`. */
  oldPath?: string
  /** New path, from `rename to`, `+++ b/…` or `diff --git`. */
  newPath?: string
  /** Why the patch couldn't be read, with the 1-based line it stopped at. Unset when it read cleanly. */
  error?: string
}

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/

/** `a/x` or `b/x` → `x`; `/dev/null` → undefined; strips a tab-separated timestamp. */
function cleanPath(raw: string): string | undefined {
  let p = raw.split('\t')[0].trim()
  if (p.startsWith('"') && p.endsWith('"') && p.length > 1) p = p.slice(1, -1)
  if (p === '/dev/null' || p === '') return undefined
  return /^[ab]\//.test(p) ? p.slice(2) : p
}

/**
 * Read one file's unified diff. Accepts bare hunks, or hunks after the usual
 * headers (`diff --git`, `index`, `new file mode`, `deleted file mode`,
 * `rename from/to`, `similarity index`, `---`, `+++`, `Binary files … differ`).
 * Never throws.
 */
export function parsePatch(text: string): ParsedPatch {
  const out: ParsedPatch = { hunks: [] }
  try {
    readPatch(typeof text === 'string' ? text : '', out)
  } catch (e) {
    out.error = `The patch could not be read: ${e instanceof Error ? e.message : String(e)}`
  }
  return out
}

function readPatch(text: string, out: ParsedPatch) {
  const rows = text.replace(/\r\n?/g, '\n').split('\n')
  if (rows[rows.length - 1] === '') rows.pop()
  let i = 0
  let sawGit = false
  const fail = (msg: string) => { out.error = `Line ${i + 1}: ${msg}` }
  const setStatus = (s: DiffFileStatus) => { if (out.status !== 'binary') out.status = s }

  while (i < rows.length) {
    const row = rows[i]
    if (row.startsWith('@@')) {
      const m = HUNK.exec(row)
      if (!m) return fail(`"${row.slice(0, 40)}" is not a hunk header (expected @@ -a,b +c,d @@).`)
      const hunk: PatchHunk = {
        header: row,
        oldStart: Number(m[1]),
        oldCount: m[2] === undefined ? 1 : Number(m[2]),
        newStart: Number(m[3]),
        newCount: m[4] === undefined ? 1 : Number(m[4]),
        section: m[5].trim(),
        lines: [],
        noNewline: { old: false, new: false },
      }
      const prev = out.hunks[out.hunks.length - 1]
      if (prev && (hunk.oldStart < prev.oldStart + prev.oldCount || hunk.newStart < prev.newStart + prev.newCount)) {
        return fail('This hunk overlaps or comes before the one above it.')
      }
      // A count of 0 means the start names the line before an empty range.
      let oldN = hunk.oldCount === 0 ? hunk.oldStart + 1 : hunk.oldStart
      let newN = hunk.newCount === 0 ? hunk.newStart + 1 : hunk.newStart
      let oldLeft = hunk.oldCount
      let newLeft = hunk.newCount
      let last: 'old' | 'new' | 'both' | null = null
      i++
      while (i < rows.length) {
        const r = rows[i]
        if (r.startsWith('\\')) {
          if (last === 'old' || last === 'both') hunk.noNewline.old = true
          if (last === 'new' || last === 'both') hunk.noNewline.new = true
          i++
          continue
        }
        if (oldLeft === 0 && newLeft === 0) break
        const c = r[0]
        if (c === ' ' || r === '') {
          // An empty row inside a hunk is a blank context line whose space was trimmed.
          if (oldLeft === 0 || newLeft === 0) return fail('More unchanged lines than the hunk header counts.')
          hunk.lines.push({ kind: 'same', text: r.slice(1), old: oldN++, new: newN++ })
          oldLeft--; newLeft--; last = 'both'
        } else if (c === '-') {
          if (oldLeft === 0) return fail('More removed lines than the hunk header counts.')
          hunk.lines.push({ kind: 'del', text: r.slice(1), old: oldN++ })
          oldLeft--; last = 'old'
        } else if (c === '+') {
          if (newLeft === 0) return fail('More added lines than the hunk header counts.')
          hunk.lines.push({ kind: 'add', text: r.slice(1), new: newN++ })
          newLeft--; last = 'new'
        } else {
          break
        }
        i++
      }
      out.hunks.push(hunk)
      if (oldLeft || newLeft) {
        const missing = [[oldLeft, 'old'], [newLeft, 'new']].filter(([n]) => n).map(([n, w]) => `${n} ${w} ${n === 1 ? 'line' : 'lines'}`).join(' and ')
        return fail(`The hunk ${hunk.header.split('@@')[1]?.trim() ?? ''} ends early: ${missing} missing.`)
      }
      continue
    }
    if (row.startsWith('diff --git ')) {
      if (sawGit || out.hunks.length) return fail('A second file starts here. Give DiffView one file per patch, or split it with splitPatch.')
      sawGit = true
      const m = /^diff --git (\S+) (\S+)$/.exec(row)
      if (m) { out.oldPath ??= cleanPath(m[1]); out.newPath ??= cleanPath(m[2]) }
    } else if (row.startsWith('--- ')) {
      if (out.hunks.length) return fail('A second file starts here. Give DiffView one file per patch, or split it with splitPatch.')
      const p = cleanPath(row.slice(4))
      if (p) out.oldPath = p
      else setStatus('added')
    } else if (row.startsWith('+++ ')) {
      const p = cleanPath(row.slice(4))
      if (p) out.newPath = p
      else setStatus('removed')
    } else if (row.startsWith('new file mode')) setStatus('added')
    else if (row.startsWith('deleted file mode')) setStatus('removed')
    else if (row.startsWith('rename from ') || row.startsWith('copy from ')) { out.oldPath = row.replace(/^(rename|copy) from /, ''); setStatus('renamed') }
    else if (row.startsWith('rename to ') || row.startsWith('copy to ')) { out.newPath = row.replace(/^(rename|copy) to /, ''); setStatus('renamed') }
    else if (/^Binary files .* differ$/.test(row) || row === 'GIT binary patch') {
      out.status = 'binary'
      // A git binary patch's encoded body follows; there's nothing more to read as text.
      return
    } else if (row.trim() !== '' && out.hunks.length) {
      return fail(`"${row.slice(0, 40)}" is not part of a hunk.`)
    }
    // Other header rows (index, mode, similarity) and blank lines are skipped.
    i++
  }
}

/** Added and removed line counts of a parsed patch. */
export function patchStats(p: ParsedPatch): { added: number; removed: number } {
  let added = 0
  let removed = 0
  for (const h of p.hunks) for (const l of h.lines) {
    if (l.kind === 'add') added++
    else if (l.kind === 'del') removed++
  }
  return { added, removed }
}

/**
 * Split a multi-file patch (the output of `git diff`) into one `{ path, patch }`
 * per file, at each `diff --git` line, or at each `--- ` line followed by
 * `+++ ` when there are no git headers. The path is the new one, or the old
 * one for a deleted file. Never throws.
 */
export function splitPatch(text: string): { path: string; patch: string }[] {
  const src = typeof text === 'string' ? text : ''
  const rows = src.replace(/\r\n?/g, '\n').split('\n')
  const starts: number[] = []
  const git = rows.some((r) => r.startsWith('diff --git '))
  rows.forEach((r, i) => {
    if (git ? r.startsWith('diff --git ') : r.startsWith('--- ') && rows[i + 1]?.startsWith('+++ ')) starts.push(i)
  })
  if (!starts.length) return src.trim() ? [{ path: '', patch: src }] : []
  return starts.map((s, k) => {
    const patch = rows.slice(s, starts[k + 1] ?? rows.length).join('\n')
    const p = parsePatch(patch)
    return { path: p.newPath ?? p.oldPath ?? '', patch }
  })
}

/**
 * Unchanged old lines before each hunk that the patch leaves out: the
 * "n unchanged lines" between hunks. Lines after the last hunk aren't known
 * from a patch, so there is no entry for them.
 */
export function patchGaps(p: ParsedPatch): number[] {
  let end = 0 // last old line covered so far
  return p.hunks.map((h) => {
    const first = h.oldCount === 0 ? h.oldStart + 1 : h.oldStart
    const gap = Math.max(0, first - 1 - end)
    end = h.oldCount === 0 ? h.oldStart : h.oldStart + h.oldCount - 1
    return gap
  })
}
