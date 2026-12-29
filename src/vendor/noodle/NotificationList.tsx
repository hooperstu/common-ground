import { Truncated } from './Tooltip'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Bell, CheckCheck, X, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { SOFT, type Intent } from './intent'
import { formatDateTime, relativeTime, useNow } from './time'
import { Button, IconButton } from './Button'
import { SegmentedControl } from './ToggleGroup'
import { routeClick, useNavigateFn } from './navigate'

export type NotificationItem = {
  id: string
  at: Date
  /** One line: who did what ("Ben assigned you ING-412"). */
  title: ReactNode
  /** Detail under the title, two lines at most. */
  body?: ReactNode
  /** The person or system behind it. */
  actor?: string
  /** Defaults to a bell. */
  icon?: LucideIcon
  /** Colours the icon's badge; the title must still say what happened. */
  intent?: Intent
  /** Opens as a link. Without it the row is a button that calls onOpen. */
  href?: string
  unread: boolean
  /** Groups by this label (in first-seen order) instead of by day. */
  group?: string
}

export type NotificationFilter = 'all' | 'unread'

/** Same calendar day in UTC, the time zone every date in Noodle is written in. */
function sameDay(a: Date, b: Date) {
  return a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth() && a.getUTCDate() === b.getUTCDate()
}

/** Groups notifications: by `group` when any item has one, else "Today", "Yesterday", "Earlier" against `now`. */
export function groupNotifications(items: NotificationItem[], now: Date) {
  const byGroup = items.some((i) => i.group)
  const yesterday = new Date(now.getTime() - 86400000)
  const out = new Map<string, NotificationItem[]>()
  if (!byGroup) for (const k of ['Today', 'Yesterday', 'Earlier']) out.set(k, [])
  for (const item of items) {
    const key = byGroup ? item.group ?? 'Other' : sameDay(item.at, now) ? 'Today' : sameDay(item.at, yesterday) ? 'Yesterday' : 'Earlier'
    if (!out.has(key)) out.set(key, [])
    out.get(key)!.push(item)
  }
  return [...out].filter(([, list]) => list.length).map(([label, list]) => ({ label, items: list }))
}

/**
 * An inbox of notifications: assignments, mentions, failed runs, approvals.
 * Grouped by day (or by `group`), newest first within a group as given. Each
 * row says it's unread in words as well as with a dot; the whole row opens the
 * item. With `onMarkRead` the dot is the mark read / unread button (filled
 * when unread, a ring when read); without it the dot is decoration. The header keeps a live
 * unread count, an All / Unread filter and "Mark all as read". With
 * `onDismiss`, each row has a Dismiss button and the header "Dismiss all
 * read"; when a row goes, focus moves to the next row, else the previous one,
 * else the list's heading.
 */
