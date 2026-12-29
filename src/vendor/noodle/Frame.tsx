import { useCallback, useEffect, useMemo, useRef, useState, type HTMLAttributeReferrerPolicy, type ReactNode, type Ref } from 'react'
import { FileWarning, RotateCw } from 'lucide-react'
import clsx from 'clsx'
import { Spinner } from './Spinner'
import { NonIdealState } from './Callout'
import { Button } from './Button'

/** The message a framed page posts to its parent to size the frame. */
export type FrameHeightMessage = { type: 'noodle:height'; height: number }

function originOf(src: string) {
  try {
    return new URL(src, window.location.href).origin
  } catch {
    return null
  }
}

/**
 * Content from another origin (rendered outputs, report pages) in an iframe
 * with Noodle chrome: a border, a spinner while it loads, and a NonIdealState
 * with Retry if it doesn't.
 *
 * Auto-height: the framed page posts `{ type: 'noodle:height', height }` to
 * its parent (e.g. from a ResizeObserver on its body). Messages are accepted
 * only from this frame's window and from the origin of `src` (or "null" when
 * the sandbox drops allow-same-origin, which makes the frame's origin opaque).
 */
export function Frame({
  src, srcDoc, frameRef, title, sandbox = 'allow-scripts', allow, referrerPolicy = 'no-referrer',
  height = 320, autoHeight = true, maxHeight, timeout = 15000, error: errorProp, errorAction, className,
}: {
  /** The page to show. Give src or srcDoc. */
  src?: string
  /**
   * The page's HTML itself (an analyst's custom view), shown from a string.
   * With the default sandbox its origin is opaque, so its scripts can't reach
   * the app; never add allow-same-origin to srcDoc with allow-scripts (it
   * would run as the app). The app's CSP still applies to it.
   */
  srcDoc?: string
  /** The iframe element, to postMessage to the framed page. */
  frameRef?: Ref<HTMLIFrameElement>
  /** Required: names the frame for screen readers ("Output of cell 4: revenue by region"). */
  title: string
  /**
   * Passed straight to the iframe's sandbox. Default 'allow-scripts': the
   * frame's origin is opaque, so its scripts can't reach the app. Add
   * allow-same-origin only for content on another origin that needs its own
   * cookies or storage; never with allow-scripts for content from the app's
   * own origin (it could remove its own sandbox). Pass '' for the strictest.
   */
  sandbox?: string
  /** Permissions policy, passed to the iframe's allow. */
  allow?: string
  referrerPolicy?: HTMLAttributeReferrerPolicy
  /** Height in px before (or without) auto-height; also the minimum. */
  height?: number
  /** Follow `noodle:height` messages from the framed page. */
  autoHeight?: boolean
  /** Cap for auto-height, in px. Beyond it the frame scrolls inside. */
  maxHeight?: number
  /** Ms to wait for the load event before showing the error state. 0 to wait forever. */
  timeout?: number
  /** Show the error state now (e.g. your own fetch said 404). A string is used as its description. */
  error?: boolean | string
  /** Extra action in the error state, next to Retry (e.g. "Open in new tab"). */
  errorAction?: ReactNode
  className?: string
}) {
  const ref = useRef<HTMLIFrameElement | null>(null)
  const setFrame = useCallback((el: HTMLIFrameElement | null) => {
    ref.current = el
    if (typeof frameRef === 'function') frameRef(el)
    else if (frameRef) (frameRef as { current: HTMLIFrameElement | null }).current = el
  }, [frameRef])
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [attempt, setAttempt] = useState(0)
  const [contentHeight, setContentHeight] = useState<number | null>(null)
  // srcdoc content inherits the app's origin unless the sandbox makes it opaque.
  const expected = useMemo(() => (srcDoc !== undefined ? window.location.origin : src ? originOf(src) : null), [src, srcDoc])
  const opaque = !/\ballow-same-origin\b/.test(sandbox)
  // Scripts plus same-origin on content from the app's own origin (blob: URLs and srcdoc included) can escape the sandbox.
  const escapable = !opaque && /\ballow-scripts\b/.test(sandbox) && expected === window.location.origin
  useEffect(() => {
    if (escapable && import.meta.env?.DEV) console.warn(`Frame "${title}": sandbox "${sandbox}" on content from this app's own origin lets the framed page remove its sandbox. Drop allow-same-origin.`)
  }, [escapable, sandbox, title])

  // New src or retry: start over.
  useEffect(() => {
    setState('loading')
    setContentHeight(null)
    if (!timeout) return
    const t = setTimeout(() => setState((s) => (s === 'loading' ? 'failed' : s)), timeout)
    return () => clearTimeout(t)
  }, [src, srcDoc, attempt, timeout])

  useEffect(() => {
    if (!autoHeight) return
    const onMessage = (e: MessageEvent) => {
      if (!ref.current || e.source !== ref.current.contentWindow) return
      if (e.origin !== expected && !(opaque && e.origin === 'null')) return
      const d = e.data as Partial<FrameHeightMessage> | null
      if (!d || d.type !== 'noodle:height' || typeof d.height !== 'number' || !Number.isFinite(d.height)) return
      setContentHeight(Math.max(0, Math.ceil(d.height)))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [autoHeight, expected, opaque])

  const failed = !!errorProp || state === 'failed'
  const h = Math.min(Math.max(contentHeight ?? height, height), maxHeight ?? Infinity)

  return (
    <div
      className={clsx('relative min-w-0 overflow-hidden rounded-sm border border-line bg-surface-1', className)}
      style={{ height: failed ? Math.max(height, 200) : h }}
    >
      {failed ? (
        <NonIdealState
          icon={FileWarning}
          title="Couldn't load this content"
          description={typeof errorProp === 'string' ? errorProp : `${title} didn't load. Check your connection, or try again.`}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="secondary" icon={RotateCw} onClick={() => setAttempt((a) => a + 1)}>Retry</Button>
              {errorAction}
            </div>
          }
        />
      ) : (
        <>
          <iframe
            key={attempt}
            ref={setFrame}
            src={srcDoc !== undefined ? undefined : src}
            srcDoc={srcDoc}
            title={title}
            sandbox={sandbox}
            allow={allow}
            referrerPolicy={referrerPolicy}
            onLoad={() => setState('ready')}
            onError={() => setState('failed')}
            aria-busy={state === 'loading' || undefined}
            className={clsx('block size-full border-0 bg-surface-1 transition-opacity duration-(--duration-base)', state === 'loading' && 'opacity-0')}
          />
          {state === 'loading' && (
            <div className="absolute inset-0 flex items-center justify-center text-fg-muted">
              <Spinner size={20} label={`Loading ${title}`} />
            </div>
          )}
        </>
      )}
    </div>
  )
}
