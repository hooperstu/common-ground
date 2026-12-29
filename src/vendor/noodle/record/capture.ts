/**
 * Capture forms: a form for data entry, defined as data. A lake manager
 * defines one in FormBuilder; data-entry staff fill it in with CaptureForm;
 * each submission becomes a record.
 *
 * A FormDefinition is plain JSON (`noodle.form/1`), so it can be saved,
 * versioned, imported and exported. Its fields use the record system's own
 * field kinds, and `compileDefinition` turns it into a RecordSchema, so the
 * submissions list, filter, sort and open like any other records. Nothing
 * here is evaluated as code: patterns are regular expressions, show-if rules
 * are data.
 *
 * Everything in this file is pure: no React, no DOM.
 */
import { ClipboardList } from 'lucide-react'
import { linearPattern } from './linearPattern.ts'
import type { FieldDef, FieldKind, FieldOption, FileRef, RecordPatch, RecordSchema } from './types'

/** The format tag of a definition. A file without it is refused on import. */
export const FORM_FORMAT = 'noodle.form/1'

/** The record field kinds a capture form can ask for: the ones a person types or picks. */
export const CAPTURE_KINDS = ['text', 'markdown', 'number', 'date', 'option', 'references', 'labels', 'identifier', 'duration', 'files'] as const satisfies readonly FieldKind[]
export type CaptureKind = (typeof CAPTURE_KINDS)[number]

/** What each kind is called in the builder. */
export const CAPTURE_KIND_LABELS: Record<CaptureKind, string> = {
  text: 'Short text',
  markdown: 'Long text',
  number: 'Number',
  date: 'Date',
  option: 'One choice',
  references: 'Several choices',
  labels: 'Tags',
  identifier: 'Identifier',
  duration: 'Length of time',
  files: 'File upload',
}

/**
 * How a show-if rule compares: `is` and `is-not` (for several choices and
 * tags, "includes"), `filled` and `empty`, and `over` and `under` for numbers.
 */
export type ShowIfOp = 'is' | 'is-not' | 'filled' | 'empty' | 'over' | 'under'
export const SHOW_IF_OPS: Record<ShowIfOp, string> = {
  is: 'is',
  'is-not': 'is not',
  filled: 'is filled in',
  empty: 'is empty',
  over: 'is more than',
  under: 'is less than',
}
/** Show a field, or a whole section, only when an earlier answer matches. */
export type ShowIf = { field: string; op: ShowIfOp; value?: string | number }

export type CaptureOption = { value: string; label: string }

/** One question on a capture form. Every setting is optional except key, label and kind. */
export type CaptureField = {
  /** The property name in the record: lowercase letters, numbers and _, starting with a letter. */
  key: string
  label: string
  kind: CaptureKind
  required?: boolean
  /** One line under the field. */
  help?: string
  /** One choice and several choices: the options. Tags: suggestions. */
  options?: CaptureOption[]
  /** Number: limits, whole numbers only, and the unit shown with values. */
  min?: number
  max?: number
  integer?: boolean
  unit?: string
  /** Short text, long text and identifier: lengths in characters. */
  minLength?: number
  maxLength?: number
  /** Short text and identifier: a regular expression the whole answer must match, and what to say when it doesn't. No lookaround or back-references: it is matched in linear time, as RE2 does. */
  pattern?: string
  patternMessage?: string
  /** Date: the earliest and latest days, 'YYYY-MM-DD'. */
  earliest?: string
  latest?: string
  /** File upload: the file types offered, as for <input accept> (".csv,.xlsx", "image/*"). */
  accept?: string
  /** File upload: the most files (1 offers one file only) and the largest size of each, in bytes. */
  maxFiles?: number
  maxBytes?: number
  /** Show only when an earlier answer matches. */
  showIf?: ShowIf
  /**
   * The type can't change: entries already exist, so your service would
   * refuse it. Set by your app, not by the builder. FormBuilder disables the
   * type picker and says why; everything else stays editable. It travels with
   * the field through a new key or label, a move, Undo, export and import.
   */
  typeLocked?: boolean
}

