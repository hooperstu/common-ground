/**
 * DecisionBar: the bar at the foot of a page where someone works towards a
 * decision: a review, an approval, an inspection. It stays in view while the
 * page scrolls, says whether the work so far is saved, and holds the one
 * button that ends the work.
 *
 * One button, always. When the work can end two ways (approve, or ask for
 * changes), the button opens a Dialog where the person chooses between them
 * with a RadioGroup: equal choices, and still one main button in each place.
 *
 * Put it last on the page, after the panels, not inside one: a Panel clips.
 *
 *   <DecisionBar label="Review" status={<SaveStatus status="saved" savedLabel="Saved 14:32" />}
 *     action={{ label: 'Finish review…', icon: ClipboardCheck, onClick: finish }}>
 *     <Button variant="secondary" onClick={list}>2 corrections</Button>
 *   </DecisionBar>
 */
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { Button } from './Button'

export type DecisionAction = {
  /** What it does ("Finish review…"). With … when a dialog follows. */
  label: string
  icon: LucideIcon
  onClick: () => void
  loading?: boolean
  disabled?: boolean
  /** Why it can't be used yet. */
  disabledReason?: string
}

export type DecisionBarProps = {
  /** Names the region ("Review"). */
  label: string
  /** Whether the work is saved (SaveStatus), or where it stands (StatusTag). */
  status: ReactNode
  /** The one button that ends the work. Leave it out when there is nothing for this person to do. */
  action?: DecisionAction
  /** Secondary buttons: open the list of what was changed, save and close. */
  children?: ReactNode
  /** Layout only. */
  className?: string
}

export function DecisionBar({ label, status, action, children, className }: DecisionBarProps) {
  const ref = useRef<HTMLElement>(null)
  // Toasts stack above the bar, so none covers a decision.
  useLayoutEffect(() => {
    const bar = ref.current
    if (!bar) return
    const root = document.documentElement
    const lift = () => root.style.setProperty('--toast-lift', `${bar.offsetHeight}px`)
    lift()
    const seen = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(lift)
    seen?.observe(bar)
    return () => {
      seen?.disconnect()
      root.style.removeProperty('--toast-lift')
    }
  }, [])
  return (
    <section
      ref={ref}
      aria-label={label}
      data-testid="decision-bar"
      className={clsx(
        '@container sticky bottom-3 z-(--layer-sticky) mt-auto rounded-md border border-line-strong bg-surface-3 px-3 py-2 shadow-elevation-2 print:hidden',
        className,
      )}
    >
      <div className="flex flex-col gap-2 @2xl:flex-row @2xl:items-center">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
          <span className="min-w-0">{status}</span>
          {children}
        </div>
        {action && (
          <div className="flex *:flex-1 @2xl:*:flex-none">
            <Button intent="primary" icon={action.icon} onClick={action.onClick} loading={action.loading} disabled={action.disabled} disabledReason={action.disabledReason}>{action.label}</Button>
          </div>
        )}
      </div>
    </section>
  )
}
