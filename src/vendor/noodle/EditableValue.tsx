/**
 * EditableValue: a value shown inside a document that can be changed where it
 * stands: a figure in a tile, a heading, a sentence, a cell. It looks like the
 * text around it with a dotted line under it and a pencil, so what can be
 * changed is plain without pointing at it, and pressing it opens the app's own
 * dialog. Once changed it keeps the old value beside the new one, struck
 * through, until the change is accepted.
 *
 *   <Stat label="Deliveries" value={<EditableValue label="Deliveries" was="200" onEdit={open}>199</EditableValue>} />
 *
 * `quiet` leaves the pencil out until the value is pointed at or focused: for
 * a table, where every cell can be changed. `block` is for content that can't
 * sit inside a button (Markdown, a list): the pencil is a button beside it.
 */
import type { MouseEvent, ReactNode } from 'react'
import { Check, Pencil } from 'lucide-react'
import clsx from 'clsx'
import { IconButton } from './Button'

export type EditableValueProps = {
  /** What the value is, for its accessible name: "Deliveries", "Quantity, row 3". */
  label: string
  /** The value as it reads now. */
  children: ReactNode
  /** Opens whatever changes it. */
  onEdit: () => void
  /** The value before it was changed. Set, it shows struck through before the new one. */
  was?: ReactNode
  /** The change has been agreed: a tick in place of the pencil, and no old value. */
  agreed?: boolean
  /** Pencil only on hover and focus, for dense tables. */
  quiet?: boolean
  /** The content is a block (Markdown, a list): it is not inside the button. */
  block?: boolean
  /** Layout only. */
  className?: string
}

export function EditableValue({ label, children, onEdit, was, agreed = false, quiet = false, block = false, className }: EditableValueProps) {
  const changed = was !== undefined
  const name = `Change ${label}`
  const press = (e: MouseEvent) => {
    // The value may sit in a row that is itself pressable.
    e.stopPropagation()
    onEdit()
  }
  if (block) {
    return (
      <div data-changed={changed || undefined} className={clsx('flex min-w-0 items-start gap-1 rounded-sm', changed && 'bg-warning-soft px-2 py-1', className)}>
        <div className="min-w-0 flex-1">{children}</div>
        <IconButton size="sm" icon={agreed ? Check : Pencil} label={name} onClick={press} />
      </div>
    )
  }
  const Mark = agreed ? Check : Pencil
  return (
    <button
      type="button"
      data-changed={changed || undefined}
      onClick={press}
      className={clsx(
        'group/edit relative inline cursor-pointer rounded-sm border-0 bg-transparent p-0 text-left font-[inherit] text-inherit [font-size:inherit]',
        'underline decoration-dotted decoration-1 underline-offset-4 hover:bg-surface-hover',
        'focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-focus',
        changed && 'bg-warning-soft px-1 no-underline',
        className,
      )}
    >
      <span className="sr-only">{name}: </span>
      {changed && !agreed && <><s className="mr-1.5 font-normal text-fg-muted">{was}</s><span className="sr-only"> now </span></>}
      {children}
      <Mark aria-hidden size={12} className={clsx('ml-1 inline-block shrink-0 align-baseline text-fg-muted', quiet && !changed && 'opacity-0 group-hover/edit:opacity-100 group-focus-visible/edit:opacity-100')} />
    </button>
  )
}
