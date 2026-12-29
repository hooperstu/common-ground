/**
 * UnsavedChangesBar: the bar for a screen whose changes are collected first
 * and saved together (a permission grid, a batch of picks), where each
 * change must not apply on its own. It appears while there are unsaved
 * changes, stays in view at the foot of the scrolling area, and leads with
 * the named save (primary) and Discard changes (secondary, asks first),
 * then the count. Nothing is pushed to the far right. Put it after the
 * Panel it saves, not inside: a Panel clips, so inside it would cover the
 * Panel's last row. Pair it with LeaveGuard so leaving asks too.
 *
 *   const guard = useLeaveGuard(changes.length > 0, { what: 'your access changes' })
 *   <UnsavedChangesBar count={changes.length} onConfirm={save} onDiscard={() => setChanges([])} saving={saving} />
 *   {guard.dialog}
 */
import { useState } from 'react'
import clsx from 'clsx'
import { Button } from './Button'
import { ConfirmDialog } from './Overlays'

export type UnsavedChangesBarProps = {
  /** How many changes are unsaved. The bar shows nothing at 0. */
  count: number
  /** Saves every change. While it runs, pass `saving`. */
  onConfirm: () => void
  /** Throws every change away. Called after the person confirms. */
  onDiscard: () => void
  /** The save button: name what it does. Default "Confirm changes". */
  confirmLabel?: string
  /** The discard button and its dialog's action. Default "Discard changes". */
  discardLabel?: string
  /** One change, for the count: "change" (default). The plural adds "s" unless `plural` is given. */
  noun?: string
  /** The plural of `noun` when it isn't `noun` + "s". */
  plural?: string
  /** The save is running: the save button loads and Discard waits. */
  saving?: boolean
  /** Layout only. */
  className?: string
}

/** Counts, saves and discards changes that are collected first and saved together. */
export function UnsavedChangesBar({
  count, onConfirm, onDiscard, confirmLabel = 'Confirm changes', discardLabel = 'Discard changes',
  noun = 'change', plural, saving = false, className,
}: UnsavedChangesBarProps) {
  const [asking, setAsking] = useState(false)
  if (count <= 0) return null
  const words = `${count} unsaved ${count === 1 ? noun : plural ?? `${noun}s`}`
  return (
    <div
      role="region"
      aria-label="Unsaved changes"
      data-testid="unsaved-changes"
      className={clsx(
        'sticky bottom-4 z-(--layer-sticky) flex min-h-bar flex-wrap items-center gap-2 rounded-md border border-line-strong bg-surface-3 px-3 py-1.5 shadow-elevation-2',
        className,
      )}
    >
      <Button intent="primary" onClick={onConfirm} loading={saving}>{confirmLabel}</Button>
      <Button variant="secondary" onClick={() => setAsking(true)} disabled={saving}>{discardLabel}</Button>
      <span className="inline-flex items-center gap-2 text-xs text-fg">
        <span className="size-2 shrink-0 rounded-full bg-warning" aria-hidden />
        <span role="status" aria-live="polite" data-numeric>{words}</span>
      </span>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={`${discardLabel}?`}
        description={`Your ${words} will be lost.`}
        confirmLabel={discardLabel}
        intent="danger"
        onConfirm={() => { setAsking(false); onDiscard() }}
      />
    </div>
  )
}
