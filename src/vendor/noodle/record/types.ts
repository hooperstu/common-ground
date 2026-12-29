/**
 * The record system: the contract every kind of thing in a product follows.
 *
 * An app describes a kind of record once, as a RecordSchema: its fields, each
 * of a FieldKind. The system decides everything else: where each field sits on
 * a record page, how it reads, how it is edited and validated, how it becomes a
 * table column, a board card line, a filter and a sort. Apps never place
 * fields by hand. See Patterns › Records in the docs.
 */
import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { ActionIntent, Intent } from '../intent'
import type { CodeLanguage, CodeTokenizer } from '../CodeEditor'

/**
 * What a field holds. Each kind has one way to read, edit, filter, sort and
 * search, defined in fields.tsx, so the same kind behaves the same everywhere.
 */
export type FieldKind =
  /** One line of text. The record's title is always a text field. */
  | 'text'
  /** Long text written in Markdown: descriptions, page bodies. */
  | 'markdown'
  /** One of a fixed set of options. Options with an intent and icon read as Tags. */
  | 'option'
  /** A person, from the options. Reads as an avatar and name. */
  | 'person'
  /** Free tags: lowercase words a team adds as it goes. */
  | 'labels'
  /** A calendar day, 'YYYY-MM-DD'. */
  | 'date'
  /** A moment, Date. Read-only: created, updated. Reads as relative time. */
  | 'timestamp'
  /** A number, optionally with a unit. */
  | 'number'
  /** A link to another record, from the options (id → label, href, icon). */
  | 'reference'
  /** A list of steps that can be ticked off, added and removed. */
  | 'checklist'
  /** An id people copy: a dataset path, a run id. Monospace, with a copy button. Read-only by default. */
  | 'identifier'
  /** A size in bytes. Reads "1.2 GB"; sorts by the bytes. Read-only by default (sizes are measured). */
  | 'bytes'
  /** A length of time in seconds. Reads "2h 15m"; typed the same way ("1d 4h", "90m", "45" = minutes). */
  | 'duration'
  /** Source code (SQL, Python, R). Reads in a read-only CodeEditor; edits in CodeEditor. Body by default. */
  | 'code'
  /** Structured parameters. Reads and edits as formatted JSON; text that isn't JSON is refused. Body by default. */
  | 'json'
  /** A version number and its state (draft, published, withdrawn). Read-only. */
  | 'version'
  /** A job's state: queued, running, succeeded, failed, cancelled, with progress and time taken. Read-only; ticks while running. */
  | 'run'
  /** A five-part cron schedule, read as words ("At 09:00, Monday to Friday"). */
  | 'schedule'
  /** A protective marking with caveats. Set by policy, never edited on the page. */
  | 'marking'
  /** Attachments: name, size, link. Add and remove when editable. */
  | 'files'
  /** A table's columns: name, type, description. Reads as a table, filtered by name when long. Read-only. Body by default. */
  | 'schema'
  /** Many links to other records, from the options. Reads as Tags with the access cue; each links when it can. */
  | 'references'
  /**
   * A credential: write-only. The page only ever gets a SecretValue (set or not,
   * when it was replaced), never the secret. "Replace" asks for a new one.
   */
  | 'secret'

/** Where a field sits on the record page. The template owns the layout; a field only says which region. */
export type FieldPlacement =
  /** The header's meta row, beside the status: short facts read at a glance (type, priority, labels). Edited in Properties. */
  | 'header'
  /** The main column, each in its own section: long content (descriptions, checklists). */
  | 'body'
  /** The properties panel: everything else, each editable in place. */
  | 'properties'
  /** Not on the record page (still available to collections, filters and search). */
  | 'none'

export type FieldOption = {
  value: string
  label: string
  icon?: LucideIcon
  /**
   * Gives the option meaning (status, priority). Shown with the icon, never by colour alone: without an
   * `icon` it takes the status vocabulary's or the severity scale's for its value or label.
   */
  intent?: Intent
  /** The icon's colour, for telling kinds apart (issue types): a CSS colour such as var(--chart-7). Never a meaning; that is `intent`. */
  color?: string
  /** For references: where the linked record lives. */
  href?: string
  /** A second line in pickers and on references ("Stockholm · eu-north"). */
  description?: string
  /**
   * For compartments and other access-controlled references: 'denied' shows
   * a lock and "No access" beside it, and a reference is not a link.
   */
  access?: 'granted' | 'denied'
  /**
   * For status options: what the value means across kinds, so boards, queues
   * and run strips work without knowing a kind's own words (FB-037). An option with
   * a category is always drawn as a tag with an icon, neutral ones included.
   */
  category?: StatusCategory
}

/** The four status categories every kind's statuses fall into. */
export const STATUS_CATEGORIES = ['todo', 'in_progress', 'done', 'failed'] as const
export type StatusCategory = (typeof STATUS_CATEGORIES)[number]

/** What a secret field reads as: whether one is set and when it was last replaced. Never the secret. */
export type SecretValue = { set: boolean; updatedAt?: Date; by?: string }

export type ChecklistItem = { id: string; text: string; done: boolean }

