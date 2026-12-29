/**
 * DateRangeButton (FB-277): the range of days a list, log or report is
 * filtered to. A toolbar button that says the range in words and opens quick
 * ranges beside a From and a To. The two dates are DateInputs, the browser's
 * own date control, so it adds no package, fetches nothing and keeps to a
 * strict CSP. Days are 'YYYY-MM-DD' strings, as everywhere in Noodle: a day
 * has no time zone.
 */
import { useEffect, useState, type FormEvent } from 'react'
import { CalendarDays } from 'lucide-react'
import clsx from 'clsx'
import { Button } from './Button'
import { DateInput, Field, type ControlSize } from './Input'
import { Popover } from './Overlays'
import { formatUtc, useNow } from './time'

/** A range of days, both ends included, as 'YYYY-MM-DD'. A null end is open; both null is any date. */
export type DayRange = { from: string | null; to: string | null }

/** A quick range: its label, and the days it means given today. */
export type DayRangePreset = { label: string; range: (today: string) => DayRange }

/** Any date: what Clear sets. */
export const ANY_DATE: DayRange = { from: null, to: null }

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** The quick ranges offered by default. "Last 7 days" includes today. */
export const DAY_RANGE_PRESETS: DayRangePreset[] = [
  { label: 'Today', range: (t) => ({ from: t, to: t }) },
  { label: 'Last 7 days', range: (t) => ({ from: addDays(t, -6), to: t }) },
  { label: 'Last 30 days', range: (t) => ({ from: addDays(t, -29), to: t }) },
  { label: 'This month', range: (t) => ({ from: `${t.slice(0, 7)}-01`, to: t }) },
  { label: 'Last month', range: (t) => {
    const to = addDays(`${t.slice(0, 7)}-01`, -1)
    return { from: `${to.slice(0, 7)}-01`, to }
  } },
]

/** A range names its years: it is a filter, and people pick old ones. */
const formatDay = (iso: string) => formatUtc(new Date(`${iso}T00:00:00Z`))

/** The range in words: "1 to 7 December 2026", "From 1 December 2026", "Any date". */
export function dayRangeLabel({ from, to }: DayRange): string {
  if (!from && !to) return 'Any date'
  if (!to) return `From ${formatDay(from!)}`
  if (!from) return `Until ${formatDay(to)}`
  if (from === to) return formatDay(from)
  const [day, month] = formatDay(from).split(' ')
  const start = from.slice(0, 7) === to.slice(0, 7) ? day : from.slice(0, 4) === to.slice(0, 4) ? `${day} ${month}` : formatDay(from)
  return `${start} to ${formatDay(to)}`
}

/** Is this day ('YYYY-MM-DD') in the range? Both ends are included. */
export const inDayRange = (day: string, { from, to }: DayRange) => (!from || day >= from) && (!to || day <= to)

export type DateRangeButtonProps = {
  value: DayRange
  /** A quick range, an applied From and To, or ANY_DATE when cleared. Never called with a half-typed date. */
  onValueChange: (range: DayRange) => void
  /** What the days are of, for the button's accessible name ("Date range", "Published"). */
  label?: string
  presets?: DayRangePreset[]
  /** Earliest and latest days that can be chosen. */
  min?: string
  max?: string
  /** Today, 'YYYY-MM-DD'. Default: the clock's day in UTC. */
  today?: string
  /** Icon only, for a narrow toolbar. The range stays in the accessible name. */
  compact?: boolean
  size?: ControlSize
  align?: 'start' | 'center' | 'end'
  className?: string
}

export function DateRangeButton({
  value, onValueChange, label = 'Date range', presets = DAY_RANGE_PRESETS, min, max, today: todayProp, compact, size = 'md', align = 'start', className,
}: DateRangeButtonProps) {
  const clock = useNow()
  const today = todayProp ?? clock.toISOString().slice(0, 10)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value)
  const [errors, setErrors] = useState<{ from?: string; to?: string }>({})
  const text = dayRangeLabel(value)
  const set = !!(value.from || value.to)

  // The fields start from the current range each time the popup opens.
  useEffect(() => {
    if (!open) return
    setDraft({ from: value.from, to: value.to })
    setErrors({})
  }, [open, value.from, value.to])

  const choose = (range: DayRange) => {
    onValueChange(range)
    setOpen(false)
  }

  const apply = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    // A half-typed date reads as empty; the browser knows it is not.
    const [a, b] = [...e.currentTarget.querySelectorAll<HTMLInputElement>('input[type=date]')].map((i) => i.validity?.badInput)
    const check = (day: string | null, bad?: boolean) =>
      bad ? 'Enter a whole date, or clear it.'
        : day && min && day < min ? `Choose ${formatDay(min)} or later.`
          : day && max && day > max ? `Choose ${formatDay(max)} or earlier.`
            : undefined
    const next = { from: check(draft.from, a), to: check(draft.to, b) }
    if (!next.from && !next.to && draft.from && draft.to && draft.from > draft.to) next.to = 'To must be the same day as From, or later.'
    setErrors(next)
    if (!next.from && !next.to) choose(draft)
  }

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align={align}
      label={label}
      className="max-w-(--available-width)"
      trigger={
        <Button variant="secondary" size={size} icon={CalendarDays} active={set} aria-label={`${label}: ${text}`} className={className}>
          {compact ? undefined : <span data-numeric>{text}</span>}
        </Button>
      }
    >
      <div className="flex flex-col gap-3 sm:flex-row">
        {presets.length > 0 && (
          <div role="group" aria-label="Quick ranges" className="flex flex-wrap gap-1 sm:w-32 sm:flex-col sm:flex-nowrap">
            {presets.map((p) => {
              const r = p.range(today)
              const on = r.from === value.from && r.to === value.to
              return (
                // Rows of a choice list, as in a menu: the current one is pressed and filled.
                <button
                  key={p.label}
                  type="button"
                  aria-pressed={on}
                  onClick={() => choose(r)}
                  className={clsx(
                    'flex h-control-sm items-center rounded-sm px-2 text-left text-xs whitespace-nowrap outline-none',
                    'hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus',
                    on ? 'bg-primary-soft font-medium text-primary-text' : 'text-fg',
                  )}
                >
                  {p.label}
                </button>
              )
            })}
          </div>
        )}
        <form noValidate onSubmit={apply} className={clsx('flex flex-col gap-2 sm:w-52', presets.length > 0 && 'sm:border-l sm:border-line sm:pl-3')}>
          <Field label="From" error={errors.from}>
            <DateInput value={draft.from} onValueChange={(from) => setDraft((d) => ({ ...d, from }))} min={min} max={max} clearLabel="Clear from" />
          </Field>
          <Field label="To" error={errors.to}>
            <DateInput value={draft.to} onValueChange={(to) => setDraft((d) => ({ ...d, to }))} min={min} max={max} clearLabel="Clear to" />
          </Field>
          <div className="mt-1 flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => choose(ANY_DATE)} disabled={!set}>Clear</Button>
            <Button size="sm" intent="primary" type="submit">Apply</Button>
          </div>
        </form>
      </div>
    </Popover>
  )
}
