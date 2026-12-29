import { Truncated } from './Tooltip'
import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import clsx from 'clsx'
import { fieldBox, type ControlSize } from './Input'
import { completeQuery, parseQuery, type ParsedQuery, type QueryCompletionItem, type QueryField } from './query'

const HEIGHT: Record<ControlSize, string> = { sm: 'h-control-sm text-2xs', md: 'h-control text-xs', lg: 'h-control-lg text-sm' }

/**
 * A one-line, JQL-style query for filtering records:
 * `project = ING AND status != Done ORDER BY priority`. Suggests fields,
 * operators and values as you type (a combobox), checks the query live and
 * says what's wrong under the bar. Enter runs a valid query through
 * `onSubmit`; the app filters with `matchQuery` from `./query`.
 */
export function QueryBar({
  fields, value, onChange, onSubmit, label, hideLabel, placeholder = 'Filter, e.g. status != Done AND labels = freshness', size = 'md', className, actions, id,
}: {
  /** The fields people can query, with their kinds and values. */
  fields: QueryField[]
  value: string
  onChange: (text: string) => void
  /** Enter with the list closed or nothing highlighted, and the query valid. Not called while it has errors. */
  onSubmit?: (text: string, parsed: ParsedQuery) => void
  /** The field's name ("Filter work items"). Visible unless hideLabel. */
  label: string
  /** Keep the label for screen readers only, when the bar's place says what it is. */
  hideLabel?: boolean
  placeholder?: string
  size?: ControlSize
  /** Layout only. */
  className?: string
  /** A slot after the bar: a Save filter button, a help link. */
  actions?: ReactNode
  /** Id of the input, for a label elsewhere. */
  id?: string
}) {
  const auto = useId()
  const inputId = id ?? `${auto}-input`
  const listId = `${auto}-list`
  const errorId = `${auto}-errors`
  const input = useRef<HTMLInputElement>(null)
  const [caret, setCaret] = useState(value.length)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [announce, setAnnounce] = useState('')
  const pendingCaret = useRef<number | null>(null)

  const parsed = useMemo(() => parseQuery(value, fields), [value, fields])
  const completion = useMemo(() => completeQuery(value, caret, fields), [value, caret, fields])
  const items = completion.items
  const shown = open && items.length > 0
  const invalid = parsed.errors.length > 0

  // After accepting a suggestion, put the caret at the end of what was inserted.
  useLayoutEffect(() => {
    if (pendingCaret.current === null || !input.current) return
    input.current.setSelectionRange(pendingCaret.current, pendingCaret.current)
    pendingCaret.current = null
  }, [value])

  const syncCaret = () => setCaret(input.current?.selectionStart ?? value.length)

  const accept = (item: QueryCompletionItem) => {
    const next = value.slice(0, completion.from) + item.insert + value.slice(completion.to)
    const at = completion.from + item.insert.length
    pendingCaret.current = at
    setCaret(at)
    setActive(-1)
    setOpen(true)
    onChange(next)
  }

  const submit = () => {
    setOpen(false)
    setActive(-1)
    if (invalid) {
      const n = parsed.errors.length
      setAnnounce(`Can't run the query: ${n} ${n === 1 ? 'problem' : 'problems'}. ${parsed.errors[0].message}`)
      return
    }
    setAnnounce('')
    onSubmit?.(value, parsed)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        e.preventDefault()
        if (!shown) {
          setOpen(true)
          setActive(e.key === 'ArrowDown' ? 0 : items.length - 1)
          return
        }
        const step = e.key === 'ArrowDown' ? 1 : -1
        setActive((a) => (a < 0 ? (step > 0 ? 0 : items.length - 1) : (a + step + items.length) % items.length))
        return
      }
      case 'Enter':
        e.preventDefault()
        if (shown && active >= 0 && items[active]) accept(items[active])
        else submit()
        return
      case 'Tab':
        if (shown && active >= 0 && items[active]) {
          e.preventDefault()
          accept(items[active])
        }
        return
      case 'Escape':
        if (shown) {
          // Close the list only; don't let a surrounding dialog close too.
          e.preventDefault()
          e.stopPropagation()
          setOpen(false)
          setActive(-1)
        }
        return
    }
  }

  const activeId = shown && active >= 0 ? `${listId}-${active}` : undefined

  return (
    <div className={clsx('flex min-w-0 flex-col gap-1', className)}>
      <label htmlFor={inputId} className={hideLabel ? 'sr-only' : 'text-2xs font-medium text-fg-muted'}>{label}</label>
      <div className="flex min-w-0 items-center gap-1.5">
        <div className={clsx('relative flex min-w-0 flex-1 items-center', HEIGHT[size], fieldBox)}>
          <Search size={size === 'lg' ? 15 : 13} aria-hidden className="ml-2 shrink-0 text-fg-subtle" />
          <input
            ref={input}
            id={inputId}
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={shown}
            aria-controls={listId}
            aria-activedescendant={activeId}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? errorId : undefined}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            value={value}
            placeholder={placeholder}
            onChange={(e) => {
              setCaret(e.target.selectionStart ?? e.target.value.length)
              setOpen(true)
              setActive(-1)
              onChange(e.target.value)
            }}
            onSelect={syncCaret}
            onClick={() => { syncCaret(); setOpen(true) }}
            onFocus={() => setOpen(true)}
            onBlur={() => { setOpen(false); setActive(-1) }}
            onKeyDown={onKeyDown}
            className="h-full min-w-0 flex-1 bg-transparent px-2 font-mono outline-none placeholder:font-sans placeholder:text-fg-subtle"
          />
          <ul
            id={listId}
            role="listbox"
            aria-label={`${label} suggestions`}
            hidden={!shown}
            className="absolute top-full left-0 z-(--layer-popover) mt-1 max-h-72 w-full min-w-64 overflow-y-auto rounded-md bg-surface-3 p-1 text-fg shadow-elevation-3"
          >
            {shown && items.map((it, i) => (
              <li
                key={`${it.label}-${i}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                // Keep focus in the input while picking with the mouse.
                onMouseDown={(e) => e.preventDefault()}
                onMouseMove={() => active !== i && setActive(i)}
                onClick={() => accept(it)}
                className={clsx(
                  'flex h-control cursor-default items-center gap-3 rounded-sm px-2 text-xs select-none',
                  i === active ? 'bg-primary text-primary-fg' : 'text-fg',
                )}
              >
                <Truncated><span className="min-w-0 flex-1 truncate font-mono">{it.label}</span></Truncated>
                {it.detail && <Truncated><span className={clsx('shrink-0 truncate text-2xs', i === active ? 'text-primary-fg' : 'text-fg-muted')}>{it.detail}</span></Truncated>}
              </li>
            ))}
          </ul>
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </div>
      <div id={errorId} hidden={!invalid} className="flex flex-col gap-0.5">
        {parsed.errors.map((e, i) => (
          <p key={`${e.from}-${i}`} className="text-2xs text-danger-text">
            {e.message}
          </p>
        ))}
      </div>
      <div role="status" className="sr-only">{announce}</div>
    </div>
  )
}
