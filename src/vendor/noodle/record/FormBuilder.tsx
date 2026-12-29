/**
 * FormBuilder: define a capture form. Two columns: an outline of sections and
 * fields on the left (select, move, remove; moves by button or Alt+↑/↓, never
 * by drag alone) and the settings of what is selected on the right. The form
 * as it will be filled in is a preview: in its own window that follows every
 * change (`previewWindow`, FB-264), or below the two columns. Your actions
 * (Save, Publish) lead the toolbar. Problems with the definition are listed
 * above, each a way to what needs fixing. Import and Export move the
 * definition as JSON; turn either off.
 *
 * The builder edits a FormDefinition; it never saves. The app decides when
 * to save and publish (pass the buttons as `actions`).
 */
import { Truncated } from '../Tooltip'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Download, ExternalLink, FileUp, GitBranch, Lock, Plus, Settings2, Trash2, TriangleAlert, Upload } from 'lucide-react'
import clsx from 'clsx'
import { Button, IconButton } from '../Button'
import { Callout } from '../Callout'
import { DateInput, Field, NumberInput, TextArea, TextInput } from '../Input'
import { Dialog, Menu, MenuItem, Select } from '../Overlays'
import { useToast } from '../Toast'
import { Checkbox } from '../Toggles'
import { CaptureForm } from './CaptureForm'
import { useFormPreviewSender } from './FormPreview'
import { useDownload } from '../download'
import {
  CAPTURE_KINDS, CAPTURE_KIND_LABELS, SHOW_IF_OPS, addField, addSection, allFields, canMoveField, exportDefinition, keyFor, locate, moveField, moveSection,
  opsFor, parseDefinition, removeField, removeSection, updateField, validateDefinition,
  type CaptureField, type CaptureKind, type CaptureOption, type FormDefinition, type ShowIf, type ShowIfOp,
} from './capture'

export type FormBuilderProps = {
  /** The definition being edited. */
  value: FormDefinition
  /** Every change, as a whole new definition. Save it when you choose. */
  onChange: (definition: FormDefinition) => void
  /** The field types offered by Add field. Default: every capture kind. */
  kinds?: readonly CaptureKind[]
  /** Show the live preview below the outline and settings. Default true; off when `previewWindow` is set. */
  preview?: boolean
  /**
   * Preview in its own window instead: the toolbar's Preview opens `href` (a page of your app that
   * renders `<FormPreview channel={channel} />`), and every change reaches it at once over a
   * BroadcastChannel of that name. Same origin only. Use one channel per form.
   */
  previewWindow?: { href: string; channel: string }
  /** Your own buttons, first in the toolbar: Save, Publish. */
  actions?: ReactNode
  /** Offer Import (replace the definition from JSON). Default true; leave it off for people who may only adjust a form. */
  allowImport?: boolean
  /** Offer Export (the definition as JSON). Default true; leave it off where definitions must not leave the app. */
  allowExport?: boolean
  /** Your app's own settings for the selected field, after the builder's: a classification, a column note. */
  fieldSettings?: (field: CaptureField) => ReactNode
  /** A short mark after each field's type in the outline, such as a classification tag. */
  fieldMark?: (field: CaptureField) => ReactNode
  className?: string
}

type Selected = { type: 'form' } | { type: 'section'; id: string } | { type: 'field'; key: string }

const KEY_RULE = /^[a-z][a-z0-9_]*$/
const NONE = '__none__'
/** Holds the place of a move that can't happen (the button is absent), so the rows' buttons line up. */
const GAP = <span aria-hidden className="size-control-sm shrink-0" />
/** Keys Add field gives a new field (from its type), which follow the label until someone sets one. */
const KIND_KEYS = Object.values(CAPTURE_KIND_LABELS).map((l) => l.toLowerCase().replace(/[^a-z0-9]+/g, '_'))
/** Why the type picker is disabled for a field with `typeLocked`. */
const TYPE_LOCKED = "Entries exist, so the type can't change."

