import { useRef, useState, type ReactNode } from 'react'
import { ToggleGroup as BaseToggleGroup } from '@base-ui/react/toggle-group'
import { Toggle as BaseToggle } from '@base-ui/react/toggle'
import { Check, X, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { Button } from './Button'

/** One choice in a SegmentedControl or ToggleGroup. */
export type ToggleOption<V extends string = string> = {
  value: V
  /** The visible name; it is also the start of the accessible name. */
  label: ReactNode
  /** A number after the label in muted text ("Unread 3"). Part of the accessible name. */
  count?: number
  icon?: LucideIcon
  disabled?: boolean
}

export type ToggleSize = 'sm' | 'md'

const fmt = (n: number) => n.toLocaleString('en-GB')

function Face({ option }: { option: ToggleOption }) {
  return (
    <>
      {option.label}
      {option.count !== undefined && <>{' '}<span data-numeric className="text-fg-muted">{fmt(option.count)}</span></>}
    </>
  )
}

/**
 * One of a few: joined outline buttons, exactly one pressed (All / Unread,
 * Day / Week / Month). The pressed segment is filled and underlined, so the
 * state never rests on colour alone. Arrow keys move between segments, Space
 * or Enter picks one; pressing the pressed one again leaves it pressed. For
 * more than about five choices, or long labels, use a Select or RadioGroup.
 */
export function SegmentedControl<V extends string>({
  label, options, value: valueProp, defaultValue, onValueChange, size = 'sm', disabled, className,
}: {
  /** Names the group for screen readers ("Show"). Not shown. */
  label: string
  options: ToggleOption<V>[]
  /** Controlled value. */
  value?: V
  /** Uncontrolled start; defaults to the first option. */
  defaultValue?: V
  onValueChange?: (value: V) => void
  size?: ToggleSize
  disabled?: boolean
  className?: string
}) {
  const [own, setOwn] = useState<V | undefined>(defaultValue ?? options[0]?.value)
  const value = valueProp ?? own
  return (
    <BaseToggleGroup<V>
      aria-label={label}
      value={value === undefined ? [] : [value]}
      onValueChange={(next) => {
        const v = next[0]
        if (v === undefined || v === value) return // a segmented control never ends up with nothing pressed
        if (valueProp === undefined) setOwn(v)
        onValueChange?.(v)
      }}
      disabled={disabled}
      className={clsx(
        'inline-flex max-w-full [&>*:not(:first-child)]:-ml-px [&>*:not(:first-child)]:rounded-l-none [&>*:not(:last-child)]:rounded-r-none [&>*:focus-visible]:z-(--layer-sticky)',
        className,
      )}
    >
      {options.map((o) => (
        <BaseToggle<V>
          key={o.value}
          value={o.value}
          disabled={o.disabled}
          render={(props, state) => (
            <Button
              {...props}
              size={size}
              variant="secondary"
              icon={o.icon}
              active={state.pressed}
              className={clsx(state.pressed && 'border-b-2 border-b-primary')}
            >
              <Face option={o} />
            </Button>
          )}
        />
      ))}
    </BaseToggleGroup>
  )
}

/**
 * Several of many: filter chips that each switch on and off ("Show only":
 * PDF, CSV, Parquet), with optional counts and a Clear button once any is on.
 * A pressed chip is filled and shows a tick. Arrow keys move between chips;
 * Space or Enter toggles one. Collection uses it for its quick filters.
 */
export function ToggleGroup<V extends string>({
  label, options, value: valueProp, defaultValue, onValueChange, clearable = true, clearLabel = 'Clear', size = 'sm', disabled, className,
}: {
  /** Names the group for screen readers ("Show only"). Not shown. */
  label: string
  options: ToggleOption<V>[]
  /** Controlled: the pressed values, in the order they were pressed. */
  value?: V[]
  defaultValue?: V[]
  onValueChange?: (value: V[]) => void
  /** Shows a Clear button after the chips while any is pressed. Default true. */
  clearable?: boolean
  /** The Clear button's text. Its accessible name is "<clearLabel> <label>" ("Clear Show only"). */
  clearLabel?: string
  size?: ToggleSize
  disabled?: boolean
  className?: string
}) {
  const [own, setOwn] = useState<V[]>(defaultValue ?? [])
  const value = valueProp ?? own
  const set = (next: V[]) => {
    if (valueProp === undefined) setOwn(next)
    onValueChange?.(next)
  }
  const group = useRef<HTMLDivElement>(null)
  return (
    <div className={clsx('inline-flex max-w-full flex-wrap items-center gap-1', className)}>
      <BaseToggleGroup<V>
        ref={group}
        multiple
        aria-label={label}
        value={value}
        onValueChange={(next) => set(next)}
        disabled={disabled}
        className="inline-flex max-w-full flex-wrap items-center gap-1"
      >
        {options.map((o) => (
          <BaseToggle<V>
            key={o.value}
            value={o.value}
            disabled={o.disabled}
            render={(props, state) => (
              <Button {...props} size={size} variant="secondary" icon={state.pressed ? Check : o.icon} active={state.pressed}>
                <Face option={o} />
              </Button>
            )}
          />
        ))}
      </BaseToggleGroup>
      {clearable && value.length > 0 && (
        <Button
          size={size}
          variant="secondary"
          icon={X}
          disabled={disabled}
          aria-label={`${clearLabel} ${label}`}
          onClick={() => {
            set([])
            // The Clear button goes away with the selection; keep focus in the group (WCAG 2.4.3).
            group.current?.querySelector<HTMLElement>('button:not([disabled])')?.focus()
          }}
        >
          {clearLabel}
        </Button>
      )}
    </div>
  )
}
