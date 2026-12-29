/**
 * ConnectorCard and ConnectorGrid: the catalogue of connector types (FB-035).
 * A card is one type of outside system a pipeline can read from: its icon,
 * name, one line on what it is, what it is for, and "Set up". The grid lays
 * the cards out to fit the width, with a search box that filters by name,
 * description, purpose and keywords. `CONNECTOR_TYPES` holds the five types
 * Noodle Soup ships with.
 */
import { useId, useState } from 'react'
import { Database, FolderTree, Globe, HardDrive, Search, Server, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { Button } from '../Button'
import { TextInput } from '../Input'

/** One type of connector in the catalogue. */
export type ConnectorType = {
  /** Stable id ("s3", "sftp"). */
  id: string
  /** The type's name ("S3-compatible store"). */
  name: string
  /** One line on what it is. */
  description: string
  /** What it is for ("Landing files that partners drop"). */
  purpose?: string
  /** A Lucide icon for the type. */
  icon?: LucideIcon
  /** Extra words the search should match ("minio bucket object"). */
  keywords?: string
}

/** The connector types Noodle Soup ships with. */
export const CONNECTOR_TYPES: ConnectorType[] = [
  { id: 's3', name: 'S3-compatible store', description: 'Reads objects from a bucket on an S3-compatible store.', purpose: 'Landing files from another lake or an export job.', icon: HardDrive, keywords: 'bucket object minio ceph aws storage' },
  { id: 'sftp', name: 'SFTP drop', description: 'Collects files a partner puts on an SFTP server.', purpose: 'Regular drops of CSV, JSON or Parquet from partners.', icon: Server, keywords: 'ssh file transfer drop partner csv' },
  { id: 'http', name: 'HTTP API', description: 'Calls an HTTP API and pages through its results.', purpose: 'Feeds and reference data published as an API.', icon: Globe, keywords: 'rest json web endpoint feed token' },
  { id: 'postgres', name: 'Database (PostgreSQL)', description: 'Reads tables or a query from a PostgreSQL database.', purpose: 'Copying operational tables into the lake.', icon: Database, keywords: 'sql postgres postgresql jdbc table query' },
  { id: 'smb', name: 'File share (SMB)', description: 'Reads files from a Windows file share.', purpose: 'Spreadsheets and exports kept on a team share.', icon: FolderTree, keywords: 'windows cifs share network drive excel' },
]

export type ConnectorCardProps = {
  /** The connector type to show. */
  connector: ConnectorType
  /** Starts setting up a connection of this type. Give this or `href`. */
  onSetUp?: (connector: ConnectorType) => void
  /** A link to the set-up page instead of a button. */
  href?: string
  /** The words on the action. Default "Set up". */
  setUpLabel?: string
  /** Heading level of the name, to fit the page outline. Default 3. */
  headingLevel?: 2 | 3 | 4
  /** Layout only. */
  className?: string
}

const actionLink = clsx(
  'inline-flex h-control-sm items-center gap-1 self-start rounded-sm border border-line-field px-1.5 text-2xs font-medium text-fg',
  'hover:bg-surface-hover focus-visible:outline focus-visible:outline-1 focus-visible:outline-focus',
)

export function ConnectorCard({ connector, onSetUp, href, setUpLabel = 'Set up', headingLevel = 3, className }: ConnectorCardProps) {
  const Icon = connector.icon ?? Database
  const H = `h${headingLevel}` as 'h3'
  const headingId = useId()
  const actionName = `${setUpLabel} ${connector.name}`
  return (
    <article aria-labelledby={headingId} className={clsx('flex min-w-0 flex-col gap-2 rounded-md border border-line bg-surface-1 p-3 text-xs', className)}>
      <div className="flex items-center gap-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-sm bg-surface-2 text-fg-muted">
          <Icon size={16} aria-hidden />
        </span>
        <H id={headingId} className="min-w-0 text-sm font-semibold break-words text-fg">{connector.name}</H>
      </div>
      <p className="text-fg">{connector.description}</p>
      {connector.purpose && (
        <p className="text-fg-muted">
          <span className="font-medium">For: </span>
          {connector.purpose}
        </p>
      )}
      <div className="mt-auto pt-1">
        {href ? (
          <a href={href} className={actionLink} aria-label={actionName}>{setUpLabel}</a>
        ) : onSetUp ? (
          <Button size="sm" variant="secondary" aria-label={actionName} onClick={() => onSetUp(connector)}>{setUpLabel}</Button>
        ) : null}
      </div>
    </article>
  )
}

export type ConnectorGridProps = {
  /** The types to offer. Default CONNECTOR_TYPES. */
  connectors?: ConnectorType[]
  /** Starts setting up a connection of the chosen type. */
  onSetUp?: (connector: ConnectorType) => void
  /** A set-up link per type, instead of onSetUp. */
  hrefFor?: (connector: ConnectorType) => string
  /** Accessible name of the catalogue. Default "Connector types". */
  label?: string
  /** Show the search box. Default true when there are more than 4 types. */
  searchable?: boolean
  /** Heading level of each card's name. Default 3. */
  headingLevel?: 2 | 3 | 4
  /** Layout only. */
  className?: string
}

/** Lower-case words of a type, for the search. */
const haystack = (c: ConnectorType) => [c.name, c.description, c.purpose, c.keywords].filter(Boolean).join(' ').toLowerCase()

export function ConnectorGrid({ connectors = CONNECTOR_TYPES, onSetUp, hrefFor, label = 'Connector types', searchable, headingLevel = 3, className }: ConnectorGridProps) {
  const [query, setQuery] = useState('')
  const countId = useId()
  const withSearch = searchable ?? connectors.length > 4
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const shown = words.length ? connectors.filter((c) => words.every((w) => haystack(c).includes(w))) : connectors
  const count = words.length ? `${shown.length} of ${connectors.length} connector types` : `${connectors.length} connector types`
  return (
    <section aria-label={label} className={clsx('flex min-w-0 flex-col gap-3', className)}>
      {withSearch && (
        <div className="flex flex-wrap items-center gap-2">
          <TextInput
            type="search"
            aria-label={`Search ${label.toLowerCase()}`}
            aria-describedby={countId}
            placeholder="Search by name or use"
            leftIcon={Search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full max-w-72"
          />
          <span id={countId} role="status" className="text-2xs text-fg-muted">{count}</span>
        </div>
      )}
      {shown.length === 0 ? (
        <p className="rounded-md border border-dashed border-line px-3 py-6 text-center text-xs text-fg-muted">
          No connector types match “{query.trim()}”.{' '}
          <button type="button" className="rounded-sm text-primary-text underline focus-visible:outline focus-visible:outline-1 focus-visible:outline-focus" onClick={() => setQuery('')}>
            Clear the search
          </button>
        </p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-3">
          {shown.map((c) => (
            <li key={c.id} className="flex">
              <ConnectorCard connector={c} onSetUp={onSetUp} href={hrefFor?.(c)} headingLevel={headingLevel} className="flex-1" />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
