/**
 * Running a transition, the one way: ask for its value if it has one,
 * confirm, call run with every record, then a toast with Undo. Used by
 * RecordPage (its actions) and Collection (a queue's bulk bar and peek).
 */
import { useState, type ReactNode } from 'react'
import { Button } from '../Button'
import { Field } from '../Input'
import { ConfirmDialog } from '../Overlays'
import { useToast } from '../Toast'
import { FieldInput, validateField } from './fields'
import type { AsyncChangeResult, ChangeResult, FieldDef, RecordSchema, Transition } from './types'

/**
 * A move or action the server refused until the person confirms who they are
 * (a `{ error, stepUp: true }` result). `label` names it, `message` is the
 * server's reason, and `retry` runs it again with the same values once the
 * step-up check has passed.
 */
export type StepUpRequest = { label: string; message: string; retry: () => void }

/** Options shared by useTransitions and useActionRunner. */
export type RunOptions = {
  /** Offer a step-up (StepUpPrompt) for a refusal that asks for one. Without it the refusal is said in a toast. */
  onStepUp?: (request: StepUpRequest) => void
}

/** A run's result once it has settled: a thrown error or rejected promise becomes { error }. */
export const settleRun = (run: () => AsyncChangeResult): ChangeResult | Promise<ChangeResult> => {
  const fail = (e: unknown): ChangeResult => ({ error: e instanceof Error && e.message ? e.message : 'Not done.' })
  try {
    const res = run()
    return res instanceof Promise ? res.catch(fail) : res
  } catch (e) {
    return fail(e)
  }
}

/** Transitions that can start from a status, main one first. */
export const transitionsFrom = <R,>(schema: RecordSchema<R>, status: unknown, record?: R) =>
  (schema.transitions ?? []).filter((t) => t.from.includes(String(status)) && (record === undefined || !t.allowed || t.allowed(record)))

/**
 * `onDone` hears each move that finished (its run returned, or its promise
 * resolved, without an error), with the transition and the records.
 */
