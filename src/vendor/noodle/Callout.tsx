import type { ReactNode } from 'react'
import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { BANNER, TEXT, type Intent } from './intent'

const DEFAULT_ICON: Record<Intent, LucideIcon> = {
  none: Info,
  primary: Info,
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleAlert,
}

/**
 * Inline message about the region it sits in. Not dismissable and not urgent:
 * for something that just happened, use a toast; for a decision, a dialog.
 *
 * Built to be noticed (after GOV.UK's notification banner and warning text):
 * intent border all round, thick left edge, intent tint, a 20px icon and a
 * bold title. The title says the whole message; a body is optional.
 */
export function Callout({ intent = 'none', title, icon, children, action, className }: {
  intent?: Intent
  title?: ReactNode
  /** Override the intent's icon, or `false` for none. */
  icon?: LucideIcon | false
  children?: ReactNode
  action?: ReactNode
  className?: string
}) {
  const Icon = icon === false ? null : (icon ?? DEFAULT_ICON[intent])
  return (
    <div
      role={intent === 'danger' || intent === 'warning' ? 'alert' : 'note'}
      className={clsx('flex items-start gap-3 rounded-sm border-2 border-l-[6px] px-4 py-3', BANNER[intent], className)}
    >
      {Icon && <Icon size={20} strokeWidth={2.25} aria-hidden className={clsx('shrink-0', TEXT[intent])} />}
      <div className="min-w-0 flex-1">
        {title && <div className="text-sm font-bold text-fg">{title}</div>}
        {children && <div className={clsx('text-fg', title && 'mt-1')}>{children}</div>}
      </div>
      {action && <div className="shrink-0 self-center">{action}</div>}
    </div>
  )
}

/** Empty, error or first-run state for a whole panel (Blueprint's NonIdealState). */
export function NonIdealState({ icon: Icon, title, description, action, className }: {
  icon?: LucideIcon
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={clsx('flex h-full flex-col items-center justify-center gap-2 p-6 text-center', className)}>
      {Icon && <Icon size={32} strokeWidth={1.5} aria-hidden className="mb-1 text-fg-subtle" />}
      <div className="text-sm font-semibold text-fg">{title}</div>
      {description && <div className="max-w-72 text-fg-muted">{description}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}
