import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Trash2, TriangleAlert } from 'lucide-react'
import clsx from 'clsx'
import { formatDuration, parseDuration } from './format'
import { formatDateTime, relativeTime, useNow } from './time'
import { Avatar } from './Avatar'
import { Button, IconButton } from './Button'
import { Field, TextArea, TextInput } from './Input'

export type WorkLogEntry = {
  id: string
  at: Date
  /** Who logged it. */
  by: string
  seconds: number
  note?: string
}

/** What the log form hands to onLog. `remaining` is only present when a new remaining estimate was typed. */
export type TimeLogInput = { seconds: number; note?: string; remaining?: number }

/** The figures a TimeTracking shows, worked out from estimate, logged and remaining. */
export function timeTrackingSummary(estimate: number | null, logged: number, remaining: number | null) {
  // No remaining given: what's left of the estimate.
  const left = remaining ?? (estimate !== null ? Math.max(0, estimate - logged) : null)
  const projected = logged + (left ?? 0)
  const over = estimate !== null && projected > estimate ? projected - estimate : 0
  const parts = [`${formatDuration(logged)} logged`]
  if (left !== null) parts.push(`${formatDuration(left)} remaining`)
  parts.push(estimate !== null ? `of ${formatDuration(estimate)} estimate` : 'no estimate')
  let text = parts.join(', ')
  if (over > 0) text += `. ${formatDuration(over)} over estimate`
  return { remaining: left, projected, over, text }
}

const pct = (n: number, of: number) => `${of > 0 ? Math.min(100, (n / of) * 100) : 0}%`

/**
 * Time tracking for any record: the original estimate, time logged and time
 * remaining as figures and as one bar, and the work log (newest first) with
 * a small form to log more. Running over the estimate is said in words
 * ("2h over estimate") with a warning icon, never by colour alone.
 *
 * Durations are seconds; people type them as "1h 30m", "45m", "1.5h" or "90"
 * (minutes), read by parseDuration.
 */