/** A version of a document or report. */
export type VersionValue = { number: number; state?: 'draft' | 'published' | 'withdrawn' }

/** The run words, in their lifecycle order (and their sort order). */
export const RUN_STATUSES = ['queued', 'running', 'succeeded', 'failed', 'cancelled'] as const
export type RunStatus = (typeof RUN_STATUSES)[number]
/** A job's state. `progress` is 0–1 while running; times give the duration (to now while running). */
export type RunValue = { status: RunStatus; progress?: number; startedAt?: Date; finishedAt?: Date; step?: string }

/** A protective marking: the level and any caveats ("OFFICIAL-SENSITIVE", ["UK EYES ONLY"]). */
export type MarkingValue = { marking: string; caveats?: string[] }

/** An attachment. A file just added in the page carries the browser `file` for the app to upload. */
export type FileRef = { id: string; name: string; size: number; type?: string; href?: string; file?: File }

/** One column of a table's schema. */
export type SchemaColumn = { name: string; type: string; description?: string; nullable?: boolean }

/**
 * A value policy hides from this person, where the product has decided they may know
 * it exists; otherwise leave the field out. Not the same as empty: the page says
 * "Withheld" (with the reason), never "None", sorts it last and never offers it
 * for editing. Make one with `withheld(reason)`.
 */
export type Withheld = { readonly withheld: true; readonly reason?: string }

/** Value shapes, by kind. */
export type FieldValueOf = {
  text: string
  markdown: string
  option: string | null
  person: string | null
  labels: string[]
  date: string | null
  timestamp: Date | null
  number: number | null
  reference: string | null
  checklist: ChecklistItem[]
  identifier: string
  bytes: number | null
  duration: number | null
  code: string
  json: unknown
  version: VersionValue | null
  run: RunValue | null
  schedule: string | null
  marking: MarkingValue | string | null
  files: FileRef[]
  schema: SchemaColumn[]
  references: string[]
  secret: SecretValue | null
}

export type FieldDef<R> = {
  /** Stable key: the property name in patches ("status"). */
  key: string
  label: string
  kind: FieldKind
  /** Read the value from a record. */
  value: (record: R) => unknown
  /** Default: title → none (it is the title), markdown and checklist → body, others → properties. */
  placement?: FieldPlacement
  /** Default true, except timestamp, identifier, bytes, version, run, marking and schema. A read-only field still shows; it just has no editor. */
  editable?: boolean
  /**
   * Set some other way on this record: return what sets it ("Set when the run
   * finishes"), or nothing when it is edited here. The value still shows, with a
   * lock and the reason; it is left out of the editor and bulk edits. Never a
   * permission refusal: a person who may not edit gets RecordPage `readOnly`.
   */
  locked?: (record: R) => string | undefined
  /** For code: the language, and the app's tokenizer for highlighting. */
  language?: CodeLanguage
  tokenize?: CodeTokenizer
  required?: boolean
  /** For text: a box of several lines (a reason, a note) instead of one. */
  multiline?: boolean
  /** Return a message when the value is not acceptable. Runs on save and before an inline change is applied. */
  validate?: (value: unknown, record: R | null) => string | undefined
  /** For option, person and reference: the choices. */
  options?: FieldOption[]
  /** Offered while typing (labels). */
  suggestions?: string[]
  /** Shown when the value is empty ("Unassigned", "No due date"). */
  empty?: string
  /** For numbers: limits and unit. */
  min?: number
  max?: number
  unit?: string
  /** For files: the types the picker offers (".csv,.xlsx", "image/*") and the most files (1 picks one file). */
  accept?: string
  maxFiles?: number
  /** For numbers: how to write the value ("$1.2M", "+3.4%"). Wins over unit. */
  format?: (value: number) => string
  /** Offer this field in the collection's filter bar. Default: option, person, labels, reference, run, marking. */
  filter?: boolean
  /** Include in text search. Default: text, markdown, labels, identifier, files, schema. */
  search?: boolean
  /** Show on board cards. 'icon': the option's icon only, its label as the tooltip (an issue's type). */
  card?: boolean | 'icon'
  /** Show as a column in list view. Default: true for header and properties fields. */
  column?: boolean
  /** Ask for it when creating a record. */
  create?: boolean
  /** Can be changed on many records at once. Default: option, person, reference. */
  bulk?: boolean
  /** One line of help under the editor. */
  help?: string
}

/** A change to a record, by field key. */
export type RecordPatch = Record<string, unknown>

/**
 * What an app returns from a change: an undo, or nothing. Throw or return
 * { error } to refuse; `stepUp` says confirming who they are may let it
 * through (RecordPage then offers StepUpPrompt and tries again).
 */
export type ChangeResult = void | (() => void) | { error: string; stepUp?: boolean }

/** A ChangeResult now, or once the server answers: what moves, actions and asks may return. */
export type AsyncChangeResult = ChangeResult | Promise<ChangeResult>

