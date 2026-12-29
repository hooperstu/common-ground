import { useState, type ClipboardEvent } from 'react'
import { Combobox as BaseCombobox } from '@base-ui/react/combobox'
import { ChevronDown, Plus, X } from 'lucide-react'
import clsx from 'clsx'
import { PILL } from './intent'
import { fieldBox } from './Input'
import { ComboboxPopup, comboboxText, type ComboboxItem } from './Overlays'
import { Truncated } from './Tooltip'

/** The value of the "Add …" row. Never handed to the app. */
const NEW = '\u0000new'

const fieldButton = 'flex size-5 shrink-0 items-center justify-center rounded-sm hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-focus'

/**
 * Pick several values from a long list by typing. Each choice is a tag in the
 * field, with a remove button. With `allowNew`, what is typed can become a
 * tag too: labels, addresses, codes. Give no `items` for tags alone.
 *
 * For a list too long to send to the browser, pass `onSearch`, as on
 * Combobox, and `chosenItems` for the names of the values it starts with.
 */
export function MultiSelect({ items = [], value, onValueChange, allowNew, chosenItems, placeholder = 'Search…', label, limit = 50, className, invalid, disabled, readOnly, onSearch, loading, emptyText }: {
  items?: ComboboxItem[]
  value: string[]
  onValueChange: (value: string[]) => void
  /** Typed text can become a value. A function tidies the text first, or returns null to refuse it. */
  allowNew?: boolean | ((text: string) => string | null)
  /** The items behind `value`, for names `items` may not hold (a server search). */
  chosenItems?: ComboboxItem[]
  /** Shown while nothing is chosen. */
  placeholder?: string
  /** Accessible name when there's no visible <Field> label. */
  label?: string
  limit?: number
  className?: string
  invalid?: boolean
  disabled?: boolean
  readOnly?: boolean
  /** Search on the server: called with each query; pass the matches back as items. */
  onSearch?: (query: string) => void
  /** The matches for the current query are on their way. */
  loading?: boolean
  /** What the list says when nothing matches. Default "No matches." */
  emptyText?: string
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  // Keep the names of picked items while a server search replaces items with matches that leave them out.
  const [picked, setPicked] = useState<ComboboxItem[]>([])

  const itemFor = (v: string): ComboboxItem =>
    [items, chosenItems ?? [], picked].flatMap((list) => list.find((it) => it.value === v) ?? [])[0] ?? { value: v, label: v }
  const chosen = value.map(itemFor)

  /** The value typed text stands for: an item named exactly that, or a new value. Null when it can be neither. */
  const valueOf = (text: string): string | null => {
    const typed = text.trim()
    if (!typed) return null
    const named = [...items, ...chosen].find((it) => it.label.toLowerCase() === typed.toLowerCase())
    if (named) return named.disabled ? null : named.value
    return (typeof allowNew === 'function' ? allowNew(typed) : allowNew ? typed : null) || null
  }
  const search = (text: string) => {
    if (text === query) return
    setQuery(text)
    onSearch?.(text)
  }
  /** Turn each text into a value. Those that can't be one come back. */
  const add = (texts: string[]) => {
    const refused: string[] = []
    const next = [...value]
    for (const text of texts) {
      if (!text.trim()) continue
      const v = valueOf(text)
      if (v === null) refused.push(text.trim())
      else if (!next.includes(v)) next.push(v)
    }
    if (next.length > value.length) onValueChange(next)
    return refused
  }

  const q = query.trim().toLowerCase()
  const matches = (onSearch || !q ? items : items.filter((it) => comboboxText(it).includes(q))).slice(0, limit)
  const typedValue = allowNew ? valueOf(query) : null
  const isNew = typedValue !== null && !value.includes(typedValue) && !items.some((it) => it.value === typedValue)
  const rows = isNew ? [...matches, { value: NEW, label: `Add “${typedValue}”`, icon: Plus }] : matches
  // Tags alone: with nothing typed there is no list to open.
  const tagsOnly = !items.length && !onSearch
  const editable = !disabled && !readOnly

  /** On leaving, what was typed becomes a tag, so pressing Save straight after typing doesn't lose it. */
  const keepTyped = () => {
    if (allowNew && editable && query.trim()) search(add([query]).join(''))
  }
  const paste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text')
    if (!allowNew || !editable || !/[,\t\r\n]/.test(text)) return
    e.preventDefault()
    search(add(text.split(/[,\t\r\n]+/)).join(', '))
  }

  return (
    <BaseCombobox.Root
      multiple
      items={rows}
      filter={null}
      value={chosen}
      onValueChange={(next, details) => {
        // Base UI empties the field on Escape: too easy to lose a long list to a stray key.
        if (details.reason === 'escape-key') return details.allowPropagation()
        if (next.some((it) => it.value === NEW)) {
          add([query])
          return
        }
        if (next.some((it) => it.disabled && !value.includes(it.value))) return
        setPicked(next)
        onValueChange(next.map((it) => it.value))
      }}
      inputValue={query}
      onInputValueChange={(text) => {
        if (!allowNew || !text.includes(',')) return search(text)
        const parts = text.split(',')
        const rest = parts.pop()!
        search([...add(parts), rest.trimStart()].filter(Boolean).join(' '))
      }}
      open={open && !(tagsOnly && !rows.length && !q)}
      onOpenChange={(next, details) => {
        // Closing empties the search box, and a press elsewhere closes the list before the field loses focus.
        if (!next && (details.reason === 'outside-press' || details.reason === 'focus-out')) keepTyped()
        setOpen(next)
      }}
      itemToStringLabel={(it) => it.label}
      isItemEqualToValue={(a, b) => a.value === b.value}
      disabled={disabled}
      readOnly={readOnly}
      autoHighlight
    >
      <BaseCombobox.InputGroup className={clsx('flex min-h-control items-center gap-1 px-1 text-xs', fieldBox, className)}>
        <BaseCombobox.Chips aria-label={label} className="flex min-w-0 flex-1 flex-wrap items-center gap-1 py-0.5">
          {chosen.map((it) => (
            <BaseCombobox.Chip
              key={it.value}
              aria-label={it.label}
              className={clsx('inline-flex h-4.5 max-w-full cursor-default items-center gap-1 rounded-sm px-1.5 text-2xs font-medium whitespace-nowrap focus:outline-2 focus:outline-solid focus:outline-focus forced-colors:border', PILL.none)}
            >
              {it.icon && <it.icon size={11} aria-hidden className="shrink-0" />}
              <Truncated><span className="truncate">{it.label}</span></Truncated>
              {editable && (
                <BaseCombobox.ChipRemove aria-label={`Remove ${it.label}`} className="relative -mr-1 flex size-3.5 shrink-0 items-center justify-center rounded-sm after:absolute after:-inset-1.25 hover:bg-surface-active hover:text-fg">
                  <X size={10} aria-hidden />
                </BaseCombobox.ChipRemove>
              )}
            </BaseCombobox.Chip>
          ))}
          {/* As wide as its text, so an empty one doesn't take a line of its own under the tags. */}
          <BaseCombobox.Input
            aria-label={label}
            aria-invalid={invalid || undefined}
            aria-busy={loading || undefined}
            placeholder={chosen.length ? undefined : placeholder}
            onPaste={paste}
            onBlur={keepTyped}
            className="field-sizing-content h-5 max-w-full min-w-4 grow bg-transparent px-1 outline-none placeholder:text-fg-subtle disabled:cursor-not-allowed"
          />
        </BaseCombobox.Chips>
        {editable && chosen.length > 1 && (
          <BaseCombobox.Clear aria-label={`Clear${label ? ` ${label.toLowerCase()}` : ' all'}`} className={clsx(fieldButton, 'text-fg-muted hover:text-fg')}>
            <X size={12} aria-hidden />
          </BaseCombobox.Clear>
        )}
        {editable && !tagsOnly && (
          <BaseCombobox.Trigger aria-label="Show options" className={clsx(fieldButton, 'text-fg-subtle')}>
            <ChevronDown size={13} aria-hidden />
          </BaseCombobox.Trigger>
        )}
      </BaseCombobox.InputGroup>
      <ComboboxPopup loading={loading} emptyText={emptyText} />
    </BaseCombobox.Root>
  )
}
