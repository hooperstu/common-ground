import { Truncated } from './Tooltip'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode, type Ref } from 'react'
import { ChevronLeft, ChevronRight, Maximize2, Minimize2 } from 'lucide-react'
import clsx from 'clsx'
import { Button, IconButton } from './Button'
import { MarkingBanner } from './MarkingBanner'
import { Select } from './Overlays'
import { useBrand, useDensity, useTheme } from './theme'
import { PortalContainer } from './portal'

/* ---- Fullscreen API, standard first, WebKit prefix for older Safari ------- */

type WebkitDocument = Document & {
  webkitFullscreenEnabled?: boolean
  webkitFullscreenElement?: Element | null
  webkitExitFullscreen?: () => Promise<void> | void
}
type WebkitElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void }

const doc = () => (typeof document === 'undefined' ? null : (document as WebkitDocument))

function fullscreenEnabled() {
  const d = doc()
  if (!d) return false
  return !!(d.fullscreenEnabled ?? d.webkitFullscreenEnabled)
}
function fullscreenElement() {
  const d = doc()
  return d ? (d.fullscreenElement ?? d.webkitFullscreenElement ?? null) : null
}
async function enter(el: WebkitElement) {
  if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' })
  else await el.webkitRequestFullscreen?.()
}
async function exit() {
  const d = doc()
  if (!d || !fullscreenElement()) return
  if (d.exitFullscreen) await d.exitFullscreen()
  else await d.webkitExitFullscreen?.()
}

/** One section of a long document. */
export type DocumentSection = {
  /** Unique in the document; not 'whole', which means all of them. */
  id: string
  /** Its name in the list of sections: the words of its own heading. */
  label: string
  /** The section, with its heading. */
  content: ReactNode
}

export type DocumentFrameProps = {
  /** Accessible name of the scrolling body ("Report: Port throughput, week 48"). Required. */
  label: string
  /** The document. Scrolls inside the frame; flows in full in print. Not used with `sections`. */
  children?: ReactNode
  /**
   * A long document in named sections, read one at a time: a list to pick from ("Whole document" last), and
   * Previous and Next below. Paper always has the whole document.
   */
  sections?: readonly DocumentSection[]
  /** The section shown, by id, or 'whole'. Leave out to let the frame keep it, starting at the first. */
  section?: string
  onSectionChange?: (id: string) => void
  /** Header title, left. Truncates. */
  title?: ReactNode
  /** Beside the title in muted text: version, date, author. */
  meta?: ReactNode
  /** Right of the header, before the full-screen button: IconButtons, a Menu. */
  actions?: ReactNode
  /** Replaces title and meta with your own header content. Actions and the full-screen button still follow it. */
  header?: ReactNode
  /** Below the body: page count, source, last updated. */
  footer?: ReactNode
  /** Protective marking. Shows a MarkingBanner as the top and bottom bands, unless topBand/bottomBand are given. */
  marking?: string
  /** Caveats for the marking bands. */
  caveats?: ReactNode
  /** Band pinned to the top edge of the frame, above the header. Overrides the marking band. */
  topBand?: ReactNode
  /** Band pinned to the bottom edge of the frame, below the footer. Overrides the marking band. */
  bottomBand?: ReactNode
  /** Height of the frame on the page (number = px). The body scrolls inside it. Ignored in full screen and print. */
  height?: number | string
  /** Show the full-screen button (when the browser allows it). */
  allowFullscreen?: boolean
  /** Controlled full-screen state. Must be set from a user action (a click or key press): browsers refuse full screen otherwise. */
  fullscreen?: boolean
  /** Called whenever the frame enters or leaves full screen, including by Escape. */
  onFullscreenChange?: (fullscreen: boolean) => void
  /**
   * Give the body Noodle's content style (`.noodle-content`, FB-046) and its
   * print rules (FB-070): plain HTML inside (headings, tables, figures,
   * details, links) looks and prints like a Noodle report. Default true.
   * Set false when the body is your own components laid out with utilities
   * (a Notebook, a DataGrid) and the element styles would get in the way.
   */
  contentStyle?: boolean
  /**
   * Set the body in the reading size (16px / 12pt, the `reading` text role,
   * FB-152) rather than the 14px workspace body: the document is read end to
   * end. Applies with contentStyle. Default true.
   */
  reading?: boolean
  /** The frame element (the one that goes full screen). */
  ref?: Ref<HTMLDivElement>
  className?: string
  bodyClassName?: string
}

