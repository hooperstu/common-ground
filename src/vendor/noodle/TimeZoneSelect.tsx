import { useMemo } from 'react'
import { Combobox, type ComboboxItem } from './Overlays'
import { localTimeZone } from './timeWindow'

/** Browsers still list these zones under old names. People search for, and servers store, the new ones. */
const RENAMED: Record<string, string> = {
  'Africa/Asmera': 'Africa/Asmara',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'America/Godthab': 'America/Nuuk',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Atlantic/Faeroe': 'Atlantic/Faroe',
  'Europe/Kiev': 'Europe/Kyiv',
  'Pacific/Ponape': 'Pacific/Pohnpei',
  'Pacific/Truk': 'Pacific/Chuuk',
}

const formats = new Map<string, Intl.DateTimeFormat | null>()
/** The zone's clock, or null for a zone this browser doesn't know. Kept, because making 400 takes a while. */
function format(zone: string) {
  let f = formats.get(zone)
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'longOffset' })
    } catch {
      f = null
    }
    formats.set(zone, f)
  }
  return f
}

/** "UTC+05:30" on that day; undefined for a zone this browser doesn't know. */
function offset(zone: string, at: Date) {
  const name = format(zone)?.formatToParts(at).find((p) => p.type === 'timeZoneName')?.value
  return name && (name === 'GMT' ? 'UTC+00:00' : name.replace('GMT', 'UTC'))
}

/** Every zone the browser knows by its current name: UTC, this computer's, then A to Z. */
function everyZone(local: string) {
  const listed = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []
  const zones = listed.map((z) => (RENAMED[z] && format(RENAMED[z]) ? RENAMED[z] : z)).sort()
  return [...new Set(['UTC', local, ...zones])]
}

/**
 * Pick a time zone by city or offset. Gives the IANA name ('Europe/London'),
 * which keeps the right time across clock changes; an offset doesn't.
 */
export function TimeZoneSelect({ value, onValueChange, zones, at, label = 'Time zone', placeholder = 'Search zones', disabled, invalid, className }: {
  /** An IANA zone name, or null for none yet. */
  value: string | null
  onValueChange: (value: string) => void
  /** Offer only these, in this order. Default: every zone the browser knows. */
  zones?: string[]
  /** The day the offsets are for. Default: today. */
  at?: Date
  /** Accessible name when there's no visible <Field> label. */
  label?: string
  placeholder?: string
  disabled?: boolean
  invalid?: boolean
  /** Layout only. */
  className?: string
}) {
  const day = at?.getTime()
  const items = useMemo(() => {
    const on = day === undefined ? new Date() : new Date(day)
    const local = localTimeZone()
    const offered = zones ?? everyZone(RENAMED[local] ?? local)
    // A stored zone stays on show even when it isn't offered.
    const all = value && value !== 'local' && !offered.includes(value) ? [value, ...offered] : offered
    return all.map((z): ComboboxItem => ({
      value: z,
      label: z.replace(/_/g, ' '),
      description: offset(z, on),
      detail: z !== 'UTC' && z === (RENAMED[local] ?? local) ? 'This computer' : undefined,
    }))
  }, [zones, day, value])
  return (
    <Combobox
      required
      label={label}
      items={items}
      value={value}
      onValueChange={(z) => z && onValueChange(z)}
      placeholder={placeholder}
      disabled={disabled}
      invalid={invalid}
      className={className}
    />
  )
}
