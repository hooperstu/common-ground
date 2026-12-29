/**
 * httpSource: a RecordSource over the Records API, `noodle.records/1`
 * (Noodle Platform). Same origin only: a base on another host is refused, so
 * nothing leaves an air-gapped page. `fetch` is passed in or the page's own.
 *
 *   GET    {base}/{kind}?search=&filter.<key>=a,b&sort=key|-key&page=&size=&compartments=&facets=
 *            → { rows, total, facets, at }
 *   GET    {base}/{kind}/{id}                       → record (404 for missing and hidden alike)
 *   PATCH  {base}/{kind}/{id}  If-Match: <version>  { …fields, _note? } → record; 409 → { record } (the server copy)
 *   POST   {base}/{kind}                            → record
 *   POST   {base}/{kind}/{id}/transitions/{tid}     { value }           → record
 *   POST   {base}/{kind}/{id}/actions/{aid}         { reason, values }  → record or 204
 *   GET    {base}/{kind}/{id}/activity | comments | relations
 *   GET    {base}/{kind}/{id}/history               → [{ rev, at, by?, note? }], newest first
 *   GET    {base}/{kind}/{id}/history/{rev}         → the record as it was
 *   POST   {base}/{kind}/{id}/comments              { text }            → comment or 204
 *   SSE    {base}/{kind}/events                     data: { type, record | id }
 *
 * A 403 on a read is 'not_found', so a hidden record reads exactly like a
 * missing one. A 403 on a write (patch, create, transition, action, comment)
 * is 'forbidden' and keeps the server's RFC 9457 problem: its `detail` (or
 * `title`) is the message, and a step-up problem sets `stepUp` (FB-057). The
 * person already has the record open, so saying why leaks nothing.
 *
 * Dates arrive as ISO strings; `revive` turns a record's into Dates (the
 * descriptor's timestamp fields, by default every key named in `dates`).
 */
import type { ActivityEntry, CommentEntry, RelationGroup } from '../record/types'
import {
  SourceError, type ListQuery, type ListResult, type LiveState, type RecordSource, type Revision, type SourceErrorKind, type SourceEvent, type SourceProblem,
} from './source'

export type HttpSourceOptions<R> = {
  /** Where the Records API is, on this origin ('/api/records/v1'). */
  base: string
  kind: string
  /** The record's id. Default: its `id` property. */
  id?: (record: R) => string
  /** Default: the page's fetch. */
  fetch?: typeof fetch
  /** Turn a record's JSON into R (dates and the like). Default: Dates for the keys in `dates`. */
  revive?: (json: Record<string, unknown>) => R
  /** Keys whose ISO strings become Dates when `revive` isn't given. */
  dates?: string[]
  /** Extra headers on every call (a CSRF token). */
  headers?: Record<string, string>
  /** For subscribe: the EventSource constructor. Default: the page's, when it has one. */
  EventSource?: typeof EventSource
}

/**
 * The error kind for an HTTP status. A 403 is 'not_found' on a read (hidden
 * reads as missing) and 'forbidden' on a write.
 */
export const errorKindFor = (status: number, write = false): SourceErrorKind =>
  status === 403 ? (write ? 'forbidden' : 'not_found') : status === 404 ? 'not_found' : status === 409 ? 'conflict' : status === 422 || status === 400 ? 'invalid' : status === 401 ? 'refused' : 'offline'

const problemOf = (body: unknown): SourceProblem | undefined => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return undefined
  const b = body as Record<string, unknown>
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
  const p: SourceProblem = { type: str(b.type), title: str(b.title), detail: str(b.detail), status: typeof b.status === 'number' ? b.status : undefined, stepUp: b.stepUp === true ? true : undefined }
  return p.type || p.title || p.detail || p.stepUp ? p : undefined
}

/** Refuses a base on another origin: the page may only talk to its own server. */
export function sameOriginBase(base: string, origin = typeof location === 'undefined' ? undefined : location.origin): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(base) || base.startsWith('//')) {
    const url = new URL(base, origin ?? 'http://invalid')
    if (!origin || url.origin !== origin) throw new Error(`httpSource only talks to this page's own server; ${url.origin} is another origin.`)
  }
  return base.replace(/\/+$/, '')
}

export function listParams(q: ListQuery): URLSearchParams {
  const p = new URLSearchParams()
  if (q.search?.trim()) p.set('search', q.search.trim())
  for (const [k, v] of Object.entries(q.filters ?? {})) if (v.length) p.set(`filter.${k}`, v.join(','))
  if (q.sort) p.set('sort', `${q.sort.desc ? '-' : ''}${q.sort.key}`)
  if (q.page) p.set('page', String(q.page))
  if (q.pageSize) p.set('size', String(q.pageSize))
  if (q.compartments?.length) p.set('compartments', q.compartments.join(','))
  if (q.facets?.length) p.set('facets', q.facets.join(','))
  return p
}

