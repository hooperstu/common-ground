/**
 * A form in steps, built from field definitions: the system draws, checks and
 * summarises it, so every multi-step form reads and behaves the same.
 *
 *   steps      a list naming each step, the current one marked, done ones ticked
 *   errors     on Next or Submit, an ErrorSummary at the top lists each problem
 *              and jumps to its field; each field shows its own message
 *   review     the last step lists every answer with Change, then Submit
 *   draft      Save draft keeps the values without checking them
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Check, CircleAlert, TriangleAlert } from 'lucide-react'
import clsx from 'clsx'
import { Button } from '../Button'
import { Field } from '../Input'
import { useToast } from '../Toast'
import { FieldInput, FieldValue, validateField } from './fields'
import type { ChangeResult, FieldDef, RecordPatch } from './types'

/**
 * One problem in a form or a document. With `id` it links to that field's
 * element; with `onShow` it is a Show button that calls the app, which brings
 * the problem into view (switches tab, selects the item) and moves focus to
 * it. One of the two is needed for the reader to get there.
 */
export type FormError = {
  /** The field's element id: the problem links to #id and focuses the first control inside. */
  id?: string
  message: ReactNode
  /** Bring the problem into view and focus it. Wins over id. The handler must move focus. */
  onShow?: () => void
  /** Plain text for the Show button's accessible name when message isn't a string. */
  label?: string
  /** A stable React key when there's no id (defaults to the position). */
  key?: string
}

export type ErrorSummaryProps = {
  errors: FormError[]
  /** The heading: a string, or a function of the count ("3 things to fix"). Default "There is a problem". */
  title?: string | ((count: number) => string)
  /** danger (default) for problems that stop a save; warning for problems that only stop publishing. */
  intent?: 'danger' | 'warning'
  /**
   * Focus the summary when its problems change (default true: after a submit
   * the reader is taken to it). Editors that re-check on every keystroke turn
   * it off: the count is then announced politely instead, and focus stays put.
   * A form keeps the list it had at the last submit while the reader works
   * through it: a list rebuilt as they type is a change, and takes the focus
   * out of the field they are fixing.
   */
  focusOnChange?: boolean
  /** Layout only. */
  className?: string
}

const textOf = (n: ReactNode): string => (typeof n === 'string' || typeof n === 'number' ? String(n) : '')

/**
 * The problems in a form or document, listed above it. After a submit it
 * takes focus, so a screen reader hears it and a keyboard user is already
 * there. Each problem links to its field (`id`) or has a Show button
 * (`onShow`) for things that aren't one focusable field: another tab, an item
 * to select first, a node in a graph. Nothing shows when there are none.
 */
