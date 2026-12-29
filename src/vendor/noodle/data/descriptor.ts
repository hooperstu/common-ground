/**
 * schemaFromDescriptor (FB-028 item 3): a RecordSchema from JSON, so the
 * server owns its kinds ("configuration as data"). Descriptors have no
 * functions: `pattern` replaces validate, `optionsFrom` and `ref` name where
 * options come from (the app resolves them), and transitions and actions run
 * through the RecordSource by id. The record's own meta is honoured:
 * `_can` hides moves and actions this person may not run, `_locks` locks
 * fields with the server's reason, `_marking` leads the header.
 */
import type { LucideIcon } from 'lucide-react'
import type { ActionIntent } from '../intent'
import type { ChangeResult, FieldDef, FieldOption, RecordAction, RecordSchema, StatusCategory, Transition } from '../record/types'
import { linearPattern } from '../record/linearPattern'
import { iconByName } from '../ontology/icons'
import type { ActionDescriptor, DescriptorIntent, FieldDescriptor, OptionDescriptor, RecordDescriptor, VerifyKind } from '../ontology/types'
import { can, type RecordMeta, type RecordSource } from './source'
import { changeError, type RecordState } from './hooks'

/** A record as the Records API sends it: fields by key, plus meta. */
export type DescribedRecord = Record<string, unknown> & RecordMeta & { id: string }

/** The checks a deployment can run before a move or action, by the descriptor's `verify`. */
export type VerifyHooks = Partial<Record<VerifyKind, () => boolean | string | Promise<boolean | string>>>

export type SchemaFromDescriptorOptions<R> = {
  /** The kind id: used in hrefs and messages. */
  kind?: string
  /** Moves and actions run through it. Without one the schema is read-only. */
  source?: RecordSource<R>
  /** Where a record's page is. */
  href?: (record: R) => string
  /** Options for `optionsFrom` paths, resolved by the app ('/people' → people). */
  options?: Record<string, FieldOption[]>
  /** Options for references, by the kind linked to ('access.compartment' → compartments with their access). */
  references?: (kind: string) => FieldOption[] | undefined
  /** Lucide icons by name, beyond the ones Noodle maps. */
  icons?: Record<string, LucideIcon>
  /** Checks named by `verify`. A move that names a check the page can't run is refused, never skipped ('policy' is the server's). */
  verify?: VerifyHooks
  /**
   * The record page's useRecord state. Moves and actions on one record then
   * run through it, so it reads the record again and fires its onActionDone
   * and onTransition, and a refusal comes back to the page (its message, and
   * a step-up offer when the server asks for one).
   */
  state?: Pick<RecordState<R>, 'transition' | 'action'>
  /** Called after a move or action succeeds, to fetch again. */
  onDone?: () => void
  /**
   * Called with the server's words when a move or action is refused. Without
   * it the refusal is the run's result, and the page says it (and offers a
   * step-up when the server asks for one).
   */
  onError?: (message: string) => void
}

const intentOf = (i: DescriptorIntent | undefined): ActionIntent | undefined => (i && i !== 'none' ? i : undefined)

const optionFrom = (o: OptionDescriptor, icons?: Record<string, LucideIcon>, category?: StatusCategory): FieldOption => ({
  value: o.value,
  label: o.label,
  intent: intentOf(o.intent),
  icon: o.icon ? iconByName(o.icon, icons) : undefined,
  description: o.description,
  category,
})

/** One field from its descriptor. Reads `record[key]`; a marking field falls back to the record's `_marking`. */
export function fieldFromDescriptor<R>(d: FieldDescriptor, opts: Pick<SchemaFromDescriptorOptions<R>, 'options' | 'references' | 'icons'> = {}): FieldDef<R> {
  const options =
    d.options?.map((o) => optionFrom(o, opts.icons)) ??
    (d.optionsFrom ? opts.options?.[d.optionsFrom] : undefined) ??
    (d.ref ? opts.references?.(d.ref) : undefined)
  const re = d.pattern ? linearPattern(d.pattern) : undefined
  return {
    key: d.key,
    label: d.label,
    kind: d.kind,
    value: (r) => {
      const rec = r as Record<string, unknown> & RecordMeta
      return d.kind === 'marking' ? (rec[d.key] ?? rec._marking ?? null) : rec[d.key]
    },
    placement: d.placement,
    editable: d.editable,
    required: d.required,
    options,
    empty: d.empty,
    min: d.min,
    max: d.max,
    unit: d.unit,
    filter: d.filter,
    search: d.search,
    card: d.card,
    column: d.column,
    create: d.create,
    bulk: d.bulk,
    help: d.help,
    language: d.language === 'yaml' || d.language === 'json' ? 'plain' : d.language,
    locked: (r) => (r as RecordMeta)._locks?.[d.key],
    validate:
      re || d.min !== undefined || d.max !== undefined
        ? (v) => {
            if (v === null || v === undefined || v === '') return undefined
            if (re && typeof v === 'string' && !re.test(v)) return `${d.label} isn’t in the right form.`
            if (typeof v === 'number' && d.min !== undefined && v < d.min) return `${d.label} must be at least ${d.min}.`
            if (typeof v === 'number' && d.max !== undefined && v > d.max) return `${d.label} must be at most ${d.max}.`
            return undefined
          }
        : undefined,
  }
}

