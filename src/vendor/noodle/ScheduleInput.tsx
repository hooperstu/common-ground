import { useId, useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import clsx from 'clsx'
import { Select } from './Overlays'
import { NumberInput, TextInput } from './Input'
import { TimeInput } from './TimeInput'
import { TimeZoneSelect } from './TimeZoneSelect'
import { Checkbox } from './Toggles'
import { cronText, nextRuns } from './format'
import { useNow } from './time'

type SchedulePreset = 'manual' | 'hourly' | 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'custom'

type Parts = { minute: number; hour: number; days: number[]; dom: number }
const DEFAULTS: Parts = { minute: 0, hour: 9, days: [1], dom: 1 }

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** Monday first, as working weeks are read. */
const WEEK = [1, 2, 3, 4, 5, 6, 0]

const num = (s: string, min: number, max: number) => (/^\d{1,2}$/.test(s) && +s >= min && +s <= max ? +s : null)

/** Which preset a cron is, and its parts; anything else is custom. */
function readSchedule(cron: string | null): { preset: SchedulePreset; parts: Parts } {
  if (cron === null) return { preset: 'manual', parts: DEFAULTS }
  const f = cron.trim().split(/\s+/)
  const custom = { preset: 'custom' as const, parts: DEFAULTS }
  if (f.length !== 5 || f[3] !== '*') return custom
  const minute = num(f[0], 0, 59)
  if (minute === null) return custom
  if (f[1] === '*' && f[2] === '*' && f[4] === '*') return { preset: 'hourly', parts: { ...DEFAULTS, minute } }
  const hour = num(f[1], 0, 23)
  if (hour === null) return custom
  const at = { ...DEFAULTS, minute, hour }
  if (f[2] === '*' && f[4] === '*') return { preset: 'daily', parts: at }
  if (f[2] === '*' && f[4] === '1-5') return { preset: 'weekdays', parts: at }
  if (f[2] === '*' && /^[0-7](,[0-7])*$/.test(f[4])) {
    const days = [...new Set(f[4].split(',').map((d) => +d % 7))]
    return { preset: 'weekly', parts: { ...at, days } }
  }
  const dom = num(f[2], 1, 31)
  if (dom !== null && f[4] === '*') return { preset: 'monthly', parts: { ...at, dom } }
  return custom
}

function writeSchedule(preset: Exclude<SchedulePreset, 'manual' | 'custom'>, p: Parts): string {
  switch (preset) {
    case 'hourly': return `${p.minute} * * * *`
    case 'daily': return `${p.minute} ${p.hour} * * *`
    case 'weekdays': return `${p.minute} ${p.hour} * * 1-5`
    case 'weekly': return `${p.minute} ${p.hour} * * ${WEEK.filter((d) => p.days.includes(d)).join(',')}`
    case 'monthly': return `${p.minute} ${p.hour} ${p.dom} * *`
  }
}

const words = (cron: string): { text: string } | { error: string } => {
  try {
    return { text: cronText(cron) }
  } catch (e) {
    return { error: (e as Error).message }
  }
}

const pad = (n: number) => String(n).padStart(2, '0')

/** "Mon 7 December 2026, 09:00 UTC", in the schedule's zone (UTC says so; other zones are named in the heading or the picker). */
function runTime(at: Date, timeZone: string) {
  const zone = timeZone === 'local' ? undefined : timeZone
  const part = (o: Intl.DateTimeFormatOptions) => at.toLocaleString('en-GB', { ...o, timeZone: zone })
  const text = `${part({ weekday: 'short' })} ${part({ day: 'numeric', month: 'long', year: 'numeric' })}, ${part({ hour: '2-digit', minute: '2-digit', hour12: false })}`
  return timeZone === 'UTC' ? `${text} UTC` : text
}

const small = 'text-2xs font-medium text-fg-muted'

const problem = (error: string) => (
  <span className="flex items-start gap-1 text-danger-text">
    <TriangleAlert size={13} aria-hidden className="mt-px shrink-0" />
    <span>Not a schedule yet: {error}</span>
  </span>
)

/**
 * A schedule picker: how often (manual only, hourly, daily, weekdays, weekly,
 * monthly or a custom cron), the time zone when the schedule stores one, the
 * schedule in words, and the next five runs. Writes a five-part cron, or null
 * for manual only. A cron that matches a preset opens as that preset; anything
 * else opens as Custom.
 */
export function ScheduleInput({
  value, onChange, label = 'Schedule', allowManual = true, timeZone = 'UTC', onTimeZoneChange,
  timeZoneLabel = onTimeZoneChange || timeZone === 'local' ? undefined : timeZone, details = true, now: nowProp, disabled, className,
}: {
  /** A five-part cron, or null for manual only. */
  value: string | null
  onChange: (cron: string | null) => void
  /** Accessible name of the group. */
  label?: string
  /** Offer "Manual only" (null). */
  allowManual?: boolean
  /** The zone the scheduler reads the cron in: 'UTC', 'local' or an IANA zone ('Europe/London'). */
  timeZone?: string
  /** Set when each schedule stores its own zone: adds a Time zone picker (every IANA zone) that calls this. */
  onTimeZoneChange?: (timeZone: string) => void
  /** Shown beside the times ("UTC", "Europe/London"). Defaults to the zone; none when the picker shows it. */
  timeZoneLabel?: string
  /** The schedule in words and the next five runs. false leaves only the controls (and any error). */
  details?: boolean
  /** Where the next runs count from. Defaults to the clock (ClockContext). */
  now?: Date
  disabled?: boolean
  className?: string
}) {
  const id = useId()
  const clock = useNow()
  const now = nowProp ?? clock
  const read = readSchedule(value)

  // Custom stays chosen while its text is typed, even if the text reads as a preset or can't be read yet.
  const [pinned, setPinned] = useState(read.preset === 'custom')
  const [draft, setDraft] = useState(value ?? '')
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    setSeen(value)
    // A new value from outside (not the one Custom just wrote): open it as its preset.
    if (!(pinned && value === draft.trim())) {
      setPinned(readSchedule(value).preset === 'custom')
      setDraft(value ?? '')
    }
  }
  const preset: SchedulePreset = pinned ? 'custom' : read.preset
  const parts = read.parts

  const choose = (next: SchedulePreset) => {
    if (next === preset) return
    if (next === 'custom') {
      const start = value ?? '0 9 * * *'
      setPinned(true)
      setDraft(start)
      if (value === null) onChange(start)
      return
    }
    setPinned(false)
    onChange(next === 'manual' ? null : writeSchedule(next, parts))
  }
  const set = (patch: Partial<Parts>) => {
    if (preset === 'manual' || preset === 'custom') return
    onChange(writeSchedule(preset, { ...parts, ...patch }))
  }

  const typed = preset === 'custom' ? draft : value
  const reading = typed === null ? null : words(typed)
  const invalid = preset === 'custom' && reading !== null && 'error' in reading
  const runs = (() => {
    if (!details || typed === null || !reading || !('text' in reading)) return []
    try {
      return nextRuns(typed, now, 5, { timeZone })
    } catch {
      return [] // a zone this browser doesn't know
    }
  })()
  const zone = timeZoneLabel ? ` (${timeZoneLabel})` : ''

  const items = [
    ...(allowManual ? [{ value: 'manual' as const, label: 'Manual only' }] : []),
    { value: 'hourly' as const, label: 'Hourly' },
    { value: 'daily' as const, label: 'Daily' },
    { value: 'weekdays' as const, label: 'Weekdays' },
    { value: 'weekly' as const, label: 'Weekly' },
    { value: 'monthly' as const, label: 'Monthly' },
    { value: 'custom' as const, label: 'Custom (cron)' },
  ]

  const time = (
    <div className="flex flex-col gap-1">
      <label htmlFor={`${id}-time`} className={small}>At{zone}</label>
      <TimeInput
        id={`${id}-time`}
        required
        disabled={disabled}
        value={`${pad(parts.hour)}:${pad(parts.minute)}`}
        onValueChange={(t) => {
          if (t) set({ hour: +t.slice(0, 2), minute: +t.slice(3) })
        }}
        className="w-32"
      />
    </div>
  )

  return (
    <div role="group" aria-label={label} className={clsx('flex w-full min-w-0 flex-col gap-3 text-xs', onTimeZoneChange ? 'max-w-lg' : 'max-w-sm', className)}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <span className={small} aria-hidden>How often</span>
          <Select
            label="How often"
            items={items}
            value={allowManual || preset !== 'manual' ? preset : null}
            placeholder="Choose how often"
            onValueChange={choose}
            disabled={disabled}
          />
        </div>
        {preset === 'hourly' && (
          <div className="flex flex-col gap-1">
            <span className={small} aria-hidden>Minutes past</span>
            <NumberInput
              label="Minutes past the hour"
              min={0}
              max={59}
              value={parts.minute}
              onValueChange={(v) => v !== null && set({ minute: Math.min(59, Math.max(0, Math.round(v))) })}
              disabled={disabled}
              className="w-24"
            />
          </div>
        )}
        {preset === 'monthly' && (
          <div className="flex flex-col gap-1">
            <span className={small} aria-hidden>Day</span>
            <NumberInput
              label="Day of the month"
              min={1}
              max={31}
              value={parts.dom}
              onValueChange={(v) => v !== null && set({ dom: Math.min(31, Math.max(1, Math.round(v))) })}
              disabled={disabled}
              className="w-24"
            />
          </div>
        )}
        {(preset === 'daily' || preset === 'weekdays' || preset === 'weekly' || preset === 'monthly') && time}
        {onTimeZoneChange && preset !== 'manual' && (
          <div className="flex min-w-48 flex-1 flex-col gap-1">
            <span className={small} aria-hidden>Time zone</span>
            <TimeZoneSelect value={timeZone} onValueChange={onTimeZoneChange} at={nowProp} disabled={disabled} />
          </div>
        )}
      </div>

      {preset === 'weekly' && (
        <fieldset className="flex flex-col gap-1.5" disabled={disabled}>
          <legend className={clsx(small, 'mb-1.5')}>On</legend>
          <div className="flex flex-wrap gap-x-3 gap-y-1.5">
            {WEEK.map((d) => {
              const on = parts.days.includes(d)
              const last = on && parts.days.length === 1
              return (
                <Checkbox
                  key={d}
                  checked={on}
                  disabled={disabled || last}
                  aria-label={DAY_NAMES[d]}
                  onCheckedChange={(c) => set({ days: c ? [...parts.days, d] : parts.days.filter((x) => x !== d) })}
                >
                  <span aria-hidden>{DAY_NAMES[d].slice(0, 3)}</span>
                </Checkbox>
              )
            })}
          </div>
        </fieldset>
      )}
      {preset === 'monthly' && parts.dom > 28 && (
        <p className="text-2xs text-fg-muted">Months without day {parts.dom} are skipped.</p>
      )}

      {preset === 'custom' && (
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-cron`} className={small}>Cron: minute, hour, day, month, weekday{zone}</label>
          <TextInput
            id={`${id}-cron`}
            className="font-mono"
            spellCheck={false}
            autoComplete="off"
            disabled={disabled}
            value={draft}
            aria-invalid={invalid || undefined}
            aria-describedby={`${id}-reading`}
            onChange={(e) => {
              const t = e.target.value
              setDraft(t)
              if (!('error' in words(t))) onChange(t.trim())
            }}
          />
        </div>
      )}

      <div id={`${id}-reading`} aria-live="polite" className="text-2xs empty:hidden">
        {!details ? (
          reading !== null && 'error' in reading && problem(reading.error)
        ) : reading === null ? (
          <span className="text-fg-muted">Runs only when someone starts it.</span>
        ) : 'error' in reading ? (
          problem(reading.error)
        ) : (
          <span className="text-fg">{reading.text}{zone}</span>
        )}
      </div>

      {details && reading !== null && !('error' in reading) && (
        <div className="flex flex-col gap-1">
          <p id={`${id}-next`} className={small}>Next runs{zone}</p>
          {runs.length ? (
            <ol aria-labelledby={`${id}-next`} data-numeric className="flex flex-col gap-0.5 text-2xs text-fg">
              {runs.map((r) => (
                <li key={r.getTime()}><time dateTime={r.toISOString()}>{runTime(r, timeZone)}</time></li>
              ))}
            </ol>
          ) : (
            <p className="text-2xs text-fg-muted">None in the next eight years.</p>
          )}
        </div>
      )}
    </div>
  )
}
