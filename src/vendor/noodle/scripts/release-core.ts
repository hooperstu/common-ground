/**
 * Release logic for vendored copies of the design system: manifests, version
 * comparison and changelog slicing. Used by three callers that must agree:
 *
 *   scripts/ds-release.ts                 builds releases/noodle-<version>/
 *   scripts/check-release.ts              the CLI shipped inside each release
 *   src/design/pages/resources/Releases   the drag-and-drop check in the docs
 *
 * Pure and dependency-free (runs in Node 22.6+ and in the browser), and written
 * as erasable TypeScript only, because the release builder copies this file
 * into every release as scripts/release-core.ts.
 */

/** `MANIFEST.json` in a release: every file in the folder (except itself) and its sha256. */
export type Manifest = { version: string; files: Record<string, string> }

export type FileDiff = {
  /** In both, hash differs. */
  changed: string[]
  /** In the reference, not in the other side. */
  missing: string[]
  /** In the other side, not in the reference. */
  added: string[]
  /** In both with the same hash. */
  same: number
}

export type ChangelogEntry = {
  /** "0.8.0", or "Unreleased". */
  version: string
  /** ISO date from the heading, when it has one. */
  date?: string
  /** The heading line as written, without "## ". */
  heading: string
  /** Markdown under the heading, up to the next "## " heading. */
  body: string
}

export type BumpKind = 'patch' | 'minor' | 'major'

/** Files that never belong in a manifest: the manifest itself, dotfiles, OS litter. */
export function isIgnoredPath(path: string): boolean {
  if (path === 'MANIFEST.json') return true
  return path.split('/').some((part) => part.startsWith('.') || part === '__MACOSX' || part === '__tests__' || part === 'Thumbs.db')
}

// ---------------------------------------------------------------- hashing

/** Lower-case hex sha256 of some bytes (Web Crypto: the browser and Node alike). */
export async function sha256Hex(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  const digest = await globalThis.crypto.subtle.digest('SHA-256', view as Uint8Array<ArrayBuffer>)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** A manifest's canonical text (sorted paths, two-space indent, trailing newline), as written to disk. */
export function manifestJson(m: Manifest): string {
  const files = Object.fromEntries(Object.keys(m.files).sort().map((k) => [k, m.files[k]]))
  return JSON.stringify({ version: m.version, files }, null, 2) + '\n'
}

/** Reads a MANIFEST.json; throws a readable error when it isn't one. */
export function parseManifest(text: string): Manifest {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('MANIFEST.json is not valid JSON')
  }
  const m = data as Partial<Manifest>
  if (!m || typeof m.version !== 'string' || !m.files || typeof m.files !== 'object') throw new Error('MANIFEST.json has no "version" and "files"')
  return { version: m.version, files: m.files as Record<string, string> }
}

// ---------------------------------------------------------------- diffing

/**
 * Compares actual files (path → sha256) against a reference (usually the
 * folder's own manifest). Reference paths outside the folder ("../…", as in
 * manifests written before ds:release) can't be checked and are skipped.
 */
export function diffFiles(reference: Record<string, string>, actual: Record<string, string>): FileDiff {
  const changed: string[] = []
  const missing: string[] = []
  let same = 0
  for (const [path, hash] of Object.entries(reference)) {
    if (path.startsWith('../')) continue
    if (!(path in actual)) missing.push(path)
    else if (actual[path] !== hash) changed.push(path)
    else same++
  }
  const added = Object.keys(actual).filter((p) => !(p in reference) && !isIgnoredPath(p))
  return { changed: changed.sort(), missing: missing.sort(), added: added.sort(), same }
}

export const hasDrift = (d: FileDiff) => d.changed.length + d.missing.length + d.added.length > 0

/**
 * Where a dropped folder's release root is: the folder holding the shallowest
 * MANIFEST.json. Returns the prefix to strip ("" or "noodle/"), or null.
 */
export function findReleaseRoot(paths: string[]): string | null {
  const manifests = paths.filter((p) => p === 'MANIFEST.json' || p.endsWith('/MANIFEST.json'))
  if (!manifests.length) return null
  const best = manifests.sort((a, b) => a.split('/').length - b.split('/').length)[0]
  return best.slice(0, -'MANIFEST.json'.length)
}

// ---------------------------------------------------------------- versions

/** [major, minor, patch, prerelease] or null when it isn't semver-shaped. */
export function parseVersion(v: string): [number, number, number, string] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([\w.-]+))?$/.exec(v.trim())
  return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] ?? ''] : null
}

/** Negative when a < b, 0 when equal, positive when a > b. A prerelease sorts before its release. */
export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a)
  const pb = parseVersion(b)
  if (!pa || !pb) throw new Error(`Not a version: ${pa ? b : a}`)
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return (pa[i] as number) - (pb[i] as number)
  if (pa[3] === pb[3]) return 0
  if (!pa[3]) return 1
  if (!pb[3]) return -1
  return pa[3] < pb[3] ? -1 : 1
}

export function bumpVersion(v: string, kind: BumpKind): string {
  const p = parseVersion(v)
  if (!p) throw new Error(`Not a version: ${v}`)
  const [major, minor, patch] = p
  if (kind === 'major') return `${major + 1}.0.0`
  if (kind === 'minor') return `${major}.${minor + 1}.0`
  return `${major}.${minor}.${patch + 1}`
}