/**
 * A titled group of fields. A form has at least one. With `showIf` the whole
 * section shows only when an answer in an earlier section matches: its
 * fields are then neither checked nor kept while it is hidden.
 */
export type CaptureSection = { id: string; title: string; description?: string; showIf?: ShowIf; fields: CaptureField[] }

/** A capture form, as JSON. */
export type FormDefinition = {
  format: typeof FORM_FORMAT
  id: string
  title: string
  description?: string
  /** What one submission is called, singular ("Sample"). Default "Submission". */
  recordName?: string
  /** A short-text field whose answer titles each record. Default: the submission's reference. */
  titleField?: string
  /** The submit button. Default "Submit". */
  submitLabel?: string
  sections: CaptureSection[]
}

/** A problem with a definition: where it is (a field key, a section id, or 'form') and what to do. */
export type DefinitionProblem = { where: string; message: string }

/** One submission, as a record. `values` are by field key. */
export type CaptureRecord = { id: string; submittedAt: Date; submittedBy?: string; values: RecordPatch }

/* ---- Reading values ------------------------------------------------------ */

const KEY = /^[a-z][a-z0-9_]*$/
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** A value nobody has given: null, '', whitespace, []. */
export const isBlank = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.length === 0)
/** Inputs pass this shape (DraftText) while their text can't be read yet. */
const isDraft = (v: unknown): v is { text: string; error?: string } => typeof v === 'object' && v !== null && 'text' in v && 'error' in v

/** A day that exists. '1915-13-01' has the right shape but no date, and toISOString() throws on it (FB-310). */
const realDay = (d: string) => {
  const at = DAY.test(d) ? new Date(`${d}T00:00:00Z`) : undefined
  return !!at && !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === d
}
const DAY_WORDS = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
/** '2026-11-08' → "8 November 2026" (UTC). */
export const dayWords = (d: string) => (realDay(d) ? DAY_WORDS.format(new Date(`${d}T00:00:00Z`)) : d)

/** Every field, in order, across sections. */
export const allFields = (def: FormDefinition) => def.sections.flatMap((s) => s.fields)

/** The ops that make sense for a source field's kind. */
export function opsFor(kind: CaptureKind): ShowIfOp[] {
  if (kind === 'number' || kind === 'duration') return ['is', 'is-not', 'over', 'under', 'filled', 'empty']
  if (kind === 'markdown' || kind === 'files') return ['filled', 'empty']
  return ['is', 'is-not', 'filled', 'empty']
}
const needsValue = (op: ShowIfOp) => op !== 'filled' && op !== 'empty'

/** Does a value match a show-if rule? */
export function conditionHolds(rule: ShowIf, value: unknown): boolean {
  if (isDraft(value)) value = null
  switch (rule.op) {
    case 'filled':
      return !isBlank(value)
    case 'empty':
      return isBlank(value)
    case 'over':
    case 'under': {
      const n = typeof value === 'number' ? value : NaN
      const limit = Number(rule.value)
      if (!Number.isFinite(n) || !Number.isFinite(limit)) return false
      return rule.op === 'over' ? n > limit : n < limit
    }
    case 'is':
    case 'is-not': {
      const want = String(rule.value ?? '').trim()
      const has = Array.isArray(value)
        ? value.map(String).includes(want)
        : typeof value === 'number'
          ? want !== '' && Number(want) === value
          : String(value ?? '').trim().toLowerCase() === want.toLowerCase() && !isBlank(value)
      return rule.op === 'is' ? has : !has
    }
  }
}

/**
 * The keys of the fields shown for these answers, in order. A section with a
 * show-if rule shows when its source shows and the rule holds; a field shows
 * when its section shows and its own rule (if any) holds. A hidden source
 * counts as empty, so whole chains hide together.
 */
export function visibleFields(def: FormDefinition, values: RecordPatch): Set<string> {
  const shown = new Set<string>()
  const holds = (r: ShowIf | undefined) => !r || conditionHolds(r, shown.has(r.field) ? values[r.field] : null)
  for (const s of def.sections) {
    if (!holds(s.showIf)) continue
    for (const f of s.fields) if (holds(f.showIf)) shown.add(f.key)
  }
  return shown
}

