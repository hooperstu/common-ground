/**
 * IntervalSelect (FB-216): how often something should happen ("Every day"),
 * in seconds: a freshness target, a check, a reminder. When the thing takes
 * its interval from somewhere else unless a person sets one, the first item
 * says so and names the value it would take: "As its pipeline runs (every
 * day)". For a time of day or days of the week, use ScheduleInput.
 */
import { useMemo } from 'react'
import { Select, type SelectItem } from './Overlays'
import type { ControlSize } from './Input'
import { formatDuration } from './format'

/** The choices offered by default, in seconds: 15 minutes to 30 days. */
export const INTERVALS = [900, 3600, 21_600, 43_200, 86_400, 604_800, 2_592_000]

const NAMED: [number, string][] = [[604_800, 'week'], [86_400, 'day'], [3600, 'hour'], [60, 'minute']]

/** "Every day", "Every 6 hours", "Every 1d 6h". */
export function intervalText(seconds: number): string {
  for (const [size, name] of NAMED) {
    if (seconds === size) return `Every ${name}`
    // Weeks only when it is exactly one: "Every 14 days" is what people say.
    if (name !== 'week' && seconds > 0 && seconds % size === 0) return `Every ${seconds / size} ${name}s`
  }
  return `Every ${formatDuration(seconds)}`
}

export type IntervalSelectProps = {
  /** Seconds, or null to take the inherited value (or none). */
  value: number | null
  onValueChange: (seconds: number | null) => void
  /** Offers null as the first item. `from` names where the value comes from ("As its pipeline runs"); `seconds` is what that is now, null when it has none. */
  inherit?: { from: string; seconds: number | null }
  /** The choices, in seconds. A value that isn't one of them is added in its place. */
  intervals?: number[]
  placeholder?: string
  size?: ControlSize
  /** Accessible name when there's no Field label. */
  label?: string
  disabled?: boolean
  className?: string
}

/** Select's value can't be null, so the inherited item has a value of its own. */
const INHERIT = 0

export function IntervalSelect({ value, onValueChange, inherit, intervals = INTERVALS, placeholder = 'Choose how often', ...rest }: IntervalSelectProps) {
  const from = inherit?.from
  const inherited = inherit?.seconds
  const items = useMemo<SelectItem<number>[]>(() => {
    const all = [...new Set(value ? [...intervals, value] : intervals)].sort((a, b) => a - b)
    const own = all.map((s) => ({ value: s, label: intervalText(s) }))
    if (from === undefined) return own
    const what = inherited ? intervalText(inherited).replace('Every', 'every') : 'no target'
    return [{ value: INHERIT, label: `${from} (${what})` }, ...own]
  }, [intervals, value, from, inherited])
  return (
    <Select<number>
      {...rest}
      items={items}
      placeholder={placeholder}
      value={value ?? (inherit ? INHERIT : null)}
      onValueChange={(v) => onValueChange(v === INHERIT ? null : v)}
    />
  )
}
