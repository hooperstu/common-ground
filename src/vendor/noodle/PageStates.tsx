/**
 * Security-aware page states: the words and screens for "it isn't there",
 * "you can't", "it broke", "it's down", "planned maintenance", "your access
 * has ended" and "confirm it's you".
 *
 * The rules they keep:
 * - A hidden or forbidden thing reads exactly like a missing one: "Page not
 *   found". A 403 is shown as a 404 unless the app says the person may know
 *   it exists (`forbidden="refused"`): something they can already see but may
 *   not open or change. Nothing on screen says "forbidden" or shows a status
 *   code, so the two can't be told apart.
 * - No words here tell anyone to ask for access (FB-250): where access is only
 *   granted, asking leads nowhere, and it confirms the thing exists.
 * - Refusals use fixed words (PROBLEM_WORDS, ACCESS_ENDED_WORDS,
 *   STEP_UP_WORDS). An app with its own ruled words passes them in `words`;
 *   it never builds them from server messages.
 * - Nothing refreshes by itself (WCAG 2.2.1): a person presses "Check again".
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertDialog } from '@base-ui/react/alert-dialog'
import { CircleAlert, CloudOff, Fingerprint, Timer, Lock, SearchX, UserX, Wrench, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { Button } from './Button'
import { Callout, NonIdealState } from './Callout'
import { Dialog } from './Overlays'
import { Spinner } from './Spinner'
import { usePortalContainer } from './portal'
import { ACCENT, TEXT } from './intent'

/* ---- Problems ------------------------------------------------------------ */

/** What went wrong, in the person's terms. A 403 becomes 'not-found' unless the app allows 'refused'. */
export type ProblemKind = 'not-found' | 'refused' | 'error' | 'unavailable'

/**
 * A title and a sentence or two. An empty description shows the title alone: for an app whose
 * rule is to say only the title.
 */
export type StateWords = { title: string; description: string }

/** The fixed words for a whole page. Pass your own ruled words in `words` rather than editing these. */
export const PROBLEM_WORDS: Record<ProblemKind, StateWords> = {
  'not-found': {
    title: 'Page not found',
    description: 'If you typed the address, check it is right. If you followed a link, it may be out of date.',
  },
  refused: {
    title: "You can't open this",
    description: "Your access doesn't include it.",
  },
  error: {
    title: 'Something went wrong',
    description: "It's not something you did. Try again in a moment, and if it keeps happening, contact support.",
  },
  unavailable: {
    title: 'Service unavailable',
    description: "The service isn't working at the moment. Check again in a few minutes.",
  },
}

/** The fixed words inside a panel, where the page around it still works. */
export const PANEL_PROBLEM_WORDS: Record<ProblemKind, StateWords> = {
  'not-found': { title: 'Not found', description: "It doesn't exist, or the link to it is out of date." },
  refused: PROBLEM_WORDS.refused,
  error: { title: "Couldn't load this", description: 'Try again in a moment. If it keeps happening, contact support.' },
  unavailable: { title: 'Service unavailable', description: 'Check again in a few minutes.' },
}

const PROBLEM_ICON: Record<ProblemKind, LucideIcon> = { 'not-found': SearchX, refused: Lock, error: CircleAlert, unavailable: CloudOff }

/**
 * The kind of problem for an HTTP status. 404 and 410 are not found; 403 is
 * not found too, unless `forbidden` is 'refused' (the person may know it
 * exists, e.g. an action they can see but not take); 503 is unavailable;
 * anything else is an error.
 */
export function problemKind(status: number, forbidden: 'not-found' | 'refused' = 'not-found'): ProblemKind {
  if (status === 404 || status === 410) return 'not-found'
  if (status === 403) return forbidden
  if (status === 503) return 'unavailable'
  return 'error'
}

function Reference({ id }: { id: string }) {
  return (
    <p className="text-2xs text-fg-muted">
      Give support this reference: <code className="rounded-sm bg-surface-2 px-1 font-mono text-fg select-all">{id}</code>
    </p>
  )
}

