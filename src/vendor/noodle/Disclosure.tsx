/**
 * Disclosure (FB-065): a section whose body folds away under its title. It is
 * a real <details>/<summary>, so it works without JavaScript, the browser's
 * find-in-page opens it, and the print foundation (print.tsx) unfolds it.
 *
 *   - open on paper: it opens itself on the browser's beforeprint (whatever
 *     started the print) and folds again on afterprint; base.css also prints
 *     a closed one's body open where the browser supports ::details-content
 *   - an anchor: give it an `id`, and it opens when the address's #fragment
 *     names it or something inside it. A hash-routed app calls
 *     openDisclosure(id) instead.
 *   - DisclosureGroup adds Expand all / Collapse all for the disclosures
 *     inside it.
 */
import {
  createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState,
  type ReactNode, type SyntheticEvent,
} from 'react'
import { ChevronRight, ChevronsDownUp, ChevronsUpDown } from 'lucide-react'
import clsx from 'clsx'
import { Button } from './Button'

/** Set on a <details> opened only for printing (the same mark print.tsx uses). */
const PRINT_OPENED = 'data-print-opened'
/** Event openDisclosure sends to a Disclosure's <details>. */
const OPEN_EVENT = 'noodle-disclosure-open'

export type DisclosureProps = {
  /** What the section is about. Plain text or inline content: nothing focusable, it sits inside the summary. */
  title: ReactNode
  /** Quiet text after the title: "3 checks", "updated 2 Dec". */
  meta?: ReactNode
  /** A count shown as a small number after the title (findings, rows). */
  count?: number
  /** Controlled open state, with onOpenChange. */
  open?: boolean
  /** Initial open state (uncontrolled). */
  defaultOpen?: boolean
  /** The reader opened or closed it (also Expand all, a matching #fragment, openDisclosure). */
  onOpenChange?: (open: boolean) => void
  /** Anchor id on the <details>: a link to #id opens it. */
  id?: string
  children: ReactNode
  /** Layout only. */
  className?: string
}

type GroupCtx = {
  command: { open: boolean; n: number }
  report: (key: string, open: boolean | null) => void
}
const GroupContext = createContext<GroupCtx | null>(null)

