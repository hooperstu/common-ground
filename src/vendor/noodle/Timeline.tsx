import { Truncated } from './Tooltip'
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Ban, CircleCheck, PencilLine, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { Tag } from './Tag'
import { MarkingTag } from './MarkingBanner'
import type { Intent } from './intent'
import { VERSION_CHANGES, type VersionChange } from './VersionTag'
import { formatDateTime } from './time'

/* ---- Types --------------------------------------------------------------- */

/** Lifecycle state of a version or revision. */
export type TimelineState = 'published' | 'withdrawn' | 'draft'

export type TimelineItem = {
  /** Unique within the timeline. */
  id: string
  /** Plain text: the option's accessible name ("v3", "Revision 12"). */
  label: string
  /** When it happened. A Date, or an ISO 8601 string; it becomes the `<time dateTime>`. */
  timestamp: Date | string
  /** Shown instead of the formatted timestamp ("Today, 09:14"). The `dateTime` attribute stays machine-readable. */
  timeLabel?: ReactNode
  /** Lifecycle state: a Tag with text and an icon, never colour alone. */
  state?: TimelineState
  /** For numbered releases: a new period (2.0) or an update to one (2.1). Shown as a neutral Tag; `versionChange(number)` gives it. */
  change?: VersionChange
  /** Protective marking of this version ("OFFICIAL-SENSITIVE"). Shown as a Tag with the marking's intent and icon. */
  marking?: string
  /** One or two lines under the timestamp: who changed what. */
  description?: ReactNode
  /** Can't be selected; still focusable, so it is announced. */
  disabled?: boolean
}

/** State → intent, icon and word. The word is always shown. */
const STATE: Record<TimelineState, { intent: Intent; icon: LucideIcon; text: string }> = {
  published: { intent: 'success', icon: CircleCheck, text: 'Published' },
  withdrawn: { intent: 'danger', icon: Ban, text: 'Withdrawn' },
  draft: { intent: 'none', icon: PencilLine, text: 'Draft' },
}


const toDate = (t: Date | string) => (t instanceof Date ? t : new Date(t))
const isoOf = (t: Date | string) => {
  const d = toDate(t)
  return Number.isNaN(d.getTime()) ? String(t) : d.toISOString()
}

/* ---- Component ----------------------------------------------------------- */

/**
 * The history of one thing as a vertical line of versions or revisions,
 * newest first by convention (the order is yours). Each item has a label, a
 * timestamp, a state tag (published, withdrawn, draft) with an icon, an
 * optional marking and a description.
 *
 * One item is `current` (the live version: a filled dot and a "Current" tag)
 * and one may be selected (the one being viewed). It is a single-select
 * listbox with roving focus: ↑/↓, Home/End move, Enter or Space selects.
 * Selection can be controlled (`selected`) or not (`defaultSelected`).
 */