/** The ids of the sections shown for these answers, in order. */
export function visibleSections(def: FormDefinition, values: RecordPatch): Set<string> {
  const fields = visibleFields(def, values)
  const out = new Set<string>()
  for (const s of def.sections) {
    const r = s.showIf
    if (!r || conditionHolds(r, fields.has(r.field) ? values[r.field] : null)) out.add(s.id)
  }
  return out
}

/** Does a file match an accept list (".csv,.xlsx", "image/*", "text/csv")? An empty list accepts anything. */
export function acceptsFile(accept: string | undefined, file: { name: string; type?: string }): boolean {
  const want = (accept ?? '').split(',').map((a) => a.trim().toLowerCase()).filter(Boolean)
  if (!want.length) return true
  const name = file.name.toLowerCase()
  const type = (file.type ?? '').toLowerCase()
  return want.some((a) => (a.startsWith('.') ? name.endsWith(a) : a.endsWith('/*') ? type.startsWith(a.slice(0, -1)) : type === a))
}

const BYTES = (n: number) => (n >= 1024 ** 3 ? `${+(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${+(n / 1024 ** 2).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} bytes`)

/* ---- Checking answers ---------------------------------------------------- */

/** What's wrong with one answer that isn't blank, in plain words; undefined when it is acceptable. */
export function checkValue(f: CaptureField, value: unknown): string | undefined {
  if (isDraft(value)) return value.error || `${f.label} isn't in the right format.`
  if (isBlank(value)) return undefined
  switch (f.kind) {
    case 'number':
    case 'duration': {
      const n = typeof value === 'number' ? value : NaN
      if (!Number.isFinite(n)) return `${f.label} must be a number.`
      if (f.kind === 'number' && f.integer && !Number.isInteger(n)) return `${f.label} must be a whole number.`
      if (typeof f.min === 'number' && n < f.min) return `${f.label} must be ${f.min.toLocaleString('en-GB')} or more.`
      if (typeof f.max === 'number' && n > f.max) return `${f.label} must be ${f.max.toLocaleString('en-GB')} or less.`
      return undefined
    }
    case 'text':
    case 'markdown':
    case 'identifier': {
      const s = String(value).trim()
      if (typeof f.minLength === 'number' && s.length < f.minLength) return `${f.label} must be at least ${f.minLength} characters.`
      if (typeof f.maxLength === 'number' && s.length > f.maxLength) return `${f.label} must be ${f.maxLength} characters or fewer.`
      if (f.pattern && f.kind !== 'markdown') {
        const re = linearPattern(f.pattern, { unicode: true })
        if (re && s.length > re.maxLength) return `${f.label} is too long to check. Use ${re.maxLength.toLocaleString('en-GB')} characters or fewer.`
        if (re && !re.test(s)) return f.patternMessage?.trim() || `${f.label} isn't in the right format.`
      }
      return undefined
    }
    case 'date': {
      const d = String(value)
      if (!realDay(d)) return `${f.label} must be a real date.`
      if (f.earliest && d < f.earliest) return `${f.label} must be on or after ${dayWords(f.earliest)}.`
      if (f.latest && d > f.latest) return `${f.label} must be on or before ${dayWords(f.latest)}.`
      return undefined
    }
    case 'option':
      return (f.options ?? []).some((o) => o.value === value) ? undefined : `${f.label} must be one of the options.`
    case 'references': {
      const allowed = new Set((f.options ?? []).map((o) => o.value))
      return (value as unknown[]).every((v) => allowed.has(String(v))) ? undefined : `${f.label} must be from the options.`
    }
    case 'files': {
      const files = (Array.isArray(value) ? value : []) as FileRef[]
      if (typeof f.maxFiles === 'number' && files.length > f.maxFiles) return f.maxFiles === 1 ? `${f.label}: choose one file only.` : `${f.label}: choose ${f.maxFiles} files or fewer.`
      const wrong = files.find((x) => !acceptsFile(f.accept, x))
      if (wrong) return `${wrong.name} isn't a file type ${f.label} accepts (${f.accept}).`
      const big = typeof f.maxBytes === 'number' ? files.find((x) => x.size > f.maxBytes!) : undefined
      if (big) return `${big.name} is larger than ${BYTES(f.maxBytes!)}.`
      return undefined
    }
    default:
      return undefined
  }
}

