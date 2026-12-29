/**
 * mockSource: a RecordSource over records in memory. The demo apps run on it
 * offline, and tests use it to drive the hooks. It searches, filters, sorts,
 * pages and counts facets the way the record system does (through the
 * schema's field kinds), keeps a version per record for If-Match, hides what
 * `visible` refuses (not found, never counted), and can play the server: change
 * a record as someone else, add one, or drop the live connection. Every write
 * keeps a revision (history, revision) with the patch's note, and posted
 * comments are kept after the `comments` option's own.
 */
import { fieldCompare, fieldMatches, fieldText, isEmpty, isFilterable, isSearchable } from '../record/fields'
import type { ActivityEntry, CommentEntry, FieldDef, RecordPatch, RecordSchema, RelationGroup } from '../record/types'
import {
  SourceError, type ActionInput, type Facet, type ListQuery, type ListResult, type LiveState, type RecordSource, type Revision, type SourceEvent,
} from './source'

type AnyField = FieldDef<never>

export type MockSourceOptions<R> = {
  /** The kind id ('soup.table'). */
  kind: string
  /** How to search, filter, sort and count: the kind's schema. */
  schema: RecordSchema<R>
  records: R[]
  /** Records this person may see. Others are absent: not listed, not counted, and get() is not found. */
  visible?: (record: R) => boolean
  /** The record's compartment, for ListQuery.compartments. */
  compartmentOf?: (record: R) => string | null | undefined
  /** Milliseconds every call waits, to show loading states. Default 0. */
  latency?: number
  /** What a transition does. Default: sets the schema's status field to the transition's `to`. */
  transitions?: Record<string, (record: R, value: unknown) => RecordPatch>
  /** What an action does: a patch to apply, or nothing. Throw a SourceError to refuse. */
  actions?: Record<string, (record: R, input: ActionInput) => RecordPatch | void>
  /** Build a record from create values. Default: the values plus a new id under `idKey`. */
  create?: (values: RecordPatch, n: number) => R
  /** Where `create` puts the id when it builds the record. Default 'id'. */
  idKey?: string
  activity?: (record: R) => ActivityEntry[]
  comments?: (record: R) => CommentEntry[]
  relations?: (record: R) => RelationGroup[]
  /** The default page size. Default 50. */
  pageSize?: number
  /** Who the person using the page is: the author of posted comments and the `by` of their revisions. Default 'You'. */
  me?: string
  /** The clock, for revision and comment times (tests). Default: now. */
  now?: () => Date
}

/** A mock source, with the server's side of things for demos and tests. */
export type MockSource<R> = RecordSource<R> & {
  /** Every record, visible or not, as the server holds them. */
  all(): R[]
  /** Change a record as someone else would: bumps its version, keeps a revision by `by`, and tells subscribers. */
  serverPatch(id: string, patch: RecordPatch, by?: string): R
  /** Add a record as the server would: subscribers hear 'added' (pages offer "Check again"). */
  serverAdd(record: R): void
  /** Drop or restore the live connection: subscribers hear 'stale' or 'live'. */
  setLive(live: boolean): void
  /** How many calls have been made, by method (tests). */
  readonly calls: Record<string, number>
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'))
    if (!ms) return resolve()
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(t)
      reject(new DOMException('Aborted', 'AbortError'))
    })
  })

const valuesOf = (f: AnyField, v: unknown): string[] => {
  if (isEmpty(f, v)) return []
  if (Array.isArray(v) && (f.kind === 'labels' || f.kind === 'references')) return v.map(String)
  if (f.kind === 'run') return [String((v as { status: string }).status)]
  if (f.kind === 'marking') return [String(typeof v === 'string' ? v : (v as { marking: string }).marking).toUpperCase()]
  if (typeof v === 'object') return []
  return [String(v)]
}

