/**
 * Picking files without a field (FB-068): `useFilePicker` (the browser's
 * picker behind any trigger), `UploadButton` (a Button that opens it) and
 * `DropZone` (drop files onto any panel). `queueFiles` turns what was picked
 * into UploadQueue items.
 *
 * Nothing here reads or sends a file. The browser hands over `File` objects
 * and the app decides what to do with them; FileInput and Workspace use the
 * same picker and drop test.
 */
import { useCallback, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { Upload } from 'lucide-react'
import clsx from 'clsx'
import { Button, type ButtonProps } from './Button'
import type { UploadItem } from './soup/UploadQueue'
import { acceptsFile } from './record/capture'

/* ---- Shared helpers --------------------------------------------------------- */

/** True when a drag carries files (not text or a link). Read in dragenter/dragover, where the files themselves are hidden. */
export function dragHasFiles(e: Pick<DragEvent, 'dataTransfer'>): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes('Files')
}

/**
 * Splits files into those `accept` takes (read as <input accept> is, with
 * the capture forms' acceptsFile: the browser applies `accept` only in its
 * picker, so a drop has to be checked here) and those it doesn't, and keeps
 * only the first accepted one unless `multiple`.
 */
export function sortFiles(files: File[], accept?: string, multiple = true): { accepted: File[]; rejected: File[] } {
  const accepted: File[] = []
  const rejected: File[] = []
  for (const f of files) (acceptsFile(accept, f) ? accepted : rejected).push(f)
  return { accepted: multiple ? accepted : accepted.slice(0, 1), rejected }
}

/** An UploadQueue item for a picked file, still holding the File for the app to send. */
export type QueuedFile = UploadItem & { file: File }

/**
 * UploadQueue items for picked or dropped files: waiting, nothing sent, the
 * parts counted from `partSize` (default 8 MiB). The app sends the parts and
 * updates each item; the queue only shows them.
 */
export function queueFiles(files: File[], { partSize = 8 * 1024 * 1024, idPrefix = 'up' }: { partSize?: number; idPrefix?: string } = {}): QueuedFile[] {
  const stamp = Date.now().toString(36)
  return files.map((file, i) => ({
    id: `${idPrefix}-${stamp}-${i}`,
    name: file.name,
    size: file.size,
    state: 'waiting',
    partsDone: 0,
    partsTotal: Math.max(1, Math.ceil(file.size / partSize)),
    file,
  }))
}

/* ---- useFilePicker ---------------------------------------------------------- */

export type FilePickerOptions = {
  /** File types to offer, as for <input accept>: ".csv,.parquet" or "image/*". The browser's picker applies it. */
  accept?: string
  /** Let the person pick more than one file. Default false. */
  multiple?: boolean
  /** Called with the files picked, each time (not called when the picker is cancelled). */
  onPick?: (files: File[]) => void
}

export type FilePicker = {
  /** Opens the browser's picker. Call it from a click or key press: browsers ignore it otherwise. */
  open: () => void
  /** The files picked last ([] before any pick, or after clear). */
  files: File[]
  /** Forgets the last pick. */
  clear: () => void
  /** The hidden <input type="file"> the picker needs. Render it once, anywhere. */
  input: ReactNode
}

/**
 * The browser's file picker behind any trigger: one hidden input, `open()`
 * and the files picked. Picking the same file twice in a row is reported
 * twice (the input is reset after each pick).
 */
export function useFilePicker({ accept, multiple = false, onPick }: FilePickerOptions = {}): FilePicker {
  const ref = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>([])
  const pick = useRef(onPick)
  pick.current = onPick
  const open = useCallback(() => ref.current?.click(), [])
  const clear = useCallback(() => setFiles([]), [])
  const input = (
    <input
      ref={ref}
      type="file"
      hidden
      tabIndex={-1}
      aria-hidden
      accept={accept}
      multiple={multiple}
      onChange={(e) => {
        const picked = Array.from(e.target.files ?? [])
        e.target.value = ''
        if (!picked.length) return
        setFiles(picked)
        pick.current?.(picked)
      }}
    />
  )
  return { open, files, clear, input }
}

/* ---- UploadButton ----------------------------------------------------------- */

export type UploadButtonProps = Omit<ButtonProps, 'onClick' | 'type'> & FilePickerOptions & {
  /** Called with the files picked. */
  onPick: (files: File[]) => void
}

/**
 * A Button that opens the browser's file picker and hands back the files.
 * Variant and size as Button; the default label is "Upload" with an upload icon.
 */
export function UploadButton({ accept, multiple, onPick, icon = Upload, variant = 'secondary', children = 'Upload', ...rest }: UploadButtonProps) {
  const picker = useFilePicker({ accept, multiple, onPick })
  return (
    <>
      <Button {...rest} variant={variant} icon={icon} onClick={picker.open}>{children}</Button>
      {picker.input}
    </>
  )
}

/* ---- DropZone --------------------------------------------------------------- */

export type DropZoneProps = {
  /** Called with the files dropped that `accept` takes (one at most unless `multiple`). */
  onDrop: (files: File[]) => void
  /** Called with the files dropped that `accept` does not take. They are also announced. */
  onReject?: (files: File[]) => void
  /** As for <input accept>. Checked here, because a drop ignores the picker's filter. */
  accept?: string
  /** Take more than one file. Default true. */
  multiple?: boolean
  /** Ignore drops (the drag shows "not allowed"). */
  disabled?: boolean
  /** Shown over the panel while files are dragged over it. Default "Drop files to upload". */
  label?: ReactNode
  /** The panel. Put an UploadButton in it: dragging is not the only way in. */
  children: ReactNode
  className?: string
}

const plural = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`

/**
 * Drop files onto any panel. While files are dragged over it the panel is
 * outlined and says what a drop does; a drop hands the accepted files to
 * `onDrop` and announces what was taken and what was not. It only reacts to
 * files, so text and links dragged inside the panel behave as before.
 */
export function DropZone({ onDrop, onReject, accept, multiple = true, disabled, label = 'Drop files to upload', children, className }: DropZoneProps) {
  const [over, setOver] = useState(false)
  const [announce, setAnnounce] = useState('')
  const live = !disabled
  return (
    <div
      data-dropping={over || undefined}
      className={clsx('relative', className)}
      onDragOver={(e) => {
        if (!dragHasFiles(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = live ? 'copy' : 'none'
        if (live && !over) setOver(true)
      }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) }}
      onDrop={(e) => {
        if (!dragHasFiles(e)) return
        e.preventDefault()
        setOver(false)
        if (!live) return
        const { accepted, rejected } = sortFiles(Array.from(e.dataTransfer.files), accept, multiple)
        const said: string[] = []
        if (accepted.length) { said.push(`Added ${plural(accepted.length)}`); onDrop(accepted) }
        if (rejected.length) {
          said.push(`Not added: ${rejected.map((f) => f.name).join(', ')}${accept ? ` (takes ${accept})` : ''}`)
          onReject?.(rejected)
        }
        setAnnounce(said.join('. '))
      }}
    >
      {children}
      {over && (
        <div aria-hidden className="pointer-events-none absolute inset-0 z-(--layer-sticky) flex items-center justify-center rounded-md border-2 border-dashed border-primary bg-primary-soft">
          <span className="inline-flex items-center gap-1.5 rounded-sm bg-surface-1 px-2 py-1 text-xs font-medium text-fg shadow-elevation-1">
            <Upload size={14} aria-hidden className="text-primary-text" />
            {label}
          </span>
        </div>
      )}
      <div role="status" aria-live="polite" className="sr-only">{announce}</div>
    </div>
  )
}