export function FormBuilder({
  value, onChange, kinds = CAPTURE_KINDS, preview = true, previewWindow, actions, allowImport = true, allowExport = true, fieldSettings, fieldMark, className,
}: FormBuilderProps) {
  const uid = useId()
  const toast = useToast()
  const root = useRef<HTMLDivElement>(null)
  const [selected, setSelected] = useState<Selected>(() => {
    const first = allFields(value)[0]
    return first ? { type: 'field', key: first.key } : { type: 'form' }
  })
  const [focus, setFocus] = useState<string[] | null>(null)
  // Changes when the person picks another item, so its settings start fresh (a rename keeps them).
  const [picked, setPicked] = useState(0)
  const [said, say] = useState('')
  const [importing, setImporting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const problems = validateDefinition(value)
  const fields = allFields(value)
  const hintId = `${uid}-hint`
  useFormPreviewSender(previewWindow?.channel, value)
  const inlinePreview = preview && !previewWindow

  // After a move, add or remove, focus goes where the person expects: the same button, else the item itself.
  useEffect(() => {
    if (!focus || !root.current) return
    const all = [...root.current.querySelectorAll<HTMLElement>('[data-fb]')]
    for (const want of focus) {
      const el = all.find((e) => e.dataset.fb === want)
      if (el) {
        el.focus()
        break
      }
    }
    setFocus(null)
  }, [focus, value, selected])

  // Selection follows the definition: a removed or renamed item falls back to the form.
  const field = selected.type === 'field' ? fields.find((f) => f.key === selected.key) : undefined
  const section = selected.type === 'section' ? value.sections.find((s) => s.id === selected.id) : undefined
  const current: Selected = (selected.type === 'field' && !field) || (selected.type === 'section' && !section) ? { type: 'form' } : selected

  const select = (s: Selected) => (setSelected(s), setPicked((n) => n + 1))
  const position = (def: FormDefinition, key: string) => {
    const at = locate(def, key)!
    const s = def.sections[at.section]
    return `position ${at.index + 1} of ${s.fields.length} in ${s.title || `section ${at.section + 1}`}`
  }

  const move = (key: string, by: -1 | 1) => {
    const next = moveField(value, key, by)
    if (!next) return
    onChange(next)
    say(`${fields.find((f) => f.key === key)?.label ?? key} moved to ${position(next, key)}.`)
    setFocus([`field-${by < 0 ? 'up' : 'down'}-${key}`, `field-${key}`])
  }
  const remove = (key: string) => {
    const prev = value
    const f = fields.find((x) => x.key === key)!
    const at = fields.indexOf(f)
    const { definition, released } = removeField(value, key)
    onChange(definition)
    const rest = allFields(definition)
    const next = rest[Math.min(at, rest.length - 1)]
    select(next ? { type: 'field', key: next.key } : { type: 'form' })
    setFocus(next ? [`field-${next.key}`] : ['form'])
    toast({
      title: `Removed “${f.label}”`,
      description: released.length ? `${released.join(', ')} now ${released.length === 1 ? 'shows' : 'show'} always.` : undefined,
      action: { label: 'Undo', onClick: () => (onChange(prev), select({ type: 'field', key })) },
    })
  }
  const add = (kind: CaptureKind) => {
    const at = current.type === 'field' ? { after: current.key } : current.type === 'section' ? { section: current.id } : undefined
    const { definition, key } = addField(value, kind, at)
    onChange(definition)
    select({ type: 'field', key })
    say(`Added a ${CAPTURE_KIND_LABELS[kind].toLowerCase()} field at ${position(definition, key)}.`)
    setFocus(['settings-label'])
  }
  const addSect = () => {
    const after = current.type === 'section' ? current.id : current.type === 'field' ? value.sections[locate(value, current.key)!.section].id : undefined
    const { definition, id } = addSection(value, after)
    onChange(definition)
    select({ type: 'section', id })
    setFocus(['settings-title'])
  }
  const moveSect = (id: string, by: -1 | 1) => {
    const next = moveSection(value, id, by)
    if (!next) return
    onChange(next)
    const i = next.sections.findIndex((s) => s.id === id)
    say(`${next.sections[i].title} moved to section ${i + 1} of ${next.sections.length}.`)
    setFocus([`section-${by < 0 ? 'up' : 'down'}-${id}`, `section-${id}`])
  }
  const removeSect = (id: string) => {
    const prev = value
    const s = value.sections.find((x) => x.id === id)!
    onChange(removeSection(value, id))
    select({ type: 'form' })
    setFocus(['form'])
    toast({
      title: `Removed section “${s.title}”`,
      description: s.fields.length ? `With its ${s.fields.length} ${s.fields.length === 1 ? 'field' : 'fields'}.` : undefined,
      action: { label: 'Undo', onClick: () => onChange(prev) },
    })
  }
  const goTo = (where: string) => {
    if (where === 'form') return (select({ type: 'form' }), setFocus(['form']))
    if (value.sections.some((s) => s.id === where)) return (select({ type: 'section', id: where }), setFocus([`section-${where}`]))
    if (fields.some((f) => f.key === where)) return (select({ type: 'field', key: where }), setFocus([`field-${where}`]))
  }

  const outlineButton = (active: boolean) =>
    clsx(
      'flex min-h-row w-full min-w-0 items-center gap-1.5 rounded-sm px-1.5 py-1 text-left text-xs outline-none',
      'hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-focus',
      active ? 'bg-primary-soft font-medium text-fg' : 'text-fg',
    )

  return (
    <div ref={root} className={clsx('flex min-w-0 flex-col gap-3', className)}>
      <div role="toolbar" aria-label="Form" className="flex flex-wrap items-center gap-2">
        {actions}
        <Menu trigger={<Button variant="minimal" icon={Plus}>Add field</Button>}>
          {kinds.map((k) => (
            <MenuItem key={k} onClick={() => add(k)}>{CAPTURE_KIND_LABELS[k]}</MenuItem>
          ))}
        </Menu>
        <Button variant="minimal" icon={Plus} onClick={addSect}>Add section</Button>
        {previewWindow && (
          <Button variant="minimal" icon={ExternalLink} onClick={() => window.open(previewWindow.href, previewWindow.channel)}>Preview</Button>
        )}
        {allowImport && <Button variant="minimal" icon={Upload} onClick={() => setImporting(true)}>Import</Button>}
        {allowExport && <Button variant="minimal" icon={Download} onClick={() => setExporting(true)}>Export</Button>}
      </div>

      {problems.length > 0 && (
        <Callout icon={TriangleAlert} title={`${problems.length} ${problems.length === 1 ? 'thing' : 'things'} to fix before this form can be used`}>
          <ul className="flex flex-col gap-0.5 pl-4">
            {problems.map((p, i) => (
              <li key={i} className="list-disc">
                <button type="button" className="text-left underline hover:text-fg focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-focus" onClick={() => goTo(p.where)}>
                  {p.message}
                </button>
              </li>
            ))}
          </ul>
        </Callout>
      )}

      <div className="grid min-w-0 items-start gap-3 md:grid-cols-[minmax(14rem,20rem)_minmax(0,1fr)]">
        {/* Outline */}
        <nav aria-labelledby={`${uid}-outline`} className="flex min-w-0 flex-col gap-1 rounded-md border border-line bg-surface-1 p-2">
          <h2 id={`${uid}-outline`} className="px-1.5 text-2xs font-semibold text-fg-muted">Outline</h2>
          <p id={hintId} className="sr-only">Alt with the up or down arrow moves the field.</p>
          <button type="button" data-fb="form" aria-current={current.type === 'form' ? 'true' : undefined} className={outlineButton(current.type === 'form')} onClick={() => select({ type: 'form' })}>
            <Settings2 size={13} aria-hidden className="shrink-0 text-fg-muted" />
            <Truncated><span className="truncate">{value.title || 'Untitled form'}</span></Truncated>
          </button>
          <ol className="flex flex-col gap-1.5">
            {value.sections.map((s, si) => (
              <li key={s.id} className="flex flex-col gap-0.5">
                <div className="flex min-w-0 items-center gap-0.5">
                  <button type="button" data-fb={`section-${s.id}`} aria-current={current.type === 'section' && current.id === s.id ? 'true' : undefined} className={clsx(outlineButton(current.type === 'section' && current.id === s.id), 'font-semibold')} onClick={() => select({ type: 'section', id: s.id })}>
                    <Truncated><span className="min-w-0 flex-1 truncate">{s.title || `Section ${si + 1}`}</span></Truncated>
                    <span className="sr-only">, section{s.showIf ? ', shown only sometimes' : ''}</span>
                    {s.showIf && <GitBranch size={12} aria-hidden className="shrink-0 font-normal text-fg-muted" />}
                  </button>
                  {si > 0 ? <IconButton size="sm" data-fb={`section-up-${s.id}`} icon={ArrowUp} label={`Move section ${s.title} up`} onClick={() => moveSect(s.id, -1)} /> : GAP}
                  {si < value.sections.length - 1 ? <IconButton size="sm" data-fb={`section-down-${s.id}`} icon={ArrowDown} label={`Move section ${s.title} down`} onClick={() => moveSect(s.id, 1)} /> : GAP}
                  {value.sections.length > 1 && <IconButton size="sm" icon={Trash2} label={`Remove section ${s.title}`} onClick={() => removeSect(s.id)} />}
                </div>
                {s.fields.length ? (
                  <ol aria-label={`Fields in ${s.title}`} className="flex flex-col gap-0.5 border-l border-line pl-1.5 ml-1.5">
                    {s.fields.map((f) => {
                      const active = current.type === 'field' && current.key === f.key
                      return (
                        <li key={f.key} className="flex min-w-0 items-center gap-0.5">
                          <button
                            type="button"
                            data-fb={`field-${f.key}`}
                            aria-current={active ? 'true' : undefined}
                            aria-describedby={hintId}
                            className={outlineButton(active)}
                            onClick={() => select({ type: 'field', key: f.key })}
                            onKeyDown={(e) => {
                              if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
                              e.preventDefault()
                              move(f.key, e.key === 'ArrowUp' ? -1 : 1)
                            }}
                          >
                            <span className="min-w-0 flex-1">
                              <Truncated><span className="block truncate">{f.label || 'Untitled field'}{f.required && <span aria-hidden className="text-fg-muted"> *</span>}</span></Truncated>
                              <span className="flex min-w-0 items-center gap-1 text-2xs font-normal text-fg-muted">
                                <Truncated><span className="truncate">{CAPTURE_KIND_LABELS[f.kind] ?? f.kind}</span></Truncated>
                                {f.typeLocked && <><Lock size={10} aria-hidden className="shrink-0" /><span className="sr-only">, type locked</span></>}
                                {fieldMark?.(f)}
                                {f.required && <span className="sr-only">, required</span>}
                                {f.showIf && <span className="sr-only">, shown only sometimes</span>}
                              </span>
                            </span>
                            {f.showIf && <GitBranch size={12} aria-hidden className="shrink-0 text-fg-muted" />}
                          </button>
                          {canMoveField(value, f.key, -1) ? <IconButton size="sm" data-fb={`field-up-${f.key}`} icon={ArrowUp} label={`Move ${f.label} up`} onClick={() => move(f.key, -1)} /> : GAP}
                          {canMoveField(value, f.key, 1) ? <IconButton size="sm" data-fb={`field-down-${f.key}`} icon={ArrowDown} label={`Move ${f.label} down`} onClick={() => move(f.key, 1)} /> : GAP}
                          <IconButton size="sm" icon={Trash2} label={`Remove ${f.label}`} onClick={() => remove(f.key)} />
                        </li>
                      )
                    })}
                  </ol>
                ) : (
                  <p className="ml-3 text-2xs text-fg-muted">No fields yet.</p>
                )}
              </li>
            ))}
          </ol>
        </nav>

        {/* Settings */}
        <section aria-labelledby={`${uid}-settings`} className="flex min-w-0 flex-col gap-3 rounded-md border border-line bg-surface-1 p-3">
          <h2 id={`${uid}-settings`} className="text-2xs font-semibold text-fg-muted">
            {current.type === 'form' ? 'Form settings' : current.type === 'section' ? 'Section settings' : 'Field settings'}
          </h2>
          {current.type === 'form' && <FormSettings def={value} onChange={onChange} />}
          {current.type === 'section' && section && (
            <SectionSettings
              key={section.id}
              title={section.title}
              description={section.description}
              showIf={section.showIf}
              earlier={value.sections.slice(0, value.sections.indexOf(section)).flatMap((s) => s.fields)}
              onChange={(patch) => onChange({ ...value, sections: value.sections.map((s) => (s.id === section.id ? withPatch(s, patch) : s)) })}
            />
          )}
          {current.type === 'field' && field && (
            <FieldSettings
              key={picked}
              def={value}
              field={field}
              kinds={kinds}
              extra={fieldSettings?.(field)}
              onChange={(patch) => {
                onChange(updateField(value, field.key, patch))
                if (patch.key && patch.key !== field.key) setSelected({ type: 'field', key: patch.key })
              }}
            />
          )}
        </section>

        {inlinePreview && (
          <section aria-labelledby={`${uid}-preview`} className="flex min-w-0 flex-col gap-2 rounded-md border border-line bg-surface-0 p-3 md:col-span-2">
            <h2 id={`${uid}-preview`} className="text-2xs font-semibold text-fg-muted">Preview</h2>
            <CaptureForm definition={value} preview idPrefix={`${uid}-preview-`} onSubmit={() => undefined} />
          </section>
        )}
      </div>

      <div aria-live="polite" className="sr-only">{said}</div>

      {importing && <ImportDialog onClose={() => setImporting(false)} onImport={(def) => {
        const prev = value
        onChange(def)
        setImporting(false)
        const first = allFields(def)[0]
        select(first ? { type: 'field', key: first.key } : { type: 'form' })
        toast({ title: `Imported “${def.title || 'Untitled form'}”`, intent: 'success', action: { label: 'Undo', onClick: () => onChange(prev) } })
      }} />}
      {exporting && <ExportDialog def={value} onClose={() => setExporting(false)} />}
    </div>
  )
}

/* ---- Settings panels ----------------------------------------------------- */

function FormSettings({ def, onChange }: { def: FormDefinition; onChange: (d: FormDefinition) => void }) {
  const set = (patch: Partial<FormDefinition>) => onChange({ ...def, ...patch })
  const texts = allFields(def).filter((f) => f.kind === 'text')
  return (
    <>
      <Field label="Title">
        <TextInput data-fb="form-title" value={def.title} onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <Field label="Description (optional)" description="One or two sentences at the top of the form: what it is for.">
        <TextArea rows={2} value={def.description ?? ''} onChange={(e) => set({ description: e.target.value || undefined })} />
      </Field>
      <Field label="What one submission is called (optional)" description="Singular, such as Sample or Source request. Default: Submission.">
        <TextInput value={def.recordName ?? ''} onChange={(e) => set({ recordName: e.target.value || undefined })} />
      </Field>
      <Field label="Title of each record" description="A short-text answer that names each submission in lists.">
        <Select
          label="Title of each record"
          items={[{ value: NONE, label: "The submission's reference" }, ...texts.map((f) => ({ value: f.key, label: f.label }))]}
          value={def.titleField && texts.some((f) => f.key === def.titleField) ? def.titleField : NONE}
          onValueChange={(v: string) => set({ titleField: v === NONE ? undefined : v })}
          className="w-full"
        />
      </Field>
      <Field label="Submit button (optional)" description="Say what it does: Send sample, Request source. Default: Submit.">
        <TextInput value={def.submitLabel ?? ''} onChange={(e) => set({ submitLabel: e.target.value || undefined })} />
      </Field>
    </>
  )
}

/** Apply a patch where an `undefined` value removes the setting (so a cleared show-if rule leaves no key in the JSON). */
function withPatch<T extends object>(o: T, patch: Partial<T>): T {
  const next = { ...o, ...patch }
  for (const k of Object.keys(patch) as (keyof T)[]) if (patch[k] === undefined) delete next[k]
  return next
}

type SectionPatch = { title?: string; description?: string; showIf?: ShowIf }

function SectionSettings({ title, description, showIf, earlier, onChange }: { title: string; description?: string; showIf?: ShowIf; earlier: CaptureField[]; onChange: (patch: SectionPatch) => void }) {
  return (
    <>
      <Field label="Section title">
        <TextInput data-fb="settings-title" value={title} onChange={(e) => onChange({ title: e.target.value })} />
      </Field>
      <Field label="Description (optional)" description="Shown under the section title.">
        <TextArea rows={2} value={description ?? ''} onChange={(e) => onChange({ description: e.target.value || undefined })} />
      </Field>
      <ShowIfEditor rule={showIf} earlier={earlier} noun="section" onChange={(r) => onChange({ showIf: r })} />
    </>
  )
}

function FieldSettings({ def, field: f, kinds, extra, onChange }: { def: FormDefinition; field: CaptureField; kinds: readonly CaptureKind[]; extra?: ReactNode; onChange: (patch: Partial<CaptureField>) => void }) {
  const [keyDraft, setKeyDraft] = useState(f.key)
  const [keyError, setKeyError] = useState<string>()
  useEffect(() => setKeyDraft(f.key), [f.key])
  const fields = allFields(def)
  const earlier = fields.slice(0, fields.findIndex((x) => x.key === f.key))
  const commitKey = () => {
    const k = keyDraft.trim()
    if (k === f.key) return setKeyError(undefined)
    if (!KEY_RULE.test(k)) return setKeyError('Start with a letter; use only lowercase letters, numbers and _.')
    if (fields.some((x) => x.key === k)) return setKeyError(`Another field already uses “${k}”.`)
    setKeyError(undefined)
    onChange({ key: k })
  }
  const kindItems = [...new Set([...kinds, f.kind])].map((k) => ({ value: k, label: CAPTURE_KIND_LABELS[k] ?? k }))
  const text = f.kind === 'text' || f.kind === 'identifier'
  const long = f.kind === 'markdown'
  const num = f.kind === 'number'
  const choices = f.kind === 'option' || f.kind === 'references' || f.kind === 'labels'

  return (
    <>
      <Field label="Label">
        <TextInput
          data-fb="settings-label"
          value={f.label}
          onChange={(e) => {
            const label = e.target.value
            // A key nobody has chosen follows the label.
            const auto = f.key === keyFor(def, f.label, f.key) || KIND_KEYS.some((k) => f.key === k || f.key.startsWith(`${k}_`))
            if (auto && label.trim()) {
              const k = keyFor(def, label, f.key)
              onChange({ label, key: k })
            } else onChange({ label })
          }}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Type" description={f.typeLocked ? TYPE_LOCKED : undefined}>
          <Select label="Type" items={kindItems} value={f.kind} onValueChange={(k: CaptureKind) => onChange({ kind: k })} disabled={f.typeLocked} className="w-full" />
        </Field>
        <Field label="Key" description="The column name in the records." error={keyError}>
          <TextInput className="font-mono" value={keyDraft} onChange={(e) => setKeyDraft(e.target.value)} onBlur={commitKey} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), commitKey())} aria-invalid={!!keyError || undefined} />
        </Field>
      </div>
      <Checkbox checked={!!f.required} onCheckedChange={(c) => onChange({ required: c || undefined })}>Required</Checkbox>
      <Field label="Help text (optional)" description="One line under the field: what to enter, or where to find it.">
        <TextInput value={f.help ?? ''} onChange={(e) => onChange({ help: e.target.value || undefined })} />
      </Field>

      {choices && <OptionsEditor options={f.options ?? []} tags={f.kind === 'labels'} onChange={(options) => onChange({ options })} />}

      {num && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Lowest (optional)">
            <NumberInput label="Lowest" value={f.min ?? null} onValueChange={(v) => onChange({ min: v ?? undefined })} />
          </Field>
          <Field label="Highest (optional)">
            <NumberInput label="Highest" value={f.max ?? null} onValueChange={(v) => onChange({ max: v ?? undefined })} />
          </Field>
          <Field label="Unit (optional)" description="Shown with the label: kg, rows, °C.">
            <TextInput value={f.unit ?? ''} onChange={(e) => onChange({ unit: e.target.value || undefined })} />
          </Field>
          <div className="flex items-end pb-1.5">
            <Checkbox checked={!!f.integer} onCheckedChange={(c) => onChange({ integer: c || undefined })}>Whole numbers only</Checkbox>
          </div>
        </div>
      )}

      {(text || long) && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Fewest characters (optional)">
            <NumberInput label="Fewest characters" min={0} value={f.minLength ?? null} onValueChange={(v) => onChange({ minLength: v ?? undefined })} />
          </Field>
          <Field label="Most characters (optional)">
            <NumberInput label="Most characters" min={1} value={f.maxLength ?? null} onValueChange={(v) => onChange({ maxLength: v ?? undefined })} />
          </Field>
        </div>
      )}
      {text && (
        <>
          <Field label="Pattern (optional)" description="A regular expression the whole answer must match, such as [A-Z]{3}-\d{4}.">
            <TextInput className="font-mono" value={f.pattern ?? ''} onChange={(e) => onChange({ pattern: e.target.value || undefined })} />
          </Field>
          {f.pattern && (
            <Field label="Message when it doesn't match" description="Say what a right answer looks like: “Enter a site code like ABC-1234.”">
              <TextInput value={f.patternMessage ?? ''} onChange={(e) => onChange({ patternMessage: e.target.value || undefined })} />
            </Field>
          )}
        </>
      )}

      {f.kind === 'date' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Earliest (optional)">
            <DateInput value={f.earliest ?? null} onValueChange={(v) => onChange({ earliest: v ?? undefined })} clearLabel="Clear earliest" />
          </Field>
          <Field label="Latest (optional)">
            <DateInput value={f.latest ?? null} onValueChange={(v) => onChange({ latest: v ?? undefined })} clearLabel="Clear latest" />
          </Field>
        </div>
      )}

      {f.kind === 'files' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="File types (optional)" description="As the picker takes them: .csv,.xlsx or image/*. Empty accepts any.">
            <TextInput className="font-mono" value={f.accept ?? ''} onChange={(e) => onChange({ accept: e.target.value || undefined })} />
          </Field>
          <Field label="Most files (optional)" description="1 offers one file only.">
            <NumberInput label="Most files" min={1} value={f.maxFiles ?? null} onValueChange={(v) => onChange({ maxFiles: v ?? undefined })} />
          </Field>
          <Field label="Largest file, MB (optional)">
            <NumberInput label="Largest file, MB" min={0} value={f.maxBytes === undefined ? null : f.maxBytes / 1024 ** 2} onValueChange={(v) => onChange({ maxBytes: v == null ? undefined : Math.round(v * 1024 ** 2) })} />
          </Field>
        </div>
      )}

      <ShowIfEditor rule={f.showIf} earlier={earlier} noun="field" onChange={(showIf) => onChange({ showIf })} />
      {extra}
    </>
  )
}