/**
 * Check a submission: one message per field that needs changing, by key, in
 * form order. Hidden fields are never checked. Empty when it can be sent.
 */
export function validateSubmission(def: FormDefinition, values: RecordPatch): Record<string, string> {
  const shown = visibleFields(def, values)
  const out: Record<string, string> = {}
  for (const f of allFields(def)) {
    if (!shown.has(f.key)) continue
    const v = values[f.key]
    const msg = f.required && isBlank(v) && !isDraft(v) ? `${f.label} is required.` : checkValue(f, v)
    if (msg) out[f.key] = msg
  }
  return out
}

/** The values to keep: shown fields only, text trimmed, blanks as null. */
export function cleanSubmission(def: FormDefinition, values: RecordPatch): RecordPatch {
  const shown = visibleFields(def, values)
  const out: RecordPatch = {}
  for (const f of allFields(def)) {
    if (!shown.has(f.key)) continue
    const v = values[f.key]
    out[f.key] = isBlank(v) ? (Array.isArray(v) ? [] : null) : typeof v === 'string' ? v.trim() : v
  }
  return out
}

/* ---- Checking a definition ----------------------------------------------- */

/**
 * What's wrong with a definition, in plain words, in the order a person would
 * meet it. Empty when it can be published.
 */
export function validateDefinition(def: FormDefinition): DefinitionProblem[] {
  const out: DefinitionProblem[] = []
  const add = (where: string, message: string) => out.push({ where, message })
  if (!def.title?.trim()) add('form', 'Give the form a title.')
  const fields = allFields(def)
  if (!fields.length) add('form', 'Add at least one field.')
  const order = new Map(fields.map((f, i) => [f.key, i]))
  /** Problems with a show-if rule on something whose first answer would come at `pos` in the form. */
  const checkRule = (where: string, name: string, r: ShowIf, pos: number, self?: string) => {
    const src = fields[order.get(r.field) ?? -1]
    if (r.field === self) add(where, `${name} can't depend on its own answer.`)
    else if (!src) add(where, `${name} is shown depending on a field that isn't on the form. Choose another, or show it always.`)
    else if (order.get(r.field)! >= pos) add(where, `${name} depends on “${src.label}”, which comes after it. Move it lower, or choose another field.`)
    else {
      if (!opsFor(src.kind).includes(r.op)) add(where, `${name}: “${SHOW_IF_OPS[r.op] ?? r.op}” doesn't work with “${src.label}”.`)
      if (needsValue(r.op) && (r.value === undefined || String(r.value).trim() === '')) add(where, `${name}: say which answer to “${src.label}” shows it.`)
      else if ((r.op === 'over' || r.op === 'under') && !Number.isFinite(Number(r.value))) add(where, `${name}: the show-if value must be a number.`)
    }
  }
  const sectionIds = new Set<string>()
  let first = 0
  def.sections.forEach((s, i) => {
    if (sectionIds.has(s.id)) add(s.id, `Two sections use the id “${s.id}”.`)
    sectionIds.add(s.id)
    if (!s.title?.trim()) add(s.id, `Give section ${i + 1} a title.`)
    if (!s.fields.length && def.sections.length > 1) add(s.id, `Section “${s.title || i + 1}” has no fields. Add one, or remove the section.`)
    // A section's rule must name a field in an earlier section: its own fields come at `first` onwards.
    if (s.showIf) checkRule(s.id, `Section “${s.title || i + 1}”`, s.showIf, first)
    first += s.fields.length
  })
  const seen = new Map<string, number>()
  fields.forEach((f, i) => {
    const name = f.label?.trim() ? `“${f.label.trim()}”` : `Field ${i + 1}`
    if (!f.label?.trim()) add(f.key, `${name} needs a label.`)
    if (!KEY.test(f.key ?? '')) add(f.key, `${name}: the key must start with a letter and use only lowercase letters, numbers and _.`)
    else if (seen.has(f.key)) add(f.key, `${name} uses the key “${f.key}”, which another field already uses. Each key must be different.`)
    seen.set(f.key, i)
    if (!(CAPTURE_KINDS as readonly string[]).includes(f.kind)) add(f.key, `${name} has a type this form can't ask for (“${f.kind}”).`)
    if (f.kind === 'option' || f.kind === 'references') {
      const opts = f.options ?? []
      if (opts.length < 2) add(f.key, `${name} needs at least 2 options.`)
      if (opts.some((o) => !o.label?.trim())) add(f.key, `${name}: every option needs a label.`)
      const values = opts.map((o) => o.value)
      const dup = values.find((v, j) => values.indexOf(v) !== j)
      if (dup !== undefined) add(f.key, `${name} has two options with the value “${dup}”.`)
      if (opts.some((o) => !o.value?.trim())) add(f.key, `${name}: every option needs a value.`)
    }
    if (typeof f.min === 'number' && typeof f.max === 'number' && f.min > f.max) add(f.key, `${name}: the lowest value is more than the highest.`)
    if ((typeof f.minLength === 'number' && f.minLength < 0) || (typeof f.maxLength === 'number' && f.maxLength < 1)) add(f.key, `${name}: lengths must be 0 or more, and the most at least 1.`)
    if (typeof f.minLength === 'number' && typeof f.maxLength === 'number' && f.minLength > f.maxLength) add(f.key, `${name}: the fewest characters is more than the most.`)
    if (f.pattern && !linearPattern(f.pattern, { unicode: true })) add(f.key, `${name}: the pattern isn't a regular expression this form can use.`)
    if (f.earliest && !realDay(f.earliest)) add(f.key, `${name}: the earliest day isn't a real date.`)
    if (f.latest && !realDay(f.latest)) add(f.key, `${name}: the latest day isn't a real date.`)
    if (f.earliest && f.latest && realDay(f.earliest) && realDay(f.latest) && f.earliest > f.latest) add(f.key, `${name}: the earliest day is after the latest.`)
    if (f.kind === 'files') {
      if (typeof f.maxFiles === 'number' && (!Number.isInteger(f.maxFiles) || f.maxFiles < 1)) add(f.key, `${name}: the most files must be a whole number, 1 or more.`)
      if (typeof f.maxBytes === 'number' && !(f.maxBytes > 0)) add(f.key, `${name}: the largest size must be more than 0.`)
      if (f.accept !== undefined && !f.accept.split(',').some((a) => a.trim())) add(f.key, `${name}: list at least one file type, or leave the types empty to accept any.`)
    }
    if (f.showIf) checkRule(f.key, name, f.showIf, i, f.key)
  })
  if (def.titleField) {
    const t = fields.find((f) => f.key === def.titleField)
    if (!t) add('form', 'The field that titles each record isn\'t on the form. Choose another.')
    else if (t.kind !== 'text') add('form', `“${t.label}” can't title each record: choose a short-text field.`)
  }
  return out
}

