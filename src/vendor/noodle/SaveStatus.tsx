/**
 * SaveStatus: the one sign of whether work is saved. Beside settings that
 * apply as soon as they change it says "Changes apply at once", "Saving…",
 * "Saved" or "Not saved" with the reason. In a document that saves as you
 * type it also says "Unsaved changes" between an edit and its save, and
 * "Saved on this device" while the server can't be reached. Saving and saved
 * are announced politely; a failure is an alert.
 *
 *   const [status, setStatus] = useState<SaveState>('idle')
 *   <Inline justify="between"><Heading>Notifications</Heading><SaveStatus status={status} error={err} /></Inline>
 *   <AppBar product="Planner"><Text truncate>{doc.name}</Text><SaveStatus status={status} onRetry={save} /></AppBar>
 */
import { Check, CircleAlert, CircleDot, HardDrive } from 'lucide-react'
import clsx from 'clsx'
import { Button } from './Button'
import { Spinner } from './Spinner'
import { VisuallyHidden } from './Text'
import { formatDateTime } from './time'
import { Tooltip } from './Tooltip'

export type SaveState = 'idle' | 'unsaved' | 'saving' | 'saved' | 'local' | 'failed'

export function SaveStatus({ status, error, idleLabel = 'Changes apply at once', savedLabel = 'Saved', savedAt, onRetry, className, ...rest }: {
  /** What is happening to the last change. `unsaved`: edited, not sent yet. `local`: kept on this device, not on the server yet. */
  status: SaveState
  /** Why the last change was refused, shown after "Not saved:". */
  error?: string
  /** Words before anything has changed. Pass '' to show nothing. */
  idleLabel?: string
  /** Words once the change is saved ("Saved", "Applied"). */
  savedLabel?: string
  /** When it was last saved: on hover, and for screen readers. Shown with `saved` and `local`. */
  savedAt?: Date
  /** Draws "Try again" after a failure. */
  onRetry?: () => void
  /** Layout only. */
  className?: string
  /** For tests (`data-testid`). */
  'data-testid'?: string
}) {
  const cls = clsx('inline-flex items-center gap-1 text-xs whitespace-nowrap', className)
  if (status === 'failed') {
    const alert = (
      <span role="alert" className={clsx('inline-flex items-center gap-1 text-xs whitespace-normal text-danger-text', !onRetry && className)} data-state="failed" {...rest}>
        <CircleAlert size={12} aria-hidden className="shrink-0" />
        Not saved{error ? `: ${error}` : ''}
      </span>
    )
    if (!onRetry) return alert
    return <span className={clsx('inline-flex items-center gap-2', className)}>{alert}<Button size="sm" variant="secondary" onClick={onRetry}>Try again</Button></span>
  }
  const kept = status === 'saved' || status === 'local'
  const sign = (
    // An edit is not news to the person typing it: only what happens to it is announced.
    <span role="status" aria-live={status === 'unsaved' ? 'off' : 'polite'} className={cls} data-state={status} {...rest}>
      {status === 'unsaved' && (<><CircleDot size={12} aria-hidden className="text-fg-muted" /><span className="text-fg-muted">Unsaved changes</span></>)}
      {status === 'saving' && (<><Spinner size={12} /><span className="text-fg-muted">Saving…</span></>)}
      {status === 'saved' && (<><Check size={12} aria-hidden className="text-success-text" /><span className="text-success-text">{savedLabel}</span></>)}
      {status === 'local' && (<><HardDrive size={12} aria-hidden className="text-fg-muted" /><span className="text-fg-muted">Saved on this device</span></>)}
      {kept && savedAt && <VisuallyHidden>, {formatDateTime(savedAt)}</VisuallyHidden>}
      {status === 'idle' && idleLabel && <span className="text-fg-subtle">{idleLabel}</span>}
    </span>
  )
  return kept && savedAt ? <Tooltip content={formatDateTime(savedAt)}>{sign}</Tooltip> : sign
}
