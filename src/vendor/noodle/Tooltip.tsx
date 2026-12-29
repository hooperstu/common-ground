import { cloneElement, useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode, type Ref } from 'react'
import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip'
import { usePortalContainer } from './portal'

/** Wrap the app once so tooltips share a hover delay and skip it when moving between triggers. */
export function TooltipProvider({ children, delay = 400 }: { children: ReactNode; delay?: number }) {
  return <BaseTooltip.Provider delay={delay}>{children}</BaseTooltip.Provider>
}

/**
 * Hover or focus the child to show `content`. For a short hint only: never
 * put anything in a tooltip that can't be reached another way.
 */
export function Tooltip({ content, children, side = 'bottom' }: {
  content: ReactNode
  children: ReactElement<Record<string, unknown>>
  side?: 'top' | 'bottom' | 'left' | 'right'
}) {
  return (
    <BaseTooltip.Root>
      <BaseTooltip.Trigger render={children} />
      <BaseTooltip.Portal container={usePortalContainer()}>
        <BaseTooltip.Positioner side={side} sideOffset={6} className="z-(--layer-tooltip)">
          <BaseTooltip.Popup className="max-w-64 rounded-sm bg-surface-3 px-1.5 py-0.5 text-2xs text-fg shadow-elevation-2 transition-opacity duration-(--duration-fast) data-ending-style:opacity-0 data-starting-style:opacity-0">
            {content}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  )
}

/** What can take focus, so a cut text inside it shows its tip when it is focused (roving items included). */
const FOCUS_TARGET = [
  'a[href]', 'button', 'input', 'select', 'textarea', 'summary', '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"]):not([data-truncated-focus])',
  '[role="link"]', '[role="option"]', '[role="menuitem"]', '[role="menuitemradio"]', '[role="menuitemcheckbox"]', '[role="treeitem"]', '[role="tab"]', '[role="gridcell"][tabindex]', '[role="row"][tabindex]',
].join(',')

/** True when the element shows less than its text: cut at the end of its line, or after its last clamped line. */
export function isTextCut(el: HTMLElement): boolean {
  return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1
}

let sizes: ResizeObserver | undefined
const onResize = new WeakMap<Element, () => void>()
function watchSize(el: Element, fn: () => void) {
  if (typeof ResizeObserver === 'undefined') return () => {}
  sizes ??= new ResizeObserver((entries) => { for (const e of entries) onResize.get(e.target)?.() })
  onResize.set(el, fn)
  sizes.observe(el)
  return () => { sizes?.unobserve(el); onResize.delete(el) }
}

function focusVisible(el: Element) {
  try { return el.matches(':focus-visible') } catch { return true }
}

const HOVER_DELAY = 400
const CLOSE_DELAY = 120

/**
 * Wrap one element that cuts its text (`truncate`, `lines`, `line-clamp-*`).
 * When, and only when, the text is cut, hovering the element or focusing it
 * (or the link, button or item it sits in) shows the full text in a tooltip.
 * A cut text that sits in nothing focusable becomes a tab stop, so keyboard
 * users reach it too. Esc hides the tip; the pointer can move onto it.
 *
 * Text and Heading do this for you when `truncate` or `lines` is set; use
 * Truncated directly only around a part's own element.
 *
 *   <Truncated><dd className="min-w-0 truncate">{value}</dd></Truncated>
 */
