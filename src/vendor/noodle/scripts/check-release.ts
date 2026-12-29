/**
 * Checks a vendored Noodle release against its own MANIFEST.json: which files
 * were changed, removed or added since it was dropped in. Ships inside every
 * release folder (scripts/check-release.ts), so a project runs:
 *
 *   node src/vendor/noodle/scripts/check-release.ts
 *   node src/vendor/noodle/scripts/check-release.ts --against path/to/noodle-0.9.0
 *
 *   --dir <folder>       the release folder to check (default: this script's parent folder)
 *   --against <folder|MANIFEST.json>
 *                        a newer release: also print whether you are behind, the
 *                        changelog entries between, and the files an upgrade replaces
 *   --json               print the result as JSON
 *
 * Exits 1 when files drifted from the manifest, 2 when it can't read one, else 0.
 * Needs Node 22.6 or later (it runs TypeScript directly). Works offline.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { changesBetween, diffFiles, hasDrift, isIgnoredPath, parseManifest, sha256Hex, versionStatus, type Manifest } from './release-core.ts'

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : undefined
}
const DIR = resolve(arg('dir') ?? join(dirname(fileURLToPath(import.meta.url)), '..'))
const AGAINST = arg('against')
const JSON_OUT = process.argv.includes('--json')

const walk = (dir: string, root = dir): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    const rel = relative(root, p)
    if (isIgnoredPath(rel)) return []
    return statSync(p).isDirectory() ? walk(p, root) : [rel.split('\\').join('/')]
  })

function readManifest(path: string): Manifest {
  const file = statSync(path).isDirectory() ? join(path, 'MANIFEST.json') : path
  if (!existsSync(file)) throw new Error(`No MANIFEST.json in ${path}`)
  return parseManifest(readFileSync(file, 'utf8'))
}

async function main() {
  const manifest = readManifest(DIR)
  const actual: Record<string, string> = {}
  for (const rel of walk(DIR)) actual[rel] = await sha256Hex(readFileSync(join(DIR, rel)))
  const drift = diffFiles(manifest.files, actual)

  let upgrade: { latest: string; status: string; entries: { heading: string }[]; replaces: number } | undefined
  let changelog = ''
  if (AGAINST) {
    const target = resolve(AGAINST)
    const latest = readManifest(target)
    const folder = statSync(target).isDirectory() ? target : dirname(target)
    const log = existsSync(join(folder, 'CHANGELOG.md')) ? readFileSync(join(folder, 'CHANGELOG.md'), 'utf8') : ''
    const entries = changesBetween(log, manifest.version, latest.version)
    const d = diffFiles(manifest.files, latest.files)
    upgrade = { latest: latest.version, status: versionStatus(manifest.version, latest.version), entries, replaces: d.changed.length + d.missing.length + d.added.length }
    changelog = entries.map((e) => `  - ${e.heading}`).join('\n')
  }

  if (JSON_OUT) {
    console.log(JSON.stringify({ dir: DIR, version: manifest.version, drift, upgrade }, null, 2))
  } else {
    const name = basename(DIR)
    console.log(`Noodle ${manifest.version} in ${name}/: ${drift.same} of ${Object.keys(manifest.files).length} files match MANIFEST.json`)
    const list = (label: string, items: string[]) => items.length && console.log(`\n${label} (${items.length}):\n${items.map((p) => `  ${p}`).join('\n')}`)
    list('Changed locally', drift.changed)
    list('Missing', drift.missing)
    list('Added (not in the release)', drift.added)
    if (!hasDrift(drift)) console.log('No local changes.')
    if (upgrade) {
      const s = upgrade.status
      console.log(`\nLatest: ${upgrade.latest}. ${s === 'current' ? 'You have the latest release.' : s === 'behind' ? `You are behind; upgrading replaces ${upgrade.replaces} files.` : s === 'ahead' ? 'Your copy is newer than that release.' : 'Versions could not be compared.'}`)
      if (changelog) console.log(`Changelog entries since ${manifest.version}:\n${changelog}`)
    }
    if (hasDrift(drift)) console.log('\nLocal changes are lost when you upgrade by replacing the folder: send them back as feedback, or note them.')
  }
  process.exitCode = hasDrift(drift) ? 1 : 0
}

main().catch((e: unknown) => {
  console.error(`check-release: ${e instanceof Error ? e.message : String(e)}`)
  process.exitCode = 2
})
