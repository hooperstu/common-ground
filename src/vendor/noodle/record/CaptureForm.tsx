/**
 * CaptureForm: fill in a capture form (a FormDefinition). Draws each field
 * with the record system's own inputs, shows and hides fields by their
 * show-if rules as answers change, checks the answers on Submit and lists the
 * problems in an ErrorSummary at the top, each linked to its field.
 *
 * Sending may take a while: onSubmit and onSaveDraft may return a Promise.
 * While it is pending the buttons are busy; the toast and the reset wait for
 * it to resolve. A rejection keeps the answers and says why, on each field
 * when it carries `fieldErrors`. The app's own errors (from its server) come
 * in through `errors`, by field key, and are shown the same way.
 */
import { useEffect, useId, useRef, useState } from 'react'
import clsx from 'clsx'
import { Button } from '../Button'
import { Callout } from '../Callout'
import { Field } from '../Input'
import { useToast } from '../Toast'
import { ErrorSummary } from './FormSteps'
import { FieldInput } from './fields'
import { allFields, captureFieldDef, cleanSubmission, validateSubmission, visibleFields, type CaptureField, type FormDefinition } from './capture'
import type { ChangeResult, RecordPatch } from './types'

/**
 * What a rejected onSubmit or onSaveDraft may carry (an Error, or any object):
 * a message to show, and messages by field key to put on the fields.
 */
export type CaptureFormError = { message?: string; fieldErrors?: Record<string, string> }

export type CaptureFormProps = {
  definition: FormDefinition
  /** Starting answers by field key (a saved draft, or a record being corrected). */
  initial?: RecordPatch
  /**
   * Send it: the answers to the fields shown, text trimmed. Return an undo,
   * nothing, or { error } to keep the answers and say why; or a Promise of
   * those. Pending, the buttons are busy; rejected (with a CaptureFormError),
   * the answers stay and the error shows.
   */
  onSubmit: (values: RecordPatch) => ChangeResult | Promise<ChangeResult>
  /** Offer Save draft: keeps the answers as they are, without checking them. May return a Promise, as onSubmit. */
  onSaveDraft?: (values: RecordPatch) => void | Promise<void>
  /**
   * Problems your app found (its server's checks), by field key. Each marks
   * its field invalid with the message and is listed in the summary at the
   * top, linked to the field. A field's message goes when the person changes
   * it; a new `errors` brings them back.
   */
  errors?: Record<string, string>
  /**
   * Starts each field's id: the id is this plus the field's key. Default: the
   * definition's id and a hyphen ("water-sample-site"). Set it when the same
   * form is on a page twice.
   */
  idPrefix?: string
  /** A preview: Submit checks the answers and says so, but sends nothing. */
  preview?: boolean
  /** Show the form's title and description as a heading. Default true; leave off when the page header already says it. */
  heading?: boolean
  className?: string
}

const blank = (f: CaptureField) => (f.kind === 'references' || f.kind === 'labels' || f.kind === 'files' ? [] : f.kind === 'text' || f.kind === 'identifier' || f.kind === 'markdown' ? '' : null)
const isThenable = (x: unknown): x is PromiseLike<unknown> => !!x && (typeof x === 'object' || typeof x === 'function') && typeof (x as PromiseLike<unknown>).then === 'function'

/** The message and field messages a rejection carries, whatever was thrown. */
function readRejection(err: unknown): { message?: string; fieldErrors: Record<string, string> } {
  if (typeof err === 'string') return { message: err.trim() || undefined, fieldErrors: {} }
  if (!err || typeof err !== 'object') return { fieldErrors: {} }
  const { message, fieldErrors } = err as { message?: unknown; fieldErrors?: unknown }
  const fe = fieldErrors && typeof fieldErrors === 'object' ? Object.entries(fieldErrors).filter((e): e is [string, string] => typeof e[1] === 'string' && !!e[1].trim()) : []
  return { message: typeof message === 'string' && message.trim() ? message : undefined, fieldErrors: Object.fromEntries(fe) }
}

