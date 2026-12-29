/**
 * Field kinds: how each kind of value reads, is edited, searched, sorted and
 * filtered. Defined once here; RecordPage, RecordEditor and Collection all go
 * through these, so a field behaves the same on every screen of every app.
 */
import { Truncated } from '../Tooltip'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, Check, CircleCheck, CircleDashed, CircleDot, CircleX, Copy, EyeOff, FileText, Info, Lock, Paperclip, Plus, Tags, Trash2, TriangleAlert, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { Avatar } from '../Avatar'
import { DateTag } from '../DateTag'
import { Button, IconButton } from '../Button'
import { CodeEditor } from '../CodeEditor'
import { DateInput, NumberInput, TextArea, TextInput } from '../Input'
import { FileInput } from '../FileInput'
import type { Intent } from '../intent'
import { DownloadLink } from '../download'
import { Markdown } from '../Markdown'
import { MultiSelect } from '../MultiSelect'
import { Combobox, Select } from '../Overlays'
import { ProgressBar } from '../Spinner'
import { Tag } from '../Tag'
import { Checkbox } from '../Toggles'
import { formatDateTime, formatUtc, useNow } from '../time'
import { cronText, formatBytes, formatDuration, parseDuration } from '../format'
import { MarkingTag } from '../MarkingBanner'
import { SecretInput } from '../soup/SecretInput'
import { severityWord, SEVERITY } from '../severity'
import { STATUS, StatusTag, statusWord } from '../status'
import { Table } from '../Table'
import {
  RUN_STATUSES, type ChecklistItem, type SecretValue, type FieldDef, type FieldKind, type FieldOption, type FieldPlacement, type FileRef, type MarkingValue,
  type RunValue, type SchemaColumn, type StatusCategory, type VersionValue, type Withheld,
} from './types'

/** Base UI's Select shows its placeholder for '' and null; this is the "nothing chosen" option. */
const NONE = '__none__'
/** Choice lists longer than this are a searchable Combobox instead of a Select. */
export const SEARCH_OVER = 12

type AnyField = FieldDef<never>
export type FieldInputProps = {
  field: AnyField
  value: unknown
  onChange: (value: unknown) => void
  /** Accessible name when no visible label is tied to the control. */
  label?: string
  invalid?: boolean
  id?: string
}

/* ---- Defaults by kind ---------------------------------------------------- */

/** A value policy hides from this person (see `Withheld`). */
export const withheld = (reason?: string): Withheld => (reason ? { withheld: true, reason } : { withheld: true })
export const isWithheld = (v: unknown): v is Withheld => typeof v === 'object' && v !== null && (v as Withheld).withheld === true

const BODY_KINDS: FieldKind[] = ['markdown', 'checklist', 'code', 'json', 'schema']
/** Kinds nobody edits on the page: measured, computed or set by policy. */
const READ_ONLY_KINDS: FieldKind[] = ['timestamp', 'identifier', 'bytes', 'version', 'run', 'marking', 'schema']
/** Write-only kinds: never searched, sorted by value or exported. */
const SECRET_KINDS: FieldKind[] = ['secret']

export function placementOf(f: { kind: FieldKind; placement?: FieldPlacement }): FieldPlacement {
  if (f.placement) return f.placement
  // A record's own marking leads its header, where it is read before anything else.
  if (f.kind === 'marking') return 'header'
  return BODY_KINDS.includes(f.kind) ? 'body' : 'properties'
}

/**
 * The record's own marking (its first marking field's level and caveats as
 * text), for the page banner: `highestMarking(systemMarking, recordMarking(schema, r))`.
 */
export function recordMarking<R>(fields: FieldDef<R>[], record: R): string | undefined {
  const f = fields.find((x) => x.kind === 'marking')
  const v = f?.value(record)
  if (!f || isEmpty(f as AnyField, v) || isWithheld(v)) return undefined
  const m = markingOf(v)
  return [m.marking, ...(m.caveats ?? [])].join(' ')
}
/**
 * Can this field be edited? By kind and `editable`; with a record, also not
 * when `locked` gives a reason or the value is withheld. Marking never is.
 */
