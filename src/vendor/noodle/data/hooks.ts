/**
 * useCollection and useRecord: what a page needs from a RecordSource, so no
 * page writes its own loading, error, optimistic change, undo, conflict or
 * live-update code (FB-028).
 *
 * Nothing refreshes on a timer. A live subscription updates the records on
 * screen in place; records added or removed elsewhere are counted in
 * `waiting` until the person chooses "Check again" (`refresh`). When the
 * subscription drops, `stale` turns true and the data stays as it was.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeResult, RecordPatch } from '../record/types'
import {
  SourceError, isSourceError, versionOf, type ActionInput, type Facet, type ListQuery, type RecordSource,
} from './source'



const errorOf = (e: unknown): SourceError =>
  isSourceError(e) ? e : new SourceError('offline', e instanceof Error && e.message ? e.message : undefined)
const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError'

/** A failed source call as a ChangeResult: the error's words, and `stepUp` when confirming who they are may let it through. */
export const changeError = (e: unknown): { error: string; stepUp?: boolean } => {
  const err = errorOf(e)
  return err.stepUp ? { error: err.message, stepUp: true } : { error: err.message }
}

/** Shared by both hooks: when data last arrived, and the subscription state. */
export type LiveInfo = {
  /** When the data on screen was fetched or last updated live. */
  updatedAt: Date | null
  /** The live connection dropped: what's on screen may be out of date. */
  stale: boolean
  /** Fetch again ("Check again"). */
  refresh: () => void
}

export type CollectionState<R> = LiveInfo & {
  rows: R[]
  total: number
  /** Another page follows and the total isn't known: `total` is only what has been read so far. */
  more: boolean
  facets: Record<string, Facet[]>
  /** True until the first answer, and while a new query is fetched. */
  loading: boolean
  error: SourceError | null
  /** Records added or removed elsewhere since the last fetch: offer "Check again". */
  waiting: number
  /**
   * Change one record now, on screen, then on the server. Returns an undo,
   * or { error } (and the screen goes back) when the server refuses.
   */
  patch: (id: string, patch: RecordPatch) => Promise<ChangeResult>
}

/**
 * Many records from a source: the query in, rows, total and facets out.
 * A new query aborts the call in flight. With no source (null) it asks
 * nothing and answers no rows: for a component that is server-driven only
 * when given a source (Collection).
 */
export function useCollection<R>(source: RecordSource<R> | null | undefined, query: ListQuery): CollectionState<R> {
  const [rows, setRows] = useState<R[]>([])
  const [total, setTotal] = useState(0)
  const [more, setMore] = useState(false)
  const [facets, setFacets] = useState<Record<string, Facet[]>>({})
  const [loading, setLoading] = useState(!!source)
  const [error, setError] = useState<SourceError | null>(null)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const [stale, setStale] = useState(false)
  const [waiting, setWaiting] = useState(0)
  const [tick, setTick] = useState(0)
  const key = JSON.stringify(query)
  const rowsRef = useRef(rows)
  rowsRef.current = rows

  useEffect(() => {
    if (!source) return
    const ctl = new AbortController()
    setLoading(true)
    source
      .list(JSON.parse(key) as ListQuery, { signal: ctl.signal })
      .then((res) => {
        setRows(res.rows)
        setTotal(res.total)
        setMore(!!res.more)
        setFacets(res.facets)
        setUpdatedAt(res.at)
        setError(null)
        setWaiting(0)
        setLoading(false)
      })
      .catch((e) => {
        if (isAbort(e)) return
        setError(errorOf(e))
        setLoading(false)
      })
    return () => ctl.abort()
  }, [source, key, tick])

  useEffect(() => {
    if (!source?.subscribe) return
    return source.subscribe(
      (e) => {
        if (e.type === 'changed') {
          const id = source.id(e.record)
          if (rowsRef.current.some((r) => source.id(r) === id)) {
            setRows((rs) => rs.map((r) => (source.id(r) === id ? e.record : r)))
            setUpdatedAt(new Date())
          }
          // A change to a record not on this page may move it into the query: count it as waiting.
          else setWaiting((n) => n + 1)
        } else setWaiting((n) => n + 1)
      },
      (state) => setStale(state === 'stale'),
    )
  }, [source])

  const refresh = useCallback(() => setTick((t) => t + 1), [])

  const patch = useCallback(
    async (id: string, change: RecordPatch): Promise<ChangeResult> => {
      if (!source?.patch) return { error: 'This can’t be changed here.' }
      const before = rowsRef.current.find((r) => source.id(r) === id)
      if (!before) return { error: 'Page not found' }
      const previous: RecordPatch = Object.fromEntries(Object.keys(change).map((k) => [k, (before as Record<string, unknown>)[k]]))
      const swap = (r: R) => setRows((rs) => rs.map((x) => (source.id(x) === id ? r : x)))
      swap({ ...before, ...change })
      try {
        const saved = await source.patch(id, change, { ifMatch: versionOf(before) })
        swap(saved)
        return () => void source.patch!(id, previous).then(swap, () => undefined)
      } catch (e) {
        const err = errorOf(e)
        swap(err.kind === 'conflict' && err.server ? (err.server as R) : before)
        return { error: err.message }
      }
    },
    [source],
  )

  return { rows, total, more, facets, loading, error, updatedAt, stale, waiting, refresh, patch }
}

