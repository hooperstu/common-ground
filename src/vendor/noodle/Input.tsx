import type { ComponentProps, ReactNode } from 'react'
import { Input } from '@base-ui/react/input'
import { Field as BaseField } from '@base-ui/react/field'
import { NumberField } from '@base-ui/react/number-field'
import { Minus, Plus, X, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { boxFocus } from './fieldFocus'
import { InField } from './fieldScope'
import { InfoLink } from './InfoLink'

export type ControlSize = 'sm' | 'md' | 'lg'

const HEIGHT: Record<ControlSize, string> = { sm: 'h-control-sm text-2xs', md: 'h-control text-xs', lg: 'h-control-lg text-sm' }

/** The shared look of every text-entry box: field fill, 3:1 border, focus and invalid states. */
export const fieldBox = clsx(
  'rounded-sm border border-line-field bg-field text-fg transition-colors',
  boxFocus,
  'has-[[data-invalid]]:border-danger has-[[aria-invalid=true]]:border-danger',
  // Dim when the field's own control is disabled, not when an inner button is: a
  // NumberInput's stepper disables itself at min or max, which greyed the whole field.
  'has-[:disabled:not(button)]:opacity-50',
)

/** The browser's date and time controls. */
const MOMENT = /^(date|time|datetime-local|month|week)$/

/**
 * Single-line text input. Put it inside a <Field> for a label, help text and
 * errors; Base UI wires up the ids and aria attributes.
 */
export function TextInput({ size = 'md', leftIcon: LeftIcon, rightElement, mono, className, ...rest }: Omit<ComponentProps<typeof Input>, 'size' | 'className'> & {
  size?: ControlSize
  /** Monospace text, for values typed as code: identifiers, keys, cron, paths, formulas. */
  mono?: boolean
  leftIcon?: LucideIcon
  /** A button or tag inside the right edge (clear, unit, shortcut). */
  rightElement?: ReactNode
  className?: string
}) {
  const empty = MOMENT.test(rest.type ?? '') && rest.value === ''
  return (
    <div className={clsx('flex items-center', HEIGHT[size], fieldBox, className)}>
      {LeftIcon && <LeftIcon size={size === 'lg' ? 15 : 13} aria-hidden className="ml-2 shrink-0 text-fg-subtle" />}
      <Input
        className={clsx('h-full min-w-0 flex-1 bg-transparent px-2 outline-none placeholder:text-fg-subtle disabled:cursor-not-allowed', mono && 'font-mono')}
        data-empty-moment={empty || undefined}
        {...rest}
      />
      {rightElement && <div className="mr-0.5 flex shrink-0 items-center">{rightElement}</div>}
    </div>
  )
}

/**
 * Several lines of plain text: comments, notes, a change summary. Grows by
 * dragging its corner. For Markdown with highlighting use CodeEditor
 * (language "markdown"); for one line use TextInput. Wrap in a Field for its
 * label and error.
 */
/** The textarea is its own field box, so it keeps fieldBox's focus outline (no outline-none: that hid it). */
export function TextArea({ className, rows = 3, mono, ...rest }: Omit<ComponentProps<'textarea'>, 'className'> & {
  className?: string
  /** Monospace text, for code-like values: keys, SQL, lists of networks. */
  mono?: boolean
}) {
  // A Field control, so a surrounding Field's label, description and error are tied to it (as TextInput's are).
  return (
    <BaseField.Control
      render={<textarea rows={rows} {...rest} />}
      className={clsx(fieldBox, 'block w-full resize-y px-2 py-1.5 text-xs leading-normal text-fg placeholder:text-fg-subtle disabled:cursor-not-allowed', mono && 'font-mono', className)}
    />
  )
}

/** Numeric input with steppers. Arrow keys step; Shift steps by `largeStep`. */
export function NumberInput({ size = 'md', className, label, ...rest }: Omit<ComponentProps<typeof NumberField.Root>, 'className'> & {
  size?: ControlSize
  className?: string
  /** Accessible name when there's no visible <Field> label. */
  label?: string
}) {
  const btn = 'flex h-full w-6 items-center justify-center text-fg-muted hover:bg-surface-hover hover:text-fg disabled:opacity-40'
  return (
    <NumberField.Root {...rest}>
      <NumberField.Group className={clsx('flex items-stretch overflow-hidden', HEIGHT[size], fieldBox, className)}>
        <NumberField.Decrement className={clsx(btn, 'border-r border-line')} aria-label="Decrease">
          <Minus size={12} />
        </NumberField.Decrement>
        <NumberField.Input aria-label={label} data-numeric className="min-w-0 flex-1 bg-transparent px-2 text-right outline-none" />
        <NumberField.Increment className={clsx(btn, 'border-l border-line')} aria-label="Increase">
          <Plus size={12} />
        </NumberField.Increment>
      </NumberField.Group>
    </NumberField.Root>
  )
}

/**
 * Label + control + help text + error. Errors come from Base UI validation
 * (`required`, `pattern`, or `validate` on the Field) or from `error`.
 */
export function Field({ label, info, description, error, inline, children, className, ...rest }: Omit<ComponentProps<typeof BaseField.Root>, 'className'> & {
  label: ReactNode
  /** A help topic (HelpProvider) that explains this: an Info link after the name. */
  info?: string
  description?: ReactNode
  /** A message to show now, e.g. from the server. */
  error?: ReactNode
  /** Label to the left of the control instead of above it. */
  inline?: boolean
  className?: string
}) {
  return (
    <BaseField.Root
      invalid={error ? true : undefined}
      className={clsx(inline ? 'grid grid-cols-[minmax(6rem,auto)_1fr] items-center gap-x-3 gap-y-1' : 'flex flex-col gap-1', className)}
      {...rest}
    >
      {info ? (
        <div className="flex items-baseline gap-2">
          <BaseField.Label className="text-2xs font-medium text-fg-muted">{label}</BaseField.Label>
          <InfoLink topic={info} />
        </div>
      ) : (
        <BaseField.Label className="text-2xs font-medium text-fg-muted">{label}</BaseField.Label>
      )}
      {/* A Select fills the field as a TextInput does, so a form's controls line up and none sizes to its value. */}
      <div className={clsx(inline && 'min-w-0', '[&>[role=combobox]]:w-full')}><InField value>{children}</InField></div>
      {description && <BaseField.Description className={clsx('text-2xs text-fg-subtle', inline && 'col-start-2')}>{description}</BaseField.Description>}
      <BaseField.Error match={error ? true : undefined} className={clsx('text-2xs text-danger-text', inline && 'col-start-2')}>
        {error}
      </BaseField.Error>
    </BaseField.Root>
  )
}

/**
 * A calendar day, 'YYYY-MM-DD' or null. The browser's own date control:
 * keyboard-typable, a picker on every platform, nothing fetched and no inline
 * styles (strict CSP). Clearable unless required. Wrap in a Field for its label.
 */
export function DateInput({ value, onValueChange, min, max, required, clearLabel = 'Clear date', size = 'md', className, ...rest }: Omit<ComponentProps<typeof Input>, 'size' | 'className' | 'value' | 'onChange' | 'type' | 'min' | 'max'> & {
  value: string | null
  onValueChange: (value: string | null) => void
  /** Earliest and latest allowed days, 'YYYY-MM-DD'. */
  min?: string
  max?: string
  required?: boolean
  /** The clear button's name ("Clear due date"). */
  clearLabel?: string
  size?: ControlSize
  className?: string
}) {
  // Typed days outside min/max reach onValueChange (the app decides); the box says they are out of range.
  const outside = !!value && ((!!min && value < min) || (!!max && value > max))
  return (
    <TextInput
      aria-invalid={outside || undefined}
      {...rest}
      type="date"
      size={size}
      min={min}
      max={max}
      required={required}
      value={value ?? ''}
      onChange={(e) => onValueChange(e.target.value || null)}
      className={className}
      rightElement={value && !required ? (
        <button
          type="button"
          aria-label={clearLabel}
          onClick={() => onValueChange(null)}
          className="flex size-6 items-center justify-center rounded-sm text-fg-muted hover:bg-surface-hover hover:text-fg focus-visible:outline focus-visible:outline-1 focus-visible:outline-focus"
        >
          <X size={13} aria-hidden />
        </button>
      ) : undefined}
    />
  )
}
