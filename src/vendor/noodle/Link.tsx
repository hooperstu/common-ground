import type { ComponentProps, ReactElement, ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'
import clsx from 'clsx'
import { routeClick, useNavigateFn, type NavigateFn } from './navigate'

export type LinkRenderProps = ComponentProps<'a'> & { children: ReactNode }

/**
 * An inline text link in the Noodle style: primary text, underline on hover,
 * the shared focus ring.
 *
 * `external` opens in a new tab, adds an icon and says "(opens in new tab)"
 * to screen readers. `render` lets an app route without a reload: it receives
 * the finished anchor props (className, children, ref target…) and returns
 * the router's own link, e.g.
 *   <Link href="/datasets/7" render={(p) => <RouterLink to={p.href!} {...p} />}>…</Link>
 *
 * `navigate` (or a NavigateProvider above) is the lighter way: the link stays
 * a plain <a href>, and a plain left click calls navigate(href) instead of
 * loading the page. Modified clicks (new tab, new window) and external links
 * still go to the browser.
 */
export function Link({ external, underline = 'hover', render, navigate, onClick, className, children, ...rest }: Omit<ComponentProps<'a'>, 'children'> & {
  children: ReactNode
  /** Opens in a new tab with rel="noopener noreferrer", an icon and hidden "(opens in new tab)". */
  external?: boolean
  /** 'always' for links inside running prose, so they don't rely on colour; 'hover' (default) in lists, tables and UI. */
  underline?: 'hover' | 'always'
  /** Render a router link (or anything anchor-like) with these props instead of a plain <a>. */
  render?: (props: LinkRenderProps) => ReactElement
  /** The app's router. A plain left click calls it with the href instead of loading the page. Default: the NavigateProvider's, if any. */
  navigate?: NavigateFn
}) {
  const nav = useNavigateFn(navigate)
  const props: LinkRenderProps = {
    ...rest,
    onClick: external ? onClick : routeClick(nav, onClick),
    ...(external && { target: '_blank', rel: clsx('noopener noreferrer', rest.rel) }),
    className: clsx(
      'rounded-sm text-primary-text underline-offset-2 decoration-1 hover:underline focus-visible:underline focus-visible:outline-offset-1',
      underline === 'always' && 'underline decoration-primary-text/50 hover:decoration-primary-text',
      className,
    ),
    children: (
      <>
        {children}
        {external && (
          <>
            <ExternalLink size={11} aria-hidden className="ml-0.5 inline-block align-[-1px]" />
            <span className="sr-only"> (opens in new tab)</span>
          </>
        )}
      </>
    ),
  }
  return render ? render(props) : <a {...props} />
}