/** A refused save that someone else's change caused: what you tried, and the server's copy to merge with. */
export type RecordConflict<R> = { mine: RecordPatch; server: R }

export type RecordState<R> = LiveInfo & {
  record: R | null
  loading: boolean
  /** Anything but not found. */
  error: SourceError | null
  /** The record doesn't exist or this person may not see it: show "Page not found", the same for both. */
  notFound: boolean
  /** A save refused because the record changed meanwhile. Show MergeView; `resolve` saves the merged values or drops them. */
  conflict: RecordConflict<R> | null
  resolve: (merged: RecordPatch | null) => Promise<ChangeResult>
  /**
   * Change fields now, on screen, then on the server: an undo, or { error }. A
   * conflict sets `conflict`. `note` is saved with the version (the editor's "What changed?").
   */
  patch: (patch: RecordPatch, opts?: { note?: string }) => Promise<ChangeResult>
  /** Run a transition through the source, then show the server's copy. A refusal is { error, stepUp? }. */
  transition: (transitionId: string, value?: unknown) => Promise<ChangeResult>
  /** Run an action through the source, with the recorded reason. A refusal is { error, stepUp? }. */
  action: (actionId: string, input?: ActionInput) => Promise<ChangeResult>
}

/** Which record a finished move or action was on: the source's kind, the record's id, and the transition or action id. */
export type RecordDoneContext = { kind: string; id: string; action: string }

/**
 * Called once a transition or action has finished: the source call resolved
 * and the record was read again (the copy the call answered with, or a fresh
 * get when it answered nothing). `result` is that record; null when it can no
 * longer be read (the action removed it, or hid it from this person).
 */
export type RecordDoneHandler<R> = (result: R | null, context: RecordDoneContext) => void

export type UseRecordOptions<R> = {
  /** After an action finishes and the record is read again: refresh the panels beside the record (FB-058). */
  onActionDone?: RecordDoneHandler<R>
  /** After a transition finishes and the record is read again. */
  onTransition?: RecordDoneHandler<R>
}