export function httpSource<R>(opts: HttpSourceOptions<R>): RecordSource<R> {
  const base = `${sameOriginBase(opts.base)}/${encodeURIComponent(opts.kind)}`
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a))
  const idOf = opts.id ?? ((r: R) => String((r as { id: unknown }).id))
  const revive =
    opts.revive ??
    ((json: Record<string, unknown>) => {
      const out: Record<string, unknown> = { ...json }
      for (const k of opts.dates ?? []) if (typeof out[k] === 'string') out[k] = new Date(out[k] as string)
      return out as R
    })

  async function call<T>(path: string, init: RequestInit & { signal?: AbortSignal } = {}): Promise<T> {
    const write = !!init.method && init.method !== 'GET' && init.method !== 'HEAD'
    const res = await doFetch(`${base}${path}`, {
      credentials: 'same-origin',
      ...init,
      headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...opts.headers, ...(init.headers as Record<string, string>) },
    }).catch((e) => {
      if (e instanceof DOMException && e.name === 'AbortError') throw e
      throw new SourceError('offline')
    })
    if (res.status === 204) return undefined as T
    const body = await res.json().catch(() => undefined)
    if (!res.ok) {
      const kind = errorKindFor(res.status, write)
      const server = kind === 'conflict' && body?.record ? revive(body.record) : undefined
      // Not found reads the same whether the record is missing or hidden: the server's words are not shown.
      if (kind === 'not_found' || kind === 'offline') throw new SourceError(kind, undefined, { status: res.status })
      const problem = problemOf(body)
      const message = problem?.detail ?? problem?.title ?? (typeof body?.message === 'string' && body.message ? (body.message as string) : undefined)
      throw new SourceError(kind, message, { server, status: res.status, problem })
    }
    return body as T
  }
  const one = (id: string) => `/${encodeURIComponent(id)}`

  return {
    kind: opts.kind,
    id: idOf,
    async list(q, o) {
      const qs = listParams(q).toString()
      const res = await call<{ rows: Record<string, unknown>[]; total: number; facets?: ListResult<R>['facets']; at?: string }>(qs ? `?${qs}` : '', { signal: o?.signal })
      return { rows: res.rows.map(revive), total: res.total, facets: res.facets ?? {}, at: res.at ? new Date(res.at) : new Date() }
    },
    get: async (id, o) => revive(await call(one(id), { signal: o?.signal })),
    patch: async (id, patch, o) =>
      revive(
        await call(one(id), {
          method: 'PATCH',
          body: JSON.stringify(o?.note?.trim() ? { ...patch, _note: o.note.trim() } : patch),
          signal: o?.signal,
          headers: o?.ifMatch !== undefined ? { 'If-Match': String(o.ifMatch) } : {},
        }),
      ),
    create: async (values, o) => revive(await call('', { method: 'POST', body: JSON.stringify(values), signal: o?.signal })),
    transition: async (id, tid, value, o) => revive(await call(`${one(id)}/transitions/${encodeURIComponent(tid)}`, { method: 'POST', body: JSON.stringify({ value }), signal: o?.signal })),
    async action(id, aid, input = {}, o) {
      const r = await call<Record<string, unknown> | undefined>(`${one(id)}/actions/${encodeURIComponent(aid)}`, { method: 'POST', body: JSON.stringify(input), signal: o?.signal })
      return r ? revive(r) : undefined
    },
    activity: async (id, o) => (await call<(ActivityEntry & { at: string })[]>(`${one(id)}/activity`, { signal: o?.signal })).map((e) => ({ ...e, at: new Date(e.at) })),
    comments: async (id, o) => (await call<(CommentEntry & { at: string })[]>(`${one(id)}/comments`, { signal: o?.signal })).map((e) => ({ ...e, at: new Date(e.at) })),
    relations: (id, o) => call<RelationGroup[]>(`${one(id)}/relations`, { signal: o?.signal }),
    async comment(id, text, o) {
      const c = await call<(CommentEntry & { at: string }) | undefined>(`${one(id)}/comments`, { method: 'POST', body: JSON.stringify({ text }), signal: o?.signal })
      return c ? { ...c, at: new Date(c.at) } : undefined
    },
    history: async (id, o) => (await call<(Revision & { at: string })[]>(`${one(id)}/history`, { signal: o?.signal })).map((e) => ({ ...e, at: new Date(e.at) })),
    revision: async (id, rev, o) => revive(await call(`${one(id)}/history/${encodeURIComponent(String(rev))}`, { signal: o?.signal })),
    subscribe(listener, onState) {
      const ES = opts.EventSource ?? (typeof EventSource === 'undefined' ? undefined : EventSource)
      if (!ES) {
        onState?.('stale')
        return () => undefined
      }
      const es = new ES(`${base}/events`, { withCredentials: true })
      const state = (s: LiveState) => onState?.(s)
      es.onopen = () => state('live')
      es.onerror = () => state('stale')
      es.onmessage = (m) => {
        try {
          const e = JSON.parse(m.data as string) as { type: SourceEvent<R>['type']; record?: Record<string, unknown>; id?: string }
          if (e.type === 'removed' && e.id) listener({ type: 'removed', id: e.id })
          else if (e.record && (e.type === 'changed' || e.type === 'added')) listener({ type: e.type, record: revive(e.record) })
        } catch {
          // A malformed event is dropped; the next good one still lands.
        }
      }
      return () => es.close()
    },
  }
}

/** Which adapter a deployment uses: the mock (offline demos) or the Records API. */
export type SourceConfig = { adapter: 'mock' } | { adapter: 'http'; base: string; headers?: Record<string, string> }

/**
 * Picks the adapter by config, so an app's code is the same offline and
 * served: `sourceFor(config, 'soup.table', () => mockSource({...}))`.
 */
export function sourceFor<R>(config: SourceConfig, kind: string, mock: () => RecordSource<R>, http?: Omit<HttpSourceOptions<R>, 'base' | 'kind'>): RecordSource<R> {
  return config.adapter === 'mock' ? mock() : httpSource<R>({ ...http, base: config.base, kind, headers: { ...http?.headers, ...config.headers } })
}
