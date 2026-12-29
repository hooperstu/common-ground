import { useState, type FormEvent, type ReactNode } from 'react'
import clsx from 'clsx'
import { Play, RotateCcw } from 'lucide-react'
import { Button } from './Button'
import { DateInput, Field, NumberInput, TextInput } from './Input'
import { Select } from './Overlays'
import { Checkbox, Switch } from './Toggles'

/** The kinds of value a report or notebook parameter can take. */
export type ParameterKind = 'string' | 'integer' | 'number' | 'boolean' | 'date' | 'choice'

export type ParameterValue = string | number | boolean | string[] | null

/**
 * One typed parameter: a report's "region", a notebook's papermill
 * `parameters` cell, a scheduled run's inputs.
 */
export type ParameterDef = {
  /** The name code reads (`region`). */
  name: string
  /** What people read ("Region"). Default: the name. */
  label?: string
  kind: ParameterKind
  /** Used when no value is given, and by Defaults. */
  default?: ParameterValue
  required?: boolean
  /** integer, number: limits. date: 'YYYY-MM-DD' limits. */
  min?: number | string
  max?: number | string
  /** choice: the options. */
  options?: (string | { value: string; label: string })[]
  /** choice: pick several (checkboxes). */
  multiple?: boolean
  /** A line under the control. */
  description?: string
  /** Your own check after the built-in ones: return a message when the value isn't acceptable. */
  validate?: (value: ParameterValue, values: Record<string, ParameterValue>) => string | undefined
}

const labelOf = (p: ParameterDef) => p.label ?? p.name
const optionsOf = (p: ParameterDef) => (p.options ?? []).map((o) => (typeof o === 'string' ? { value: o, label: o } : o))
const empty = (v: ParameterValue | undefined) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)

/** The value a parameter has: given, else its default, else nothing (false for boolean, [] for several choices). */
export function parameterValue(p: ParameterDef, values: Record<string, ParameterValue | undefined>): ParameterValue {
  const v = values[p.name]
  if (v !== undefined) return v
  if (p.default !== undefined) return p.default
  return p.kind === 'boolean' ? false : p.kind === 'choice' && p.multiple ? [] : null
}

/** One message per parameter that isn't acceptable, keyed by name; empty when all are. */
export function validateParameters(defs: readonly ParameterDef[], values: Record<string, ParameterValue | undefined>): Record<string, string> {
  const all = Object.fromEntries(defs.map((p) => [p.name, parameterValue(p, values)]))
  const out: Record<string, string> = {}
  for (const p of defs) {
    const v = all[p.name]
    const name = labelOf(p)
    let msg: string | undefined
    if (empty(v)) msg = p.required && p.kind !== 'boolean' ? `${name} is required.` : undefined
    else if (p.kind === 'integer' || p.kind === 'number') {
      const n = typeof v === 'number' ? v : Number(v)
      if (!Number.isFinite(n)) msg = `${name} must be a number.`
      else if (p.kind === 'integer' && !Number.isInteger(n)) msg = `${name} must be a whole number.`
      else if (typeof p.min === 'number' && n < p.min) msg = `${name} must be ${p.min.toLocaleString()} or more.`
      else if (typeof p.max === 'number' && n > p.max) msg = `${name} must be ${p.max.toLocaleString()} or less.`
    } else if (p.kind === 'date') {
      const d = String(v)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d))) msg = `${name} must be a date.`
      else if (typeof p.min === 'string' && d < p.min) msg = `${name} must be on or after ${dayWords(p.min)}.`
      else if (typeof p.max === 'string' && d > p.max) msg = `${name} must be on or before ${dayWords(p.max)}.`
    } else if (p.kind === 'choice') {
      const allowed = new Set(optionsOf(p).map((o) => o.value))
      const picked = Array.isArray(v) ? v : [String(v)]
      if (picked.some((x) => !allowed.has(x))) msg = `${name} must be one of the options.`
    }
    msg ??= empty(v) ? undefined : p.validate?.(v, all)
    if (msg) out[p.name] = msg
  }
  return out
}

