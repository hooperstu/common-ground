/**
 * The router hook: how Noodle's links hand a click to the app's router, so an
 * app needs no global click listener. Link, NavList and PageHeader's crumbs
 * (and Table, DataGrid, MenuItem and NotificationList items with an href)
 * take a `navigate` callback, or read one from NavigateProvider.
 *
 * Every link stays a real <a href>: it works without JavaScript, shows its
 * address on hover and opens in a new tab from the context menu. Only a plain
 * left click (no Ctrl, ⌘, Shift or Alt; no target other than _self; no
 * download) is handed to `navigate`. Anything else the browser handles.
 */
import { createContext, useContext, type MouseEvent, type ReactNode } from 'react'

/** The app's router: go to this address (as written in the link's href). */
export type NavigateFn = (href: string) => void

const NavigateContext = createContext<NavigateFn | undefined>(undefined)

/**
 * Gives every Noodle link inside it the app's router, once, near the root:
 *   <NavigateProvider navigate={(href) => router.push(href)}>…</NavigateProvider>
 * A `navigate` prop on a single link wins over this.
 */
export function NavigateProvider({ navigate, children }: { navigate: NavigateFn; children: ReactNode }) {
  return <NavigateContext.Provider value={navigate}>{children}</NavigateContext.Provider>
}

/** The router from the nearest NavigateProvider, if any. */
export function useNavigateFn(own?: NavigateFn): NavigateFn | undefined {
  const fromContext = useContext(NavigateContext)
  return own ?? fromContext
}

/**
 * True when a click on this anchor should go to the app's router rather than
 * the browser: a plain left click on a same-window, non-download link that
 * nothing else has handled.
 */
export function isRoutableClick(e: MouseEvent<HTMLAnchorElement>): boolean {
  if (e.defaultPrevented || e.button !== 0) return false
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false
  const a = e.currentTarget
  const target = a.getAttribute('target')
  if (target && target !== '_self') return false
  if (a.hasAttribute('download')) return false
  return !!a.getAttribute('href')
}

/**
 * An onClick for an anchor: runs `own` first, then, for a routable click,
 * stops the browser and calls `navigate` with the anchor's href as written.
 */
export function routeClick(navigate: NavigateFn | undefined, own?: (e: MouseEvent<HTMLAnchorElement>) => void) {
  return (e: MouseEvent<HTMLAnchorElement>) => {
    own?.(e)
    if (!navigate || !isRoutableClick(e)) return
    e.preventDefault()
    navigate(e.currentTarget.getAttribute('href')!)
  }
}
