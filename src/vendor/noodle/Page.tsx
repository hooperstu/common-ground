import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { PageHeader } from './record/PageHeader'
import type { NavigateFn } from './navigate'
import { useToastsLeaveWithPage } from './Toast'

/**
 * A page of an app: the PageHeader (crumbs, title, subtitle, facts, actions)
 * over a column of content (usually `Panel fit` blocks, a ResourceState, a
 * Table). One component, so every page of every app starts the same way and
 * has exactly one h1.
 *
 * Inside AppShell the page scrolls with <main>. Placed in a fixed-height
 * container of your own, give it `scroll` so it scrolls itself.
 */
export function Page({ title, subtitle, crumbs, icon, meta, actions, navigate, scroll = false, children, className }: {
  /** The h1. */
  title: ReactNode
  /** A line under the title: what the page is for. */
  subtitle?: ReactNode
  /** Ancestors, nearest last, as [label, href]. */
  crumbs?: [string, string][]
  icon?: LucideIcon
  /** One line of facts under the title: status, owner, updated. */
  meta?: ReactNode
  /** Buttons, the main action last (rightmost). */
  actions?: ReactNode
  /** The app's router for the crumbs (see NavigateProvider). */
  navigate?: NavigateFn
  /** Scroll inside itself (in a fixed-height container). Not needed in AppShell. */
  scroll?: boolean
  children: ReactNode
  className?: string
}) {
  useToastsLeaveWithPage()
  return (
    <div className={clsx('flex min-w-0 flex-col', scroll && 'min-h-0 flex-1 overflow-y-auto', className)}>
      <PageHeader title={title} description={subtitle} crumbs={crumbs} icon={icon} meta={meta} actions={actions} navigate={navigate} />
      <div className="flex min-w-0 flex-col gap-3 p-3 sm:px-6 sm:py-4">{children}</div>
    </div>
  )
}