export type ErrorPageProps = {
  /** The HTTP status (404, 403, 500, 503…). Ignored when `kind` is given. */
  status?: number
  /** The problem, when you know it without a status. */
  kind?: ProblemKind
  /** How a 403 shows: 'not-found' (default, the same page as a 404) or 'refused'. */
  forbidden?: 'not-found' | 'refused'
  /** The request id for support, shown on errors and outages. */
  requestId?: string
  /** Your own ruled words for this kind. */
  words?: Partial<StateWords>
  /** Try the request again: "Try again" on an error, "Check again" when unavailable. Never automatic. */
  onRetry?: () => void
  /** Where to go instead: a link or button ("Go to the library"). */
  action?: ReactNode
  /** The heading level: 1 on a page of its own (default), 2 inside one. */
  level?: 1 | 2
  className?: string
}

/**
 * A whole page for a problem: not found (404, and 403 by default), refused,
 * something went wrong (500, with the request id) and unavailable (503).
 * Fixed words, no status codes on screen, and "Check again" instead of a
 * refresh.
 */
export function ErrorPage({ status, kind: kindProp, forbidden = 'not-found', requestId, words, onRetry, action, level = 1, className }: ErrorPageProps) {
  const kind = kindProp ?? problemKind(status ?? 500, forbidden)
  const w = { ...PROBLEM_WORDS[kind], ...words }
  const Icon = PROBLEM_ICON[kind]
  const H = level === 1 ? 'h1' : 'h2'
  const retry = kind === 'error' || kind === 'unavailable' ? onRetry : undefined
  return (
    <div className={clsx('flex min-h-64 flex-1 flex-col items-center justify-center gap-3 px-4 py-12 text-center', className)}>
      <Icon size={40} strokeWidth={1.5} aria-hidden className="text-fg-subtle" />
      <H className="text-lg font-semibold text-fg">{w.title}</H>
      {w.description && <p className="max-w-md text-xs text-fg-muted">{w.description}</p>}
      {requestId && (kind === 'error' || kind === 'unavailable') && <Reference id={requestId} />}
      {(retry || action) && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          {retry && <Button variant="secondary" onClick={retry}>{kind === 'unavailable' ? 'Check again' : 'Try again'}</Button>}
          {action}
        </div>
      )}
    </div>
  )
}

/* ---- ResourceState ------------------------------------------------------- */

/** Something a page loads: loading, ready with its data, or failed with the status and request id. */
export type Resource<T> =
  | { state: 'loading' }
  | { state: 'ready'; data: T }
  | { state: 'error'; status?: number; kind?: ProblemKind; message?: string; requestId?: string }

export type ResourceStateProps<T> = {
  resource: Resource<T>
  /** What is loading, as a phrase: "this dataset", "your notifications". Used in "Loading …" and "Couldn't load …". Default "this". */
  what?: string
  /** 'panel' (default) fills its panel; 'page' shows the full ErrorPage with an h1. */
  scope?: 'panel' | 'page'
  /** How a 403 shows: 'not-found' (default) or 'refused'. */
  forbidden?: 'not-found' | 'refused'
  /** Your own ruled words, per kind. */
  words?: Partial<Record<ProblemKind, Partial<StateWords>>>
  /** Load again: the "Try again" or "Check again" button. Never automatic. */
  onRetry?: () => void
  /** Where to go instead, on a page-scope problem. */
  action?: ReactNode
  /** Replace the spinner while loading. */
  loading?: ReactNode
  /** The content, given the data once it is ready. */
  children: (data: T) => ReactNode
}

/**
 * Renders a loaded thing's states the same way on every page: a spinner while
 * loading, the fixed not-found, refused, error and unavailable states, and
 * the children once ready. A 403 reads as not found unless you say otherwise.
 */
