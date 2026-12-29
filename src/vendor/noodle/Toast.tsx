import { useCallback, useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { Toast as BaseToast } from '@base-ui/react/toast'
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react'
import clsx from 'clsx'
import { ACCENT, TEXT, type Intent } from './intent'

const ICON = { none: Info, primary: Info, info: Info, success: CircleCheck, warning: TriangleAlert, danger: CircleAlert }

const PHONE = '(max-width: 639px)'
const phone = () => typeof window !== 'undefined' && !!window.matchMedia?.(PHONE).matches
const watchPhone = (f: () => void) => {
  const q = window.matchMedia?.(PHONE)
  q?.addEventListener?.('change', f)
  return () => q?.removeEventListener?.('change', f)
}

/** Toasts on show: when each was raised, and how to close it. */
const shown = new Map<string, { at: number; close: () => void }>()
/** A toast raised this close to leaving a page is news about leaving ("Saved as a draft"): it stays. */
const JUST_NOW = 500

/** Old news doesn't follow a person to another page. Page calls it when its address changes. */
export function useToastsLeaveWithPage() {
  const path = typeof location === 'undefined' ? '' : location.pathname
  useEffect(() => {
    const here = location.pathname + location.hash
    return () => {
      if (location.pathname + location.hash === here) return // drawn again, not left
      for (const [id, t] of shown) if (Date.now() - t.at > JUST_NOW) { shown.delete(id); t.close() }
    }
  }, [path])
}

/** Wrap the app once. Renders the toast stack in the bottom-right corner: up to four, and on a phone only the newest. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const one = useSyncExternalStore(watchPhone, phone, () => false)
  return (
    <BaseToast.Provider timeout={5000} limit={one ? 1 : 4}>
      {children}
      <BaseToast.Portal>
        <BaseToast.Viewport className="fixed right-4 bottom-[calc(--spacing(8)+var(--toast-lift,0px))] z-(--layer-toast) flex w-80 flex-col-reverse gap-2 outline-none">
          <ToastList />
        </BaseToast.Viewport>
      </BaseToast.Portal>
    </BaseToast.Provider>
  )
}

function ToastList() {
  const { toasts } = BaseToast.useToastManager()
  return toasts.map((t) => {
    const intent = ((t.data as { intent?: Intent } | undefined)?.intent ?? 'none') as Intent
    const Icon = ICON[intent]
    return (
      <BaseToast.Root
        key={t.id}
        toast={t}
        className={clsx(
          'flex gap-2 rounded-md border-l-[3px] bg-surface-3 py-2 pr-1.5 pl-2.5 shadow-elevation-2',
          'transition-[opacity,translate] duration-(--duration-slow) data-starting-style:translate-y-2 data-starting-style:opacity-0 data-ending-style:opacity-0 data-limited:hidden',
          ACCENT[intent],
        )}
      >
        <Icon size={14} aria-hidden className={clsx('mt-0.5 shrink-0', TEXT[intent])} />
        <div className="min-w-0 flex-1">
          <BaseToast.Title className="font-semibold text-fg" />
          <BaseToast.Description className="text-fg-muted" />
          {t.actionProps && (
            <BaseToast.Action className="mt-1 rounded-sm text-2xs font-semibold text-primary-text hover:underline" />
          )}
        </div>
        <BaseToast.Close aria-label="Dismiss" className="flex size-5 shrink-0 items-center justify-center rounded-sm text-fg-muted hover:bg-surface-hover hover:text-fg">
          <X size={12} />
        </BaseToast.Close>
      </BaseToast.Root>
    )
  })
}

/**
 * Show a toast: brief news about something that just happened. Pass an
 * `action` for an undo or "view" link; anything that needs a decision
 * belongs in a dialog instead.
 */
export function useToast() {
  const { add, close } = BaseToast.useToastManager()
  // Stable across renders, so it's safe in effect dependencies.
  return useCallback((opts: { title: string; description?: string; intent?: Intent; action?: { label: string; onClick: () => void } }) => {
    const { action } = opts
    // The action (usually Undo) also dismisses its toast, so the old news doesn't linger.
    const id: string = add({
      title: opts.title,
      description: opts.description,
      data: { intent: opts.intent ?? 'none' },
      onRemove: () => void shown.delete(id),
      priority: opts.intent === 'danger' ? 'high' : 'low',
      actionProps: action ? { children: action.label, onClick: () => { close(id); action.onClick() } } : undefined,
    })
    shown.set(id, { at: Date.now(), close: () => close(id) })
    return id
  }, [add, close])
}