export function isEditable(f: AnyField, record?: unknown): boolean {
  if (f.kind === 'marking') return false
  if (!(f.editable ?? !READ_ONLY_KINDS.includes(f.kind))) return false
  if (record === undefined) return true
  return !lockReason(f, record) && !isWithheld(f.value(record as never))
}
/** What sets the field instead of the editor on this record, if `locked` says so. */
export const lockReason = (f: AnyField, record: unknown): string | undefined => (f.locked as ((r: unknown) => string | undefined) | undefined)?.(record)
export const isFilterable = (f: AnyField) => !SECRET_KINDS.includes(f.kind) && (f.filter ?? ['option', 'person', 'labels', 'reference', 'references', 'run', 'marking'].includes(f.kind))
export const isSearchable = (f: AnyField) => !SECRET_KINDS.includes(f.kind) && (f.search ?? ['text', 'markdown', 'labels', 'identifier', 'files', 'schema'].includes(f.kind))
export const isBulk = (f: AnyField) => (f.bulk ?? ['option', 'person', 'reference'].includes(f.kind)) && isEditable(f)
/** Kinds edited in place (in the properties panel or on the board) rather than in the editor. */
/** Typed values (text, code, a duration, a schedule) go in the editor with one Save, so half-typed text is never applied. */
export const editsInPlace = (f: AnyField) => !['text', 'markdown', 'code', 'json', 'identifier', 'duration', 'schedule', 'secret'].includes(f.kind)

/**
 * Text typed into a duration, schedule or JSON input that can't be read yet.
 * The input keeps showing it; validateField refuses it with `error`.
 */
export class DraftText {
  constructor(readonly text: string, readonly error: string) {}
}

const markingOf = (v: unknown): MarkingValue => (typeof v === 'string' ? { marking: v } : (v as MarkingValue))
const runDuration = (r: RunValue, now: number) => (r.startedAt ? ((r.finishedAt?.getTime() ?? now) - r.startedAt.getTime()) / 1000 : undefined)
const scheduleWords = (cron: string) => {
  try {
    return cronText(cron)
  } catch {
    return undefined
  }
}

const optionOf = (f: AnyField, v: unknown) => f.options?.find((o) => o.value === v)

export function isEmpty(f: AnyField, v: unknown) {
  if (v === null || v === undefined || v === '') return true
  if (f.kind === 'secret') return !(v as SecretValue).set
  if (Array.isArray(v)) return v.length === 0
  return false
}

/** The value as plain text: search, CSV, accessible names. A withheld value is "Withheld". */
export function fieldText(f: AnyField, v: unknown): string {
  if (isWithheld(v)) return 'Withheld'
  if (isEmpty(f, v)) return ''
  switch (f.kind) {
    case 'bytes':
      return formatBytes(v as number)
    case 'duration':
      return formatDuration(v as number)
    case 'json':
      return JSON.stringify(v)
    case 'version': {
      const ver = v as VersionValue
      return `v${ver.number}${ver.state ? ` (${STATUS[ver.state].label.toLowerCase()})` : ''}`
    }
    case 'run': {
      const r = v as RunValue
      return STATUS[r.status].label + (r.status === 'running' && r.progress !== undefined ? ` ${Math.round(r.progress * 100)}%` : '')
    }
    case 'schedule':
      return scheduleWords(String(v)) ?? String(v)
    case 'marking': {
      const m = markingOf(v)
      return [m.marking.toUpperCase(), ...(m.caveats ?? [])].join(' ')
    }
    case 'files':
      return (v as FileRef[]).map((x) => x.name).join(', ')
    case 'schema':
      return (v as SchemaColumn[]).map((c) => `${c.name} ${c.type}`).join(', ')
    case 'option':
    case 'person':
    case 'reference':
      return optionOf(f, v)?.label ?? String(v)
    case 'labels':
      return (v as string[]).join(', ')
    case 'references':
      return (v as string[]).map((x) => optionOf(f, x)?.label ?? x).join(', ')
    case 'secret':
      return (v as SecretValue).set ? 'Set' : ''
    case 'date':
      return formatUtc(new Date(`${v as string}T00:00:00Z`)) // with its year: this text goes into exports
    case 'timestamp':
      return formatDateTime(v as Date)
    case 'number':
      return f.format ? f.format(v as number) : `${v}${f.unit ? ` ${f.unit}` : ''}`
    case 'checklist': {
      const items = v as ChecklistItem[]
      return `${items.filter((i) => i.done).length} of ${items.length} done`
    }
    default:
      return String(v)
  }
}

