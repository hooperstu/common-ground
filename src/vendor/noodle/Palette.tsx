import { useId, useMemo, useState, type DragEvent, type ReactNode } from 'react'
import { GripVertical, Plus, Search, SearchX, Shapes, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { TextInput } from './Input'
import { Button } from './Button'
import { Tag } from './Tag'
import { Truncated } from './Tooltip'
import { NonIdealState } from './Callout'

/** One thing people can drag out of a Palette (a block, a chart, a section). */
export type PaletteItem = {
  id: string
  /** Plain text: the row's name and the Add button's accessible name. */
  name: string
  /** Searched with the name; not shown (screens carry no hint text). */
  keywords?: string
  icon?: LucideIcon
  /** What it looks like (a ChartPicture), for `view="tiles"`. Without one the tile shows the icon. */
  picture?: ReactNode
  /** Groups rows under a heading, in the order groups first appear. */
  group?: string
  /** A short word after the name ("r3", "Only me"). */
  badge?: string
}

export type PaletteProps = {
  items: PaletteItem[]
  /**
   * The drag data type the rows carry (lower case, such as
   * 'application/x-cat-block'). The drop target accepts this type: a
   * Notebook's `drop`, or your own. The data is the item's id.
   */
  dragType: string
  /** The row's Add button: add it where the person is working (below the selected cell). */
  onAdd: (item: PaletteItem) => void
  /** Accessible name of the list ("Templates"). */
  label: string
  /** `tiles` shows each item's picture with its name under it, as many across as fit. Default `list`. */
  view?: 'list' | 'tiles'
  /** A search box over name and keywords. Default: shown when there are more than 6 items. */
  search?: boolean
  /** Read only: no dragging and no Add. */
  disabled?: boolean
  className?: string
}

/**
 * A list of things to drag into a builder (a Notebook, a canvas), for a side
 * panel. Every row drags, and has an Add button that does the same without a
 * mouse. Grouped, with search.
 */
export function Palette({ items, dragType, onAdd, label, view = 'list', search, disabled, className }: PaletteProps) {
  const id = useId()
  const [query, setQuery] = useState('')
  const [dragging, setDragging] = useState<string | null>(null)
  const type = dragType.toLowerCase()
  const showSearch = search ?? items.length > 6
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? items.filter((i) => `${i.name} ${i.keywords ?? ''} ${i.group ?? ''}`.toLowerCase().includes(q)) : items
  }, [items, query])
  const groups = useMemo(() => {
    const out: { name: string; items: PaletteItem[] }[] = []
    for (const i of visible) {
      const g = i.group ?? ''
      let at = out.find((x) => x.name === g)
      if (!at) out.push((at = { name: g, items: [] }))
      at.items.push(i)
    }
    return out
  }, [visible])

  const start = (item: PaletteItem) => (e: DragEvent<HTMLLIElement>) => {
    e.dataTransfer.effectAllowed = 'copy'
    e.dataTransfer.setData(type, item.id)
    e.dataTransfer.setData('text/plain', item.name)
    setDragging(item.id)
  }

  return (
    <div className={clsx('flex min-w-0 flex-col gap-2', className)} role="region" aria-label={label}>
      {showSearch && (
        <TextInput
          type="search"
          size="sm"
          leftIcon={Search}
          aria-label={`Search ${label.toLowerCase()}`}
          placeholder="Search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {visible.length === 0 ? (
        <NonIdealState icon={query ? SearchX : Shapes} title={query ? 'Nothing matches' : `No ${label.toLowerCase()}`} />
      ) : (
        groups.map((g, gi) => {
          const headId = `${id}-g${gi}`
          return (
            <div key={g.name || gi} className="flex flex-col gap-0.5">
              {g.name && <h3 id={headId} className="px-1 pt-1 text-2xs font-semibold text-fg-muted">{g.name}</h3>}
              <ul aria-labelledby={g.name ? headId : undefined} aria-label={g.name ? undefined : label} className={view === 'tiles' ? 'grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-1.5' : 'flex flex-col gap-0.5'}>
                {g.items.map((item) => {
                  const Icon = item.icon
                  if (view === 'tiles') return (
                    <li
                      key={item.id}
                      draggable={!disabled}
                      onDragStart={start(item)}
                      onDragEnd={() => setDragging(null)}
                      data-palette-item={item.id}
                      className={clsx(
                        'relative flex min-w-0 flex-col gap-1 rounded-md border border-line bg-surface-1 p-1.5 text-2xs text-fg',
                        !disabled && 'cursor-grab hover:border-line-strong hover:bg-surface-hover active:cursor-grabbing',
                        dragging === item.id && 'opacity-50',
                      )}
                    >
                      <span className="flex h-14 items-center justify-center">{item.picture ?? (Icon && <Icon size={24} aria-hidden className="text-fg-muted" />)}</span>
                      <span className="flex min-h-control-sm items-center gap-1">
                        <span className="min-w-0 flex-1 wrap-break-word">{item.name}{item.badge && <> <Tag>{item.badge}</Tag></>}</span>
                        {!disabled && <Button size="sm" variant="minimal" icon={Plus} aria-label={`Add ${item.name}`} onClick={() => onAdd(item)} />}
                      </span>
                    </li>
                  )
                  return (
                    <li
                      key={item.id}
                      draggable={!disabled}
                      onDragStart={start(item)}
                      onDragEnd={() => setDragging(null)}
                      data-palette-item={item.id}
                      className={clsx(
                        'group/row flex min-h-control-sm items-center gap-1.5 rounded-md border border-transparent px-1 text-xs text-fg',
                        !disabled && 'cursor-grab hover:border-line hover:bg-surface-1 active:cursor-grabbing',
                        dragging === item.id && 'opacity-50',
                      )}
                    >
                      {!disabled && <GripVertical size={13} aria-hidden className="shrink-0 text-fg-subtle" />}
                      {Icon && <Icon size={14} aria-hidden className="shrink-0 text-fg-muted" />}
                      <Truncated><span className="block min-w-0 flex-1 truncate">{item.name}</span></Truncated>
                      {item.badge && <Tag className="shrink-0">{item.badge}</Tag>}
                      {!disabled && (
                        <Button size="sm" variant="minimal" icon={Plus} aria-label={`Add ${item.name}`} onClick={() => onAdd(item)} />
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })
      )}
    </div>
  )
}
