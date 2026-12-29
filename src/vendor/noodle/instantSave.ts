/**
 * Settings that apply the moment they change (FB-351): the machinery behind SaveStatus. It keeps two
 * copies of a settings object, what the server has confirmed and what the page shows. A change shows
 * at once and is sent by the page's own save call. Saves run one at a time, so each one starts from
 * what the last returned (an ETag for If-Match). When a save fails:
 *   - a switch or choice goes back to what the server has, and
 *   - typed text stays as typed, so the person can correct it,
 * and either way the error stays until a later save goes through.
 *
 *   const s = useInstantSave(settings, (patch, had) => save(patch, had.etag))
 *   <SaveStatus status={s.status} error={s.error ?? undefined} />
 *   <Switch checked={s.shown.mail} onCheckedChange={(mail) => void s.change({ mail })}>Send mail</Switch>
 *   <TextInput value={s.shown.host} onChange={(e) => void s.change({ host: e.target.value }, { defer: true })} onBlur={() => void s.commit(['host'])} />
 */
import { useEffect, useReducer, useRef } from 'react'
import type { SaveState } from './SaveStatus'

/** What useInstantSave says about the last change: the four states of SaveStatus a settings page needs. */
export type InstantSaveState = Extract<SaveState, 'idle' | 'saving' | 'saved' | 'failed'>

/** Sends what changed and answers with the settings as the server now has them. */
export type InstantSaveFn<T> = (patch: Partial<T>, confirmed: T) => Promise<T>

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export class InstantSaver<T extends Record<string, unknown>> {
  confirmed: T
  shown: T
  status: InstantSaveState = 'idle'
  error: string | null = null
  /** Keys typed but not yet saved because their save failed: the error stays until they save. */
  private unsaved = new Set<keyof T>()
  private pending = 0
  private settled: InstantSaveState = 'idle'
  private chain: Promise<void> = Promise.resolve()

  private save: InstantSaveFn<T>
  private onChange: () => void
  private describe: (e: unknown) => string

  constructor(initial: T, save: InstantSaveFn<T>, onChange: () => void = () => {}, describe: (e: unknown) => string = instantSaveProblem) {
    this.confirmed = initial
    this.shown = initial
    this.save = save
    this.onChange = onChange
    this.describe = describe
  }

  /** Replace the save call (a React page passes a fresh closure each render). */
  setSave(save: InstantSaveFn<T>, describe?: (e: unknown) => string) {
    this.save = save
    if (describe) this.describe = describe
  }

  /**
   * Show a change at once and save it. `defer` only shows it (typing); call commit on blur.
   * `keepOnFail` keeps the shown value when the save fails (typed text) instead of rolling back.
   */
  change(patch: Partial<T>, opts: { defer?: boolean; keepOnFail?: boolean } = {}): Promise<void> {
    this.shown = { ...this.shown, ...patch }
    this.onChange()
    if (opts.defer) return Promise.resolve()
    return this.commit(Object.keys(patch) as (keyof T)[], opts.keepOnFail ?? false)
  }

  /** Save the named keys (all by default) where what is shown differs from what the server has. */
  commit(keys: (keyof T)[] = Object.keys(this.shown) as (keyof T)[], keepOnFail = true): Promise<void> {
    this.pending++
    this.status = 'saving'
    this.onChange()
    const job = async () => {
      const patch: Partial<T> = {}
      for (const k of keys) if (!same(this.shown[k], this.confirmed[k])) patch[k] = this.shown[k]
      const changed = Object.keys(patch) as (keyof T)[]
      if (changed.length === 0) return this.finish(undefined)
      try {
        const next = await this.save(patch, this.confirmed)
        const before = this.confirmed
        this.confirmed = next
        // Keys the person hasn't touched since (while this save was going) follow the server's answer.
        const shown = { ...this.shown }
        for (const k of Object.keys(next) as (keyof T)[]) if (same(shown[k], before[k]) || (changed.includes(k) && same(shown[k], patch[k]))) shown[k] = next[k]
        this.shown = shown
        for (const k of changed) this.unsaved.delete(k)
        this.finish(null)
      } catch (e) {
        if (keepOnFail) for (const k of changed) this.unsaved.add(k)
        else {
          const back = { ...this.shown }
          for (const k of changed) back[k] = this.confirmed[k]
          this.shown = back
        }
        this.finish(this.describe(e))
      }
    }
    const run = this.chain.then(job)
    this.chain = run.catch(() => {})
    return run
  }

  /** The page reloaded what the server has: take it, but keep whatever the person is typing. */
  reset(next: T) {
    const before = this.confirmed
    this.confirmed = next
    const shown = { ...this.shown }
    for (const k of Object.keys(next) as (keyof T)[]) if (same(shown[k], before[k])) shown[k] = next[k]
    this.shown = shown
    this.onChange()
  }

  /** error: a refusal; null: a save went through; undefined: there was nothing to save. */
  private finish(error: string | null | undefined) {
    this.pending--
    if (error) this.error = error
    else if (error === null && this.unsaved.size === 0) this.error = null
    if (error !== undefined) this.settled = this.error ? 'failed' : 'saved'
    this.status = this.pending > 0 ? 'saving' : this.settled
    this.onChange()
  }
}

/** The words for a refused save when the page gives none of its own. */
export function instantSaveProblem(e: unknown): string {
  const x = e as { status?: number; message?: string } | null
  if (x && x.status === 412) return 'Someone else changed these settings just now. Reload the page to see their change, then try again.'
  if (x && x.status === 403) return "You don't have the role to change this."
  if (x && typeof x.message === 'string' && x.message) return x.message
  return 'Nothing answered, so nothing was changed.'
}

/**
 * A settings object that saves itself on change. `initial` is what the server sent; when `version`
 * changes (the page read it again), it takes the new copy and keeps whatever the person is typing.
 */
export function useInstantSave<T extends Record<string, unknown>>(initial: T, save: InstantSaveFn<T>, { describe, version }: {
  /** Words for a refused save. Default instantSaveProblem. */
  describe?: (error: unknown) => string
  version?: unknown
} = {}): InstantSaver<T> {
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const ref = useRef<InstantSaver<T> | null>(null)
  ref.current ??= new InstantSaver<T>(initial, save, redraw, describe)
  const saver = ref.current
  saver.setSave(save, describe)
  const first = useRef(true)
  const next = useRef(initial)
  next.current = initial
  useEffect(() => {
    if (first.current) first.current = false
    else saver.reset(next.current)
  }, [version, saver])
  return saver
}