/** Sort order: empty last; options in their declared order; numbers and dates by value. */
export function fieldCompare(f: AnyField, a: unknown, b: unknown): number {
  // Withheld sorts after empty: there is a value, but not one this person can order by.
  const ea = isWithheld(a) ? 2 : isEmpty(f, a) ? 1 : 0
  const eb = isWithheld(b) ? 2 : isEmpty(f, b) ? 1 : 0
  if (ea || eb) return ea - eb
  switch (f.kind) {
    case 'bytes':
    case 'duration':
      return (a as number) - (b as number)
    case 'version':
      return (a as VersionValue).number - (b as VersionValue).number
    case 'run':
      return RUN_STATUSES.indexOf((a as RunValue).status) - RUN_STATUSES.indexOf((b as RunValue).status)
    case 'files':
    case 'schema':
    case 'references':
      return (a as unknown[]).length - (b as unknown[]).length
    case 'secret':
      return 0
    case 'option': {
      const i = (v: unknown) => f.options?.findIndex((o) => o.value === v) ?? 0
      return i(a) - i(b)
    }
    case 'number':
      return (a as number) - (b as number)
    case 'timestamp':
      return (a as Date).getTime() - (b as Date).getTime()
    case 'date':
      // ISO days sort as they are; their words ("30 November") would sort by day number.
      return String(a).localeCompare(String(b))
    case 'checklist': {
      const r = (v: unknown) => {
        const items = v as ChecklistItem[]
        return items.filter((i) => i.done).length / items.length
      }
      return r(a) - r(b)
    }
    default:
      return fieldText(f, a).localeCompare(fieldText(f, b), undefined, { numeric: true })
  }
}

/** The choices a filter offers for a field: its options, or the labels in use. */
export function filterChoices(f: AnyField, values: unknown[]): FieldOption[] {
  if (f.kind === 'run') {
    const opts = RUN_STATUSES.map((st) => ({ value: st, label: STATUS[st].label, icon: STATUS[st].icon, intent: STATUS[st].intent }))
    return f.required ? opts : [...opts, { value: NONE, label: f.empty ?? 'None' }]
  }
  if (f.kind === 'marking') {
    const seen = new Set<string>()
    for (const v of values) if (!isEmpty(f, v) && !isWithheld(v)) seen.add(markingOf(v).marking.toUpperCase())
    return [...seen].map((m) => ({ value: m, label: m }))
  }
  if (f.kind === 'labels') {
    const all = new Set<string>()
    for (const v of values) for (const l of (v as string[]) ?? []) all.add(l)
    return [...all].sort().map((l) => ({ value: l, label: l, icon: Tags }))
  }
  const opts = f.options ?? []
  return f.required ? opts : [...opts, { value: NONE, label: f.empty ?? 'None' }]
}

/** Does a value pass a filter on this field (any of the chosen values)? */
export function fieldMatches(f: AnyField, v: unknown, chosen: string[]) {
  if (!chosen.length) return true
  if (isWithheld(v)) return false
  if (f.kind === 'run') return chosen.includes(isEmpty(f, v) ? NONE : (v as RunValue).status)
  if (f.kind === 'marking') return !isEmpty(f, v) && chosen.includes(markingOf(v).marking.toUpperCase())
  if (f.kind === 'labels') return ((v as string[]) ?? []).some((l) => chosen.includes(l))
  if (f.kind === 'references') return isEmpty(f, v) ? chosen.includes(NONE) : (v as string[]).some((l) => chosen.includes(l))
  return chosen.includes(isEmpty(f, v) ? NONE : String(v))
}

/* ---- Reading ----------------------------------------------------------------- */

/** The access cue for an option the reader can't see inside (a compartment): a lock and words, never colour alone. */
function NoAccess({ option }: { option: FieldOption }) {
  if (option.access !== 'denied') return null
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5 text-2xs text-fg-muted" title="You can't see inside this">
      <Lock size={11} aria-hidden />
      No access
    </span>
  )
}

const CATEGORY_ICON: Record<StatusCategory, LucideIcon> = { todo: CircleDashed, in_progress: CircleDot, done: CircleCheck, failed: CircleX }
const INTENT_ICON: Record<Intent, LucideIcon> = { none: CircleDashed, primary: CircleDot, info: Info, success: CircleCheck, warning: TriangleAlert, danger: CircleX }

/**
 * An option's colour and icon. One that is a status (it has a `category`) or
 * has an `intent` always gets both, so no status is told by colour alone and
 * none reads as plain text: what the option leaves out comes from the status
 * vocabulary, then the severity scale, then its category or intent. Any other
 * option keeps just the icon it was given.
 */
export function optionMark(option: FieldOption): { intent?: Intent; icon?: LucideIcon } {
  if (!option.intent && !option.category) return { icon: option.icon }
  const word = statusWord(option.value) ?? statusWord(option.label)
  const level = word ? undefined : (severityWord(option.value) ?? severityWord(option.label))
  const known = word ? STATUS[word] : level ? SEVERITY[level] : undefined
  const intent = option.intent ?? known?.intent ?? 'none'
  return { intent, icon: option.icon ?? known?.icon ?? (option.category ? CATEGORY_ICON[option.category] : INTENT_ICON[intent]) }
}