/** One box per option: what people pick is what the record keeps (FB-265). */
function OptionsEditor({ options, tags, onChange }: { options: CaptureOption[]; tags: boolean; onChange: (o: CaptureOption[]) => void }) {
  const name = tags ? 'Suggestion' : 'Option'
  const set = (i: number, patch: Partial<CaptureOption>) => onChange(options.map((o, j) => (j === i ? { ...o, ...patch } : o)))
  const swap = (i: number, j: number) => {
    const next = [...options]
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="mb-1 text-2xs font-medium text-fg-muted">{tags ? 'Suggestions (optional)' : 'Options'}</legend>
      <ol className="flex flex-col gap-1">
        {options.map((o, i) => (
          <li key={i} className="flex min-w-0 items-center gap-1">
            <TextInput
              aria-label={`${name} ${i + 1}`}
              className="min-w-0 flex-1"
              value={o.label}
              onChange={(e) => {
                const label = e.target.value
                set(i, { label, value: tags ? label.trim().toLowerCase() : label.trim() })
              }}
            />
            {i > 0 ? <IconButton size="sm" icon={ArrowUp} label={`Move ${o.label || `${name.toLowerCase()} ${i + 1}`} up`} onClick={() => swap(i, i - 1)} /> : GAP}
            {i < options.length - 1 ? <IconButton size="sm" icon={ArrowDown} label={`Move ${o.label || `${name.toLowerCase()} ${i + 1}`} down`} onClick={() => swap(i, i + 1)} /> : GAP}
            <IconButton size="sm" icon={Trash2} label={`Remove ${o.label || `${name.toLowerCase()} ${i + 1}`}`} onClick={() => onChange(options.filter((_, j) => j !== i))} />
          </li>
        ))}
      </ol>
      <div>
        <Button size="sm" variant="secondary" icon={Plus} onClick={() => onChange([...options, { value: '', label: '' }])}>Add {name.toLowerCase()}</Button>
      </div>
    </fieldset>
  )
}

