import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import clsx from 'clsx'
import { Button } from './Button'
import { Field, TextArea } from './Input'
import { ConfirmDialog } from './Overlays'
import { useUnloadPrompt } from './unloadPrompt'

export type EditableTextProps = {
  /** The text's name ("Description"), above it and on its field. */
  label: string
  value: string
  /** Keeps the new text. Return a promise to show the save running; if it is refused, the text stays open with the error. */
  onSave: (value: string) => unknown
  /** Shown when there is no text. Default "None yet". */
  emptyText?: string
  /** Help under the field while editing. */
  description?: ReactNode
  placeholder?: string
  /** Lines shown before the field grows. Default 3. */
  rows?: number
  /** The text can be read but not changed: no Edit button. */
  readOnly?: boolean
  /** Also save when focus leaves the field for somewhere else on the page. Default false. */
  saveOnBlur?: boolean
  /** Words for a refused save. Default: the error's own message. */
  describe?: (error: unknown) => string
  className?: string
}

const saveProblem = (e: unknown) => (e instanceof Error && e.message) || 'It could not be saved. Try again.'

/**
 * Long text that is read far more than it is changed: a description, evidence, notes. All of it shows,
 * with its line breaks. Edit turns it into a field that grows with the text, with Cancel and Save.
 */
export function EditableText({ label, value, onSave, emptyText = 'None yet', description, placeholder, rows = 3, readOnly, saveOnBlur, describe = saveProblem, className }: EditableTextProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const [asking, setAsking] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  const edit = useRef<HTMLButtonElement>(null)
  // Set when editing ends from inside the field, so focus goes back to Edit; not when the person clicked elsewhere.
  const goBack = useRef(false)
  const editing = draft !== null
  const changed = editing && draft !== value
  useUnloadPrompt(changed)

  useEffect(() => {
    if (editing) {
      box.current?.focus()
      box.current?.setSelectionRange(box.current.value.length, box.current.value.length)
    } else if (goBack.current) {
      goBack.current = false
      edit.current?.focus()
    }
  }, [editing])

  // As tall as its text, so none of it is hidden.
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`
  }, [draft])

  const close = (back = true) => {
    goBack.current = back
    setDraft(null)
    setError(undefined)
  }
  const save = async (back = true) => {
    if (draft === null || saving) return
    if (!changed) return close(back)
    setSaving(true)
    setError(undefined)
    try {
      await onSave(draft)
      close(back)
    } catch (e) {
      setError(describe(e))
    } finally {
      setSaving(false)
    }
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      void save()
    } else if (e.key === 'Escape') {
      // Ours: a dialog round the text stays open.
      e.preventDefault()
      e.stopPropagation()
      if (saving) return
      if (changed) setAsking(true)
      else close()
    }
  }

  if (!editing) {
    return (
      <div className={clsx('flex min-w-0 flex-col gap-1', className)}>
        <div className="flex min-h-control-sm items-center justify-between gap-2">
          <span className="text-2xs font-medium text-fg-muted">{label}</span>
          {!readOnly && <Button ref={edit} size="sm" variant="secondary" aria-label={`Edit ${label}`} onClick={() => setDraft(value)}>Edit</Button>}
        </div>
        {value.trim()
          ? <p className="m-0 text-xs whitespace-pre-wrap text-fg [overflow-wrap:anywhere]">{value}</p>
          : <p className="m-0 text-xs text-fg-subtle">{emptyText}</p>}
      </div>
    )
  }
  return (
    <div
      className={clsx('flex min-w-0 flex-col gap-2', className)}
      onBlur={(e) => {
        // To another window, or into the question below, isn't leaving the field.
        if (saveOnBlur && !asking && document.hasFocus() && !e.currentTarget.contains(e.relatedTarget)) void save(false)
      }}
    >
      <Field label={label} description={description} error={error}>
        <TextArea ref={box} rows={rows} value={draft} placeholder={placeholder} readOnly={saving} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKeyDown} />
      </Field>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="secondary" disabled={saving} onClick={() => close()}>Cancel</Button>
        <Button size="sm" intent="primary" loading={saving} onClick={() => void save()}>Save</Button>
      </div>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Leave without saving?"
        description="You haven't saved what you typed. If you leave now, it will be lost."
        confirmLabel="Leave without saving"
        intent="danger"
        onConfirm={() => { setAsking(false); close() }}
      />
    </div>
  )
}