export function mockSource<R>(opts: MockSourceOptions<R>): MockSource<R> {
  const { schema, kind, latency = 0 } = opts
  const fields = [schema.title, ...schema.fields] as AnyField[]
  const fieldOf = (key: string) => fields.find((f) => f.key === key)
  const idOf = (r: R) => schema.id(r)
  let records = opts.records.map((r) => ({ ...r }) as R)
  const versions = new Map<string, number>()
  let made = 0
  const listeners = new Set<{ on: (e: SourceEvent<R>) => void; state?: (s: LiveState) => void }>()
  let live = true
  const calls: Record<string, number> = {}
  const count = (m: string) => (calls[m] = (calls[m] ?? 0) + 1)
  const me = opts.me ?? 'You'
  const now = opts.now ?? (() => new Date())
  const started = now()
  // Revisions per record, oldest first; the first is the record as given, made when first needed.
  const revisions = new Map<string, (Revision & { record: R })[]>()
  const posted = new Map<string, CommentEntry[]>()
  const revsOf = (id: string, current: R) => {
    let list = revisions.get(id)
    if (!list) revisions.set(id, (list = [{ rev: versionOf(id), at: started, record: current }]))
    return list
  }

  const versionOf = (id: string) => versions.get(id) ?? 1
  const withMeta = (r: R): R => ({ ...r, _version: versionOf(idOf(r)) }) as R
  const visible = (r: R) => opts.visible?.(r) ?? true
  const find = (id: string) => {
    const r = records.find((x) => idOf(x) === id)
    if (!r || !visible(r)) throw new SourceError('not_found')
    return r
  }
  const emit = (e: SourceEvent<R>) => {
    if (!live) return
    for (const l of listeners) l.on(e)
  }
  const write = (id: string, patch: RecordPatch, by: string = me, note?: string): R => {
    const old = records.find((x) => idOf(x) === id)!
    const next = { ...old, ...patch } as R
    const revs = revsOf(id, old)
    records = records.map((x) => (x === old ? next : x))
    versions.set(id, versionOf(id) + 1)
    revs.push({ rev: versionOf(id), at: now(), by, note: note?.trim() || undefined, record: next })
    if (visible(next)) emit({ type: 'changed', record: withMeta(next) })
    return withMeta(next)
  }

  const matchesSearch = (r: R, q: string) => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const text = fields.filter((f) => f === schema.title || isSearchable(f)).map((f) => fieldText(f, f.value(r as never))).join(' ').toLowerCase()
    return words.every((w) => text.includes(w))
  }
  const passes = (r: R, q: ListQuery, skip?: string) => {
    if (!visible(r)) return false
    if (q.compartments?.length && opts.compartmentOf && !q.compartments.includes(opts.compartmentOf(r) ?? '')) return false
    if (q.search?.trim() && !matchesSearch(r, q.search)) return false
    for (const [key, chosen] of Object.entries(q.filters ?? {})) {
      if (key === skip || !chosen.length) continue
      const f = fieldOf(key)
      if (!f) continue
      if (!fieldMatches(f, f.value(r as never), chosen)) return false
    }
    return true
  }

  const source: MockSource<R> = {
    kind,
    id: idOf,
    calls,
    async list(q, o) {
      count('list')
      await wait(latency, o?.signal)
      let rows = records.filter((r) => passes(r, q))
      if (q.sort) {
        const f = fieldOf(q.sort.key)
        if (f) {
          rows = [...rows].sort((a, b) => fieldCompare(f, f.value(a as never), f.value(b as never)))
          if (q.sort.desc) rows.reverse()
        }
      }
      const keys = q.facets ?? fields.filter((f) => isFilterable(f)).map((f) => f.key)
      const facets: Record<string, Facet[]> = {}
      for (const key of keys) {
        const f = fieldOf(key)
        if (!f) continue
        // A facet counts with every other filter applied, so choosing a value doesn't zero its siblings.
        const counts = new Map<string, number>()
        for (const r of records) if (passes(r, q, key)) for (const v of valuesOf(f, f.value(r as never))) counts.set(v, (counts.get(v) ?? 0) + 1)
        facets[key] = [...counts].map(([value, n]) => ({ value, count: n })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
      }
      const size = q.pageSize ?? opts.pageSize ?? 50
      const page = q.page ?? 0
      const result: ListResult<R> = { rows: rows.slice(page * size, page * size + size).map(withMeta), total: rows.length, facets, at: new Date() }
      return result
    },
    async get(id, o) {
      count('get')
      await wait(latency, o?.signal)
      return withMeta(find(id))
    },
    async patch(id, patch, o) {
      count('patch')
      await wait(latency, o?.signal)
      const r = find(id)
      if (o?.ifMatch !== undefined && String(o.ifMatch) !== String(versionOf(id))) throw new SourceError('conflict', undefined, { server: withMeta(r), status: 409 })
      const locks = (r as { _locks?: Record<string, string> })._locks
      const locked = Object.keys(patch).find((k) => locks?.[k])
      if (locked) throw new SourceError('refused', locks![locked], { status: 403 })
      return write(id, patch, me, o?.note)
    },
    async create(values, o) {
      count('create')
      await wait(latency, o?.signal)
      made += 1
      const r = opts.create ? opts.create(values, made) : ({ [opts.idKey ?? 'id']: `${kind}:new-${made}`, ...values } as R)
      records = [r, ...records]
      emit({ type: 'added', record: withMeta(r) })
      return withMeta(r)
    },
    async transition(id, tid, value, o) {
      count('transition')
      await wait(latency, o?.signal)
      const r = find(id)
      const can = (r as { _can?: string[] })._can
      if (can && !can.includes(tid)) throw new SourceError('refused')
      const t = schema.transitions?.find((x) => x.id === tid)
      const status = schema.status
      const statusField = status ? fieldOf(status) : undefined
      if (t && statusField && !t.from.includes(String(statusField.value(r as never)))) throw new SourceError('refused', `${t.label} can't be done from this state.`)
      const patch = opts.transitions?.[tid]?.(r, value) ?? (t && status ? { [status]: t.to } : undefined)
      if (!patch) throw new SourceError('refused')
      return write(id, patch)
    },
    async action(id, aid, input = {}, o) {
      count('action')
      await wait(latency, o?.signal)
      const r = find(id)
      const can = (r as { _can?: string[] })._can
      if (can && !can.includes(aid)) throw new SourceError('refused')
      const run = opts.actions?.[aid]
      if (!run) throw new SourceError('refused')
      const patch = run(r, input)
      return patch ? write(id, patch) : withMeta(r)
    },
    async activity(id) {
      return opts.activity?.(find(id)) ?? []
    },
    async comments(id) {
      count('comments')
      return [...(opts.comments?.(find(id)) ?? []), ...(posted.get(id) ?? [])]
    },
    async comment(id, text, o) {
      count('comment')
      await wait(latency, o?.signal)
      find(id)
      const t = text.trim()
      if (!t) throw new SourceError('invalid', 'Write a comment first.')
      const list = posted.get(id) ?? []
      const c: CommentEntry = { id: `${id}:comment-${list.length + 1}`, at: now(), author: me, text: t }
      posted.set(id, [...list, c])
      return c
    },
    async history(id, o) {
      count('history')
      await wait(latency, o?.signal)
      return revsOf(id, find(id)).map(({ record: _r, ...rev }) => rev).reverse()
    },
    async revision(id, rev, o) {
      count('revision')
      await wait(latency, o?.signal)
      const found = revsOf(id, find(id)).find((x) => String(x.rev) === String(rev))
      if (!found) throw new SourceError('not_found')
      return { ...found.record, _version: found.rev } as R
    },
    async relations(id) {
      return opts.relations?.(find(id)) ?? []
    },
    subscribe(on, state) {
      const l = { on, state }
      listeners.add(l)
      state?.(live ? 'live' : 'stale')
      return () => listeners.delete(l)
    },
    all: () => records,
    serverPatch: (id, patch, by = 'Someone else') => write(id, patch, by),
    serverAdd(record) {
      records = [record, ...records]
      if (visible(record)) emit({ type: 'added', record: withMeta(record) })
    },
    setLive(next) {
      live = next
      for (const l of listeners) l.state?.(next ? 'live' : 'stale')
    },
  }
  return source
}