export type RecordSchema<R> = {
  /** "Issue", "Page", "Asset": singular, sentence case. */
  name: string
  plural: string
  icon: LucideIcon
  /** Stable id for keys and selection. */
  id: (record: R) => string
  /** A short code shown in mono beside the kind ("OPS-142"). */
  code?: (record: R) => string
  /** Where the record's own page is. */
  href?: (record: R) => string
  /** The title field (a text field). */
  title: FieldDef<R>
  /** The status field key, if any: it leads the header and groups the board. */
  status?: string
  fields: FieldDef<R>[]
  /** created / updated timestamp field keys: shown in the header ("Updated 3h ago by …"). */
  created?: string
  updated?: string
  /** Who last changed it, for the header. */
  updatedBy?: (record: R) => string | undefined
  /** Saves make versions: the editor asks "What changed?" and passes it as ChangeMeta.note. */
  versioned?: boolean
  /** Named moves between statuses (approve, reject, dispatch). Offered on the record page, on a queue's tabs and in bulk. */
  transitions?: Transition<R>[]
  /** Starting sort for lists: a field key, ascending unless desc. */
  sort?: { key: string; desc?: boolean }
}

/**
 * A move from some statuses to one other, the workflow way: "Approve" takes
 * new → approved. It can ask for values first (a reason, a crew; a goal and
 * an end date); the system asks, validates and confirms, then calls `run`
 * with every record at once. `run` returns an undo, like onChange.
 */
export type Transition<R> = {
  id: string
  /** The verb, sentence case: "Approve", "Mark done". */
  label: string
  icon?: LucideIcon
  /** 'danger' for moves that refuse or remove. The first transition from a status is its main one. */
  intent?: ActionIntent
  /** Is it the main step for this record yet? false draws it as an ordinary button (completing a sprint before its last day). Default: always. */
  main?: (record: R) => boolean
  /** Statuses it starts from. */
  from: string[]
  /** Status it ends in. */
  to: string
  /**
   * Values to ask for first. One field: `run` gets its value. Several: `run`
   * gets `{ [key]: value }`. Each field's `required` and `validate` apply; for
   * a single record the form starts at `field.value(record)`.
   */
  ask?: FieldDef<R> | FieldDef<R>[]
  /** Ask "Are you sure?" with this line even when nothing is asked. */
  confirm?: string
  /**
   * A check just before `run`, after the form: step-up sign-in, a policy
   * check. Return true to go ahead; false or a message stops it and says so.
   */
  verify?: (records: R[]) => boolean | string | Promise<boolean | string>
  /**
   * May this person make the move on this record? The server's `_can` list,
   * usually. When it says no the move is absent, never shown and refused.
   */
  allowed?: (record: R) => boolean
  /** Return a promise to keep the move pending until the server answers; the toast follows its result. */
  run: (records: R[], value: unknown) => AsyncChangeResult
}

/** About a change: where it came from, and the editor's note for versioned records. */
export type ChangeMeta = { source: 'inline' | 'editor'; note?: string }

/** A command on a record ("Move to…", "Duplicate", "Delete"). The template places them. */
export type RecordAction = {
  id: string
  label: string
  icon?: LucideIcon
  intent?: ActionIntent
  /**
   * What it does. Not needed with `ask` (which has `submit`). Gets the typed
   * reason when `confirm.reason` asks for one. Return an undo to offer it in a
   * "<label>: done" toast, or { error } to show the message; nothing, no toast.
   */
  run?: (reason?: string) => AsyncChangeResult
  disabled?: boolean
  /**
   * Asks for confirmation first (deletes, irreversible changes). With `reason`
   * it also asks why, in words that are recorded: the dialog refuses until the
   * reason is at least `min` characters (default 10), then passes it to `run`.
   */
  confirm?: { title: string; body: ReactNode; action: string; reason?: { label?: string; help?: string; min?: number } }
  /**
   * A check just before it runs, after any confirm: step-up sign-in, a policy
   * check. Return true to go ahead; false (or a message) stops it and says so.
   */
  verify?: () => boolean | string | Promise<boolean | string>
  /**
   * Asks for values first ("Add person…": name and role): a dialog of these
   * fields, drawn and checked by the system, then `submit`, which returns an
   * undo (offered in the toast) or { error } (shown, dialog stays open).
   */
  ask?: RecordAsk
}

export type RecordAsk = {
  title: string
  description?: ReactNode
  /** The confirm button: "Add person". */
  action: string
  fields: FieldDef<never>[]
  submit: (values: RecordPatch) => AsyncChangeResult
  /** Toast title when done. Default: the action. */
  done?: (values: RecordPatch) => string
}

/** Other records related to this one, as a titled group in the side panel. */
export type RelationGroup = {
  label: string
  items: { id: string; label: string; href?: string; icon?: LucideIcon; description?: string }[]
  /** Shown when the group is empty. Leave out to hide an empty group. */
  empty?: string
}

/** One entry in a record's activity or history. */
export type ActivityEntry = {
  id: string
  at: Date
  /** "Elena Novak moved this to In review". Plain text. */
  text: string
  by?: string
}

/** A comment by a person, for CommentThread. */
export type CommentEntry = { id: string; at: Date; author: string; text: string }