/** A source call's outcome as a ChangeResult: onDone on success; on failure onError, or the refusal itself. */
const settle = (p: Promise<unknown>, opts: Pick<SchemaFromDescriptorOptions<never>, 'onDone' | 'onError'>): Promise<ChangeResult> =>
  p.then(
    () => void opts.onDone?.(),
    (e: unknown) => {
      if (!opts.onError) return changeError(e)
      opts.onError(e instanceof Error ? e.message : 'Not done.')
    },
  )

/** The same for a run through useRecord, which answers a ChangeResult already. */
const viaState = (p: Promise<ChangeResult>, opts: Pick<SchemaFromDescriptorOptions<never>, 'onDone' | 'onError'>): Promise<ChangeResult> =>
  p.then((res) => {
    if (res && typeof res === 'object' && 'error' in res) {
      if (!opts.onError) return res
      opts.onError(res.error)
      return
    }
    opts.onDone?.()
  })

const runCheck = async (kind: VerifyKind | undefined, hooks: VerifyHooks | undefined): Promise<boolean | string> => {
  if (!kind || kind === 'policy') return true
  const hook = hooks?.[kind]
  if (!hook) return 'This needs a check this page can’t do.'
  return hook()
}

/** The status category of a record (todo, in progress, done, failed), from its status option. */
export function statusCategory<R>(schema: RecordSchema<R>, record: R): StatusCategory | undefined {
  const f = schema.fields.find((x) => x.key === schema.status)
  const v = f?.value(record)
  return f?.options?.find((o) => o.value === v)?.category
}

/** A RecordSchema from a descriptor. Records are plain objects keyed by field key, with an `id`. */
export function schemaFromDescriptor<R = DescribedRecord>(d: RecordDescriptor, opts: SchemaFromDescriptorOptions<R> = {}): RecordSchema<R> {
  const fields = d.fields.map((f) => fieldFromDescriptor<R>(f, opts))
  // The status field takes the ordered values and their categories.
  const status = d.status
  if (status) {
    const f = fields.find((x) => x.key === status.field)
    if (f) f.options = status.values.map((v) => optionFrom(v, opts.icons, v.category))
  }
  const src = opts.source
  const transitions: Transition<R>[] = (d.transitions ?? []).map((t) => ({
    id: t.id,
    label: t.label,
    icon: t.icon ? iconByName(t.icon, opts.icons) : undefined,
    intent: intentOf(t.intent),
    from: t.from,
    to: t.to,
    ask: t.ask?.length ? (t.ask.length === 1 ? fieldFromDescriptor<R>(t.ask[0], opts) : t.ask.map((a) => fieldFromDescriptor<R>(a, opts))) : undefined,
    confirm: t.approval ? [t.confirm, 'A second person must approve this before it happens.'].filter(Boolean).join(' ') : t.confirm,
    verify: t.verify && t.verify !== 'policy' ? () => runCheck(t.verify, opts.verify) : undefined,
    allowed: (r) => !!src?.transition && can(r, t.id),
    run: (records, value) => {
      if (!src?.transition) return { error: 'This can’t be done here.' }
      if (opts.state && records.length === 1) return viaState(opts.state.transition(t.id, value), opts)
      return settle(Promise.all(records.map((r) => src.transition!(src.id(r), t.id, value))), opts)
    },
  }))
  return {
    name: d.label,
    plural: d.plural,
    icon: iconByName(d.icon, opts.icons),
    id: (r) => (src ? src.id(r) : String((r as { id?: unknown }).id)),
    href: opts.href,
    title: fieldFromDescriptor<R>(d.title, opts),
    status: status?.field,
    fields,
    versioned: d.versioned,
    sort: d.sort,
    created: d.fields.find((f) => f.key === 'created' && f.kind === 'timestamp')?.key,
    updated: d.fields.find((f) => f.key === 'updated' && f.kind === 'timestamp')?.key,
    transitions: transitions.length ? transitions : undefined,
  }
}

/**
 * The descriptor's actions for one record, ready for RecordPage `actions`:
 * only those its `_can` allows, each run through the source with the
 * recorded reason and the named check.
 */
export function actionsFromDescriptor<R>(d: { actions?: ActionDescriptor[] }, record: R, opts: SchemaFromDescriptorOptions<R> & { title?: string; skip?: string[] } = {}): RecordAction[] {
  const src = opts.source
  if (!src?.action) return []
  const id = src.id(record)
  const call = (aid: string, input: { reason?: string; values?: Record<string, unknown> }): Promise<ChangeResult> =>
    opts.state ? viaState(opts.state.action(aid, input), opts) : settle(src.action!(id, aid, input), opts)
  return (d.actions ?? [])
    .filter((a) => can(record, a.id) && !opts.skip?.includes(a.id))
    .map((a): RecordAction => ({
      id: a.id,
      label: a.label,
      icon: a.icon ? iconByName(a.icon, opts.icons) : undefined,
      intent: intentOf(a.intent),
      verify: a.verify && a.verify !== 'policy' ? () => runCheck(a.verify, opts.verify) : undefined,
      confirm: a.confirm?.reason
        ? { title: `${a.label}${opts.title ? ` ${opts.title}` : ''}?`, body: a.note ?? 'Say why. Your words are recorded with the change.', action: a.label, reason: { min: a.confirm.reason.min } }
        : undefined,
      ask: a.ask?.length
        ? { title: a.label, action: a.label, fields: a.ask.map((f) => fieldFromDescriptor<never>(f, opts as never)), submit: (values) => call(a.id, { values }) }
        : undefined,
      run: a.ask?.length ? undefined : (reason) => call(a.id, { reason }),
    }))
}