export function Timeline({
  items, label, labelledBy, current,
  selected: selectedProp, defaultSelected = null, onSelectedChange,
  formatTime, empty, className,
}: {
  items: TimelineItem[]
  /** Accessible name ("Report versions"). Or `labelledBy`. */
  label?: string
  labelledBy?: string
  /** Id of the current (live) item. Highlighted and marked `aria-current`. */
  current?: string
  /** Selected item id (controlled). `null` for none. */
  selected?: string | null
  /** Initially selected item id (uncontrolled). */
  defaultSelected?: string | null
  /** Called with the newly selected id and its item. */
  onSelectedChange?: (id: string, item: TimelineItem) => void
  /** Formats each timestamp. Defaults to the reader's locale, medium date and short time. */
  formatTime?: (date: Date) => ReactNode
  /** Shown when there are no items. */
  empty?: ReactNode
  /** Size and layout. Give a max height to scroll a long history. */
  className?: string
}) {
  const uid = useId()
  const [own, setOwn] = useState<string | null>(defaultSelected)
  const selected = selectedProp !== undefined ? selectedProp : own
  const [focusId, setFocusId] = useState<string | null>(null)
  const els = useRef(new Map<string, HTMLDivElement>())

  if (!items.length) {
    return <div className={clsx('px-3 py-4 text-xs text-fg-muted', className)}>{empty ?? 'No versions yet.'}</div>
  }

  const ids = items.map((i) => i.id)
  // The one tab stop: the focused item, else the selected, else the current, else the first.
  const tabStop = [focusId, selected, current].find((id) => id != null && ids.includes(id)) ?? ids[0]

  const select = (item: TimelineItem) => {
    if (item.disabled || item.id === selected) return
    if (selectedProp === undefined) setOwn(item.id)
    onSelectedChange?.(item.id, item)
  }

  const focusAt = (index: number) => {
    const id = ids[Math.max(0, Math.min(ids.length - 1, index))]
    setFocusId(id)
    els.current.get(id)?.focus()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>, index: number) => {
    const item = items[index]
    switch (e.key) {
      case 'ArrowDown': focusAt(index + 1); break
      case 'ArrowUp': focusAt(index - 1); break
      case 'Home': focusAt(0); break
      case 'End': focusAt(ids.length - 1); break
      case 'Enter':
      case ' ': select(item); break
      default: return
    }
    e.preventDefault()
  }

  return (
    <div
      role="listbox"
      aria-label={label}
      aria-labelledby={labelledBy}
      aria-orientation="vertical"
      className={clsx('min-w-0 overflow-y-auto py-1', className)}
    >
      {items.map((item, i) => {
        const isCurrent = item.id === current
        const isSel = item.id === selected
        const state = item.state ? STATE[item.state] : null
        const date = toDate(item.timestamp)
        const time = item.timeLabel ?? (Number.isNaN(date.getTime()) ? String(item.timestamp) : (formatTime ?? formatDateTime)(date))
        const labelId = `${uid}-${i}-label`
        const detailId = `${uid}-${i}-detail`
        const first = i === 0
        const last = i === items.length - 1
        return (
          <div
            key={item.id}
            ref={(el) => { if (el) els.current.set(item.id, el); else els.current.delete(item.id) }}
            role="option"
            aria-selected={isSel}
            aria-current={isCurrent || undefined}
            aria-disabled={item.disabled || undefined}
            aria-labelledby={labelId}
            aria-describedby={detailId}
            aria-posinset={i + 1}
            aria-setsize={items.length}
            tabIndex={tabStop === item.id ? 0 : -1}
            onClick={() => { setFocusId(item.id); select(item) }}
            onFocus={() => setFocusId(item.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={clsx(
              'relative grid min-h-row cursor-default grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2 rounded-sm py-1.5 pr-2 pl-1 select-none',
              'transition-colors duration-(--duration-fast) motion-reduce:transition-none',
              'focus-visible:-outline-offset-2',
              isSel ? 'bg-primary-soft' : 'hover:bg-surface-hover',
              item.disabled && 'opacity-45',
            )}
          >
            {/* Rail: connector and dot. Decorative; state and currency are in text. */}
            <span aria-hidden className="relative flex justify-center">
              <span
                className={clsx(
                  'absolute left-1/2 w-px -translate-x-1/2 bg-line-strong',
                  first ? 'top-2.5' : '-top-1.5',
                  last ? 'h-2.5' : '-bottom-1.5',
                  first && last && 'hidden',
                )}
              />
              <span
                className={clsx(
                  'relative mt-1 rounded-full',
                  isCurrent
                    ? 'size-3 bg-primary ring-2 ring-primary-soft'
                    : clsx('size-2.5 border-2 bg-surface-1', isSel ? 'border-primary' : 'border-line-strong'),
                )}
              />
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <Truncated><span id={labelId} className={clsx('min-w-0 truncate text-xs text-fg', isCurrent || isSel ? 'font-semibold' : 'font-medium')}>
                  {item.label}
                </span></Truncated>
                <span id={detailId} className="contents">
                  {isCurrent && <Tag intent="primary">Current</Tag>}
                  {item.change && <Tag icon={VERSION_CHANGES[item.change].icon}>{VERSION_CHANGES[item.change].label}</Tag>}
                  {state && <Tag intent={state.intent} icon={state.icon}>{state.text}</Tag>}
                  {item.marking && <MarkingTag marking={item.marking} />}
                  <time dateTime={isoOf(item.timestamp)} data-numeric className="basis-full text-2xs text-fg-muted">{time}</time>
                  {item.description && <span className="basis-full text-2xs text-fg-muted">{item.description}</span>}
                </span>
              </span>
            </span>
          </div>
        )
      })}
    </div>
  )
}