export function ResourceState<T>({ resource: r, what = 'this', scope = 'panel', forbidden = 'not-found', words, onRetry, action, loading, children }: ResourceStateProps<T>) {
  if (r.state === 'loading') {
    return (
      loading ?? (
        <div className="flex h-full min-h-32 items-center justify-center text-fg-muted">
          <Spinner label={`Loading ${what}`} />
        </div>
      )
    )
  }
  if (r.state === 'ready') return <>{children(r.data)}</>

  const kind = r.kind === 'refused' && forbidden === 'not-found' ? 'not-found' : (r.kind ?? problemKind(r.status ?? 500, forbidden))
  if (scope === 'page') return <ErrorPage kind={kind} requestId={r.requestId} words={words?.[kind]} onRetry={onRetry} action={action} />

  const base = kind === 'error' ? { ...PANEL_PROBLEM_WORDS.error, title: `Couldn't load ${what}` } : PANEL_PROBLEM_WORDS[kind]
  const w = { ...base, ...words?.[kind] }
  const retry = kind === 'error' || kind === 'unavailable' ? onRetry : undefined
  return (
    <NonIdealState
      icon={PROBLEM_ICON[kind]}
      title={w.title}
      description={
        w.description || (kind === 'error' && r.message) || (r.requestId && (kind === 'error' || kind === 'unavailable')) ? (
          <>
            {w.description}
            {kind === 'error' && r.message && <span className="mt-1 block font-mono text-2xs break-words">{r.message}</span>}
            {r.requestId && (kind === 'error' || kind === 'unavailable') && <span className="mt-2 block"><Reference id={r.requestId} /></span>}
          </>
        ) : undefined
      }
      action={retry && <Button variant="secondary" onClick={retry}>{kind === 'unavailable' ? 'Check again' : 'Try again'}</Button>}
      className="min-h-32"
    />
  )
}

/* ---- MaintenanceBanner --------------------------------------------------- */

/**
 * A full-width notice of maintenance, for AppShell's `banner` (under the
 * marking). 'planned' says when it will happen; 'now' says it is under way
 * and what doesn't work. Words and icon, never colour alone.
 */
export function MaintenanceBanner({ state = 'planned', title, children, action, className }: {
  /** 'planned' (default): coming up. 'now': under way, some things don't work. */
  state?: 'planned' | 'now'
  /** Default "Planned maintenance" or "Maintenance under way". */
  title?: string
  /** What and when, as text the app writes: "Thursday 8 November 2026, 18:00 to 20:00 UTC. Reports can't be published." */
  children: ReactNode
  /** One link or button: "Read more". */
  action?: ReactNode
  className?: string
}) {
  const intent = state === 'now' ? 'warning' : 'primary'
  return (
    <section
      aria-label="Service notice"
      className={clsx('flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-l-[3px] border-line bg-surface-1 px-3 py-1.5 text-xs', ACCENT[intent], className)}
    >
      <span className={clsx('flex items-center gap-1.5 font-semibold', TEXT[intent])}>
        <Wrench size={13} aria-hidden className="shrink-0" />
        {title ?? (state === 'now' ? 'Maintenance under way' : 'Planned maintenance')}
      </span>
      <span className="min-w-0 flex-1 text-fg">{children}</span>
      {action && <span className="shrink-0">{action}</span>}
    </section>
  )
}

/* ---- AccessEnded --------------------------------------------------------- */

export type AccessEndedReason = 'expired' | 'removed' | 'signed-out'

/** The fixed words for each way access ends. */
export const ACCESS_ENDED_WORDS: Record<AccessEndedReason, StateWords> = {
  expired: { title: 'Your session has ended', description: "For your security, you've been signed out. Sign in again to carry on." },
  removed: { title: 'Your access has ended', description: 'You no longer have access to this service. If you think this is a mistake, contact support.' },
  'signed-out': { title: "You've signed out", description: 'You signed out in another tab or window. Sign in again to carry on.' },
}

/**
 * Covers the whole app when the person's access ends: their session expired,
 * their access was removed, or they signed out elsewhere. The page behind is
 * hidden (opaque, and inert to screen readers), and it can't be dismissed:
 * the only way on is to sign in again, or nothing at all when access was
 * removed.
 */