function OptionValue({ option }: { option: FieldOption }) {
  const mark = optionMark(option)
  if (mark.intent) return <span className="inline-flex min-w-0 items-center gap-1.5"><Tag intent={mark.intent} icon={mark.icon}>{option.label}</Tag><NoAccess option={option} /></span>
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      {option.icon && <option.icon size={13} aria-hidden className="shrink-0 text-fg-muted" style={option.color ? { color: option.color } : undefined} />}
      <Truncated><span className="truncate">{option.label}</span></Truncated>
      <NoAccess option={option} />
    </span>
  )
}

/** An option as its icon alone, named for screen readers and in a tooltip: board cards, where the kind is a glance. */
export function FieldIcon({ field: f, value }: { field: AnyField; value: unknown }) {
  const o = optionOf(f, value)
  const Icon = o && optionMark(o).icon
  if (!o || !Icon) return null
  return (
    <span role="img" aria-label={`${f.label}: ${o.label}`} title={o.label} className="inline-flex shrink-0 text-fg-muted" style={o.color ? { color: o.color } : undefined}>
      <Icon size={14} aria-hidden />
    </span>
  )
}

/** A withheld value: an icon and "Withheld", the reason beside it (or as its title when compact). Never "None". */
export function WithheldValue({ reason, compact }: { reason?: string; compact?: boolean }) {
  return (
    <span data-withheld="" title={reason} className="inline-flex min-w-0 items-center gap-1 text-fg-muted">
      <EyeOff size={13} aria-hidden className="shrink-0" />
      <Truncated><span className="truncate">Withheld{reason && !compact ? <span className="text-fg-subtle"> · {reason}</span> : null}</span></Truncated>
      {reason && compact && <span className="sr-only">: {reason}</span>}
    </span>
  )
}

/** Monospace text with a copy button that says when it has copied. */
function CopyValue({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-1">
      <Truncated><span className="truncate font-mono text-2xs">{text}</span></Truncated>
      <IconButton size="sm" icon={copied ? Check : Copy} label={copied ? `Copied ${label.toLowerCase()}` : `Copy ${label.toLowerCase()}`} onClick={copy} />
      <span aria-live="polite" className="sr-only">{copied ? 'Copied to clipboard' : ''}</span>
    </span>
  )
}

function RunView({ run, compact }: { run: RunValue; compact?: boolean }) {
  const now = useNow()
  const took = runDuration(run, now.getTime())
  const busy = run.status === 'running'
  return (
    <span className={clsx('inline-flex min-w-0 items-center gap-x-2 gap-y-1', compact ? 'whitespace-nowrap' : 'flex-wrap')}>
      <StatusTag status={run.status} label={busy && run.progress !== undefined ? `Running ${Math.round(run.progress * 100)}%` : undefined} />
      {!compact && busy && run.progress !== undefined && <ProgressBar value={run.progress} label={`${Math.round(run.progress * 100)}% done`} className="w-24" />}
      {took !== undefined && <span data-numeric className="text-fg-muted">{formatDuration(took)}</span>}
      {!compact && run.step && <Truncated><span className="truncate text-fg-muted">{run.step}</span></Truncated>}
    </span>
  )
}

/** A schema as a table of columns; past 8 columns, a box filters them by name. */
export function SchemaTable({ columns, label = 'Columns' }: { columns: SchemaColumn[]; label?: string }) {
  const [q, setQ] = useState('')
  const shown = q.trim() ? columns.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase())) : columns
  return (
    <div className="flex flex-col gap-2">
      {columns.length > 8 && (
        <TextInput aria-label={`Filter ${label.toLowerCase()} by name`} placeholder="Filter columns" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
      )}
      <Table
        label={label}
        rows={shown}
        rowKey={(c) => c.name}
        empty="No columns match."
        columns={[
          { key: 'name', header: 'Name', cell: (c) => c.name, mono: true, stacked: 'title', sort: (c) => c.name },
          { key: 'type', header: 'Type', cell: (c) => <span className="font-mono text-2xs">{c.type}{c.nullable ? '?' : ''}</span>, width: '8rem', sort: (c) => c.type },
          { key: 'description', header: 'Description', cell: (c) => c.description ?? '' },
        ]}
      />
    </div>
  )
}

function FilesView({ files, compact }: { files: FileRef[]; compact?: boolean }) {
  if (compact) return <span className="inline-flex items-center gap-1 text-fg-muted"><Paperclip size={13} aria-hidden />{files.length === 1 ? files[0].name : `${files.length} files`}</span>
  return (
    <ul className="flex flex-col gap-1">
      {files.map((x) => (
        <li key={x.id} className="flex min-w-0 items-center gap-1.5">
          <FileText size={13} aria-hidden className="shrink-0 text-fg-muted" />
          {x.href ? <DownloadLink href={x.href} name={x.name} className="min-w-0 text-fg hover:underline"><Truncated><span className="block truncate">{x.name}</span></Truncated></DownloadLink> : <Truncated><span className="truncate">{x.name}</span></Truncated>}
          <span data-numeric className="shrink-0 text-fg-muted">{formatBytes(x.size)}</span>
        </li>
      ))}
    </ul>
  )
}