/* ---- Into the record system ---------------------------------------------- */

/** A capture field as a record-system field, reading from a CaptureRecord. */
function toFieldDef(f: CaptureField): FieldDef<CaptureRecord> {
  const options: FieldOption[] | undefined = f.kind === 'labels' ? undefined : f.options?.map((o) => ({ value: o.value, label: o.label }))
  return {
    key: f.key,
    label: f.label,
    kind: f.kind,
    value: (r) => r.values[f.key] ?? (f.kind === 'references' || f.kind === 'labels' || f.kind === 'files' ? [] : null),
    required: f.required,
    help: f.help,
    options,
    suggestions: f.kind === 'labels' ? f.options?.map((o) => o.label) : undefined,
    min: f.min,
    max: f.max,
    unit: f.unit,
    filter: f.kind === 'option' || f.kind === 'references' || f.kind === 'labels' || undefined,
    validate: (v) => checkValue(f, v),
    ...(f.kind === 'files' ? { accept: f.accept, maxFiles: f.maxFiles } : {}),
  }
}

/**
 * The field as the record system's FieldDef, for FieldInput, FieldValue and
 * validateField. Its `value` reads a CaptureRecord.
 */
export const captureFieldDef = (f: CaptureField) => toFieldDef(f) as unknown as FieldDef<never>

