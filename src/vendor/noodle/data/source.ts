/**
 * The data layer (FB-028): one interface between Noodle's templates and
 * wherever records live. An app hands a RecordSource to useCollection and
 * useRecord, and the hooks own loading, errors, optimistic changes with undo,
 * conflicts and live updates. Two adapters ship: mockSource (in memory, for
 * demos and tests, offline) and httpSource (noodle.records/1, same origin).
 *
 * Records are plain objects. The server adds meta fields that start with an
 * underscore, and the templates act on them:
 *   _version  what If-Match sends; a stale one answers 409 with the server copy
 *   _marking  the record's label (MarkingValue), feeds highestMarking
 *   _can      the transitions and actions this person may run; others are absent
 *   _locks    field key → what sets it instead ("Set when the run finishes"),
 *             on a record this person may edit. Never a permission refusal: a
 *             person who may not edit gets no `edit` in `_can`, no Edit and no
 *             `_locks` (RecordPage `readOnly`) (FB-270)
 * A field policy hides is left out, like an empty one. Only where the product
 * has decided people may know it exists does it arrive as
 * `{ withheld: true, reason }`.
 */
import type { ActivityEntry, CommentEntry, MarkingValue, RecordPatch, RelationGroup } from '../record/types'

/** What the server adds to every record. */
export type RecordMeta = {
  _version?: string | number
  _marking?: MarkingValue | string
  _can?: string[]
  _locks?: Record<string, string>
}

/** A sort: a field key, ascending unless desc. */
export type SourceSort = { key: string; desc?: boolean }

/** What a list asks for. Every part is optional; the source answers with what it can. */
export type ListQuery = {
  /** Free text, matched by the source against its searchable fields. */
  search?: string
  /** Field key → values; a record passes when its value is any of them. */
  filters?: Record<string, string[]>
  sort?: SourceSort
  /** Zero-based page. */
  page?: number
  /** Rows per page. Default 50. */
  pageSize?: number
  /**
   * Compartments to show. Empty or left out means every compartment the
   * person may open; the source never returns records from others.
   */
  compartments?: string[]
  /** Field keys to count values of (facets). Default: the source's choice. */
  facets?: string[]
}

/** One value of a facet and how many records (after the other filters) have it. */
export type Facet = { value: string; count: number }

export type ListResult<R> = {
  rows: R[]
  /** Records matching the query, across all pages. With `more`, only those up to the end of this page. */
  total: number
  /** Another page follows, and the source doesn't know how many records there are (a log read with a cursor). */
  more?: boolean
  /** Field key → value counts. */
  facets: Record<string, Facet[]>
  /** When the server answered: "updated 20s ago". */
  at: Date
}

/**
 * Why a call failed, in the words a page shows. A record the person may not
 * see is 'not_found', exactly like one that doesn't exist. 'forbidden' is
 * only for a write the server refused on a record the person can already
 * see (FB-057): saying so leaks nothing, and the server's reason is shown.
 */
export type SourceErrorKind = 'not_found' | 'conflict' | 'refused' | 'forbidden' | 'invalid' | 'offline'

/**
 * An RFC 9457 problem, as the server sent it (application/problem+json).
 * Step-up is signalled one of two ways: a `type` whose last path segment is
 * `step-up` ("https://example.org/problems/step-up", "/problems/step-up"), or
 * the extension member `stepUp: true`.
 */
export type SourceProblem = { type?: string; title?: string; detail?: string; status?: number; stepUp?: boolean }

