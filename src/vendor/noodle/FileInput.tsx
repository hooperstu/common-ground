/**
 * Attachments: a list of files (name, size) with Remove, and "Add files",
 * which opens the browser's picker. Files just added carry the browser File
 * for the app to upload; nothing is sent from here.
 */
import { Truncated } from './Tooltip'
import { FileText, Paperclip, Trash2 } from 'lucide-react'
import { Button, IconButton } from './Button'
import { formatBytes } from './format'
import type { FileRef } from './record/types'
import { useFilePicker } from './FilePicker'

export function FileInput({ value, onValueChange, label, accept, multiple = true, addLabel = 'Add files', disabled }: {
  value: FileRef[]
  onValueChange: (files: FileRef[]) => void
  /** Names the list ("Attachments"). */
  label: string
  /** File types to offer, as for <input accept>: ".csv,.xlsx" or "image/*". */
  accept?: string
  multiple?: boolean
  addLabel?: string
  disabled?: boolean
}) {
  const picker = useFilePicker({
    accept,
    multiple,
    onPick: (picked) => {
      const added = picked.map((file, i) => ({ id: `f${Date.now().toString(36)}${i}`, name: file.name, size: file.size, type: file.type || undefined, file }))
      onValueChange(multiple ? [...value, ...added] : added.slice(0, 1))
    },
  })
  return (
    <div className="flex flex-col gap-1.5">
      {value.length > 0 && (
        <ul aria-label={label} className="flex flex-col">
          {value.map((x) => (
            <li key={x.id} className="flex min-h-row min-w-0 items-center gap-1.5 border-b border-line last:border-b-0">
              <FileText size={13} aria-hidden className="shrink-0 text-fg-muted" />
              <Truncated><span className="min-w-0 flex-1 truncate">{x.name}</span></Truncated>
              <span data-numeric className="shrink-0 text-fg-muted">{formatBytes(x.size)}</span>
              <IconButton size="sm" icon={Trash2} label={`Remove ${x.name}`} disabled={disabled} onClick={() => onValueChange(value.filter((y) => y.id !== x.id))} />
            </li>
          ))}
        </ul>
      )}
      {picker.input}
      <div><Button variant="secondary" size="sm" icon={Paperclip} disabled={disabled} onClick={picker.open}>{addLabel}</Button></div>
    </div>
  )
}