/** The show-if rule of a field or a section. `earlier`: the fields it may depend on. */
function ShowIfEditor({ rule, earlier, noun, onChange }: { rule?: ShowIf; earlier: CaptureField[]; noun: 'field' | 'section'; onChange: (s: ShowIf | undefined) => void }) {
  const src = earlier.find((x) => x.key === rule?.field)
  const ops = src ? opsFor(src.kind) : (Object.keys(SHOW_IF_OPS) as ShowIfOp[])
  const set = (patch: Partial<ShowIf>) => onChange({ ...(rule as ShowIf), ...patch })
  const needs = rule && rule.op !== 'filled' && rule.op !== 'empty'
  return (
    <fieldset className="flex min-w-0 flex-col gap-2 border-t border-line pt-3">
      <legend className="sr-only">Show if</legend>
      <Checkbox
        checked={!!rule}
        disabled={!earlier.length && !rule}
        onCheckedChange={(c) => onChange(c ? { field: earlier[earlier.length - 1].key, op: 'filled' } : undefined)}
      >
        {noun === 'field' ? 'Show only when an earlier answer matches' : 'Show this section only when an earlier answer matches'}
      </Checkbox>
      {rule && (
        <div className="grid gap-2 sm:grid-cols-3">
          <Field label="When">
            <Select
              label="When"
              items={[...earlier.map((x) => ({ value: x.key, label: x.label || x.key })), ...(src ? [] : [{ value: rule.field, label: `${rule.field} (not above)` }])]}
              value={rule.field}
              onValueChange={(k: string) => {
                const s = earlier.find((x) => x.key === k)
                onChange({ field: k, op: s && opsFor(s.kind).includes(rule.op) ? rule.op : 'filled' })
              }}
              className="w-full"
            />
          </Field>
          <Field label="Condition">
            <Select label="Condition" items={ops.map((o) => ({ value: o, label: SHOW_IF_OPS[o] }))} value={rule.op} onValueChange={(op: ShowIfOp) => set({ op, value: op === 'filled' || op === 'empty' ? undefined : rule.value })} className="w-full" />
          </Field>
          {needs && (
            <Field label="Answer">
              {src && (src.kind === 'option' || src.kind === 'references') && src.options?.length ? (
                <Select label="Answer" items={src.options.map((o) => ({ value: o.value, label: o.label || o.value }))} value={rule.value === undefined ? null : String(rule.value)} onValueChange={(v: string) => set({ value: v })} className="w-full" />
              ) : src && (src.kind === 'number' || src.kind === 'duration') ? (
                <NumberInput label="Answer" value={typeof rule.value === 'number' ? rule.value : rule.value === undefined || rule.value === '' ? null : Number(rule.value)} onValueChange={(v) => set({ value: v ?? undefined })} />
              ) : (
                <TextInput value={String(rule.value ?? '')} onChange={(e) => set({ value: e.target.value })} />
              )}
            </Field>
          )}
        </div>
      )}
    </fieldset>
  )
}