export function ErrorSummary({ errors, title = 'There is a problem', intent = 'danger', focusOnChange = true, className }: ErrorSummaryProps) {
  const ref = useRef<HTMLDivElement>(null)
  const headingId = useId()
  const count = errors.length
  useEffect(() => {
    if (count && focusOnChange) ref.current?.focus()
  }, [count, errors, focusOnChange])
  const heading = typeof title === 'function' ? title(count) : title
  if (!count) return focusOnChange ? null : <div aria-live="polite" className="sr-only" />
  const warn = intent === 'warning'
  return (
    <div
      ref={ref}
      tabIndex={focusOnChange ? -1 : undefined}
      role={focusOnChange ? 'alert' : 'region'}
      aria-labelledby={headingId}
      data-intent={intent}
      className={clsx(
        'rounded-md border p-3 text-xs outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-focus',
        warn ? 'border-warning bg-warning-soft' : 'border-danger bg-danger-soft',
        className,
      )}
    >
      <p id={headingId} className="m-0 flex items-center gap-1.5 font-semibold text-fg">
        {warn ? <TriangleAlert size={14} aria-hidden className="text-warning-text" /> : <CircleAlert size={14} aria-hidden className="text-danger-text" />}
        {focusOnChange ? heading : <span aria-live="polite">{heading}</span>}
      </p>
      <ul className="mt-1.5 flex flex-col gap-1 pl-5">
        {errors.map((e, i) => (
          <li key={e.key ?? e.id ?? i} className={clsx('list-disc', warn ? 'text-warning-text' : 'text-danger-text')}>
            {e.onShow ? (
              <span className="inline-flex flex-wrap items-baseline gap-x-2">
                <span>{e.message}</span>
                <Button size="sm" variant="secondary" aria-label={`Show: ${e.label ?? textOf(e.message)}`.replace(/: $/, '')} onClick={e.onShow} className="-my-1">
                  Show
                </Button>
              </span>
            ) : e.id ? (
              <a
                href={`#${e.id}`}
                className="underline"
                onClick={(ev) => {
                  ev.preventDefault()
                  const el = document.getElementById(e.id!)
                  const target = el?.querySelector<HTMLElement>('input, textarea, select, button, [role=combobox], [contenteditable], [tabindex]:not([tabindex="-1"])') ?? el
                  target?.focus()
                }}
              >
                {e.message}
              </a>
            ) : (
              e.message
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export type FormStep = {
  id: string
  title: string
  description?: ReactNode
  fields: FieldDef<never>[]
}

export type FormStepsProps = {
  /** Names the form ("Report a defect"). */
  label: string
  steps: FormStep[]
  /** Starting values by field key (a saved draft). Missing keys start empty. */
  initial?: RecordPatch
  /** Send it. Return an undo, nothing, or { error } to stay on the review with the message. */
  onSubmit: (values: RecordPatch) => ChangeResult
  submitLabel?: string
  /** Offer Save draft: keeps the values without checking them. */
  onSaveDraft?: (values: RecordPatch) => void
  /** Show a review of every answer before Submit. Default true. */
  review?: boolean
  /** Under the answers on the review step: what submitting will do. A function gets the answers. */
  reviewExtra?: ReactNode | ((values: RecordPatch) => ReactNode)
  /** What the toast says once it is sent ("Correction saved"). Default "<label>: done". */
  doneLabel?: string
}

const blank = (f: FieldDef<never>) => (['labels', 'checklist', 'files', 'schema'].includes(f.kind) ? [] : f.kind === 'text' || f.kind === 'markdown' || f.kind === 'code' ? '' : null)

export function FormSteps({ label, steps, initial = {}, onSubmit, submitLabel = 'Submit', onSaveDraft, review = true, reviewExtra, doneLabel = `${label}: done` }: FormStepsProps) {
  const uid = useId()
  const toast = useToast()
  const all = steps.flatMap((s) => s.fields)
  const [values, setValues] = useState<RecordPatch>(() => Object.fromEntries(all.map((f) => [f.key, f.key in initial ? initial[f.key] : blank(f)])))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [at, setAt] = useState(0)
  const [returnTo, setReturnTo] = useState<number | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const reviewing = review && at === steps.length
  const total = steps.length + (review ? 1 : 0)
  const fieldId = (key: string) => `${uid}-f-${key}`

  // Moving step puts focus on its heading, so the change is heard.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) return void (first.current = false)
    heading.current?.focus()
  }, [at])

  const check = (fields: FieldDef<never>[]) => {
    const errs: Record<string, string> = {}
    for (const f of fields) {
      const msg = validateField(f, values[f.key], null)
      if (msg) errs[f.key] = msg
    }
    setErrors(errs)
    return Object.keys(errs).length === 0
  }
  const next = () => {
    if (!check(steps[at].fields)) return
    if (returnTo !== null) {
      setAt(returnTo)
      setReturnTo(null)
    } else setAt(at + 1)
  }
  const submit = () => {
    if (!check(all)) {
      // Back to the first step with a problem.
      const bad = steps.findIndex((s) => s.fields.some((f) => validateField(f, values[f.key], null)))
      if (bad >= 0) setAt(bad)
      return
    }
    const res = onSubmit(values)
    if (res && typeof res === 'object' && 'error' in res) return void toast({ title: `${submitLabel}: not done`, description: res.error, intent: 'danger' })
    toast({ title: doneLabel, intent: 'success', action: typeof res === 'function' ? { label: 'Undo', onClick: res } : undefined })
  }
  const last = at === total - 1
  const step = steps[at]

  return (
    <form
      aria-label={label}
      noValidate
      className="flex max-w-[40rem] flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (last) submit()
        else next()
      }}
    >
      <ol aria-label="Steps" className="flex flex-wrap gap-x-4 gap-y-1 text-2xs">
        {[...steps.map((s) => s.title), ...(review ? ['Check your answers'] : [])].map((t, i) => (
          <li key={t} aria-current={i === at ? 'step' : undefined} className={clsx('flex items-center gap-1', i === at ? 'font-semibold text-fg' : 'text-fg-muted')}>
            {i < at ? <Check size={12} aria-hidden className="text-success-text" /> : <span data-numeric aria-hidden>{i + 1}.</span>}
            {t}
            {i < at && <span className="sr-only"> (done)</span>}
          </li>
        ))}
      </ol>

      <div>
        <p data-numeric className="text-2xs text-fg-muted">Step {at + 1} of {total}</p>
        <h2 ref={heading} tabIndex={-1} className="text-md font-semibold text-fg outline-none">{reviewing ? 'Check your answers' : step.title}</h2>
        {!reviewing && step.description && <div className="mt-1 text-xs text-fg-muted">{step.description}</div>}
      </div>

      <ErrorSummary errors={(reviewing ? all : step.fields).filter((f) => errors[f.key]).map((f) => ({ id: fieldId(f.key), message: errors[f.key] }))} />

      {reviewing ? (
        <>
        <dl className="flex flex-col divide-y divide-line rounded-md border border-line bg-surface-1">
          {steps.flatMap((s, si) =>
            s.fields.map((f) => (
              <div key={f.key} className="grid grid-cols-[minmax(7rem,2fr)_minmax(0,3fr)_auto] items-start gap-3 px-3 py-2 text-xs">
                <dt className="text-fg-muted">{f.label}</dt>
                <dd className="min-w-0 text-fg"><FieldValue field={f} value={values[f.key]} /></dd>
                <dd>
                  <Button size="sm" variant="secondary" aria-label={`Change ${f.label.toLowerCase()}`} onClick={() => (setReturnTo(at), setAt(si))}>
                    Change
                  </Button>
                </dd>
              </div>
            )),
          )}
        </dl>
        {typeof reviewExtra === 'function' ? reviewExtra(values) : reviewExtra}
        </>
      ) : (
        <div className="flex flex-col gap-3">
          {step.fields.map((f) => (
            <div key={f.key} id={fieldId(f.key)}>
              <Field label={`${f.label}${f.required ? '' : ' (optional)'}`} error={errors[f.key]} description={f.help}>
                <FieldInput
                  field={f}
                  value={values[f.key]}
                  invalid={!!errors[f.key]}
                  onChange={(v) => {
                    setValues((s) => ({ ...s, [f.key]: v }))
                    setErrors(({ [f.key]: _, ...e }) => e)
                  }}
                />
              </Field>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {at > 0 && returnTo === null && <Button variant="secondary" onClick={() => (setErrors({}), setAt(at - 1))}>Back</Button>}
        <Button type="submit" intent="primary" variant="solid">{last ? submitLabel : returnTo !== null ? 'Save and return' : 'Next'}</Button>
        {onSaveDraft && (
          <Button variant="secondary" className="ml-auto" onClick={() => (onSaveDraft(values), toast({ title: 'Draft saved', intent: 'success' }))}>
            Save draft
          </Button>
        )}
      </div>
    </form>
  )
}