/**
 * A definition as a RecordSchema of its submissions, so they list, filter,
 * sort and open as records: the title field (or the reference) leads, then
 * every field, then who sent it and when.
 */
export function compileDefinition(def: FormDefinition): RecordSchema<CaptureRecord> {
  const fields = allFields(def)
  const titled = fields.find((f) => f.key === def.titleField && f.kind === 'text')
  const name = def.recordName?.trim() || 'Submission'
  return {
    name,
    plural: `${name}s`,
    icon: ClipboardList,
    id: (r) => r.id,
    code: titled ? (r) => r.id : undefined,
    title: titled
      ? { ...toFieldDef(titled), value: (r) => String(r.values[titled.key] ?? '') || r.id, editable: false }
      : { key: 'id', label: 'Reference', kind: 'text', value: (r) => r.id, editable: false },
    fields: [
      ...fields.filter((f) => f !== titled).map((f) => ({ ...toFieldDef(f), editable: false })),
      { key: 'submittedAt', label: 'Submitted', kind: 'timestamp', value: (r) => r.submittedAt },
      { key: 'submittedBy', label: 'Submitted by', kind: 'text', value: (r) => r.submittedBy ?? '', editable: false, column: true },
    ],
    created: 'submittedAt',
    updatedBy: (r) => r.submittedBy,
    sort: { key: 'submittedAt', desc: true },
  }
}

/* ---- JSON ---------------------------------------------------------------- */

/** The definition as JSON text, ready to save or download. */
export const exportDefinition = (def: FormDefinition) => JSON.stringify(def, null, 2) + '\n'

/**
 * Read a definition from JSON text. Refuses text that isn't JSON or isn't a
 * `noodle.form/1` definition; a definition that reads but has problems comes
 * back with them, so the builder can show what to fix.
 */
export function parseDefinition(text: string): { definition: FormDefinition; problems: DefinitionProblem[] } | { error: string } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { error: "This isn't JSON. Check it was copied in full." }
  }
  const d = data as Partial<FormDefinition>
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { error: 'This JSON isn\'t a form definition.' }
  if (d.format !== FORM_FORMAT) return { error: `This isn't a form definition: it needs "format": "${FORM_FORMAT}".` }
  if (typeof d.id !== 'string' || typeof d.title !== 'string' || !Array.isArray(d.sections)) return { error: 'A form definition needs an id, a title and a list of sections.' }
  for (const [i, s] of d.sections.entries()) {
    if (!s || typeof s !== 'object' || typeof s.id !== 'string' || !Array.isArray(s.fields)) return { error: `Section ${i + 1} needs an id and a list of fields.` }
    for (const [j, f] of s.fields.entries()) {
      if (!f || typeof f !== 'object' || typeof f.key !== 'string' || typeof f.label !== 'string' || typeof f.kind !== 'string') return { error: `Field ${j + 1} of section ${i + 1} needs a key, a label and a kind.` }
    }
  }
  const definition = d as FormDefinition
  return { definition, problems: validateDefinition(definition) }
}

/* ---- Editing a definition (the builder's moves) -------------------------- */

/** A new, empty definition. */
export const emptyDefinition = (id: string, title = ''): FormDefinition => ({ format: FORM_FORMAT, id, title, sections: [{ id: 's1', title: 'Details', fields: [] }] })

