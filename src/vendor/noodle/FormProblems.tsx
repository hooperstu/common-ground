/**
 * A form whose submit stays live (FB-344). The pattern "Disabled, read-only or hidden" says a disabled
 * Submit can't say what is missing: let people press it, then list what is missing. Give the hook a
 * message for each field that is wrong now. Pressing submit with any left lists them in an
 * ErrorSummary, takes focus there and shows each one by its field; with none it runs the action.
 *
 *   const form = useFormProblems({ title: !title.trim() && 'Enter a title' }, open)
 *   {form.summary}
 *   <Field label="Title" {...form.field('title')}>…</Field>
 *   <Button intent="primary" loading={busy} onClick={form.submit(save)}>Save</Button>
 */
import { useId, useState, type ReactNode } from 'react'
import { ErrorSummary, type FormError } from './record/FormSteps'

/** What is wrong with a form now: a message for each field that fails its check, nothing for one that passes. In the order the form asks. */
export type FormChecks = Record<string, string | false | null | undefined>

export type FormProblems = {
  /** The ErrorSummary: render it above the fields. Nothing until a submit found problems. */
  summary: ReactNode
  /** Spread on the Field it is about. `now` is a message to show before any submit: a typed value that can't be right. */
  field: (name: string, now?: string) => { id: string; error: string | undefined }
  /** The submit button's onClick: runs the action once nothing is wrong. */
  submit: (run: () => unknown) => () => void
}

const failed = (checks: FormChecks) => Object.entries(checks).flatMap(([field, message]) => (message ? [{ field, message }] : []))

/** `session` is what makes it a new form: a Dialog's `open`, so it starts clean each time. */
export function useFormProblems(checks: FormChecks, session?: unknown): FormProblems {
  const base = useId()
  const [was, setWas] = useState(session)
  // What the last submit found. Kept as it was until the next one: a summary that changed with
  // every keystroke would take the focus out of the field being put right.
  const [found, setFound] = useState<FormError[] | null>(null)
  if (was !== session) {
    setWas(session)
    setFound(null)
  }
  const open = failed(checks)
  const messages = found ? new Map(open.map((p) => [p.field, p.message])) : undefined
  const id = (field: string) => `${base}-${field}`
  return {
    summary: found && open.length > 0 ? <ErrorSummary errors={found} /> : null,
    field: (name, now) => ({ id: id(name), error: messages?.get(name) ?? now }),
    submit: (run) => () => {
      if (open.length === 0) {
        setFound(null)
        void run()
      } else {
        // A problem about something with no field of its own (nothing ticked) has nothing to link to.
        setFound(open.map((p) => ({ key: p.field, id: document.getElementById(id(p.field)) ? id(p.field) : undefined, message: p.message })))
      }
    },
  }
}
