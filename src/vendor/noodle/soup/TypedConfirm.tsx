/**
 * TypedConfirm: a dialog for an action that can't be undone (purge a
 * compartment, drop a table, restore over live data; FB-035). The person
 * types the exact name of the thing (case-sensitive) and a reason of at least
 * `minReason` characters before the danger button turns on. The button says
 * in words why it is off. The impact summary goes in `children`. On confirm,
 * `onConfirm({ reason })` runs; if it returns a promise the dialog waits for
 * it, closes when it resolves and shows the error if it rejects.
 */
import { useId, useState, type ReactElement, type ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'
import { Button } from '../Button'
import { TextArea, TextInput } from '../Input'
import { Dialog } from '../Overlays'
import { Callout } from '../Callout'

export type TypedConfirmProps = {
  /** Controlled open state. Leave out with `trigger` to let the dialog manage it. */
  open?: boolean
  /** Called when the dialog opens or closes. */
  onOpenChange?: (open: boolean) => void
  /** The button that opens the dialog, when uncontrolled. */
  trigger?: ReactElement<Record<string, unknown>>
  /** The dialog title ("Purge compartment maritime-archive"). */
  title: ReactNode
  /** The exact text to type, case-sensitive (the compartment handle "maritime-archive", a table name). */
  confirmText: string
  /** The danger button, naming the action ("Purge maritime-archive"). */
  confirmLabel: string
  /** Fewest characters in the reason (after trimming). Default 20. Set 0 for no reason field. */
  minReason?: number
  /** The reason field's label. Default "Reason (kept in the audit log)". */
  reasonLabel?: string
  /** Runs the action. Return a promise to keep the dialog open, busy, until it ends. A rejection shows its message. */
  onConfirm: (input: { reason: string }) => void | Promise<unknown>
  /** What will happen: the impact summary (counts, what is kept, what can't come back). */
  children?: ReactNode
  /** Dialog width in pixels. Default 520. */
  width?: number
}

export function TypedConfirm({
  open, onOpenChange, trigger, title, confirmText, confirmLabel, minReason = 20,
  reasonLabel = 'Reason (kept in the audit log)', onConfirm, children, width = 520,
}: TypedConfirmProps) {
  const [inner, setInner] = useState(false)
  const isOpen = open ?? inner
  const [typed, setTyped] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const base = useId()
  const nameId = `${base}-name`
  const reasonId = `${base}-reason`
  const whyId = `${base}-why`
  const countId = `${base}-count`

  const reset = () => {
    setTyped('')
    setReason('')
    setError(null)
    setBusy(false)
  }
  // Closed from outside (controlled): start empty next time.
  const [wasOpen, setWasOpen] = useState(isOpen)
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen)
    if (!isOpen) reset()
  }
  const setOpen = (o: boolean) => {
    if (!o && busy) return // the action is running: wait for its result
    if (!o) reset()
    setInner(o)
    onOpenChange?.(o)
  }

  const matches = typed === confirmText
  const reasonLength = reason.trim().length
  const reasonOk = reasonLength >= minReason
  const why = !matches
    ? typed && typed.toLowerCase() === confirmText.toLowerCase()
      ? `Type ${confirmText} exactly: capitals matter.`
      : `Type ${confirmText} to turn this on.`
    : !reasonOk
      ? `Give a reason of at least ${minReason} characters (${minReason - reasonLength} more).`
      : null

  const confirm = async () => {
    if (why || busy) return
    setError(null)
    const out = onConfirm({ reason: reason.trim() })
    if (out && typeof (out as Promise<unknown>).then === 'function') {
      setBusy(true)
      try {
        await out
        setBusy(false)
        reset()
        setInner(false)
        onOpenChange?.(false)
      } catch (e) {
        setBusy(false)
        setError(e instanceof Error && e.message ? e.message : 'It did not work. Nothing was changed.')
      }
    } else {
      reset()
      setInner(false)
      onOpenChange?.(false)
    }
  }

  return (
    <Dialog
      open={isOpen}
      onOpenChange={setOpen}
      trigger={trigger}
      title={title}
      icon={TriangleAlert}
      width={width}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          {why && <span id={whyId} className="mr-auto text-2xs text-fg-muted">{why}</span>}
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
          <Button intent="danger" disabled={!!why} loading={busy} aria-describedby={why ? whyId : undefined} onClick={confirm}>
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 text-xs">
        <p className="flex items-start gap-1.5 font-medium text-danger-text">
          <TriangleAlert size={14} aria-hidden className="mt-0.5 shrink-0" />
          This can't be undone.
        </p>
        {children && <div className="text-fg">{children}</div>}
        <div className="flex flex-col gap-1">
          <label htmlFor={nameId} className="text-2xs font-medium text-fg-muted">
            Type <code className="rounded-sm bg-surface-2 px-1 font-mono text-fg">{confirmText}</code> to confirm
          </label>
          <TextInput
            id={nameId}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              // Enter confirms once everything is in, as in any form.
              if (e.key === 'Enter') {
                e.preventDefault()
                void confirm()
              }
            }}
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="off"
            className="font-mono"
            disabled={busy}
          />
        </div>
        {minReason > 0 && (
          <div className="flex flex-col gap-1">
            <label htmlFor={reasonId} className="text-2xs font-medium text-fg-muted">{reasonLabel}</label>
            <TextArea
              id={reasonId}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              disabled={busy}
              aria-describedby={countId}
            />
            <span id={countId} className="text-2xs text-fg-muted">
              {reasonOk ? `${reasonLength} characters` : `${reasonLength} of at least ${minReason} characters`}
            </span>
          </div>
        )}
        {error && <Callout intent="danger" title="It did not work">{error}</Callout>}
      </div>
    </Dialog>
  )
}