/** A key from a label, unique in the form: "Port code" → "port_code", then "port_code_2". */
export function keyFor(def: FormDefinition, label: string, except?: string): string {
  let base = label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  if (!/^[a-z]/.test(base)) base = `field${base ? `_${base}` : ''}`
  const taken = new Set(allFields(def).map((f) => f.key).filter((k) => k !== except))
  let key = base
  for (let n = 2; taken.has(key); n++) key = `${base}_${n}`
  return key
}

/** Where a field is: its section's index and its own. */
export function locate(def: FormDefinition, key: string): { section: number; index: number } | null {
  for (let s = 0; s < def.sections.length; s++) {
    const index = def.sections[s].fields.findIndex((f) => f.key === key)
    if (index >= 0) return { section: s, index }
  }
  return null
}

const withSections = (def: FormDefinition, sections: CaptureSection[]): FormDefinition => ({ ...def, sections })

/** Add a field of a kind after `after` (or at the end of the section, or of the form). Returns the new key. */
export function addField(def: FormDefinition, kind: CaptureKind, at?: { section?: string; after?: string }): { definition: FormDefinition; key: string } {
  const label = `New ${CAPTURE_KIND_LABELS[kind].toLowerCase()} field`
  const key = keyFor(def, CAPTURE_KIND_LABELS[kind])
  const field: CaptureField = { key, label, kind, ...(kind === 'option' || kind === 'references' ? { options: [{ value: 'first', label: 'First' }, { value: 'second', label: 'Second' }] } : {}) }
  const pos = at?.after ? locate(def, at.after) : null
  let si = pos ? pos.section : def.sections.findIndex((s) => s.id === at?.section)
  if (si < 0) si = def.sections.length - 1
  const sections = def.sections.length ? def.sections : [{ id: 's1', title: 'Details', fields: [] }]
  if (si < 0) si = 0
  return {
    key,
    definition: withSections(def, sections.map((s, i) => {
      if (i !== si) return s
      const fields = [...s.fields]
      fields.splice(pos ? pos.index + 1 : fields.length, 0, field)
      return { ...s, fields }
    })),
  }
}

/**
 * Change a field. A new key is carried into every show-if rule and the
 * title field that named the old one; a new kind drops settings that don't
 * apply to it. A field whose type is locked keeps its kind (unless the same
 * patch unlocks it with `typeLocked: false`).
 */
export function updateField(def: FormDefinition, key: string, patch: Partial<CaptureField>): FormDefinition {
  const target = allFields(def).find((f) => f.key === key)
  if (target && (patch.typeLocked ?? target.typeLocked) === true && patch.kind !== undefined && patch.kind !== target.kind) {
    const { kind: _, ...rest } = patch
    patch = rest
  }
  const renamed = patch.key !== undefined && patch.key !== key ? patch.key : null
  const sections = def.sections.map((s) => ({
    ...s,
    ...(renamed && s.showIf?.field === key ? { showIf: { ...s.showIf, field: renamed } } : {}),
    fields: s.fields.map((f) => {
      let next = f
      if (f.key === key) {
        next = { ...f, ...patch }
        if (patch.kind && patch.kind !== f.kind) next = fitKind(next)
      }
      if (renamed && next.showIf?.field === key) next = { ...next, showIf: { ...next.showIf, field: renamed } }
      return next
    }),
  }))
  return { ...withSections(def, sections), ...(renamed && def.titleField === key ? { titleField: renamed } : {}) }
}

function fitKind(f: CaptureField): CaptureField {
  const { min, max, integer, unit, minLength, maxLength, pattern, patternMessage, earliest, latest, options, accept, maxFiles, maxBytes, ...rest } = f
  const keep: Partial<CaptureField> = {}
  if (f.kind === 'number') Object.assign(keep, { min, max, integer, unit })
  if (f.kind === 'duration') Object.assign(keep, { min, max })
  if (f.kind === 'text' || f.kind === 'identifier' || f.kind === 'markdown') Object.assign(keep, { minLength, maxLength })
  if (f.kind === 'text' || f.kind === 'identifier') Object.assign(keep, { pattern, patternMessage })
  if (f.kind === 'date') Object.assign(keep, { earliest, latest })
  if (f.kind === 'files') Object.assign(keep, { accept, maxFiles, maxBytes })
  if (f.kind === 'option' || f.kind === 'references' || f.kind === 'labels') keep.options = options?.length ? options : [{ value: 'first', label: 'First' }, { value: 'second', label: 'Second' }]
  const clean = Object.fromEntries(Object.entries(keep).filter(([, v]) => v !== undefined))
  return { ...rest, ...clean }
}