export function NotificationList({
  items, label, onOpen, onMarkRead, onMarkAllRead, onDismiss, filter: filterProp, onFilterChange, empty, className,
}: {
  items: NotificationItem[]
  /** Heads the list and names it ("Notifications"). */
  label: string
  /** A row was opened (click anywhere on it, or Enter). Mark it read here if that's the rule. */
  onOpen?: (item: NotificationItem) => void
  /** Adds the per-row mark read / unread button. */
  onMarkRead?: (ids: string[], read: boolean) => void
  /** Adds "Mark all as read" to the header. */
  onMarkAllRead?: () => void
  /**
   * Adds a Dismiss button to each row (named "Dismiss: <title>") and "Dismiss
   * all read" to the header. Remove the items from `items`: focus then moves
   * to the next row, else the previous one, else the heading.
   */
  onDismiss?: (ids: string[]) => void
  /** Controlled filter. Uncontrolled starts at 'all'. */
  filter?: NotificationFilter
  onFilterChange?: (filter: NotificationFilter) => void
  /** Shown when nothing matches the filter. */
  empty?: ReactNode
  className?: string
}) {
  const uid = useId()
  const now = useNow()
  const [ownFilter, setOwnFilter] = useState<NotificationFilter>('all')
  const filter = filterProp ?? ownFilter
  const setFilter = (f: NotificationFilter) => {
    if (filterProp === undefined) setOwnFilter(f)
    onFilterChange?.(f)
  }
  const unread = items.filter((i) => i.unread).length
  const shown = filter === 'unread' ? items.filter((i) => i.unread) : items
  const groups = groupNotifications(shown, now)
  const read = items.filter((i) => !i.unread)

  // Where focus goes once dismissed rows leave `items` (WCAG 2.4.3): the first of
  // `then` still shown (the next rows, then the previous ones), else the heading.
  const root = useRef<HTMLElement>(null)
  const pending = useRef<{ gone: string[]; then: string[] } | null>(null)
  const [said, setSaid] = useState('')
  const order = groups.flatMap((g) => g.items.map((i) => i.id))
  useEffect(() => {
    const p = pending.current
    if (!p || p.gone.some((id) => order.includes(id))) return // not removed yet (the app may be waiting on a server)
    pending.current = null
    const to = p.then.find((id) => order.includes(id))
    const el = to ? root.current?.querySelector<HTMLElement>(`[data-notification="${CSS.escape(to)}"] [data-notification-open]`) : null
    ;(el ?? root.current?.querySelector<HTMLElement>(`#${CSS.escape(`${uid}-h`)}`))?.focus()
  })
  const dismiss = (ids: string[], word: string) => {
    if (!onDismiss || !ids.length) return
    const at = order.indexOf(ids[0])
    const after = at < 0 ? [] : order.slice(at + 1).filter((id) => !ids.includes(id))
    const before = at < 0 ? [] : order.slice(0, at).filter((id) => !ids.includes(id)).reverse()
    pending.current = { gone: ids, then: ids.length === 1 ? [...after, ...before] : [] }
    setSaid(word)
    onDismiss(ids)
  }

  return (
    <section ref={root} aria-labelledby={`${uid}-h`} className={clsx('flex flex-col text-xs text-fg', className)}>
      {onDismiss && <p aria-live="polite" className="sr-only">{said}</p>}
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-2 py-1.5">
        <h2 id={`${uid}-h`} tabIndex={-1} className="rounded-sm text-xs font-semibold outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-focus">{label}</h2>
        <span role="status" data-numeric className="text-2xs text-fg-muted">{unread === 0 ? 'No unread' : `${unread} unread`}</span>
        <div className="flex-1" />
        <SegmentedControl
          label="Show"
          options={[{ value: 'all', label: 'All', count: items.length }, { value: 'unread', label: 'Unread', count: unread }]}
          value={filter}
          onValueChange={setFilter}
        />
        {onMarkAllRead && (
          <Button size="sm" variant="secondary" icon={CheckCheck} disabled={unread === 0} onClick={onMarkAllRead}>
            Mark all as read
          </Button>
        )}
        {onDismiss && (
          <Button size="sm" variant="secondary" icon={X} disabled={read.length === 0} onClick={() => dismiss(read.map((i) => i.id), `${read.length} read ${read.length === 1 ? 'notification' : 'notifications'} dismissed.`)}>
            Dismiss all read
          </Button>
        )}
      </header>

      {groups.length === 0 ? (
        <p className="px-2 py-6 text-center text-fg-muted">
          {empty ?? (filter === 'unread' ? 'No unread notifications. You’re up to date.' : 'No notifications yet.')}
        </p>
      ) : (
        groups.map((g, gi) => (
          <div key={g.label}>
            <h3 id={`${uid}-g${gi}`} className="bg-surface-2 px-2 py-1 text-2xs font-semibold text-fg-muted">{g.label}</h3>
            <ul aria-labelledby={`${uid}-g${gi}`}>
              {g.items.map((item) => (
                <Row key={item.id} item={item} now={now} onOpen={onOpen} onMarkRead={onMarkRead} onDismiss={onDismiss && (() => dismiss([item.id], 'Notification dismissed.'))} />
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  )
}

function Row({ item, now, onOpen, onMarkRead, onDismiss }: {
  item: NotificationItem
  now: Date
  onOpen?: (item: NotificationItem) => void
  onMarkRead?: (ids: string[], read: boolean) => void
  onDismiss?: () => void
}) {
  const id = useId()
  const navigate = useNavigateFn()
  const Icon = item.icon ?? Bell
  // The title is the row's one link or button; its ::before covers the row, so a click anywhere opens it.
  // The dot button is raised above that cover inside the row's own stacking context (isolate), and the
  // Dismiss button comes later in the DOM and is positioned, so both keep their own clicks.
  const cover = "text-left outline-none before:absolute before:inset-0 before:content-[''] focus-visible:before:outline focus-visible:before:outline-2 focus-visible:before:-outline-offset-2 focus-visible:before:outline-focus"
  const title = (
    <>
      {item.unread && <><span className="sr-only">Unread:</span>{' '}</>}
      <span id={`${id}-t`}>{item.title}</span>
    </>
  )
  return (
    <li data-notification={item.id} className="relative isolate flex items-start gap-2 border-b border-line px-2 py-2 hover:bg-surface-hover">
      <span aria-hidden={onMarkRead ? undefined : true} className="mt-1 flex w-2 shrink-0 justify-center">
        {onMarkRead ? (
          // The dot is the toggle: filled when unread, a ring when read. A 24px hit area around an 8px mark (WCAG 2.5.8).
          <button
            type="button"
            aria-label={item.unread ? 'Mark as read' : 'Mark as unread'}
            aria-describedby={`${id}-t`}
            title={item.unread ? 'Mark as read' : 'Mark as unread'}
            onClick={() => onMarkRead([item.id], item.unread)}
            className="relative z-(--layer-sticky) -m-2 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-focus"
          >
            <span aria-hidden data-dot={item.unread ? 'unread' : 'read'} className={clsx('size-2 rounded-full', item.unread ? 'bg-primary' : 'border-[1.5px] border-fg-subtle')} />
          </button>
        ) : item.unread && <span className="size-2 rounded-full bg-primary" />}
      </span>
      <span aria-hidden className={clsx('flex size-6 shrink-0 items-center justify-center rounded-full', SOFT[item.intent ?? 'none'])}>
        <Icon size={13} />
      </span>
      <div className="min-w-0 flex-1">
        <div className={clsx('leading-snug', item.unread ? 'font-semibold text-fg' : 'text-fg')}>
          {item.href ? (
            <a data-notification-open href={item.href} onClick={routeClick(navigate, () => onOpen?.(item))} className={cover}>{title}</a>
          ) : (
            <button data-notification-open type="button" onClick={() => onOpen?.(item)} className={cover}>{title}</button>
          )}
        </div>
        {item.body && <Truncated host="[data-notification-open]"><div className="mt-0.5 line-clamp-2 text-fg-muted">{item.body}</div></Truncated>}
        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-2xs text-fg-muted">
          {item.actor && <span>{item.actor}</span>}
          {item.actor && <span aria-hidden>·</span>}
          <time dateTime={item.at.toISOString()} title={formatDateTime(item.at)}>{relativeTime(item.at, now)}</time>
        </div>
      </div>
      {onDismiss && (
        <>
          <span hidden id={`${id}-d`}>Dismiss:</span>
          <IconButton
            size="sm"
            className="relative"
            icon={X}
            label="Dismiss"
            aria-labelledby={`${id}-d ${id}-t`}
            onClick={onDismiss}
          />
        </>
      )}
    </li>
  )
}