export function CaptureForm({ definition: def, initial = {}, onSubmit, onSaveDraft, errors: given, idPrefix, preview, heading = true, className }: CaptureFormProps) {
  const uid = useId()
  const toast = useToast()
  const [values, setValues] = useState<RecordPatch>(initial)
  const [errors, setErrors] = useState<Record<string, string>>(() => ({ ...given }))
  // A rejection with no field to put it on: shown above the fields.
  const [failure, setFailure] = useState<{ title: string; message: string }>()
  const [busy, setBusy] = useState<'submit' | 'draft' | null>(null)
  // Remounts the inputs after a submission, so inputs holding their own text start clean.
  const [round, setRound] = useState(0)
  const submitButton = useRef<HTMLButtonElement>(null)
  const draftButton = useRef<HTMLButtonElement>(null)
  const failureRef = useRef<HTMLDivElement>(null)
  const prefix = idPrefix ?? `${(def.id || 'form').replace(/[^A-Za-z0-9_-]+/g, '-')}-`
  const fieldId = (key: string) => `${prefix}${key}`
  const titleId = `${uid}-title`
  const shown = visibleFields(def, values)
  const submitLabel = def.submitLabel?.trim() || 'Submit'
  const valueOf = (f: CaptureField) => (f.key in values ? values[f.key] : blank(f))

  // The app's errors, again whenever they change (by content, so an inline object doesn't reset them every render).
  const givenKey = JSON.stringify(given ?? {})
  const firstGiven = useRef(true)
  useEffect(() => {
    if (firstGiven.current) return void (firstGiven.current = false)
    setErrors(JSON.parse(givenKey) as Record<string, string>)
  }, [givenKey])

  // A disabled button loses focus while it is busy: when it settles, put focus back where the person was.
  const lastBusy = useRef<typeof busy>(null)
  useEffect(() => {
    const was = lastBusy.current
    lastBusy.current = busy
    if (busy || !was) return
    const active = document.activeElement
    if (active && active !== document.body) return
    if (failureRef.current) failureRef.current.focus()
    else (was === 'submit' ? submitButton : draftButton).current?.focus()
  }, [busy])

  const rejected = (title: string, err: unknown) => {
    const { message, fieldErrors } = readRejection(err)
    if (Object.keys(fieldErrors).length) {
      // On the fields (and in the summary, which takes focus); a message for a field not on the form shows above.
      setErrors(fieldErrors)
      const elsewhere = Object.entries(fieldErrors).filter(([k]) => !shown.has(k)).map(([, m]) => m)
      setFailure(elsewhere.length ? { title, message: elsewhere.join(' ') } : undefined)
    } else {
      setFailure({ title, message: message ?? 'Something went wrong. Your answers are still here: try again.' })
    }
  }

  const sent = (res: ChangeResult) => {
    if (res && typeof res === 'object' && 'error' in res) return void toast({ title: `${submitLabel}: not done`, description: res.error, intent: 'danger' })
    toast({ title: `${def.recordName?.trim() || 'Submission'} sent`, intent: 'success', action: typeof res === 'function' ? { label: 'Undo', onClick: res } : undefined })
    setValues(initial)
    setErrors({})
    setRound((r) => r + 1)
  }

  const submit = () => {
    if (busy) return
    const filled = Object.fromEntries(allFields(def).map((f) => [f.key, valueOf(f)]))
    const errs = validateSubmission(def, filled)
    setErrors(errs)
    setFailure(undefined)
    if (Object.keys(errs).length) return
    const clean = cleanSubmission(def, filled)
    if (preview) return void toast({ title: 'Preview: the answers are acceptable', description: 'Nothing was sent.', intent: 'success' })
    const res = onSubmit(clean)
    if (!isThenable(res)) return sent(res)
    setBusy('submit')
    Promise.resolve(res).then(
      (r) => (setBusy(null), sent(r)),
      (err) => (setBusy(null), rejected(`${submitLabel}: not done`, err)),
    )
  }

  const saveDraft = () => {
    if (busy || !onSaveDraft) return
    setFailure(undefined)
    const res = onSaveDraft(values)
    if (!isThenable(res)) return void toast({ title: 'Draft saved', intent: 'success' })
    setBusy('draft')
    Promise.resolve(res).then(
      () => (setBusy(null), toast({ title: 'Draft saved', intent: 'success' })),
      (err) => (setBusy(null), rejected('Draft not saved', err)),
    )
  }

  const order = allFields(def).filter((f) => shown.has(f.key) && errors[f.key])
  const sections = def.sections.map((s) => ({ ...s, fields: s.fields.filter((f) => shown.has(f.key)) })).filter((s) => s.fields.length)

  return (
    <form
      aria-labelledby={heading ? titleId : undefined}
      aria-label={heading ? undefined : def.title || 'Form'}
      aria-busy={busy ? true : undefined}
      noValidate
      className={clsx('flex max-w-[40rem] flex-col gap-4', className)}
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      {heading && (
        <div>
          <h2 id={titleId} className="text-md font-semibold text-fg">{def.title || 'Untitled form'}</h2>
          {def.description && <p className="mt-1 text-xs text-fg-muted">{def.description}</p>}
        </div>
      )}

      <ErrorSummary errors={order.map((f) => ({ id: fieldId(f.key), message: errors[f.key] }))} />
      {failure && (
        <div ref={failureRef} tabIndex={-1} className="rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-focus">
          <Callout intent="danger" title={failure.title}>{failure.message}</Callout>
        </div>
      )}

      <div key={round} className="flex flex-col gap-5">
        {sections.map((s) => (
          <fieldset key={s.id} className="flex min-w-0 flex-col gap-3">
            {/* One section reads as the form itself: no legend repeating the heading. */}
            {(def.sections.length > 1 || !heading) && <legend className="mb-1 text-sm font-semibold text-fg">{s.title}</legend>}
            {s.description && <p className="-mt-2 text-xs text-fg-muted">{s.description}</p>}
            {s.fields.map((f) => {
              const fd = captureFieldDef(f)
              return (
                <div key={f.key} id={fieldId(f.key)}>
                  <Field label={`${f.label}${f.required ? '' : ' (optional)'}${f.unit ? ` (${f.unit})` : ''}`} error={errors[f.key]} description={f.help}>
                    <FieldInput
                      field={fd}
                      value={valueOf(f)}
                      invalid={!!errors[f.key]}
                      onChange={(v) => {
                        setValues((st) => ({ ...st, [f.key]: v }))
                        setErrors(({ [f.key]: _, ...rest }) => rest)
                      }}
                    />
                  </Field>
                </div>
              )
            })}
          </fieldset>
        ))}
        {!sections.length && <p className="text-xs text-fg-muted">This form has no fields yet.</p>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button ref={submitButton} type="submit" intent="primary" variant="solid" loading={busy === 'submit'} disabled={!!busy}>{submitLabel}</Button>
        {onSaveDraft && !preview && (
          <Button ref={draftButton} variant="secondary" className="ml-auto" loading={busy === 'draft'} disabled={!!busy} onClick={saveDraft}>
            Save draft
          </Button>
        )}
        <span role="status" className="sr-only">{busy === 'submit' ? 'Sending…' : busy === 'draft' ? 'Saving the draft…' : ''}</span>
      </div>
    </form>
  )
}