/**
 * A framed document viewer: a bordered region whose body scrolls, with a
 * header (title, version, actions), a footer, optional bands pinned to the top
 * and bottom edge (a protective marking), and a full-screen mode.
 *
 * Full screen uses the Fullscreen API on the frame element. The frame carries
 * the page's theme, density and brand attributes and its own opaque background while
 * it is full screen, so it keeps Noodle's styling; its ::backdrop is painted
 * surface-0. The button is hidden where full screen isn't available (iPhone
 * Safari, iframes without allow="fullscreen"). Escape exits (browser default).
 *
 * The body carries `.noodle-content` (opt out with contentStyle={false}), so
 * plain report HTML gets Noodle's content style and the report print rules
 * in base.css (FB-070; the contract is in TOKENS-CONTRACT.md).
 *
 * In print the frame drops its height and scroll, so the whole document
 * prints; MarkingBanner bands become fixed to the page edge and repeat.
 */
export function DocumentFrame({
  label, children, sections, section: sectionProp, onSectionChange, title, meta, actions, header, footer, marking, caveats, topBand, bottomBand,
  height = 480, allowFullscreen = true, fullscreen: fullscreenProp, onFullscreenChange, contentStyle = true, reading = true, ref, className, bodyClassName,
}: DocumentFrameProps) {
  const frameRef = useRef<HTMLDivElement | null>(null)
  // The frame as state too: popups render inside it while it is full screen.
  const [frameEl, setFrameEl] = useState<HTMLDivElement | null>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [canFullscreen, setCanFullscreen] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [theme] = useTheme()
  const [density] = useDensity()
  const [brand] = useBrand()
  const [inherited, setInherited] = useState<{ theme?: string; density?: string; brand?: string }>({})
  const changeRef = useRef(onFullscreenChange)
  changeRef.current = onFullscreenChange
  const stateRef = useRef(false)

  const setRefs = useCallback(
    (el: HTMLDivElement | null) => {
      frameRef.current = el
      setFrameEl(el)
      if (typeof ref === 'function') return ref(el)
      if (ref) ref.current = el
    },
    [ref],
  )

  useEffect(() => setCanFullscreen(fullscreenEnabled()), [])

  // Follow the real state: our button, Escape, F11, or another element taking over.
  useEffect(() => {
    const d = doc()
    if (!d) return
    const sync = () => {
      const now = !!frameRef.current && fullscreenElement() === frameRef.current
      if (now === stateRef.current) return
      stateRef.current = now
      setIsFullscreen(now)
      changeRef.current?.(now)
    }
    d.addEventListener('fullscreenchange', sync)
    d.addEventListener('webkitfullscreenchange', sync)
    return () => {
      d.removeEventListener('fullscreenchange', sync)
      d.removeEventListener('webkitfullscreenchange', sync)
      // Unmounting while full screen: leave it, so the page isn't stuck black.
      if (stateRef.current) void exit().catch(() => {})
    }
  }, [])

  // While full screen, copy theme, density and brand from the nearest ancestor that sets them (normally <html>),
  // so the frame matches selectors on those attributes itself, and follows changes made while it is open.
  useEffect(() => {
    if (!isFullscreen || !frameRef.current) return
    const from = (attr: 'theme' | 'density' | 'brand') => (frameRef.current?.parentElement?.closest(`[data-${attr}]`) as HTMLElement | null)?.dataset[attr]
    setInherited({ theme: from('theme') ?? theme, density: from('density') ?? density, brand: from('brand') ?? brand })
  }, [isFullscreen, theme, density, brand])

  // Focus must be inside the frame while it is full screen: anything outside can't be seen.
  useEffect(() => {
    if (isFullscreen && frameRef.current && !frameRef.current.contains(document.activeElement)) bodyRef.current?.focus()
  }, [isFullscreen])

  const request = useCallback(async (on: boolean) => {
    const el = frameRef.current
    if (!el) return
    try {
      if (on) {
        if (fullscreenElement() !== el) await enter(el)
      } else if (fullscreenElement() === el) {
        await exit()
      }
    } catch {
      // Refused (no user activation, permissions policy): report the real state.
      changeRef.current?.(fullscreenElement() === el)
    }
  }, [])

  // Controlled: move the real state to the prop.
  useEffect(() => {
    if (fullscreenProp === undefined || !canFullscreen) return
    if (fullscreenProp !== isFullscreen) void request(fullscreenProp)
    // Only when the prop changes; the real state reports back through onFullscreenChange.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullscreenProp, canFullscreen])

  const [ownSection, setOwnSection] = useState<string>()
  const wanted = sectionProp ?? ownSection
  const whole = wanted === 'whole'
  // An id that isn't there (an old link, a section since removed) shows the first section.
  const at = sections && !whole ? Math.max(0, sections.findIndex((s) => s.id === wanted)) : -1
  const shown = sections?.[at]
  const pick = (id: string) => {
    setOwnSection(id)
    onSectionChange?.(id)
  }
  // A section opens at its top, also where the page scrolls and not the frame.
  const showing = sections && (shown?.id ?? 'whole')
  const lastShown = useRef(showing)
  useLayoutEffect(() => {
    if (lastShown.current === showing) return
    lastShown.current = showing
    const body = bodyRef.current
    if (!body) return
    body.scrollTop = 0
    if (body.getBoundingClientRect().top < 0) body.scrollIntoView?.({ block: 'start' })
  }, [showing])
  const step = (to: DocumentSection) => {
    pick(to.id)
    // The button may go (there is no Next on the last section), and reading goes on in the body.
    bodyRef.current?.focus({ preventScroll: true })
  }
  /** A link to something in a section that isn't shown opens that section; the browser then goes to it. */
  const followInside = (e: MouseEvent) => {
    const href = (e.target as Element).closest?.('a')?.getAttribute('href')
    if (!shown || !href?.startsWith('#') || href.length < 2) return
    let id = href.slice(1)
    try { id = decodeURIComponent(id) } catch { /* not encoded */ }
    const target = document.getElementById(id)
    const inside = target && bodyRef.current?.contains(target) ? target.closest<HTMLElement>('[data-document-section]')?.dataset.documentSection : undefined
    if (inside && inside !== shown.id) pick(inside)
  }

  const showToggle = allowFullscreen && canFullscreen
  const hasHeader = !!(header || title || meta || actions || showToggle)
  const top = topBand ?? (marking ? <MarkingBanner marking={marking} caveats={caveats} sticky={false} /> : null)
  const bottom = bottomBand ?? (marking ? <MarkingBanner marking={marking} caveats={caveats} position="bottom" sticky={false} /> : null)

  return (
    <PortalContainer.Provider value={isFullscreen ? frameEl : null}>
    <div
      ref={setRefs}
      data-document-frame=""
      data-fullscreen={isFullscreen || undefined}
      data-theme={isFullscreen ? inherited.theme : undefined}
      data-density={isFullscreen ? inherited.density : undefined}
      data-brand={isFullscreen ? inherited.brand : undefined}
      style={{ '--document-frame-height': typeof height === 'number' ? `${height}px` : height } as CSSProperties}
      className={clsx(
        'flex min-w-0 flex-col overflow-hidden bg-surface-1 font-sans text-xs text-fg',
        // The UA sheet sizes a full-screen element to the viewport; paint everything behind it in tokens too.
        'backdrop:bg-surface-0',
        isFullscreen ? 'size-full' : 'h-(--document-frame-height) rounded-sm border border-line',
        // Print: no frame height or scroll, so nothing is clipped.
        'print:h-auto print:overflow-visible print:rounded-none print:border-0',
        className,
      )}
    >
      {top && <div className="shrink-0">{top}</div>}
      {hasHeader && (
        <header className="flex min-h-header shrink-0 items-center gap-2 border-b border-line bg-surface-1 px-2">
          <div className="flex min-w-0 flex-1 items-baseline gap-2">
            {header ?? (
              <>
                {title && <Truncated><h2 className="min-w-0 truncate text-xs font-semibold text-fg">{title}</h2></Truncated>}
                {meta && <Truncated><span className="min-w-0 shrink-[99] truncate text-2xs text-fg-muted">{meta}</span></Truncated>}
              </>
            )}
          </div>
          {(actions || showToggle) && (
            <div className="flex shrink-0 items-center gap-1 print:hidden">
              {actions}
              {showToggle && (
                <IconButton
                  size="sm"
                  icon={isFullscreen ? Minimize2 : Maximize2}
                  label={isFullscreen ? 'Exit full screen' : 'Full screen'}
                  onClick={() => void request(!isFullscreen)}
                />
              )}
            </div>
          )}
        </header>
      )}
      {sections && (
        <div className="flex min-h-bar shrink-0 items-center gap-2 border-b border-line bg-surface-1 px-2 py-1 print:hidden">
          <span aria-hidden className="text-2xs font-medium text-fg-muted">Section</span>
          <Select
            label="Section"
            className="min-w-0"
            items={[...sections.map((s) => ({ value: s.id, label: s.label })), { value: 'whole', label: 'Whole document' }]}
            value={shown?.id ?? 'whole'}
            onValueChange={pick}
          />
        </div>
      )}
      <div
        ref={bodyRef}
        role="region"
        aria-label={shown ? `${label}: ${shown.label}` : label}
        onClick={sections && followInside}
        tabIndex={0}
        data-reading={(contentStyle && reading) || undefined}
        className={clsx(
          'relative min-h-0 flex-1 overflow-auto overscroll-contain bg-surface-1',
          'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
          'print:overflow-visible',
          contentStyle && 'noodle-content',
          bodyClassName,
        )}
      >
        {sections
          ? sections.map((s) => (
            <div
              key={s.id}
              data-document-section={s.id}
              // Not shown, but laid out at full width: a chart in it is ready for paper.
              className={clsx(shown && shown !== s && 'invisible relative h-0 overflow-hidden print:visible print:h-auto print:overflow-visible')}
            >
              {s.content}
            </div>
          ))
          : children}
      </div>
      {sections && shown && sections.length > 1 && (
        <nav aria-label="Sections" className="flex shrink-0 gap-2 border-t border-line bg-surface-1 px-2 py-1.5 print:hidden">
          {at > 0 && <Button size="sm" variant="secondary" icon={ChevronLeft} className="min-w-0" onClick={() => step(sections[at - 1])}><Truncated><span className="truncate">Previous: {sections[at - 1].label}</span></Truncated></Button>}
          {at < sections.length - 1 && <Button size="sm" variant="secondary" rightIcon={ChevronRight} className="ml-auto min-w-0" onClick={() => step(sections[at + 1])}><Truncated><span className="truncate">Next: {sections[at + 1].label}</span></Truncated></Button>}
        </nav>
      )}
      {footer && (
        <footer className="flex min-h-header shrink-0 items-center gap-2 border-t border-line bg-surface-1 px-2 text-2xs text-fg-muted">
          {footer}
        </footer>
      )}
      {bottom && <div className="shrink-0">{bottom}</div>}
    </div>
    </PortalContainer.Provider>
  )
}