/** Tags on one line: those that fit, whole, then how many more there are. A row's height is fixed, so they can't wrap. */
function TagLine({ tags, label }: { tags: string[]; label: string }) {
  const ref = useRef<HTMLUListElement>(null)
  const [hidden, setHidden] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const count = () => {
      const items = [...el.children] as HTMLElement[]
      setHidden(items.filter((x) => x.offsetTop > items[0].offsetTop).length)
    }
    count()
    const ro = new ResizeObserver(count)
    ro.observe(el)
    return () => ro.disconnect()
  }, [tags])
  return (
    <span className="flex min-w-0 items-center gap-1">
      <ul ref={ref} aria-label={label} className="relative flex h-5 min-w-0 flex-wrap items-center gap-1 overflow-hidden">
        {tags.map((l) => <li key={l} className="flex h-5 max-w-full min-w-0 items-center"><Tag round icon={Tags}>{l}</Tag></li>)}
      </ul>
      {hidden > 0 && <span aria-hidden data-numeric title={tags.slice(-hidden).join(', ')} className="shrink-0 text-2xs text-fg-muted">+{hidden}</span>}
    </span>
  )
}

/** Many references as a list of links, each with the access cue; `compact` shows the first and a count. */
function ReferencesView({ field: f, ids, compact }: { field: AnyField; ids: string[]; compact?: boolean }) {
  const shown = compact ? ids.slice(0, 1) : ids
  return (
    <ul aria-label={f.label} className="flex min-w-0 flex-wrap items-center gap-1">
      {shown.map((id) => {
        const o = optionOf(f, id) ?? { value: id, label: id }
        const body = <>{o.icon && <o.icon size={12} aria-hidden className="shrink-0 text-fg-muted" />}<Truncated><span className="truncate">{o.label}</span></Truncated><NoAccess option={o} /></>
        return (
          <li key={id} className="inline-flex min-w-0 items-center gap-1 rounded-sm border border-line bg-surface-1 px-1.5 py-0.5 text-2xs">
            {o.href && o.access !== 'denied' ? <a href={o.href} className="inline-flex min-w-0 items-center gap-1 text-fg hover:underline">{body}</a> : body}
          </li>
        )
      })}
      {compact && ids.length > 1 && <li data-numeric className="text-2xs text-fg-muted">+{ids.length - 1} more</li>}
    </ul>
  )
}

/** Edits many references. One no longer on offer keeps its name until it is taken out. */
function ReferencesInput({ field: f, value, onChange, label, invalid }: FieldInputProps) {
  const options = f.options ?? []
  return (
    <MultiSelect
      label={label ?? f.label}
      items={options.filter((o) => o.access !== 'denied')}
      chosenItems={options}
      value={(value as string[] | null) ?? []}
      onValueChange={onChange}
      invalid={invalid}
      placeholder="Add…"
    />
  )
}