/* ---- Import and export --------------------------------------------------- */

function ImportDialog({ onClose, onImport }: { onClose: () => void; onImport: (def: FormDefinition) => void }) {
  const [text, setText] = useState('')
  const [error, setError] = useState<string>()
  const file = useRef<HTMLInputElement>(null)
  const run = () => {
    const res = parseDefinition(text)
    if ('error' in res) return setError(res.error)
    onImport(res.definition)
  }
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Import a form definition"
      icon={FileUp}
      width={560}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="solid" intent="primary" onClick={run}>Import and replace</Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-xs text-fg-muted">This replaces the form you are editing. Problems in the definition are listed after import, for you to fix. You can undo it.</p>
        <Field label="Definition (JSON)" error={error}>
          <TextArea rows={10} className="font-mono" value={text} onChange={(e) => (setText(e.target.value), setError(undefined))} />
        </Field>
        <div>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (f) setText(await f.text())
              setError(undefined)
              e.target.value = ''
            }}
          />
          <Button size="sm" variant="secondary" icon={FileUp} onClick={() => file.current?.click()}>Choose a file…</Button>
        </div>
      </div>
    </Dialog>
  )
}

function ExportDialog({ def, onClose }: { def: FormDefinition; onClose: () => void }) {
  const toast = useToast()
  const json = exportDefinition(def)
  const name = `${def.id || 'form'}.form.json`
  const downloads = useDownload()
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Export the form definition"
      icon={Download}
      width={560}
      footer={
        <>
          <Button
            variant="secondary"
            onClick={() => {
              void navigator.clipboard?.writeText(json).then(
                () => toast({ title: 'Copied', intent: 'success' }),
                () => toast({ title: "Couldn't copy", description: 'Select the text and copy it instead.', intent: 'danger' }),
              )
            }}
          >
            Copy
          </Button>
          {!downloads.off && (
            <Button
              variant="solid"
              intent="primary"
              icon={Download}
              onClick={() => void downloads.save(name, json, 'application/json').then((r) => r.error && toast({ title: `${name} wasn't downloaded`, description: r.error, intent: 'danger' }))}
            >
              Download {name}
            </Button>
          )}
        </>
      }
    >
      <Field label="Definition (JSON)" description="Import it into another form builder, or keep it with your other configuration.">
        <TextArea rows={14} readOnly className="font-mono" value={json} />
      </Field>
    </Dialog>
  )
}