/** Does this problem ask the person to confirm who they are (step-up) before trying again? */
export const isStepUpProblem = (p: SourceProblem | undefined | null): boolean =>
  !!p && (p.stepUp === true || (typeof p.type === 'string' && /(^|\/)step-up\/?$/.test(p.type.split(/[?#]/)[0])))

export class SourceError<R = unknown> extends Error {
  readonly kind: SourceErrorKind
  /** For a conflict: the server's copy, to merge against. */
  readonly server?: R
  /** HTTP status, when there was one. */
  readonly status?: number
  /** The server's RFC 9457 problem, for a refused write ('forbidden', 'refused', 'invalid'). */
  readonly problem?: SourceProblem
  constructor(kind: SourceErrorKind, message?: string, opts: { server?: R; status?: number; problem?: SourceProblem } = {}) {
    super(message ?? SOURCE_ERROR_TEXT[kind])
    this.name = 'SourceError'
    this.kind = kind
    this.server = opts.server
    this.status = opts.status
    this.problem = opts.problem
  }
  /** A refusal that a step-up sign-in may lift: offer StepUpPrompt, then try again. */
  get stepUp(): boolean {
    return (this.kind === 'forbidden' || this.kind === 'refused') && isStepUpProblem(this.problem)
  }
}

/** The fixed words for each failure, per the security wording rules. */
export const SOURCE_ERROR_TEXT: Record<SourceErrorKind, string> = {
  not_found: 'Page not found',
  conflict: 'Someone else changed this while you were editing.',
  refused: 'This change is not allowed.',
  forbidden: 'You can’t do this.',
  invalid: 'Some values are not acceptable.',
  offline: 'Can’t reach the server.',
}

export const isSourceError = (e: unknown): e is SourceError => e instanceof SourceError

/** What a live subscription tells a page. 'changed' records replace their copy; 'added' and 'removed' wait for "Check again". */
export type SourceEvent<R> = { type: 'changed'; record: R } | { type: 'added'; record: R } | { type: 'removed'; id: string }

/** A subscription's state: 'live' while events arrive, 'stale' once the connection drops. */
export type LiveState = 'live' | 'stale'

export type SourceCallOptions = { signal?: AbortSignal }

/** Input to an action: the recorded reason, and any asked values. */
export type ActionInput = { reason?: string; values?: RecordPatch }

/** Options for a patch: the version for If-Match, and a note recorded with the new version. */
export type PatchOptions = SourceCallOptions & { ifMatch?: string | number; note?: string }

/** One saved version of a record (FB-055): its number, when, who, and the note saved with it. */
export type Revision = { rev: string | number; at: Date; by?: string; note?: string }

/**
 * Where records of one kind live. Only list and get are required; a read-only
 * source leaves the rest out and the templates offer no way to change.
 */
export interface RecordSource<R> {
  /** The kind id ('soup.table'). */
  readonly kind: string
  /**
   * What the source can't do, so a list leaves the control out instead of
   * offering one that does nothing: `search` (no search box), `sort` (fixed
   * order, no sort buttons), `count` (no counts: filters offer their declared
   * values, and `list` answers `more` in place of a total).
   */
  readonly lacks?: ('search' | 'sort' | 'count')[]
  /** A record's id. */
  id(record: R): string
  list(query: ListQuery, opts?: SourceCallOptions): Promise<ListResult<R>>
  /** Throws SourceError('not_found') for a record that doesn't exist or that this person may not see. */
  get(id: string, opts?: SourceCallOptions): Promise<R>
  /**
   * Change fields. With `ifMatch` a stale version throws SourceError('conflict')
   * carrying the server copy. `note` is recorded with the new version ("What changed?").
   */
  patch?(id: string, patch: RecordPatch, opts?: PatchOptions): Promise<R>
  create?(values: RecordPatch, opts?: SourceCallOptions): Promise<R>
  /** Run a transition by id with its asked value. */
  transition?(id: string, transitionId: string, value?: unknown, opts?: SourceCallOptions): Promise<R>
  /** Run an action by id, with the recorded reason. */
  action?(id: string, actionId: string, input?: ActionInput, opts?: SourceCallOptions): Promise<R | void>
  activity?(id: string, opts?: SourceCallOptions): Promise<ActivityEntry[]>
  comments?(id: string, opts?: SourceCallOptions): Promise<CommentEntry[]>
  /** Post a comment. Answers the comment as saved, or nothing (read `comments` again). */
  comment?(id: string, text: string, opts?: SourceCallOptions): Promise<CommentEntry | void>
  /** The record's saved versions, newest first. */
  history?(id: string, opts?: SourceCallOptions): Promise<Revision[]>
  /** The record as it was at one version. Shown read-only. */
  revision?(id: string, rev: string | number, opts?: SourceCallOptions): Promise<R>
  relations?(id: string, opts?: SourceCallOptions): Promise<RelationGroup[]>
  /** Events as records change. Returns the unsubscribe. `onState` hears 'stale' when the connection drops and 'live' when it is back. */
  subscribe?(listener: (event: SourceEvent<R>) => void, onState?: (state: LiveState) => void): () => void
}

/** The version a record carries, for If-Match. */
export const versionOf = (record: unknown): string | number | undefined => (record as RecordMeta | null)?._version

/** May this person run this transition or action? True when the record carries no `_can` (the source didn't say). */
export const can = (record: unknown, id: string): boolean => {
  const list = (record as RecordMeta | null)?._can
  return !list || list.includes(id)
}