/** A collapsible section: a title the reader clicks (or Enter / Space) to show or hide its body. */
export function Disclosure({ title, meta, count, open: openProp, defaultOpen = false, onOpenChange, id, children, className }: DisclosureProps) {
  const ref = useRef<HTMLDetailsElement>(null)
  const controlled = openProp !== undefined
  const [inner, setInner] = useState(defaultOpen)
  const open = controlled ? openProp : inner
  const openRef = useRef(open)
  openRef.current = open

  const change = useCallback((next: boolean) => {
    if (next === openRef.current) return
    if (!controlled) setInner(next)
    onOpenChange?.(next)
  }, [controlled, onOpenChange])
  const changeRef = useRef(change)
  changeRef.current = change

  const onToggle = (e: SyntheticEvent<HTMLDetailsElement>) => {
    const d = e.currentTarget
    if (d.hasAttribute(PRINT_OPENED)) return
    const next = d.open
    if (next === openRef.current) return
    // Controlled: show the parent's answer, not the browser's guess.
    if (controlled) d.open = openRef.current
    change(next)
  }

  // Open on paper, fold again after.
  useEffect(() => {
    const before = () => {
      const d = ref.current
      if (d && !d.open) {
        d.setAttribute(PRINT_OPENED, '')
        d.open = true
      }
    }
    const after = () => {
      const d = ref.current
      if (d?.hasAttribute(PRINT_OPENED)) {
        d.open = false
        d.removeAttribute(PRINT_OPENED)
      }
    }
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [])

  // Open for a #fragment naming it or something inside it, and for openDisclosure.
  useEffect(() => {
    const d = ref.current
    if (!d) return
    const fromHash = () => {
      const h = safeDecode(window.location.hash.slice(1))
      if (!h) return
      const target = document.getElementById(h)
      if (target && d.contains(target)) changeRef.current(true)
    }
    const fromCall = () => changeRef.current(true)
    fromHash()
    window.addEventListener('hashchange', fromHash)
    d.addEventListener(OPEN_EVENT, fromCall)
    return () => {
      window.removeEventListener('hashchange', fromHash)
      d.removeEventListener(OPEN_EVENT, fromCall)
    }
  }, [])

  // In a group: report the state, and follow Expand all / Collapse all.
  const group = useContext(GroupContext)
  const key = useId()
  const report = group?.report
  useEffect(() => {
    report?.(key, open)
  }, [report, key, open])
  useEffect(() => () => report?.(key, null), [report, key])
  const n = group?.command.n ?? 0
  const lastN = useRef(n)
  useEffect(() => {
    if (!group || n === lastN.current) return
    lastN.current = n
    changeRef.current(group.command.open)
  }, [group, n])

  return (
    <details
      ref={ref}
      id={id}
      open={open}
      onToggle={onToggle}
      data-disclosure=""
      className={clsx('group/disclosure scroll-mt-4 rounded-md border border-line bg-surface-1', className)}
    >
      <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-md px-3 py-1.5 text-fg select-none hover:bg-surface-hover [&::-webkit-details-marker]:hidden">
        <ChevronRight size={14} aria-hidden className="shrink-0 text-fg-muted transition-transform duration-(--duration-fast) group-open/disclosure:rotate-90 motion-reduce:transition-none" />
        <span className="min-w-0 flex-1 font-medium">{title}</span>
        {count !== undefined && (
          <span className="shrink-0 rounded-full bg-surface-2 px-1.5 text-xs text-fg-muted tabular-nums">{count}</span>
        )}
        {meta != null && <span className="shrink-0 text-xs text-fg-muted">{meta}</span>}
      </summary>
      <div className="border-t border-line px-3 py-2">{children}</div>
    </details>
  )
}

/**
 * Disclosures that belong together, with one button above them: Expand all
 * while any is closed, Collapse all once all are open (one button, so focus
 * stays on it). Hidden on paper, where everything prints open anyway.
 */
export function DisclosureGroup({ label, children, actions = true, className }: {
  /** Names the group for assistive technology ("Report details"). */
  label: string
  children: ReactNode
  /** Show the Expand all / Collapse all button. Default true. */
  actions?: boolean
  /** Layout only. */
  className?: string
}) {
  const [command, setCommand] = useState({ open: false, n: 0 })
  const [states, setStates] = useState<Record<string, boolean>>({})
  const report = useCallback((key: string, open: boolean | null) => {
    setStates((s) => {
      if (open === null) {
        if (!(key in s)) return s
        const rest = { ...s }
        delete rest[key]
        return rest
      }
      return s[key] === open ? s : { ...s, [key]: open }
    })
  }, [])
  const ctx = useMemo(() => ({ command, report }), [command, report])
  const values = Object.values(states)
  const allOpen = values.length > 0 && values.every(Boolean)
  return (
    <div role="group" aria-label={label} className={clsx('flex flex-col gap-2', className)}>
      {actions && (
        <div className="flex justify-end" data-print="hide">
          <Button size="sm" variant="secondary" icon={allOpen ? ChevronsDownUp : ChevronsUpDown} onClick={() => setCommand((c) => ({ open: !allOpen, n: c.n + 1 }))}>
            {allOpen ? 'Collapse all' : 'Expand all'}
          </Button>
        </div>
      )}
      <GroupContext.Provider value={ctx}>{children}</GroupContext.Provider>
    </div>
  )
}

/**
 * Open the Disclosure with this id (or the one holding the element with this
 * id), scroll it into view and focus its title. For apps whose router owns
 * the #fragment. Returns false when there is no such element.
 */
export function openDisclosure(id: string): boolean {
  const target = document.getElementById(id)
  if (!target) return false
  const d = target.closest<HTMLDetailsElement>('details[data-disclosure]')
  if (!d) return false
  d.dispatchEvent(new Event(OPEN_EVENT))
  // Nested: open the outer ones too.
  let outer = d.parentElement?.closest<HTMLDetailsElement>('details[data-disclosure]')
  while (outer) {
    outer.dispatchEvent(new Event(OPEN_EVENT))
    outer = outer.parentElement?.closest<HTMLDetailsElement>('details[data-disclosure]')
  }
  target.scrollIntoView?.({ block: 'start' })
  ;(target === d ? d.querySelector('summary') : target)?.focus?.({ preventScroll: true })
  return true
}

function safeDecode(s: string) {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}