export function Truncated({ children, content, side = 'bottom', disabled = false, host: hostSelector }: {
  children: ReactElement<Record<string, unknown>>
  /** The full text, when the element's own text is not it (default: the element's text). */
  content?: ReactNode
  side?: 'top' | 'bottom' | 'left' | 'right'
  /** No tip (the text is already in a tooltip or popup). */
  disabled?: boolean
  /**
   * For a cut text beside a link or button that is stretched over its whole row: that control, as a
   * selector looked up in the nearest list item. Hovering or focusing it shows this text's tip, and
   * the text is not a tab stop of its own (the stretched control lies over it, so it can't be hovered).
   */
  host?: string
}) {
  const [el, setEl] = useState<HTMLElement | null>(null)
  const [cut, setCut] = useState(false)
  const [ownStop, setOwnStop] = useState(false)
  const [open, setOpen] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const childRef = (children.props as { ref?: Ref<HTMLElement> }).ref
  const ref = useCallback((node: HTMLElement | null) => {
    setEl(node)
    if (typeof childRef === 'function') childRef(node)
    else if (childRef && typeof childRef === 'object') (childRef as { current: HTMLElement | null }).current = node
  }, [childRef])

  // Measure after every render (its text may have changed) and on every resize.
  useEffect(() => {
    if (!el || disabled) return
    const next = isTextCut(el)
    setCut((c) => (c === next ? c : next))
  })
  useEffect(() => {
    if (!el || disabled) return
    const measure = () => setCut(isTextCut(el))
    measure()
    return watchSize(el, measure)
  }, [el, disabled])

  // Where focus lands: the element itself, the control it sits in, or (none) the element as its own tab stop.
  useEffect(() => {
    if (!el) return
    const over = hostSelector ? el.closest('li, [role="listitem"], [role="row"]')?.querySelector<HTMLElement>(hostSelector) ?? null : null
    const host = over ?? (el.matches(FOCUS_TARGET) ? el : el.parentElement?.closest<HTMLElement>(FOCUS_TARGET) ?? null)
    const hovered = over ?? el
    setOwnStop(!host)
    const target = host ?? el
    const show = () => { clearTimeout(timer.current); if (focusVisible(target) && isTextCut(el)) { setCut(true); setOpen(true) } }
    const hide = () => { clearTimeout(timer.current); setOpen(false) }
    const enter = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      clearTimeout(timer.current)
      if (!isTextCut(el)) return
      setCut(true)
      timer.current = setTimeout(() => setOpen(true), HOVER_DELAY)
    }
    const leave = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(false), CLOSE_DELAY) }
    target.addEventListener('focus', show)
    target.addEventListener('blur', hide)
    hovered.addEventListener('pointerenter', enter)
    hovered.addEventListener('pointerleave', leave)
    return () => {
      clearTimeout(timer.current)
      target.removeEventListener('focus', show)
      target.removeEventListener('blur', hide)
      hovered.removeEventListener('pointerenter', enter)
      hovered.removeEventListener('pointerleave', leave)
    }
  }, [el, hostSelector])

  // Esc hides the tip first (and only the tip).
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }
    document.addEventListener('keydown', esc, true)
    return () => document.removeEventListener('keydown', esc, true)
  }, [open])

  const stop = ownStop && cut && !disabled
  const child = cloneElement(children, {
    ref,
    ...(stop ? { tabIndex: 0, 'data-truncated-focus': '' } : {}),
    'data-truncated': cut && !disabled ? '' : undefined,
  })
  const container = usePortalContainer()
  if (!open || !cut || disabled || !el) return child
  return (
    <>
      {child}
      <BaseTooltip.Root open onOpenChange={(o) => { if (!o) setOpen(false) }}>
        <BaseTooltip.Portal container={container}>
          <BaseTooltip.Positioner anchor={el} side={side} sideOffset={6} className="z-(--layer-tooltip)">
            <BaseTooltip.Popup
              aria-hidden
              data-truncated-tip=""
              onPointerEnter={() => clearTimeout(timer.current)}
              onPointerLeave={() => { timer.current = setTimeout(() => setOpen(false), CLOSE_DELAY) }}
              className="max-w-80 rounded-sm bg-surface-3 px-1.5 py-0.5 text-2xs wrap-anywhere whitespace-pre-wrap text-fg shadow-elevation-2 transition-opacity duration-(--duration-fast) data-ending-style:opacity-0 data-starting-style:opacity-0"
            >
              {content ?? el.textContent}
            </BaseTooltip.Popup>
          </BaseTooltip.Positioner>
        </BaseTooltip.Portal>
      </BaseTooltip.Root>
    </>
  )
}