/** A field's value, read-only, the same way everywhere. `compact` for cards and table cells. */
export function FieldValue({ field: f, value: v, compact }: { field: AnyField; value: unknown; compact?: boolean }) {
  if (isWithheld(v)) return <WithheldValue reason={v.reason} compact={compact} />
  if (isEmpty(f, v) && f.kind !== 'checklist') return <span className="text-fg-subtle">{f.empty ?? '—'}</span>
  switch (f.kind) {
    case 'identifier':
      return compact ? <Truncated><span className="truncate font-mono text-2xs">{String(v)}</span></Truncated> : <CopyValue text={String(v)} label={f.label} />
    case 'bytes':
      return <span data-numeric title={`${(v as number).toLocaleString()} bytes`}>{formatBytes(v as number)}</span>
    case 'duration':
      return <span data-numeric>{formatDuration(v as number)}</span>
    case 'code':
    case 'json': {
      const text = f.kind === 'json' ? JSON.stringify(v, null, 2) : String(v)
      if (compact) return <Truncated><span className="truncate font-mono text-2xs">{text.split('\n')[0]}</span></Truncated>
      return <CodeEditor aria-label={f.label} language={f.kind === 'code' ? (f.language ?? 'plain') : 'plain'} tokenize={f.tokenize} value={text} readOnly lineNumbers={f.kind === 'code'} maxHeight={480} />
    }
    case 'version': {
      const ver = v as VersionValue
      return (
        <span className="inline-flex items-center gap-1.5">
          <span data-numeric className="font-semibold">v{ver.number}</span>
          {ver.state && <StatusTag status={ver.state} />}
        </span>
      )
    }
    case 'run':
      return <RunView run={v as RunValue} compact={compact} />
    case 'schedule': {
      const words = scheduleWords(String(v))
      return words ? <span title={String(v)}>{words}</span> : (
        <span className="inline-flex items-center gap-1 font-mono text-2xs"><TriangleAlert size={13} aria-hidden className="text-warning-text" />{String(v)}<span className="sr-only"> (not a schedule)</span></span>
      )
    }
    case 'marking': {
      const m = markingOf(v)
      return <MarkingTag marking={m.marking} caveats={m.caveats} />
    }
    case 'files':
      return <FilesView files={v as FileRef[]} compact={compact} />
    case 'schema':
      return compact ? <span data-numeric className="text-fg-muted">{(v as SchemaColumn[]).length} columns</span> : <SchemaTable columns={v as SchemaColumn[]} label={f.label} />
    case 'markdown':
      return compact ? <Truncated><span className="line-clamp-2">{String(v)}</span></Truncated> : <Markdown source={String(v)} />
    case 'option': {
      const o = optionOf(f, v)
      return o ? <OptionValue option={o} /> : <span>{String(v)}</span>
    }
    case 'person': {
      const name = optionOf(f, v)?.label ?? String(v)
      return (
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <Avatar name={name} size="sm" />
          {!compact && <Truncated><span className="truncate">{name}</span></Truncated>}
        </span>
      )
    }
    case 'reference': {
      const o = optionOf(f, v)
      if (!o) return <span className="font-mono">{String(v)}</span>
      const body = (
        <>
          {o.icon && <o.icon size={13} aria-hidden className="shrink-0 text-fg-muted" style={o.color ? { color: o.color } : undefined} />}
          <Truncated><span className="truncate">{o.label}</span></Truncated>
          <NoAccess option={o} />
        </>
      )
      // Without access there is nowhere to go: no link.
      return o.href && o.access !== 'denied' ? (
        <a href={o.href} className="inline-flex max-w-full min-w-0 items-center gap-1.5 text-fg hover:underline">{body}</a>
      ) : (
        <span className="inline-flex max-w-full min-w-0 items-center gap-1.5">{body}</span>
      )
    }
    case 'references':
      return <ReferencesView field={f} ids={v as string[]} compact={compact} />
    case 'secret': {
      const sv = v as SecretValue
      return <span className="inline-flex items-center gap-1.5"><span aria-hidden className="font-mono tracking-widest text-fg-muted">••••••••</span><span>Set{sv.updatedAt && !compact ? `, replaced ${formatUtc(sv.updatedAt)}` : ''}</span></span>
    }
    case 'labels':
      if (compact) return <TagLine tags={v as string[]} label={f.label} />
      return (
        <ul aria-label={f.label} className="flex flex-wrap gap-1">
          {(v as string[]).map((l) => <li key={l}><Tag round icon={Tags}>{l}</Tag></li>)}
        </ul>
      )
    case 'date':
      return <DateTag value={String(v)} />
    case 'timestamp':
      return <DateTag value={v as Date} />
    case 'number':
      if (f.format) return <span data-numeric>{f.format(v as number)}</span>
      return <span data-numeric>{String(v)}{f.unit && <span className="ml-0.5 text-fg-muted">{f.unit}</span>}</span>
    case 'checklist': {
      const items = (v as ChecklistItem[]) ?? []
      const done = items.filter((i) => i.done).length
      return items.length ? <span data-numeric className="text-fg-muted">{done}/{items.length}</span> : <span className="text-fg-subtle">{f.empty ?? 'None'}</span>
    }
    default:
      return <span className="break-words">{String(v)}</span>
  }
}

/* ---- Editing ------------------------------------------------------------------ */

/** Labels are lower case with hyphens, so one label isn't kept under two spellings. */
const tidyLabel = (text: string) => text.toLowerCase().replace(/\s+/g, '-')

/** Edits labels: pick a suggestion or type a new one. */
function LabelsInput({ field: f, value, onChange, label, invalid }: FieldInputProps) {
  return (
    <MultiSelect
      label={label ?? f.label}
      items={f.suggestions?.map((s) => ({ value: s, label: s }))}
      value={(value as string[] | null) ?? []}
      onValueChange={onChange}
      allowNew={tidyLabel}
      invalid={invalid}
      placeholder="Add a label"
    />
  )
}

