import { Truncated } from './Tooltip'
import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { FileText, Search, SearchX, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { TextInput } from './Input'
import { Tag } from './Tag'
import { NonIdealState } from './Callout'

/** One template people can start from. */
export type TemplateItem = {
  id: string
  /** Plain text; the card's accessible name. */
  name: string
  /** One or two sentences: what it's for. Searched, and read as the card's description. */
  description: string
  /** Shown on the card. Defaults to a page icon. */
  icon?: LucideIcon
  /** Groups templates; a filter row appears when there are two or more categories. */
  category?: string
  /** A rendered preview of what the template creates, shown in the preview pane. */
  preview?: ReactNode
  /** A short word on the card ("New", "Recommended"). */
  badge?: string
  /**
   * Always first, under every category: the start-from-nothing option ("Blank report").
   * A pinned template gets no category chip of its own; search still filters it.
   */
  pinned?: boolean
}

export type TemplateGalleryProps = {
  templates: TemplateItem[]
  /** Selected template id, or null for none (controlled). */
  value: string | null
  onValueChange: (id: string) => void
  /** Accessible name of the group of cards ("Page templates"). */
  label: string
  /** Double-click or Enter on a card: use it now ("Use template"). */
  onConfirm?: (id: string) => void
  /** A search box over name and description. Default: shown when there are more than 6 templates. */
  search?: boolean
  className?: string
}

const ALL = '__all__'

/**
 * Pick one template to start from: a single-select group of cards with an
 * optional category filter and search, beside a preview of the selected
 * template. Pinned templates (a blank start) lead the list under every category.
 * The preview sits beside the cards when the gallery's own container
 * is wide (48rem+), and below them when it's narrow (a dialog, a phone).
 */
export function TemplateGallery({ templates, value, onValueChange, label, onConfirm, search, className }: TemplateGalleryProps) {
  const uid = useId()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState(ALL)
  const cards = useRef(new Map<string, HTMLDivElement>())

  const categories = useMemo(() => {
    const seen: string[] = []
    for (const t of templates) if (!t.pinned && t.category && !seen.includes(t.category)) seen.push(t.category)
    return seen
  }, [templates])
  const showCategories = categories.length > 1
  const showSearch = search ?? templates.length > 6

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const shown = templates.filter((t) =>
      (t.pinned || !showCategories || category === ALL || t.category === category)
      && (!q || t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q)))
    // Pinned templates lead, in their given order; the rest keep theirs.
    return [...shown.filter((t) => t.pinned), ...shown.filter((t) => !t.pinned)]
  }, [templates, query, category, showCategories])

  const selected = templates.find((t) => t.id === value) ?? null
  // Roving focus: the selected card is the tab stop when it's visible, else the first card.
  const tabStop = visible.some((t) => t.id === value) ? value : visible[0]?.id

  const move = (from: number, to: number) => {
    const t = visible[Math.max(0, Math.min(visible.length - 1, to))]
    if (!t || to === from) return
    onValueChange(t.id)
    cards.current.get(t.id)?.focus()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>, i: number, t: TemplateItem) => {
    switch (e.key) {
      case 'ArrowDown': case 'ArrowRight': e.preventDefault(); move(i, i + 1 >= visible.length ? 0 : i + 1); break
      case 'ArrowUp': case 'ArrowLeft': e.preventDefault(); move(i, i - 1 < 0 ? visible.length - 1 : i - 1); break
      case 'Home': e.preventDefault(); move(i, 0); break
      case 'End': e.preventDefault(); move(i, visible.length - 1); break
      case ' ': e.preventDefault(); onValueChange(t.id); break
      case 'Enter':
        e.preventDefault()
        onValueChange(t.id)
        onConfirm?.(t.id)
        break
    }
  }

  const count = visible.length === templates.length
    ? `${templates.length} template${templates.length === 1 ? '' : 's'}`
    : `${visible.length} of ${templates.length} templates`

  return (
    <div className={clsx('@container min-w-0', className)}>
      <div className="grid gap-3 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-2">
          {(showSearch || showCategories) && (
            <div className="flex flex-col gap-2">
              {showSearch && (
                <TextInput
                  type="search"
                  leftIcon={Search}
                  aria-label="Search templates"
                  placeholder="Search templates"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              )}
              {showCategories && (
                <div role="group" aria-label="Category" className="flex flex-wrap gap-1">
                  {[ALL, ...categories].map((c) => {
                    const on = category === c
                    return (
                      <button
                        key={c}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setCategory(c)}
                        className={clsx(
                          'inline-flex h-control-sm items-center rounded-full border px-2.5 text-xs whitespace-nowrap focus-visible:outline-offset-1 transition-colors duration-(--duration-fast)',
                          on ? 'border-primary bg-primary-soft text-primary-text font-medium' : 'border-line bg-surface-1 text-fg-muted hover:bg-surface-hover hover:text-fg',
                        )}
                      >
                        {c === ALL ? 'All' : c}
                      </button>
                    )
                  })}
                </div>
              )}
              <div className="sr-only" aria-live="polite">{count}</div>
            </div>
          )}

          {visible.length === 0 ? (
            <NonIdealState
              icon={SearchX}
              title="No templates match"
              description={query ? `Nothing matches "${query.trim()}"${showCategories && category !== ALL ? ` in ${category}` : ''}.` : `No templates in ${category}.`}
              className="rounded-md border border-dashed border-line"
            />
          ) : (
            <div role="radiogroup" aria-label={label} className="grid gap-2 @md:grid-cols-2 @3xl:grid-cols-1 @5xl:grid-cols-2">
              {visible.map((t, i) => {
                const on = t.id === value
                const Icon = t.icon ?? FileText
                return (
                  <div
                    key={t.id}
                    ref={(el) => { if (el) cards.current.set(t.id, el); else cards.current.delete(t.id) }}
                    role="radio"
                    aria-checked={on}
                    aria-labelledby={`${uid}-${t.id}-name`}
                    aria-describedby={`${uid}-${t.id}-desc`}
                    tabIndex={t.id === tabStop ? 0 : -1}
                    onClick={() => onValueChange(t.id)}
                    onDoubleClick={() => { onValueChange(t.id); onConfirm?.(t.id) }}
                    onKeyDown={(e) => onKeyDown(e, i, t)}
                    className={clsx(
                      'flex min-w-0 cursor-default gap-2.5 rounded-md border p-2.5 select-none focus-visible:outline-offset-1 transition-colors duration-(--duration-fast)',
                      on ? 'border-primary bg-primary-soft' : 'border-line bg-surface-1 hover:bg-surface-hover',
                    )}
                  >
                    <span className={clsx('flex size-7 shrink-0 items-center justify-center rounded-sm', on ? 'bg-primary text-primary-fg' : 'bg-surface-2 text-fg-muted')} aria-hidden>
                      <Icon size={15} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Truncated><span id={`${uid}-${t.id}-name`} className="truncate text-xs font-semibold text-fg">{t.name}</span></Truncated>
                        {t.badge && <Tag intent={on ? 'none' : 'primary'} className="shrink-0">{t.badge}</Tag>}
                      </span>
                      <span id={`${uid}-${t.id}-desc`} className="mt-0.5 block text-xs text-fg-muted">
                        {t.description}
                        {t.category && !t.pinned && showCategories && <span className="sr-only">. Category: {t.category}</span>}
                      </span>
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <section
          aria-label={selected ? `Preview of ${selected.name}` : 'Template preview'}
          tabIndex={0}
          className="flex max-h-[28rem] min-h-40 min-w-0 flex-col overflow-auto rounded-md border border-line bg-surface-1 focus-visible:outline-offset-1 @3xl:max-h-[36rem]"
        >
          {selected ? (
            <>
              <div className="sticky top-0 border-b border-line bg-surface-1 px-3 py-2">
                <div className="text-2xs font-medium text-fg-muted">Preview</div>
                <Truncated><div className="truncate text-sm font-semibold text-fg">{selected.name}</div></Truncated>
              </div>
              <div className="min-w-0 flex-1 p-3">
                {selected.preview ?? <p className="text-xs text-fg-muted">{selected.description}</p>}
              </div>
            </>
          ) : (
            <NonIdealState icon={FileText} title="No template selected" description="Choose a template to see what it creates." />
          )}
        </section>
      </div>
    </div>
  )
}