export function useTransitions<R>(schema: RecordSchema<R>, onDone?: (t: Transition<R>, records: R[]) => void, opts: RunOptions = {}): { start: (t: Transition<R>, records: R[]) => void; dialog: ReactNode } {
  const toast = useToast()
  const [pending, setPending] = useState<{ t: Transition<R>; records: R[] } | null>(null)
  // One entry per asked field, by key.
  const [values, setValues] = useState<Record<string, unknown>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const asked = (t: Transition<R>): FieldDef<R>[] => (t.ask ? (Array.isArray(t.ask) ? t.ask : [t.ask]) : [])
  const valueFor = (t: Transition<R>, v: Record<string, unknown>) => (Array.isArray(t.ask) ? v : t.ask ? v[t.ask.key] : null)

  // "Complete sprint" + "Sprint 24" reads "Complete Sprint 24": drop the kind when the name already says it.
  const verb = (t: Transition<R>, records: R[]) => {
    const kind = ` ${schema.name.toLowerCase()}`
    return t.label.toLowerCase().endsWith(kind) && name(records).toLowerCase().startsWith(schema.name.toLowerCase()) ? t.label.slice(0, -kind.length) : t.label
  }
  const name = (records: R[]) => (records.length === 1 ? schema.code?.(records[0]) ?? String(schema.title.value(records[0])) : `${records.length} ${schema.plural.toLowerCase()}`)

  /** Runs after verify, if any: synchronous without one, so the dialog closes in the same step. */
  const finish = (t: Transition<R>, records: R[], v: unknown): boolean | Promise<boolean> => {
    if (!t.verify) return apply(t, records, v)
    return Promise.resolve(t.verify(records)).then((ok) => {
      if (ok === true) return apply(t, records, v)
      toast({ title: `${t.label}: not done`, description: typeof ok === 'string' ? ok : 'The check before it runs did not pass.', intent: 'danger' })
      return false
    })
  }

  /** True when the dialog may close: done, or handed to a step-up that will run it again. */
  const settle = (t: Transition<R>, records: R[], v: unknown, res: ChangeResult): boolean => {
    if (res && typeof res === 'object' && 'error' in res) {
      if (res.stepUp && opts.onStepUp) {
        opts.onStepUp({ label: t.label, message: res.error, retry: () => void apply(t, records, v) })
        return true
      }
      toast({ title: `${t.label}: not done`, description: res.error, intent: 'danger' })
      return false
    }
    const one = Array.isArray(t.ask) ? undefined : t.ask
    const shown = one?.options?.find((o) => o.value === v)?.label ?? (typeof v === 'string' && v ? v : undefined)
    toast({ title: `${t.label}: ${name(records)}`, description: shown, intent: 'success', action: typeof res === 'function' ? { label: 'Undo', onClick: res } : undefined })
    onDone?.(t, records)
    return true
  }

  const apply = (t: Transition<R>, records: R[], v: unknown): boolean | Promise<boolean> => {
    const res = settleRun(() => t.run(records, v))
    return res instanceof Promise ? res.then((r) => settle(t, records, v, r)) : settle(t, records, v, res)
  }

  const start = (t: Transition<R>, records: R[]) => {
    if (!records.length) return
    if (!t.ask && !t.confirm) return void finish(t, records, null)
    const blank = (f: FieldDef<R>) => (f.kind === 'text' || f.kind === 'markdown' ? '' : null)
    setValues(Object.fromEntries(asked(t).map((f) => [f.key, records.length === 1 ? (f.value(records[0]) ?? blank(f)) : blank(f)])))
    setErrors({})
    setPending({ t, records })
  }

  const confirm = () => {
    if (!pending) return
    const errs: Record<string, string> = {}
    for (const f of asked(pending.t)) {
      const msg = validateField(f, values[f.key], null)
      if (msg) errs[f.key] = msg
    }
    setErrors(errs)
    if (Object.keys(errs).length) return
    // Stays open on a refusal, so typed values aren't lost.
    const done = finish(pending.t, pending.records, valueFor(pending.t, values))
    if (done instanceof Promise) void done.then((ok) => ok && setPending(null))
    else if (done) setPending(null)
  }

  const dialog = pending && (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && setPending(null)}
      title={`${verb(pending.t, pending.records)} ${name(pending.records)}?`}
      description={pending.t.confirm ?? `${pending.records.length === 1 ? 'It moves' : 'They move'} to ${schema.fields.find((f) => f.key === schema.status)?.options?.find((o) => o.value === pending.t.to)?.label ?? pending.t.to}.`}
      confirmLabel={`${verb(pending.t, pending.records)} ${name(pending.records)}`}
      intent={pending.t.intent === 'danger' ? 'danger' : 'primary'}
      onConfirm={confirm}
    >
      {asked(pending.t).map((f) => (
        <Field key={f.key} label={f.label} error={errors[f.key]} description={f.help}>
          <FieldInput
            field={f as FieldDef<never>}
            value={values[f.key]}
            invalid={!!errors[f.key]}
            onChange={(v) => {
              setValues((vs) => ({ ...vs, [f.key]: v }))
              setErrors(({ [f.key]: _, ...rest }) => rest)
            }}
          />
        </Field>
      ))}
    </ConfirmDialog>
  )
  return { start, dialog }
}

/** A status's transitions as buttons: the main one solid (unless its `main` says not yet for `record`), a danger one red. */
export function TransitionButtons<R>({ transitions, onStart, record, size = 'md' }: { transitions: Transition<R>[]; record?: R; onStart: (t: Transition<R>) => void; size?: 'sm' | 'md' }) {
  return (
    <>
      {transitions.map((t, i) => {
        const main = i === 0 && (record === undefined || !t.main || t.main(record))
        return (
          <Button key={t.id} size={size} icon={t.icon} variant={main ? 'solid' : 'secondary'} intent={main ? 'primary' : t.intent === 'danger' ? 'danger' : 'none'} onClick={() => onStart(t)}>
            {t.label}{t.ask || t.confirm ? '…' : ''}
          </Button>
        )
      })}
    </>
  )
}
