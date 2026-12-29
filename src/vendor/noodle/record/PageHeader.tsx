import type { ReactNode } from 'react'
import { ChevronRight, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { InfoLink } from '../InfoLink'
import { useNamedHeader } from '../headerTitle'
import { headingText, type RecordHeading } from '../recordHeading'
import { routeClick, useNavigateFn, type NavigateFn } from '../navigate'

/**
 * The top of every page: where you are (crumbs), what this is (icon, title),
 * facts at a glance (meta) and what you can do (actions). One component so
 * these sit in the same place on every page of every app.
 */
export function PageHeader({ title, crumbs, icon: Icon, meta, actions, description, navigate }: {
  title: ReactNode
  /** Ancestors, nearest last, as [label, href]. The page itself is not repeated. */
  crumbs?: [string, string][]
  icon?: LucideIcon
  /** One line of facts under the title: code, status, labels, updated. */
  meta?: ReactNode
  /** Buttons, primary action last (rightmost). */
  actions?: ReactNode
  /** A line under the title: what the page is for (the subtitle). */
  description?: ReactNode
  /** The app's router for the crumbs: a plain left click calls navigate(href). Default: the NavigateProvider's, if any. */
  navigate?: NavigateFn
}) {
  const nav = useNavigateFn(navigate)
  return (
    <header className="border-b border-line bg-surface-1 px-4 py-4 sm:px-6">
      {crumbs && crumbs.length > 0 && (
        <nav aria-label="Breadcrumb" className="mb-1.5">
          <ol className="flex flex-wrap items-center gap-1 text-2xs text-fg-muted">
            {crumbs.map(([label, href], i) => (
              <li key={href} className="flex items-center gap-1">
                {i > 0 && <ChevronRight size={11} aria-hidden className="text-fg-subtle" />}
                <a href={href} onClick={routeClick(nav)} className="hover:text-fg hover:underline">{label}</a>
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 grow basis-64">
          <h1 className="flex items-start gap-2 text-lg font-semibold break-words text-fg">
            {Icon && <Icon size={18} aria-hidden className="mt-1 shrink-0 text-fg-muted" />}
            <span className="min-w-0">{title}</span>
          </h1>
          {description && <p className="mt-0.5 text-xs text-fg-muted">{description}</p>}
          {meta && <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-2xs text-fg-muted">{meta}</div>}
        </div>
        {actions && <div data-page-commands="" className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  )
}

/** A titled section of a page's main column. One that holds one record takes `kind`, `code` and `status`, as Panel does. */
export function PageSection({ title, info, kind, code, status, actions, children, id, flush = false }: RecordHeading & {
  /** Names the block. Never a count of its rows (README rule 14). */
  title: ReactNode
  /** A help topic (HelpProvider) that explains this: an Info link after the name. */
  info?: string
  actions?: ReactNode
  children: ReactNode
  id?: string
  /** No padding round the content: for lists that run edge to edge (properties, related items). */
  flush?: boolean
}) {
  const ref = useNamedHeader<HTMLElement>('PageSection')
  // A card: heading and content on one panel, so a page background (AppShell, Collection) never has text on it.
  return (
    <section ref={ref} aria-labelledby={id} className="flex flex-col rounded-md border border-line bg-surface-1">
      <div className="flex min-h-header items-center gap-2 border-b border-line px-3">
        <h2 id={id} className={clsx('min-w-0 text-xs font-semibold break-words text-fg', !status && !info && 'flex-1')}>{headingText(title, { kind, code })}</h2>
        {info && <InfoLink topic={info} className={status ? undefined : 'mr-auto'} />}
        {status && <div className="flex flex-1 items-center gap-1">{status}</div>}
        {actions && <div data-page-commands={typeof title === 'string' ? title : ''} className="contents">{actions}</div>}
      </div>
      <div className={flush ? undefined : 'flex flex-col gap-2 p-3'}>{children}</div>
    </section>
  )
}
