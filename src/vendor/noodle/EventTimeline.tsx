import type { ReactNode } from 'react'
import clsx from 'clsx'
import { Tag } from './Tag'
import type { Intent } from './intent'

export type EventTimelineItem = {
  /** Unique within the timeline. */
  id: string
  /** When, as text: "3 March 2026", "Spring 2025", "Week 12", "Q3". Shown exactly as given. */
  when: ReactNode
  /** A machine-readable date for `<time dateTime>` when there is one ("2026-03-03", "2025-03"). */
  dateTime?: string
  /** What happened. */
  title: ReactNode
  /** A line or two of detail. */
  description?: ReactNode
  /** A short status tag after the title ("Done", "Delayed"), with its word. */
  tag?: { label: string; intent?: Intent }
  /** Highlight this event (today, a milestone): a filled dot. Say why in the text too. */
  highlight?: boolean
}

/**
 * A read-only line of events with dates as text: a campaign's milestones in a
 * report, a project's history, what happened when. Newest last by convention
 * (the order is yours). Nothing is selectable: it is an ordered list. To pick
 * one of a thing's versions, use Timeline; for dated bars, Gantt.
 */
export function EventTimeline({ items, label, empty = 'Nothing yet.', className }: {
  items: EventTimelineItem[]
  /** Names the list ("Campaign milestones"). */
  label?: string
  /** Shown when there are no items. */
  empty?: ReactNode
  /** Layout only. */
  className?: string
}) {
  if (!items.length) return <p className={clsx('m-0 text-xs text-fg-muted', className)}>{empty}</p>
  return (
    <ol aria-label={label} className={clsx('m-0 flex min-w-0 list-none flex-col p-0', className)}>
      {items.map((item, i) => {
        const first = i === 0
        const last = i === items.length - 1
        return (
          <li key={item.id} className="relative grid min-w-0 grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2 py-1.5">
            <span aria-hidden className="relative flex justify-center">
              <span className={clsx('absolute left-1/2 w-px -translate-x-1/2 bg-line-strong', first ? 'top-2.5' : '-top-1.5', last ? 'h-2.5' : '-bottom-1.5', first && last && 'hidden')} />
              <span className={clsx('relative mt-1 rounded-full', item.highlight ? 'size-3 bg-primary ring-2 ring-primary-soft' : 'size-2.5 border-2 border-line-strong bg-surface-1')} />
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              {item.dateTime
                ? <time dateTime={item.dateTime} data-numeric className="text-2xs text-fg-muted">{item.when}</time>
                : <span data-numeric className="text-2xs text-fg-muted">{item.when}</span>}
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <span className={clsx('min-w-0 text-xs text-fg', item.highlight ? 'font-semibold' : 'font-medium')}>{item.title}</span>
                {item.tag && <Tag intent={item.tag.intent}>{item.tag.label}</Tag>}
              </span>
              {item.description && <span className="text-2xs text-fg-muted">{item.description}</span>}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
