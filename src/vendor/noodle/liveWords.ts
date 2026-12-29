/**
 * Words for background work as it goes (LiveProgress): how long
 * something has been going, when the page last heard about it, and when the next look is. Pure,
 * so the wording is tested without a browser.
 */

/** A time as epoch milliseconds: an ISO string, a number, or nothing. */
export function ms(t: string | number | null | undefined): number | null {
  if (t == null || t === '') return null
  const n = typeof t === 'number' ? t : Date.parse(t)
  return Number.isFinite(n) ? n : null
}

/** A length of time in words: "8 s", "1 min 12 s", "2 h 5 min". Never negative. */
export function lengthWords(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  if (m < 60) return s % 60 ? `${m} min ${s % 60} s` : `${m} min`
  const h = Math.floor(m / 60)
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`
}

/** How long something has been going (or went): "Going for 1 min 12 s", "Took 8 s". */
export function elapsedWords(start: string | number | null | undefined, now: number, end?: string | number | null, going = 'Going for'): string {
  const a = ms(start)
  if (a == null) return ''
  const b = ms(end)
  return b != null ? `Took ${lengthWords((b - a) / 1000)}` : `${going} ${lengthWords((now - a) / 1000)}`
}

/** When the page last heard: "Checked just now", "Checked 12 s ago". */
export function checkedWords(at: number | null | undefined, now: number): string {
  if (at == null) return ''
  const s = Math.max(0, Math.round((now - at) / 1000))
  return s < 2 ? 'Checked just now' : `Checked ${lengthWords(s)} ago`
}

/** When the next look is: "next look in about 20 s", or "looking now" once it is due. */
export function nextWords(at: number | null | undefined, now: number, what = 'look'): string {
  if (at == null) return ''
  const s = Math.round((at - now) / 1000)
  return s <= 0 ? `${what === 'look' ? 'looking' : what} now` : `next ${what} in about ${lengthWords(s)}`
}



/** The states the live panels show. */
export type LiveProgressState = 'waiting' | 'running' | 'watching' | 'done' | 'warning' | 'failed' | 'cancelled'

export const LIVE_ENDED: readonly LiveProgressState[] = ['done', 'warning', 'failed', 'cancelled']
export const liveEnded = (s: LiveProgressState) => LIVE_ENDED.includes(s)

/** One step of a piece of background work. */
export type LiveProgressStep = { label: string; state: 'done' | 'now' | 'todo' | 'failed' | 'skipped' }

/**
 * Steps from an ordered list of labels and where the work is: steps before `at` are done, `at` is
 * going (or failed, when `failed`), and later ones are still to come. `at` past the end: all done.
 */
export function stepsAt(labels: readonly string[], at: number, failed = false): LiveProgressStep[] {
  return labels.map((label, i) => ({ label, state: i < at ? 'done' : i === at ? (failed ? 'failed' : 'now') : 'todo' }))
}

/** "Step 2 of 4: Loading into the table" for the step going, '' when none is. */
export function stepWords(steps: readonly LiveProgressStep[]): string {
  const i = steps.findIndex((s) => s.state === 'now' || s.state === 'failed')
  if (i < 0) return ''
  return `Step ${i + 1} of ${steps.length}: ${steps[i].label}`
}