export type VersionStatus = 'current' | 'behind' | 'ahead' | 'unknown'

export function versionStatus(theirs: string, latest: string): VersionStatus {
  if (!parseVersion(theirs) || !parseVersion(latest)) return 'unknown'
  const c = compareVersions(theirs, latest)
  return c === 0 ? 'current' : c < 0 ? 'behind' : 'ahead'
}

// ---------------------------------------------------------------- changelog

const HEADING = /^## +(Unreleased|v?\d+\.\d+\.\d+(?:-[\w.-]+)?)\b(.*)$/i

/** Splits CHANGELOG.md into its "## <version>" entries, top first. Text before the first heading is dropped. */
export function parseChangelog(md: string): ChangelogEntry[] {
  const entries: ChangelogEntry[] = []
  let current: ChangelogEntry | null = null
  const body: string[] = []
  const flush = () => {
    if (current) entries.push({ ...current, body: body.join('\n').trim() })
    body.length = 0
  }
  for (const line of md.split(/\r?\n/)) {
    const m = HEADING.exec(line)
    if (m) {
      flush()
      const unreleased = m[1].toLowerCase() === 'unreleased'
      const date = /(\d{4}-\d{2}-\d{2})/.exec(m[2])?.[1]
      current = { version: unreleased ? 'Unreleased' : m[1].replace(/^v/, ''), date, heading: line.slice(3).trim(), body: '' }
    } else if (current) body.push(line)
  }
  flush()
  return entries
}

/**
 * The breaking changes in entries: the top-level bullets under each "### Breaking"
 * heading, newest entry first, each with the version it came in. UPGRADE.md lists
 * these before anything else, so an app can adopt a release without reading it all.
 */
export function breakingChanges(entries: ChangelogEntry[]): { version: string; text: string }[] {
  const out: { version: string; text: string }[] = []
  for (const e of entries) {
    let inside = false
    let item: string[] | null = null
    const push = () => { if (item) out.push({ version: e.version, text: item.join(' ').replace(/\s+/g, ' ').trim() }); item = null }
    for (const line of e.body.split(/\r?\n/)) {
      if (/^#{3,}\s/.test(line)) { push(); inside = /^###\s+breaking\b/i.test(line); continue }
      if (!inside) continue
      if (/^[-*]\s+/.test(line)) { push(); item = [line.replace(/^[-*]\s+/, '')] }
      else if (item && line.trim()) item.push(line.trim())
      else if (!line.trim()) { /* blank line: an item may continue after it only if indented */ }
    }
    push()
  }
  return out
}

/** Released entries with from < version <= to, newest first. "Unreleased" is never included. */
export function changesBetween(md: string, from: string, to: string): ChangelogEntry[] {
  return parseChangelog(md).filter(
    (e) => e.version !== 'Unreleased' && parseVersion(e.version) && compareVersions(e.version, from) > 0 && compareVersions(e.version, to) <= 0,
  )
}

/** Entries back as Markdown, each under its own "## " heading. */
export function entriesToMarkdown(entries: ChangelogEntry[]): string {
  return entries.map((e) => `## ${e.heading}\n\n${e.body}`).join('\n\n') + (entries.length ? '\n' : '')
}

/**
 * The bump a release needs, read from the top "## Unreleased" entry (the
 * automatic release on every green build uses it):
 * - null: nothing to release (no Unreleased entry, or it is empty)
 * - a "### Breaking" section: major from 1.0.0 on, minor before it (0.x semver)
 * - a "### Added" section: minor
 * - anything else (Changed, Fixed, ...): patch
 */
export function autoBump(md: string, current: string): BumpKind | null {
  const top = parseChangelog(md)[0]
  if (!top || top.version !== 'Unreleased') return null
  const body = top.body.replace(/<!--[\s\S]*?-->/g, '')
  if (!body.trim()) return null
  if (/^###\s+breaking\b/im.test(body)) return (parseVersion(current)?.[0] ?? 0) >= 1 ? 'major' : 'minor'
  if (/^###\s+added\b/im.test(body)) return 'minor'
  return 'patch'
}

/** Puts an empty "## Unreleased" entry back above the newest release, ready for the next change. */
export function reopenChangelog(md: string): string {
  if (parseChangelog(md)[0]?.version === 'Unreleased') return md
  const at = md.search(/^## +v?\d+\.\d+\.\d+/m)
  return at < 0 ? `${md.trimEnd()}\n\n## Unreleased\n` : `${md.slice(0, at)}## Unreleased\n\n${md.slice(at)}`
}

/**
 * The release-time stamp: renames the top "## Unreleased" heading to
 * "## <version> (<date>)". Throws when there is no Unreleased entry or it is
 * empty, because a release with nothing logged is a half-done change.
 */
export function stampChangelog(md: string, version: string, date: string): string {
  const entries = parseChangelog(md)
  const top = entries[0]
  if (!top || top.version !== 'Unreleased') throw new Error('CHANGELOG.md has no "## Unreleased" entry at the top: log the change before releasing')
  if (!top.body.replace(/<!--[\s\S]*?-->/g, '').trim()) throw new Error('The "## Unreleased" entry in CHANGELOG.md is empty: log the change before releasing')
  return md.replace(/^## +Unreleased\b.*$/im, `## ${version} (${date})`)
}
