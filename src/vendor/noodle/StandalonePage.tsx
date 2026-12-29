import { useEffect, useRef, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { Callout } from './Callout'
import { MarkingBanner } from './MarkingBanner'
import { Spinner } from './Spinner'

export type StandalonePageWidth = 'sm' | 'md' | 'lg'
const WIDTH: Record<StandalonePageWidth, string> = { sm: 'sm:max-w-sm', md: 'sm:max-w-xl', lg: 'sm:max-w-4xl' }

export type StandalonePageProps = {
  /** The protective marking: a banner at the top (not sticky) and, on paper, at the bottom too. */
  marking?: string
  /** Caveats after the marking. */
  caveats?: ReactNode
  /** The product's name and icon in the card's header. Leave out for a card with only the title. */
  product?: { name: string; icon?: LucideIcon }
  /** The card's title: the page's only h1 ("Sign in", "You've been signed out"). */
  title: ReactNode
  /** A line under the title. */
  description?: ReactNode
  /** sm 24rem (sign-in, a code), md 36rem (consent, choose a provider), lg 56rem (account pages with a table). Default sm. */
  width?: StandalonePageWidth
  /** Busy: the body stops taking input (inert, not dimmed, so its text keeps its contrast) and a spinner shows in the header. */
  loading?: boolean
  /** Label for the busy spinner. Default "Working…". */
  loadingLabel?: string
  /** Something went wrong: a danger Callout at the top of the body (string or nodes). */
  problem?: ReactNode
  /** The problem's title. Default "There is a problem". */
  problemTitle?: string
  /** A quiet line under the card (Get help, the version). */
  footer?: ReactNode
  /** Move focus to the first field (input, select, textarea or button) when the page opens. Default true. */
  autoFocus?: boolean
  /** The card's body: a Form, a list of providers, a message and a button. Stacked with gap 3. */
  children: ReactNode
  /** Layout only, on the card. */
  className?: string
}

const FOCUSABLE = 'input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href]'

/**
 * A page shown outside the app's shell, with no app bar, navigation or
 * launcher: sign in, choose a provider, a second-factor code, consent, "you've
 * been signed out", account self-service, a fatal error before the app can
 * start. One card on the canvas, centred when it fits and scrolling from the
 * top when it doesn't, under the protective marking.
 *
 *   <StandalonePage marking="OFFICIAL" product={{ name: 'CAT', icon: ChartNoAxesCombined }} title="Sign in">
 *     <Form native method="post" action="/login" hidden={{ csrf }}>…</Form>
 *   </StandalonePage>
 */
export function StandalonePage({
  marking, caveats, product, title, description, width = 'sm', loading, loadingLabel = 'Working…', problem, problemTitle = 'There is a problem',
  footer, autoFocus = true, children, className,
}: StandalonePageProps) {
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!autoFocus) return
    body.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
    // Only when the page opens: re-renders must never move focus.
  }, [])
  const ProductIcon = product?.icon
  return (
    <div data-standalone-page className="flex min-h-dvh flex-col bg-surface-0 text-xs text-fg">
      {marking && <MarkingBanner marking={marking} caveats={caveats} sticky={false} />}
      <div className="flex flex-1 flex-col items-center overflow-y-auto sm:px-4 sm:py-8">
        <main
          id="main"
          aria-busy={loading || undefined}
          className={clsx(
            'my-auto flex w-full flex-col gap-3 bg-surface-1 p-4 sm:rounded-md sm:border sm:border-line sm:p-5 sm:shadow-elevation-2',
            WIDTH[width],
            className,
          )}
        >
          <header className="flex flex-col gap-2">
            {(product || loading) && (
              <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                {ProductIcon && <ProductIcon size={18} aria-hidden className="shrink-0 text-primary-text" />}
                {product && <span>{product.name}</span>}
                {loading && <Spinner size={14} label={loadingLabel} className="ml-auto" />}
              </div>
            )}
            <h1 className="m-0 text-md font-semibold text-balance text-fg">{title}</h1>
            {description && <p className="m-0 text-xs text-fg-muted">{description}</p>}
          </header>
          <div
            ref={body}
            inert={loading || undefined}
            className="flex min-w-0 flex-col gap-3"
          >
            {problem && <Callout intent="danger" title={problemTitle}>{problem}</Callout>}
            {children}
          </div>
        </main>
        {footer && <div className="mt-3 px-4 text-center text-2xs text-fg-muted sm:px-0">{footer}</div>}
      </div>
      {marking && (
        <div aria-hidden className="hidden print:block">
          <MarkingBanner marking={marking} caveats={caveats} position="bottom" sticky={false} />
        </div>
      )}
    </div>
  )
}
