import { useContext, useId, type ComponentProps, type MouseEvent, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { CountBadge } from './CountBadge'
import { SOLID, TEXT, type ActionIntent, type Intent } from './intent'
import { Spinner } from './Spinner'
import { SubmitFormContext } from './submitForm'
import { Tooltip } from './Tooltip'

/**
 * How loud a button is. Three kinds, by job (FB-140, FB-185, FB-188):
 *   primary    `intent="primary"` (solid): the one main action of a page region
 *   secondary  `variant="secondary"` (bordered, never filled): every other text button,
 *              table-row actions and dialog openers included. The default with no intent.
 *   tertiary   `variant="minimal"`: icon-only buttons, and buttons inside a Toolbar. With a
 *              label it has a hairline border and no fill, a step below secondary;
 *              icon-only it stays bare.
 * `solid` is for a button with an intent (primary, danger, warning). `outline` is the old
 * name of `secondary`, kept so older code builds; ds-lint `button-kind` flags it.
 */
export type ButtonVariant = 'solid' | 'secondary' | 'minimal' | /** @deprecated Use 'secondary'. */ 'outline'
export type ButtonSize = 'sm' | 'md' | 'lg'

const SIZE: Record<ButtonSize, string> = {
  sm: 'h-control-sm min-w-6 justify-center gap-1 px-1.5 text-2xs',
  md: 'h-control gap-1.5 px-2 text-xs',
  lg: 'h-control-lg gap-2 px-3 text-sm',
}
const ICON_ONLY: Record<ButtonSize, string> = {
  sm: 'size-control-sm justify-center',
  md: 'size-control justify-center',
  lg: 'size-control-lg justify-center',
}
const ICON_SIZE: Record<ButtonSize, number> = { sm: 12, md: 14, lg: 16 }

/** Pressed, on a filled button: the hover fill held, with a ring in the text colour just inside the edge. */
const PRESSED_SOLID: Record<Intent, string> = {
  none: 'bg-surface-active',
  primary: 'bg-primary-hover inset-ring-2 inset-ring-primary-fg',
  info: 'bg-info-hover inset-ring-2 inset-ring-info-fg',
  success: 'bg-success-hover inset-ring-2 inset-ring-success-fg',
  warning: 'bg-warning-hover inset-ring-2 inset-ring-warning-fg',
  danger: 'bg-danger-hover inset-ring-2 inset-ring-danger-fg',
}

function variantClass(variant: ButtonVariant, intent: Intent, active?: boolean, iconOnly?: boolean) {
  // Filled: the focus ring sits fully outside (1px gap), so it never lands on the fill colour.
  if (variant === 'solid') return clsx('border focus-visible:outline-offset-1', SOLID[intent], active && PRESSED_SOLID[intent])
  if (variant === 'outline' || variant === 'secondary') {
    return clsx(
      'border hover:bg-surface-hover active:bg-surface-active',
      intent === 'none' ? 'border-line-field text-fg' : clsx(TEXT[intent], 'border-current'),
      // One background class at a time: with both, the stylesheet's order picks, and pressed never showed.
      active ? 'bg-surface-active' : 'bg-transparent',
    )
  }
  if (iconOnly) {
    return clsx(
      'border border-transparent hover:bg-surface-hover active:bg-surface-active',
      intent === 'none' ? (active ? 'text-fg' : 'text-fg-muted hover:text-fg') : TEXT[intent],
      active && 'bg-surface-active',
    )
  }
  // Tertiary with a label: the secondary shape with a hairline border (line, not line-field)
  // and no fill, so it is a button and not a tag, and sits a step below secondary.
  return clsx(
    'border border-line hover:border-line-strong hover:bg-surface-hover active:bg-surface-active',
    intent === 'none' ? 'text-fg' : TEXT[intent],
    active ? 'bg-surface-active' : 'bg-transparent',
  )
}

export type ButtonProps = Omit<ComponentProps<'button'>, 'children'> & {
  variant?: ButtonVariant
  /** Not `info`: information is never an action. */
  intent?: ActionIntent
  size?: ButtonSize
  icon?: LucideIcon
  rightIcon?: LucideIcon
  /** Shows a spinner and blocks clicks, keeping the button's width. */
  loading?: boolean
  /** Toggle-style pressed state; sets aria-pressed. */
  active?: boolean
  /** Stretch to the container's width. */
  fill?: boolean
  /**
   * A count badge on the button's corner (things waiting), hidden at 0. The
   * badge is drawn only: say the count in the button's name too, e.g.
   * aria-label "Your jobs, 3 waiting".
   */
  count?: number
  /**
   * Why the button is disabled, in words that say what to change ("Select an
   * asset to dispatch a crew"). With `disabled`, the button stays in the tab
   * order (aria-disabled), ignores clicks, shows the reason on hover and focus
   * and reads it as its description. Without one, a disabled button can't be
   * reached or explained.
   */
  disabledReason?: string
  children?: ReactNode
}

/**
 * The one button. `intent="primary"` for the main action in a region (at most
 * one), `secondary` (bordered, the default with no intent) for every other text
 * button, `minimal` for icon-only buttons and buttons inside a Toolbar.
 */
export function Button({ disabledReason, ...props }: ButtonProps) {
  const button = <ButtonBase {...props} disabledReason={disabledReason} />
  return props.disabled && disabledReason ? <Tooltip content={disabledReason}>{button}</Tooltip> : button
}

function ButtonBase({
  variant: variantProp, intent = 'none', size = 'md', icon: Icon, rightIcon: RightIcon,
  loading, active, fill, disabled, disabledReason, className, children, count, type = 'button', onClick, 'aria-describedby': describedBy, ...rest
}: ButtonProps) {
  const reasonId = useId()
  const submits = useContext(SubmitFormContext)
  const iconOnly = !children && !!Icon
  // No variant: an intent makes it solid; no intent makes it secondary, never filled grey.
  const variant: ButtonVariant = variantProp ?? (intent === 'none' ? 'secondary' : 'solid')
  // Disabled with a reason: focusable and described, but inert. No hover or press colours.
  const explained = !!disabled && !!disabledReason && !loading
  const look = variantClass(variant, intent, active, iconOnly)
  return (
    <button
      type={type}
      form={type === 'submit' ? submits : undefined}
      disabled={explained ? undefined : disabled || loading}
      aria-disabled={explained || undefined}
      aria-describedby={explained ? clsx(describedBy, reasonId) : describedBy}
      aria-pressed={active}
      aria-busy={loading || undefined}
      onClick={explained ? (e: MouseEvent<HTMLButtonElement>) => e.preventDefault() : onClick}
      className={clsx(
        'relative inline-flex shrink-0 items-center rounded-sm font-medium whitespace-nowrap select-none transition-colors duration-(--duration-fast)',
        'disabled:pointer-events-none',
        disabled && !loading && 'opacity-45',
        explained && 'cursor-not-allowed',
        iconOnly ? ICON_ONLY[size] : SIZE[size],
        explained ? look.split(' ').filter((c) => !c.startsWith('hover:') && !c.startsWith('active:')).join(' ') : look,
        fill && 'w-full justify-center',
        className,
      )}
      {...rest}
    >
      <span className={clsx('inline-flex items-center gap-[inherit]', loading && 'invisible')}>
        {Icon && <Icon size={ICON_SIZE[size]} aria-hidden className="shrink-0" />}
        {children}
        {RightIcon && <RightIcon size={ICON_SIZE[size]} aria-hidden className="shrink-0 opacity-70" />}
      </span>
      {count !== undefined && count > 0 && <CountBadge count={count} className="pointer-events-none absolute -top-2 -right-3" />}
      {loading && (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner size={ICON_SIZE[size]} />
        </span>
      )}
      {explained && <span id={reasonId} hidden>{disabledReason}</span>}
    </button>
  )
}

/**
 * An icon-only button. `label` is required: it is the accessible name and
 * the tooltip, so an icon never stands alone. With `disabled` and
 * `disabledReason` the tooltip reads both ("Delete: Only owners can delete").
 */
export function IconButton({ label, icon, variant = 'minimal', tooltip = true, side, ...rest }: Omit<ButtonProps, 'children' | 'icon'> & {
  label: string
  icon: LucideIcon
  tooltip?: boolean
  side?: 'top' | 'bottom' | 'left' | 'right'
}) {
  const button = <ButtonBase aria-label={label} icon={icon} variant={variant} {...rest} />
  const reason = rest.disabled && rest.disabledReason
  return tooltip || reason ? <Tooltip content={reason ? `${label}: ${reason}` : label} side={side}>{button}</Tooltip> : button
}

/** Joins adjacent buttons into one control (segmented). */
export function ButtonGroup({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      role="group"
      className={clsx(
        'inline-flex [&>*:not(:first-child)]:-ml-px [&>*:not(:first-child)]:rounded-l-none [&>*:not(:last-child)]:rounded-r-none [&>*:focus-visible]:z-(--layer-sticky)',
        className,
      )}
    >
      {children}
    </div>
  )
}