export function TimeTracking({ estimate, logged, remaining, log, onLog, onRemove, label = 'Time tracking', className }: {
  /** Original estimate in seconds, or null when none was given. */
  estimate: number | null
  /** Total time logged, in seconds. */
  logged: number
  /** Remaining estimate in seconds. Null: what's left of the estimate. */
  remaining: number | null
  /** The work log. Shown newest first. */
  log?: WorkLogEntry[]
  /** Adds the log form. Return { error } to show a message (a failed save) and keep what was typed. */
  onLog?: (entry: TimeLogInput) => void | { error: string }
  /** Adds a remove button to each log entry. */
  onRemove?: (id: string) => void
  /** Names the region and heads it. */
  label?: string
  className?: string
}) {
  const id = useId()
  const now = useNow()
  const s = timeTrackingSummary(estimate, logged, remaining)
  const total = Math.max(estimate ?? 0, s.projected)
  const within = estimate ?? Infinity
  const loggedIn = Math.min(logged, within)
  const loggedOver = logged - loggedIn
  const remIn = Math.max(0, Math.min(s.remaining ?? 0, within - logged))
  const remOver = (s.remaining ?? 0) - remIn
  const entries = [...(log ?? [])].sort((a, b) => b.at.getTime() - a.at.getTime())

  return (
    <section aria-labelledby={`${id}-h`} className={clsx('flex flex-col gap-3 text-xs text-fg', className)}>
      <div id={`${id}-h`} className="text-xs font-semibold">{label}</div>

      <div
        role="img"
        aria-label={s.text}
        className="relative flex h-2 w-full overflow-hidden rounded-full bg-surface-active"
      >
        {loggedIn > 0 && <span className="h-full bg-primary" style={{ width: pct(loggedIn, total) }} />}
        {loggedOver > 0 && <span className="h-full bg-warning" style={{ width: pct(loggedOver, total) }} />}
        {remIn > 0 && <span className="h-full border border-primary bg-primary-soft" style={{ width: pct(remIn, total) }} />}
        {remOver > 0 && <span className="h-full border border-warning bg-warning-soft" style={{ width: pct(remOver, total) }} />}
        {s.over > 0 && estimate !== null && (
          <span aria-hidden className="absolute inset-y-0 w-0.5 bg-fg" style={{ left: pct(estimate, total) }} />
        )}
      </div>

      <dl className="grid grid-cols-3 gap-2">
        {([
          ['Estimate', estimate !== null ? formatDuration(estimate) : 'None'],
          ['Logged', formatDuration(logged)],
          ['Remaining', s.remaining !== null ? formatDuration(s.remaining) : 'Not set'],
        ] as const).map(([k, v]) => (
          <div key={k} className="flex flex-col">
            <dt className="text-2xs text-fg-muted">{k}</dt>
            <dd data-numeric className="font-semibold">{v}</dd>
          </div>
        ))}
      </dl>

      {s.over > 0 && (
        <p className="flex items-center gap-1.5 text-warning-text">
          <TriangleAlert size={13} aria-hidden className="shrink-0" />
          <span data-numeric>{formatDuration(s.over)} over estimate</span>
        </p>
      )}

      {onLog && <LogForm onLog={onLog} />}

      {entries.length > 0 && (
        <div className="flex flex-col gap-1">
          <div id={`${id}-log`} className="text-2xs font-semibold text-fg-muted">Work log</div>
          <ul aria-labelledby={`${id}-log`} className="flex flex-col divide-y divide-line border-y border-line">
            {entries.map((e) => (
              <li key={e.id} className="flex items-start gap-2 py-1.5">
                <Avatar name={e.by} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-1.5">
                    <span className="font-medium">{e.by}</span>
                    <span className="text-fg-muted">logged</span>
                    <span data-numeric className="font-semibold">{formatDuration(e.seconds)}</span>
                    <time dateTime={e.at.toISOString()} title={formatDateTime(e.at)} className="text-2xs text-fg-muted">
                      {relativeTime(e.at, now)}
                    </time>
                  </div>
                  {e.note && <p className="text-fg-muted">{e.note}</p>}
                </div>
                {onRemove && (
                  <IconButton
                    size="sm"
                    icon={Trash2}
                    label={`Remove ${formatDuration(e.seconds)} logged by ${e.by}`}
                    onClick={() => onRemove(e.id)}
                  />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function LogForm({ onLog }: { onLog: (entry: TimeLogInput) => void | { error: string } }) {
  const [spent, setSpent] = useState('')
  const [rem, setRem] = useState('')
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<{ spent?: string; rem?: string; form?: ReactNode }>({})
  const spentRef = useRef<HTMLInputElement>(null)
  const remRef = useRef<HTMLInputElement>(null)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const seconds = parseDuration(spent)
    const remaining = rem.trim() ? parseDuration(rem) : undefined
    const next: typeof errors = {}
    if (!spent.trim()) next.spent = 'Enter the time spent, like 1h 30m.'
    else if (seconds === null || seconds <= 0) next.spent = `Can't read "${spent}". Use hours and minutes, like 1h 30m.`
    if (remaining === null) next.rem = `Can't read "${rem}". Use hours and minutes, like 2h, or leave it empty.`
    if (next.spent || next.rem) {
      setErrors(next)
      ;(next.spent ? spentRef : remRef).current?.focus()
      return
    }
    const entry: TimeLogInput = { seconds: seconds!, ...(note.trim() ? { note: note.trim() } : {}), ...(remaining !== undefined ? { remaining: remaining as number } : {}) }
    const result = onLog(entry)
    if (result && 'error' in result) {
      setErrors({ form: result.error })
      return
    }
    setErrors({})
    setSpent('')
    setRem('')
    setNote('')
  }

  return (
    <form noValidate onSubmit={submit} aria-label="Log time" className="flex flex-col gap-2 rounded-md border border-line p-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Time spent" description="Like 1h 30m, 45m or 1.5h" error={errors.spent}>
          <TextInput ref={spentRef} value={spent} onChange={(e) => setSpent(e.target.value)} placeholder="1h 30m" autoComplete="off" />
        </Field>
        <Field label="Remaining estimate (optional)" description="Leave empty to keep it" error={errors.rem}>
          <TextInput ref={remRef} value={rem} onChange={(e) => setRem(e.target.value)} placeholder="2h" autoComplete="off" />
        </Field>
      </div>
      <Field label="Note (optional)">
        <TextArea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {errors.form && <p role="alert" className="text-2xs text-danger-text">{errors.form}</p>}
      <div>
        <Button type="submit" variant="secondary">Log time</Button>
      </div>
    </form>
  )
}