/** One record from a source, kept live while the page is open. */
export function useRecord<R>(source: RecordSource<R>, id: string | null, options: UseRecordOptions<R> = {}): RecordState<R> {
  const handlers = useRef(options)
  handlers.current = options
  const [record, setRecord] = useState<R | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<SourceError | null>(null)
  const [conflict, setConflict] = useState<RecordConflict<R> | null>(null)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const [stale, setStale] = useState(false)
  const [tick, setTick] = useState(0)
  const ref = useRef(record)
  ref.current = record

  useEffect(() => {
    if (id === null) {
      setRecord(null)
      setLoading(false)
      setError(new SourceError('not_found'))
      return
    }
    const ctl = new AbortController()
    setLoading(true)
    source
      .get(id, { signal: ctl.signal })
      .then((r) => {
        setRecord(r)
        setError(null)
        setUpdatedAt(new Date())
        setLoading(false)
      })
      .catch((e) => {
        if (isAbort(e)) return
        setRecord(null)
        setError(errorOf(e))
        setLoading(false)
      })
    return () => ctl.abort()
  }, [source, id, tick])

  useEffect(() => {
    if (!source.subscribe || id === null) return
    return source.subscribe(
      (e) => {
        if (e.type === 'changed' && source.id(e.record) === id) {
          setRecord(e.record)
          setUpdatedAt(new Date())
        } else if (e.type === 'removed' && e.id === id) setError(new SourceError('not_found'))
      },
      (state) => setStale(state === 'stale'),
    )
  }, [source, id])

  const refresh = useCallback(() => setTick((t) => t + 1), [])

  const save = useCallback(
    async (change: RecordPatch, ifMatch: string | number | undefined, before: R, note?: string): Promise<ChangeResult> => {
      if (!source.patch || id === null) return { error: 'This can’t be changed here.' }
      const previous: RecordPatch = Object.fromEntries(Object.keys(change).map((k) => [k, (before as Record<string, unknown>)[k]]))
      setRecord({ ...before, ...change })
      try {
        const saved = await source.patch(id, change, { ifMatch, note })
        setRecord(saved)
        setConflict(null)
        return () => void source.patch!(id, previous).then(setRecord, () => undefined)
      } catch (e) {
        const err = errorOf(e)
        if (err.kind === 'conflict' && err.server) {
          setRecord(err.server as R)
          setConflict({ mine: change, server: err.server as R })
          return { error: err.message }
        }
        setRecord(before)
        return changeError(err)
      }
    },
    [source, id],
  )

  const patch = useCallback(
    async (change: RecordPatch, opts?: { note?: string }) => (ref.current ? save(change, versionOf(ref.current), ref.current, opts?.note) : { error: 'Page not found' }),
    [save],
  )

  const resolve = useCallback(
    async (merged: RecordPatch | null): Promise<ChangeResult> => {
      const c = conflict
      setConflict(null)
      if (!c || !merged) return
      return save(merged, versionOf(c.server), c.server)
    },
    [conflict, save],
  )

  const run = useCallback(
    async (call: () => Promise<R | void>, done: 'onActionDone' | 'onTransition', rid: string, which: string): Promise<ChangeResult> => {
      let r: R | void
      try {
        r = await call()
      } catch (e) {
        return changeError(e)
      }
      // Read again: the copy the call answered with, or a fresh get when it answered nothing.
      let fresh: R | null = r ?? null
      if (!fresh) {
        try {
          fresh = await source.get(rid)
        } catch (e) {
          if (errorOf(e).kind === 'not_found') setError(new SourceError('not_found'))
          fresh = null
        }
      }
      if (fresh) {
        setRecord(fresh)
        setError(null)
        setUpdatedAt(new Date())
      }
      handlers.current[done]?.(fresh, { kind: source.kind, id: rid, action: which })
    },
    [source],
  )
  const transition = useCallback(
    (tid: string, value?: unknown) =>
      source.transition && id !== null ? run(() => source.transition!(id, tid, value), 'onTransition', id, tid) : Promise.resolve({ error: 'This can’t be done here.' }),
    [source, id, run],
  )
  const action = useCallback(
    (aid: string, input?: ActionInput) =>
      source.action && id !== null ? run(() => source.action!(id, aid, input), 'onActionDone', id, aid) : Promise.resolve({ error: 'This can’t be done here.' }),
    [source, id, run],
  )

  const notFound = error?.kind === 'not_found'
  return useMemo(
    () => ({ record, loading, error: notFound ? null : error, notFound, conflict, resolve, patch, transition, action, updatedAt, stale, refresh }),
    [record, loading, error, notFound, conflict, resolve, patch, transition, action, updatedAt, stale, refresh],
  )
}