/** A checklist, editable in place: tick, add, remove. The progress reads as text and a bar. */
function ChecklistInput({ field: f, value, onChange }: FieldInputProps) {
  const items = (value as ChecklistItem[]) ?? []
  const [draft, setDraft] = useState('')
  const done = items.filter((i) => i.done).length
  const add = () => {
    const text = draft.trim()
    if (!text) return
    onChange([...items, { id: `c${Date.now().toString(36)}${items.length}`, text, done: false }])
    setDraft('')
  }
  return (
    <div className="flex flex-col gap-2">
      {items.length > 0 && <ProgressBar value={done / items.length} intent="success" label={`${done} of ${items.length} ${f.label.toLowerCase()} done`} />}
      <ul aria-label={f.label} className="flex flex-col">
        {items.map((it) => (
          <li key={it.id} className="flex min-h-row items-center gap-2 border-b border-line last:border-b-0">
            <Checkbox checked={it.done} onCheckedChange={(on) => onChange(items.map((x) => (x.id === it.id ? { ...x, done: on } : x)))} className="flex-1 py-1">
              <span className={clsx(it.done && 'text-fg-muted line-through')}>{it.text}</span>
            </Checkbox>
            <IconButton label={`Remove “${it.text}”`} icon={Trash2} size="sm" onClick={() => onChange(items.filter((x) => x.id !== it.id))} />
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <TextInput
          aria-label={`Add to ${f.label}`}
          placeholder="Add an item"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
          className="min-w-0 flex-1"
        />
        <Button variant="secondary" icon={Plus} disabled={!draft.trim()} onClick={add}>Add</Button>
      </div>
    </div>
  )
}

/** Text that becomes a value when it can be read (duration, schedule, JSON); until then a DraftText. */
function ParsedTextInput({ field: f, value, onChange, label, invalid, id, show, read, hint, mono }: FieldInputProps & {
  show: (v: unknown) => string
  read: (text: string) => { value: unknown } | { error: string }
  hint?: (v: unknown) => string | undefined
  mono?: boolean
}) {
  const text = value instanceof DraftText ? value.text : isEmpty(f, value) ? '' : show(value)
  const words = value instanceof DraftText || isEmpty(f, value) ? undefined : hint?.(value)
  return (
    <div className="flex flex-col gap-1">
      <TextInput
        id={id}
        aria-label={label}
        value={text}
        className={mono ? 'font-mono' : undefined}
        aria-invalid={invalid || value instanceof DraftText || undefined}
        onChange={(e) => {
          const t = e.target.value
          if (!t.trim()) return onChange(null)
          const r = read(t)
          onChange('error' in r ? new DraftText(t, r.error) : r.value)
        }}
      />
      {words && <span className="text-2xs text-fg-muted">{words}</span>}
    </div>
  )
}

function FilesInput({ field: f, value, onChange }: FieldInputProps) {
  return <FileInput label={f.label} value={(value as FileRef[]) ?? []} onValueChange={onChange} accept={f.accept} multiple={f.maxFiles !== 1} addLabel={f.maxFiles === 1 ? 'Choose file' : undefined} />
}

/**
 * The secret editor. The value is the stored SecretValue until a new secret is
 * typed (then a string). The stored one is kept aside so "Keep the current one"
 * stays offered while typing and puts the stored value back.
 */
function SecretFieldInput({ field: f, value, onChange, label, id }: FieldInputProps) {
  const stored = useRef<SecretValue | null>(typeof value === 'string' ? null : ((value as SecretValue | null) ?? null))
  if (typeof value !== 'string') stored.current = (value as SecretValue | null) ?? null
  return <SecretInput label={label ?? f.label} id={id} value={stored.current} onChange={(t) => onChange(t ?? stored.current)} />
}

/** The control that edits a field's value. Labels come from the surrounding Field. */
export function FieldInput(props: FieldInputProps): ReactNode {
  const { field: f, value, onChange, label, invalid, id } = props
  const name = label ?? f.label
  switch (f.kind) {
    case 'text':
      if (f.multiline) return <TextArea id={id} aria-label={label} rows={4} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid || undefined} />
      return <TextInput id={id} aria-label={label} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid || undefined} />
    case 'markdown':
      return <CodeEditor aria-label={name} language="markdown" value={String(value ?? '')} onChange={onChange} lineWrapping lineNumbers={false} minHeight={160} maxHeight={480} />
    case 'option':
    case 'person':
    case 'reference': {
      const options = f.options ?? []
      // Long lists (assets, pages) are searched, not scrolled.
      const control =
        options.length > SEARCH_OVER ? (
          <Combobox label={name} items={options} value={isEmpty(f, value) ? null : String(value)} onValueChange={onChange} required={f.required} invalid={invalid} placeholder={f.empty ?? 'Search…'} className="min-w-0 flex-1" />
        ) : (
          <Select
            label={name}
            items={[...(f.required ? [] : [{ value: NONE, label: f.empty ?? 'None' }]), ...options.map((o) => ({ value: o.value, label: o.label, icon: optionMark(o).icon }))]}
            value={isEmpty(f, value) ? (f.required ? null : NONE) : String(value)}
            onValueChange={(v: string) => onChange(v === NONE ? null : v)}
            className="w-full min-w-0 flex-1"
          />
        )
      // A reference is also a way there: the linked record opens from beside its picker.
      const href = f.kind === 'reference' ? optionOf(f, value)?.href : undefined
      if (!href) return control
      return (
        <div className="flex min-w-0 items-center gap-1">
          {control}
          <a href={href} aria-label={`Open ${optionOf(f, value)!.label}`} title="Open" className="flex h-control shrink-0 items-center px-1.5 justify-center rounded-sm text-fg-muted hover:bg-surface-hover hover:text-fg focus-visible:outline focus-visible:outline-1 focus-visible:outline-focus">
            <ArrowUpRight size={14} aria-hidden />
          </a>
        </div>
      )
    }
    case 'labels':
      return <LabelsInput {...props} />
    case 'checklist':
      return <ChecklistInput {...props} />
    case 'date':
      return <DateInput id={id} aria-label={label} value={(value as string | null) ?? null} onValueChange={onChange} required={f.required} clearLabel={`Clear ${f.label.toLowerCase()}`} />
    case 'number':
      return <NumberInput label={name} min={f.min} max={f.max} value={(value as number | null) ?? null} onValueChange={(v) => onChange(v ?? null)} />
    case 'identifier':
      return <TextInput id={id} aria-label={label} value={String(value ?? '')} className="font-mono" onChange={(e) => onChange(e.target.value)} aria-invalid={invalid || undefined} />
    case 'bytes':
      return <NumberInput label={name} min={f.min ?? 0} max={f.max} value={(value as number | null) ?? null} onValueChange={(v) => onChange(v ?? null)} />
    case 'duration':
      return (
        <ParsedTextInput
          {...props}
          show={(v) => formatDuration(v as number)}
          read={(t) => {
            const secs = parseDuration(t)
            return secs === null ? { error: `Write ${f.label.toLowerCase()} like 2h 15m, 1d or 45m.` } : { value: secs }
          }}
        />
      )
    case 'schedule':
      return (
        <ParsedTextInput
          {...props}
          mono
          show={(v) => String(v)}
          hint={(v) => scheduleWords(String(v))}
          read={(t) => {
            try {
              cronText(t)
              return { value: t.trim() }
            } catch (e) {
              return { error: (e as Error).message }
            }
          }}
        />
      )
    case 'code':
      return <CodeEditor aria-label={name} language={f.language ?? 'plain'} tokenize={f.tokenize} value={String(value ?? '')} onChange={onChange} minHeight={120} maxHeight={480} />
    case 'json': {
      const text = value instanceof DraftText ? value.text : value === null || value === undefined ? '' : JSON.stringify(value, null, 2)
      return (
        <CodeEditor
          aria-label={name}
          language="plain"
          value={text}
          minHeight={120}
          maxHeight={480}
          onChange={(t) => {
            if (!t.trim()) return onChange(null)
            try {
              onChange(JSON.parse(t))
            } catch (e) {
              onChange(new DraftText(t, `${f.label} isn't valid JSON: ${(e as Error).message}`))
            }
          }}
        />
      )
    }
    case 'files':
      return <FilesInput {...props} />
    case 'references':
      return <ReferencesInput {...props} />
    case 'secret':
      return <SecretFieldInput {...props} />
    default:
      return <FieldValue field={f} value={value} />
  }
}

/** A read-only value with a lock and the reason it can't be edited by this person. */
export function LockedValue({ field, value, reason }: { field: AnyField; value: unknown; reason: string }) {
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-1.5" title={reason}>
      <span className="min-w-0"><FieldValue field={field} value={value} /></span>
      <Lock size={12} aria-hidden className="shrink-0 text-fg-subtle" />
      <span className="sr-only">Read-only: {reason}</span>
    </span>
  )
}

/** Runs a field's checks: required, then its own validate. */
export function validateField<R>(f: FieldDef<R>, value: unknown, record: R | null): string | undefined {
  if (value instanceof DraftText) return value.error
  if (f.required && isEmpty(f as AnyField, value)) return `${f.label} is required.`
  return f.validate?.(value, record)
}
