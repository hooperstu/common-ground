/**
 * StaleNotice: for readers of a sealed report version (FB-036 item 4). When a
 * table the version read has newer data, it says so ("Newer data since this
 * version: 2 tables"), lists the tables on expand and offers an optional
 * action ("Run again"). It never refreshes the version: a sealed version
 * keeps the data it was made from. Built on Callout.
 *
 * Pass only the tables this person may see; the count is of those.
 */
import { useId, useState, type ReactElement, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, History } from 'lucide-react'
import { Callout } from '../Callout'
import { Link, type LinkRenderProps } from '../Link'
import { formatUtc } from '../time'

/** A table with newer data than the version read. */
export type StaleTable = {
  /** The table's path ("marts.port_calls"). */
  name: string
  /** Link into the Soup. */
  href?: string
  /** The snapshot the version read. */
  readSnapshot?: string
  /** The table's newest snapshot. */
  latestSnapshot?: string
  /** When the newest data arrived. */
  updatedAt?: Date | number
}

export type StaleNoticeProps = {
  /** Tables with newer data. Nothing renders when empty. */
  tables: StaleTable[]
  /** What the reader is looking at, in the title: "Newer data since this version". */
  subject?: string
  /** An action for people who may act ("Run again", "Open the latest version"). Never runs by itself. */
  action?: ReactNode
  /** Start with the tables listed. */
  defaultOpen?: boolean
  /** Route the table links without a reload: as Link's `render`. */
  renderLink?: (props: LinkRenderProps) => ReactElement
  className?: string
}

export function StaleNotice({ tables, subject = 'this version', action, defaultOpen = false, renderLink, className }: StaleNoticeProps) {
  const [open, setOpen] = useState(defaultOpen)
  const listId = useId()
  if (!tables.length) return null
  const n = tables.length
  const Chevron = open ? ChevronDown : ChevronRight
  return (
    <Callout
      intent="primary"
      icon={History}
      className={className}
      title={`Newer data since ${subject}: ${n.toLocaleString('en-GB')} ${n === 1 ? 'table' : 'tables'}`}
      action={action}
    >
      <p>This version still shows the data it was made from.</p>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
        className="mt-1 inline-flex items-center gap-1 rounded-sm text-2xs font-medium text-primary-text hover:underline focus-visible:outline focus-visible:outline-1 focus-visible:outline-focus"
      >
        <Chevron size={12} aria-hidden />
        {open ? 'Hide tables' : 'Show tables'}
      </button>
      <ul id={listId} hidden={!open} className="mt-1 flex flex-col gap-0.5 text-2xs">
        {tables.map((t) => (
          <li key={t.name} className="flex flex-wrap items-baseline gap-x-2">
            {t.href ? (
              <Link href={t.href} render={renderLink} className="font-mono">{t.name}</Link>
            ) : (
              <span className="font-mono text-fg">{t.name}</span>
            )}
            {(t.readSnapshot || t.latestSnapshot) && (
              <span data-numeric>
                {t.readSnapshot && <>read snapshot {t.readSnapshot}</>}
                {t.readSnapshot && t.latestSnapshot && ', '}
                {t.latestSnapshot && <>now {t.latestSnapshot}</>}
              </span>
            )}
            {t.updatedAt !== undefined && (
              <span data-numeric>
                updated <time dateTime={new Date(t.updatedAt).toISOString()}>{formatUtc(t.updatedAt, { time: true })}</time>
              </span>
            )}
          </li>
        ))}
      </ul>
    </Callout>
  )
}
