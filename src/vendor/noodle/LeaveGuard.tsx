/**
 * The leave-without-saving guard (FB-043): while there are unsaved changes,
 * leaving asks first.
 *
 * - Closing the tab, reloading or typing another address: the browser's own
 *   "Leave site?" prompt (beforeunload). Browsers show their own words.
 * - A Noodle link inside the guard (Link, NavList, PageHeader's crumbs): the
 *   guard wraps the router hook (NavigateProvider), so the click opens a
 *   ConfirmDialog first and the app's router only runs on "Leave without
 *   saving".
 * - Anything else that leaves (closing a workspace, switching record): call
 *   `guard.confirm(leave)`.
 *
 * The app owns the dirty state; Noodle keeps nothing.
 */
import { useCallback, useRef, useState, type ReactNode } from 'react'
import { ConfirmDialog } from './Overlays'
import { useUnloadPrompt } from './unloadPrompt'
import { NavigateProvider, useNavigateFn, type NavigateFn } from './navigate'

export type LeaveGuardOptions = {
  /** What is unsaved, for the dialog: "2 notebooks", "pipeline-runs.ipynb". Default "your changes". */
  what?: string
  /** The dialog's button. Default "Leave without saving". */
  confirmLabel?: string
  /** Where a guarded link goes once confirmed, when there is no router hook above: default `location.assign`. */
  navigate?: NavigateFn
}

/** What useLeaveGuard returns. */
export type LeaveGuardApi = {
  /** Run `leave` now when nothing is unsaved, or after the person confirms. */
  confirm: (leave: () => void) => void
  /** A router hook that asks first: hand it to NavigateProvider (LeaveGuard does). */
  navigate: NavigateFn
  /** The confirm dialog: render it once. */
  dialog: ReactNode
  /** Whether the guard is on (there are unsaved changes). */
  dirty: boolean
}

/**
 * Guards leaving while `dirty`: beforeunload, plus `confirm` and `navigate`
 * for leaving inside the app. Render `dialog`.
 */
export function useLeaveGuard(dirty: boolean, { what = 'your changes', confirmLabel = 'Leave without saving', navigate: own }: LeaveGuardOptions = {}): LeaveGuardApi {
  const outer = useNavigateFn(own)
  const [pending, setPending] = useState<(() => void) | null>(null)
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty

  useUnloadPrompt(dirty)

  const confirm = useCallback((leave: () => void) => {
    if (dirtyRef.current) setPending(() => leave)
    else leave()
  }, [])

  const navigate = useCallback<NavigateFn>((href) => {
    confirm(() => (outer ? outer(href) : window.location.assign(href)))
  }, [confirm, outer])

  const dialog = (
    <ConfirmDialog
      open={pending !== null}
      onOpenChange={(o) => { if (!o) setPending(null) }}
      title="Leave without saving?"
      description={`You haven't saved ${what}. If you leave now, ${what === 'your changes' ? 'they' : 'the changes'} will be lost.`}
      confirmLabel={confirmLabel}
      intent="danger"
      onConfirm={() => {
        const leave = pending
        setPending(null)
        leave?.()
      }}
    />
  )
  return { confirm, navigate, dialog, dirty }
}

/**
 * Guards everything inside it while `dirty`: the browser's leave prompt, and
 * every Noodle link (through the router hook) asks before it goes. Put it
 * around the editor's page.
 */
export function LeaveGuard({ dirty, children, ...options }: LeaveGuardOptions & { dirty: boolean; children: ReactNode }) {
  const guard = useLeaveGuard(dirty, options)
  return (
    <NavigateProvider navigate={guard.navigate}>
      {children}
      {guard.dialog}
    </NavigateProvider>
  )
}
