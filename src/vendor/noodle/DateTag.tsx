import { CalendarDays } from 'lucide-react'
import { Tag } from './Tag'
import { formatDateTime, formatDay, formatUtc, formatWhen, useNow } from './time'

/**
 * A day or a moment as a pill: "17 December", "17 December, 09:30 UTC". The year shows only when the day is
 * a year or more away; the tooltip always has it.
 */
export function DateTag({ value, className }: {
  /** The day, 'YYYY-MM-DD', or a Date to show the time as well. */
  value: string | Date
  className?: string
}) {
  const now = useNow()
  const day = typeof value === 'string'
  return (
    <time
      dateTime={day ? value : value.toISOString()}
      title={day ? formatUtc(new Date(`${value}T00:00:00Z`)) : formatDateTime(value)}
      className="inline-flex max-w-full"
    >
      <Tag round icon={CalendarDays} className={className}>{day ? formatDay(value, now) : formatWhen(value, now)}</Tag>
    </time>
  )
}