/** "8 November 2026", in UTC. */
const dayWords = (d: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`))

/**
 * A form for typed parameters: text, whole numbers, numbers, yes/no, dates and
 * choices, each checked as it is changed and all on submit. As a side panel
 * (`layout="stack"`, the default) or a strip above a report (`"row"`).
 * Controlled: you keep the values; Defaults clears them back to each default.
 */
export function ParameterForm({ parameters, values, onChange, onSubmit, submitLabel = 'Run with these parameters', busy, readOnly, layout = 'stack', label = 'Parameters', extra, className }: {
  parameters: readonly ParameterDef[]
  /** Values by name; a missing name uses its default. */
  values: Record<string, ParameterValue | undefined>
  onChange: (values: Record<string, ParameterValue | undefined>) => void
  /** Called with every value (defaults filled in) when all are acceptable. Without it there is no button. */
  onSubmit?: (values: Record<string, ParameterValue>) => void
  submitLabel?: string
  /** A run is going: the button says so and nothing can change. */
  busy?: boolean
  readOnly?: boolean
  layout?: 'stack' | 'row'
  /** Accessible name of the form. */
  label?: string
  /** More buttons beside the submit button. */
  extra?: ReactNode
  className?: string
}) {
  const [touched, setTouched] = useState<Set<string>>(new Set())
  const [tried, setTried] = useState(false)
  const errors = validateParameters(parameters, values)
  const shown = (name: string) => (tried || touched.has(name) ? errors[name] : undefined)
  const changed = parameters.some((p) => values[p.name] !== undefined)
  const off = busy || readOnly
  const set = (name: string, v: ParameterValue) => {
    setTouched((t) => new Set(t).add(name))
    onChange({ ...values, [name]: v })
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (Object.keys(errors).length || !onSubmit) return
    onSubmit(Object.fromEntries(parameters.map((p) => [p.name, parameterValue(p, values)])))
  }
  if (!parameters.length) return <p className={clsx('text-2xs text-fg-muted', className)}>No parameters.</p>
  return (
    <form aria-label={label} noValidate onSubmit={submit} className={clsx(layout === 'row' ? 'flex flex-wrap items-end gap-x-4 gap-y-3' : 'flex flex-col gap-3', className)}>
      {parameters.map((p) => {
        const v = parameterValue(p, values)
        const err = shown(p.name)
        const name = labelOf(p)
        if (p.kind === 'boolean') {
          return (
            <div key={p.name} className="flex flex-col gap-1">
              <Switch checked={v === true} disabled={off} onCheckedChange={(on) => set(p.name, on)}>{name}</Switch>
              {p.description && <span className="text-2xs text-fg-subtle">{p.description}</span>}
            </div>
          )
        }
        if (p.kind === 'choice' && p.multiple) {
          const picked = Array.isArray(v) ? v : []
          return (
            <fieldset key={p.name} className="flex flex-col gap-1" aria-invalid={err ? true : undefined}>
              <legend className="mb-1 text-2xs font-medium text-fg-muted">{name}{p.required ? ' (required)' : ''}</legend>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                {optionsOf(p).map((o) => (
                  <Checkbox key={o.value} checked={picked.includes(o.value)} disabled={off} onCheckedChange={(on) => set(p.name, on ? [...picked, o.value] : picked.filter((x) => x !== o.value))}>{o.label}</Checkbox>
                ))}
              </div>
              {p.description && <span className="text-2xs text-fg-subtle">{p.description}</span>}
              {err && <span className="text-2xs text-danger-text">{err}</span>}
            </fieldset>
          )
        }
        return (
          <Field key={p.name} label={`${name}${p.required ? ' (required)' : ''}`} description={p.description} error={err} className={layout === 'row' ? 'min-w-40' : undefined}>
            {p.kind === 'integer' || p.kind === 'number' ? (
              <NumberInput
                value={typeof v === 'number' ? v : v === null ? null : Number(v)}
                onValueChange={(n) => set(p.name, n ?? null)}
                min={typeof p.min === 'number' ? p.min : undefined}
                max={typeof p.max === 'number' ? p.max : undefined}
                step={p.kind === 'integer' ? 1 : undefined}
                disabled={off}
              />
            ) : p.kind === 'date' ? (
              <DateInput value={v === null ? null : String(v)} onValueChange={(d) => set(p.name, d)} min={typeof p.min === 'string' ? p.min : undefined} max={typeof p.max === 'string' ? p.max : undefined} required={p.required} disabled={off} clearLabel={`Clear ${name.toLowerCase()}`} />
            ) : p.kind === 'choice' ? (
              <Select<string>
                label={name}
                items={[...(p.required ? [] : [{ value: '', label: 'Any' }]), ...optionsOf(p)]}
                value={v === null ? '' : String(v)}
                onValueChange={(x) => set(p.name, x === '' ? null : x)}
                disabled={off}
              />
            ) : (
              <TextInput value={v === null ? '' : String(v)} onChange={(e) => set(p.name, e.target.value)} disabled={off} aria-invalid={err ? true : undefined} />
            )}
          </Field>
        )
      })}
      {(onSubmit || extra) && (
        <div className={clsx('flex flex-wrap items-center gap-2', layout === 'row' && 'ml-auto')}>
          {changed && !readOnly && <Button type="button" variant="secondary" icon={RotateCcw} disabled={busy} onClick={() => { setTouched(new Set()); setTried(false); onChange({}) }}>Defaults</Button>}
          {extra}
          {onSubmit && !readOnly && <Button type="submit" intent="primary" icon={Play} disabled={busy}>{busy ? 'Running…' : submitLabel}</Button>}
        </div>
      )}
      {tried && Object.keys(errors).length > 0 && (
        <p role="alert" className="w-full text-2xs text-danger-text">
          {Object.keys(errors).length === 1 ? 'One parameter needs changing' : `${Object.keys(errors).length} parameters need changing`} before the run: {Object.keys(errors).map((n) => labelOf(parameters.find((p) => p.name === n)!)).join(', ')}.
        </p>
      )}
    </form>
  )
}
