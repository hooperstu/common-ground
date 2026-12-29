import type { ComponentProps } from 'react'
import { X } from 'lucide-react'
import { TextInput } from './Input'

/** Outside the limits. A min later than max runs past midnight: 22:00 to 06:00. */
function outOfRange(t: string, min?: string, max?: string) {
  if (min && max && min > max) return t < min && t > max
  return (!!min && t < min) || (!!max && t > max)
}

/**
 * A time of day, 'HH:MM' (24-hour) or null. The browser's own time control,
 * as DateInput is its date control: typable everywhere, shown in the
 * person's own 12 or 24-hour style. It has no zone: when that matters, put a
 * TimeZoneSelect beside it. Clearable unless required. Wrap in a Field.
 */
export function TimeInput({ value, onValueChange, min, max, seconds, required, clearLabel = 'Clear time', disabled, readOnly, ...rest }: Omit<ComponentProps<typeof TextInput>, 'value' | 'onChange' | 'type' | 'min' | 'max' | 'step' | 'rightElement'> & {
  value: string | null
  onValueChange: (value: string | null) => void
  /** Earliest and latest allowed times. A min later than max runs past midnight. */
  min?: string
  max?: string
  /** Ask for seconds too: values are 'HH:MM:SS'. */
  seconds?: boolean
  /** The clear button's name ("Clear start time"). */
  clearLabel?: string
}) {
  // Browsers leave out seconds that are zero; the value keeps one shape whatever they do.
  const shape = (t: string) => (seconds ? `${t}:00`.slice(0, 8) : t.slice(0, 5))
  return (
    <TextInput
      aria-invalid={(!!value && outOfRange(value, min, max)) || undefined}
      {...rest}
      type="time"
      step={seconds ? 1 : 60}
      min={min}
      max={max}
      required={required}
      disabled={disabled}
      readOnly={readOnly}
      value={value ? shape(value) : ''}
      onChange={(e) => onValueChange(e.target.value ? shape(e.target.value) : null)}
      rightElement={value && !required && !disabled && !readOnly ? (
        <button
          type="button"
          aria-label={clearLabel}
          onClick={() => onValueChange(null)}
          className="flex size-6 items-center justify-center rounded-sm text-fg-muted hover:bg-surface-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-focus"
        >
          <X size={13} aria-hidden />
        </button>
      ) : undefined}
    />
  )
}