export function AccessEnded({ open, reason = 'expired', words, onSignIn, action }: {
  open: boolean
  reason?: AccessEndedReason
  /** Your own ruled words. */
  words?: Partial<StateWords>
  /** Sign in again. Shown as the "Sign in again" button, except when access was removed. */
  onSignIn?: () => void
  /** Replaces the default button. */
  action?: ReactNode
}) {
  const w = { ...ACCESS_ENDED_WORDS[reason], ...words }
  const container = usePortalContainer()
  const button = action ?? (onSignIn && reason !== 'removed' ? <Button intent="primary" onClick={onSignIn}>Sign in again</Button> : null)
  return (
    <AlertDialog.Root open={open} onOpenChange={() => { /* can't be dismissed */ }}>
      <AlertDialog.Portal container={container}>
        <AlertDialog.Backdrop className="fixed inset-0 z-(--layer-backdrop) bg-surface-0" />
        <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-(--layer-modal) flex w-[min(calc(100vw-2rem),26rem)] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-3 rounded-md border border-line bg-surface-1 p-6 text-center text-fg shadow-elevation-3 outline-none">
          <UserX size={40} strokeWidth={1.5} aria-hidden className="text-fg-subtle" />
          <AlertDialog.Title className="text-lg font-semibold">{w.title}</AlertDialog.Title>
          <AlertDialog.Description className="text-xs text-fg-muted">{w.description}</AlertDialog.Description>
          {button && <div className="mt-1">{button}</div>}
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

/* ---- AccessEnding -------------------------------------------------------- */

/** The fixed words of the warning before an idle sign-out. */
export const ACCESS_ENDING_WORDS = {
  title: 'You will be signed out soon',
  description: "For your security, you're signed out when you haven't used the service for a while.",
  ending: 'You are being signed out.',
  failed: "We couldn't keep you signed in. Save your work, then try again.",
}

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`
/** "1 minute 45 seconds": whole words, so a screen reader reads them as they are. */
const countdown = (s: number) =>
  s < 60 ? plural(s, 'second') : [plural(Math.floor(s / 60), 'minute'), s % 60 ? plural(s % 60, 'second') : ''].filter(Boolean).join(' ')
/** Seconds left at which a screen reader is told, besides on opening. */
const ANNOUNCE_AT = [60, 30, 10]

export type AccessEndingProps = {
  open: boolean
  /** When the session ends, by the real clock (a Date or epoch ms). */
  endsAt: Date | number
  /** Keep the session: "Stay signed in", and Escape. Return a promise to stay busy until the server agrees; reject when it doesn't. */
  onStay: () => void | Promise<unknown>
  onSignOut: () => void
  /** The time ran out: show AccessEnded. Called once for each `endsAt`. */
  onEnd?: () => void
  /** Your own ruled words. */
  words?: Partial<typeof ACCESS_ENDING_WORDS>
}

/**
 * The warning before an idle sign-out (WCAG 2.2.1): how long is left, Stay
 * signed in and Sign out. Closing it any way means stay; a click outside does
 * nothing. The countdown shows every second but is announced only when it
 * opens and at 60, 30 and 10 seconds. The app owns the timer and the session;
 * when the time is up it shows AccessEnded.
 */
export function AccessEnding({ open, endsAt, onStay, onSignOut, onEnd, words }: AccessEndingProps) {
  const w = { ...ACCESS_ENDING_WORDS, ...words }
  const container = usePortalContainer()
  const end = typeof endsAt === 'number' ? endsAt : endsAt.getTime()
  const read = () => Math.max(0, Math.ceil((end - Date.now()) / 1000))
  const [, setSecond] = useState(0)
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const stayRef = useRef<HTMLButtonElement>(null)
  const onEndRef = useRef(onEnd)
  onEndRef.current = onEnd
  const left = read()

  useEffect(() => {
    if (!open) return
    setSaid('')
    setFailed(false)
    let last = read()
    let ended = false
    const tick = () => {
      const s = read()
      setSecond(s)
      // A sleeping tab can jump past several marks: say only the latest.
      if (s > 0 && ANNOUNCE_AT.some((at) => last > at && s <= at)) setSaid(`${countdown(s)} left`)
      last = s
      if (s === 0 && !ended) {
        ended = true
        clearInterval(timer)
        onEndRef.current?.()
      }
    }
    const timer = setInterval(tick, 1000)
    tick()
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read only depends on end
  }, [open, end])

  const stay = async () => {
    if (busy || read() === 0) return
    setFailed(false)
    setBusy(true)
    try {
      await onStay()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AlertDialog.Root open={open} onOpenChange={(o) => { if (!o) void stay() }}>
      <AlertDialog.Portal container={container}>
        <AlertDialog.Backdrop className="fixed inset-0 z-(--layer-backdrop) bg-backdrop" />
        <AlertDialog.Popup
          initialFocus={stayRef}
          className="fixed top-1/2 left-1/2 z-(--layer-modal) flex w-[min(calc(100vw-2rem),26rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-md border border-line bg-surface-3 p-4 text-fg shadow-elevation-3 outline-none"
        >
          <AlertDialog.Title className="flex items-center gap-2 text-sm font-semibold">
            <Timer size={16} aria-hidden className="shrink-0 text-warning-text" />
            {w.title}
          </AlertDialog.Title>
          <AlertDialog.Description render={<div />} className="flex flex-col gap-1 text-xs">
            <p className="text-fg" data-numeric>{left > 0 ? <>You have <strong>{countdown(left)}</strong> left.</> : w.ending}</p>
            <p className="text-fg-muted">{w.description}</p>
          </AlertDialog.Description>
          <p role="status" className="sr-only">{said}</p>
          {failed && <Callout intent="danger" title="Not kept">{w.failed}</Callout>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={onSignOut}>Sign out</Button>
            <Button ref={stayRef} intent="primary" loading={busy} disabled={left === 0} onClick={() => void stay()}>Stay signed in</Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

/* ---- StepUpPrompt -------------------------------------------------------- */

/** The fixed words of the step-up prompt. */
export const STEP_UP_WORDS = {
  title: "Confirm it's you",
  description: "This is an extra check for actions that can't be undone or that change who can see what.",
  failed: "We couldn't confirm it's you. Nothing was changed. Try again.",
}

/**
 * Asks the person to prove who they are again before a sensitive action
 * (restore, purge, grant access). Noodle draws the prompt; the app does the
 * check in `onContinue` (a security key, a code, a redirect to sign in) and
 * returns a promise. While it runs the prompt is busy and can't be closed; if
 * it rejects, the fixed failure words show, never the server's message.
 */
export function StepUpPrompt({ open, onOpenChange, action, method, continueLabel = 'Continue', onContinue, words, children }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** What they are about to do, as a phrase: "restore nightly-2026-11-30 over live data". */
  action: string
  /** How they will confirm: "Your security key will ask you to touch it." */
  method?: ReactNode
  /** The button. Default "Continue". */
  continueLabel?: string
  /** Do the check. Return a promise to keep the prompt busy until it ends; reject when it fails. */
  onContinue: () => void | Promise<unknown>
  /** Your own ruled words. */
  words?: Partial<typeof STEP_UP_WORDS>
  /** Anything the app's method needs inside the prompt. */
  children?: ReactNode
}) {
  const w = { ...STEP_UP_WORDS, ...words }
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const setOpen = (o: boolean) => {
    if (!o && busy) return
    if (!o) setFailed(false)
    onOpenChange(o)
  }
  const go = async () => {
    setFailed(false)
    const out = onContinue()
    if (!out || typeof (out as Promise<unknown>).then !== 'function') {
      onOpenChange(false)
      return
    }
    setBusy(true)
    try {
      await out
      setBusy(false)
      onOpenChange(false)
    } catch {
      setBusy(false)
      setFailed(true)
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={w.title}
      icon={Fingerprint}
      width={440}
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
          <Button intent="primary" loading={busy} onClick={() => void go()}>{continueLabel}</Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 text-xs">
        <p className="text-fg">Before you {action}, confirm it's you.</p>
        <p className="text-fg-muted">{w.description}</p>
        {method && <p className="text-fg">{method}</p>}
        {children}
        {failed && <Callout intent="danger" title="Not confirmed">{w.failed}</Callout>}
      </div>
    </Dialog>
  )
}