/**
 * Remove a field. Show-if rules that named it are dropped (those fields and
 * sections now always show); their labels and titles come back in `released`
 * so the builder can say so.
 */
export function removeField(def: FormDefinition, key: string): { definition: FormDefinition; released: string[] } {
  const released: string[] = []
  const sections = def.sections.map(({ showIf, ...s }) => ({
    ...s,
    ...(showIf && showIf.field === key ? (released.push(s.title), {}) : showIf ? { showIf } : {}),
    fields: s.fields
      .filter((f) => f.key !== key)
      .map((f) => {
        if (f.showIf?.field !== key) return f
        released.push(f.label)
        const { showIf: _, ...rest } = f
        return rest
      }),
  }))
  const { titleField, ...rest } = def
  return { definition: { ...withSections(rest as FormDefinition, sections), ...(titleField && titleField !== key ? { titleField } : {}) }, released }
}

/**
 * Move a field one place up (-1) or down (1). At the edge of a section it
 * crosses into the next one, so any field can reach any place by keyboard.
 * Returns null when it can't move further.
 */
export function moveField(def: FormDefinition, key: string, by: -1 | 1): FormDefinition | null {
  const at = locate(def, key)
  if (!at) return null
  const sections = def.sections.map((s) => ({ ...s, fields: [...s.fields] }))
  const here = sections[at.section].fields
  const [field] = here.splice(at.index, 1)
  const to = at.index + by
  if (to >= 0 && to <= here.length && !(by === 1 && at.index === here.length)) {
    here.splice(to, 0, field)
  } else {
    const next = at.section + by
    if (next < 0 || next >= sections.length) return null
    if (by === -1) sections[next].fields.push(field)
    else sections[next].fields.unshift(field)
  }
  return withSections(def, sections)
}

/** Can the field move that way? (For leaving the button out when it can't.) */
export function canMoveField(def: FormDefinition, key: string, by: -1 | 1): boolean {
  const at = locate(def, key)
  if (!at) return false
  if (by === -1) return at.index > 0 || at.section > 0
  return at.index < def.sections[at.section].fields.length - 1 || at.section < def.sections.length - 1
}

/** Move a whole section one place. Null at the edge. */
export function moveSection(def: FormDefinition, id: string, by: -1 | 1): FormDefinition | null {
  const i = def.sections.findIndex((s) => s.id === id)
  const j = i + by
  if (i < 0 || j < 0 || j >= def.sections.length) return null
  const sections = [...def.sections]
  ;[sections[i], sections[j]] = [sections[j], sections[i]]
  return withSections(def, sections)
}

/** Add a section after `after` (or at the end). Returns its id. */
export function addSection(def: FormDefinition, after?: string): { definition: FormDefinition; id: string } {
  const ids = new Set(def.sections.map((s) => s.id))
  let n = def.sections.length + 1
  while (ids.has(`s${n}`)) n++
  const id = `s${n}`
  const sections = [...def.sections]
  const i = after ? sections.findIndex((s) => s.id === after) : -1
  sections.splice(i >= 0 ? i + 1 : sections.length, 0, { id, title: `Section ${def.sections.length + 1}`, fields: [] })
  return { definition: withSections(def, sections), id }
}

/** Remove a section and its fields (show-if rules naming them are dropped). The last section stays. */
export function removeSection(def: FormDefinition, id: string): FormDefinition {
  if (def.sections.length <= 1) return def
  const gone = def.sections.find((s) => s.id === id)
  if (!gone) return def
  let next: FormDefinition = withSections(def, def.sections.filter((s) => s.id !== id))
  for (const f of gone.fields) next = removeField(next, f.key).definition
  return next
}
