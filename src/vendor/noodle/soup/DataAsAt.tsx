/**
 * DataAsAt: the small standard line that says which data a report, notebook
 * output or chart was made from (FB-036 item 2): "Data as at 6 December
 * 2026, 09:00 UTC · snapshot 4812 · 3 tables". The snapshot can link to the
 * snapshot in the Soup. One wording everywhere, so readers learn it once.
 */
import type { ReactElement } from 'react'
import { Database } from 'lucide-react'
import clsx from 'clsx'
import { Link, type LinkRenderProps } from '../Link'
import { formatUtc } from '../time'

export type DataAsAtProps = {
  /** The moment the data is as at (the snapshot's time). Shown in UTC. */
  at: Date | number
  /** The snapshot id ("4812"). */
  snapshot?: string
  /** How many tables were read. */
  tables?: number
  /** Link to the snapshot (or the read set) in the Soup. The snapshot words become the link; without a snapshot, the date does. */
  href?: string
  /** Route the link without a reload: as Link's `render`. */
  renderLink?: (props: LinkRenderProps) => ReactElement
  /** Show the time as well as the day. Default true. */
  time?: boolean
  className?: string
}

/** A dot for the eye, a comma for the ear. */
const Sep = () => (
  <>
    <span aria-hidden>·</span>
    <span className="sr-only">,</span>
  </>
)

export function DataAsAt({ at, snapshot, tables, href, renderLink, time = true, className }: DataAsAtProps) {
  const d = typeof at === 'number' ? new Date(at) : at
  const when = (
    <time dateTime={d.toISOString()} data-numeric>
      {formatUtc(d, { time })}
    </time>
  )
  const link = (children: ReactElement | string) =>
    href ? <Link href={href} render={renderLink}>{children}</Link> : children
  return (
    <p className={clsx('inline-flex min-w-0 flex-wrap items-center gap-x-1 text-2xs text-fg-muted', className)} data-data-as-at>
      <Database size={12} aria-hidden className="shrink-0" />
      <span>Data as at {snapshot ? when : link(when)}</span>
      {snapshot && (
        <>
          <Sep />
          <span data-numeric>{link(`snapshot ${snapshot}`)}</span>
        </>
      )}
      {tables !== undefined && (
        <>
          <Sep />
          <span data-numeric>{tables.toLocaleString('en-GB')} {tables === 1 ? 'table' : 'tables'}</span>
        </>
      )}
    </p>
  )
}
