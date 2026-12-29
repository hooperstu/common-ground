/**
 * CredentialCard: one credential at a glance (FB-035): its name and type,
 * who can use it, who made it, when it was last rotated, when it expires
 * (with a warning 14 days ahead, in words and an icon), when it was last used,
 * and a Rotate button. It never shows the secret: only facts about it. The
 * app runs the rotate flow (reason, step-up, new secret); the card offers the
 * button.
 */
import { Truncated } from '../Tooltip'
import { CalendarClock, CircleX, KeyRound, RefreshCw, TriangleAlert, Users, User, Workflow, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import clsx from 'clsx'
import { Button } from '../Button'
import { Tag } from '../Tag'
import { MarkingTag } from '../MarkingBanner'
import { formatUtc, useNow } from '../time'

/** How close a credential is to expiring. */
export type ExpiryState = 'ok' | 'soon' | 'expired'

/** Someone or something allowed to use a credential. */
export type CredentialUser = {
  kind: 'person' | 'team' | 'pipeline'
  name: string
}

const DAY = 86400000

/**
 * Whether a credential has expired, expires within `warnDays` (default 14),
 * or is fine. No expiry date is always 'ok'. Pure: pass the clock.
 */
export function expiryState(expires: Date | null | undefined, now: Date, warnDays = 14): ExpiryState {
  if (!expires) return 'ok'
  const left = expires.getTime() - now.getTime()
  if (left <= 0) return 'expired'
  if (left <= warnDays * DAY) return 'soon'
  return 'ok'
}

export type CredentialCardProps = {
  /** The credential's name ("etl_maritime SFTP key"). */
  name: string
  /** What kind of secret it is ("SFTP key", "S3 access key", "Database password"). */
  type: string
  /** Who and what may use it. Only pass those the viewer may see: the card counts only these. */
  usedBy?: CredentialUser[]
  /** How many users to name before "and N more". Default 3. */
  maxNames?: number
  /** Who created it. */
  createdBy?: string
  /** When it was created. */
  createdAt?: Date
  /** When the secret was last replaced. */
  rotatedAt?: Date
  /** Who last replaced it. */
  rotatedBy?: string
  /** When it stops working; null or absent: does not expire. */
  expires?: Date | null
  /** When it was last used by anything; null: never used. Absent: not shown. */
  lastUsed?: Date | null
  /** Days ahead of expiry to warn. Default 14. */
  warnDays?: number
  /** Opens the app's rotate flow (reason, step-up, new secret). No handler, no button. */
  onRotate?: () => void
  /** The words on the rotate button. Default "Rotate". */
  rotateLabel?: string
  /** The credential's protective marking, shown first. */
  marking?: string
  /** Caveats after the marking. */
  caveats?: string[]
  /** The clock for the expiry state. Defaults to ClockContext. */
  now?: Date
  /** Heading level of the name, to fit the page outline. Default 3. */
  headingLevel?: 2 | 3 | 4
  /** Layout only. */
  className?: string
}

const USER_ICON: Record<CredentialUser['kind'], LucideIcon> = { person: User, team: Users, pipeline: Workflow }
const KIND_WORD: Record<CredentialUser['kind'], [string, string]> = { person: ['person', 'people'], team: ['team', 'teams'], pipeline: ['pipeline', 'pipelines'] }

/** "2 pipelines, 1 team": a count per kind, in a fixed order. */
function usedByCounts(users: CredentialUser[]) {
  return (['pipeline', 'team', 'person'] as const)
    .map((k) => [k, users.filter((u) => u.kind === k).length] as const)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${KIND_WORD[k][n === 1 ? 0 : 1]}`)
    .join(', ')
}

const daysWord = (n: number) => (n === 1 ? '1 day' : `${n} days`)

function Expiry({ expires, now, warnDays }: { expires?: Date | null; now: Date; warnDays: number }) {
  if (!expires) return <span>Does not expire</span>
  const state = expiryState(expires, now, warnDays)
  const date = formatUtc(expires)
  if (state === 'expired') {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-danger-text">
        <CircleX size={13} aria-hidden className="shrink-0" />
        Expired {date}
      </span>
    )
  }
  if (state === 'soon') {
    const days = Math.max(1, Math.ceil((expires.getTime() - now.getTime()) / DAY))
    return (
      <span className="inline-flex items-center gap-1 font-medium text-warning-text">
        <TriangleAlert size={13} aria-hidden className="shrink-0" />
        Expires in {daysWord(days)}, {date}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1">
      <CalendarClock size={13} aria-hidden className="shrink-0 text-fg-muted" />
      {date}
    </span>
  )
}

export function CredentialCard({
  name, type, usedBy, maxNames = 3, createdBy, createdAt, rotatedAt, rotatedBy, expires, lastUsed, warnDays = 14,
  onRotate, rotateLabel = 'Rotate', marking, caveats, now, headingLevel = 3, className,
}: CredentialCardProps) {
  const clock = useNow()
  const at = now ?? clock
  const state = expiryState(expires, at, warnDays)
  const H = `h${headingLevel}` as 'h3'
  const shown = usedBy?.slice(0, maxNames) ?? []
  const more = (usedBy?.length ?? 0) - shown.length

  const rows: [string, ReactNode][] = []
  if (usedBy) {
    rows.push([
      'Who can use it',
      usedBy.length === 0 ? (
        <span className="text-fg-muted">No one yet</span>
      ) : (
        <span className="flex flex-col gap-0.5">
          <span className="text-fg-muted">{usedByCounts(usedBy)}</span>
          <ul className="flex flex-wrap gap-x-3 gap-y-0.5" aria-label="Who can use it">
            {shown.map((u) => {
              const Icon = USER_ICON[u.kind]
              return (
                <li key={`${u.kind}:${u.name}`} className="inline-flex min-w-0 items-center gap-1">
                  <Icon size={12} aria-hidden className="shrink-0 text-fg-muted" />
                  <span className="sr-only">{KIND_WORD[u.kind][0]}: </span>
                  <Truncated><span className={clsx('truncate', u.kind === 'pipeline' && 'font-mono')}>{u.name}</span></Truncated>
                </li>
              )
            })}
            {more > 0 && <li className="text-fg-muted">and {more} more</li>}
          </ul>
        </span>
      ),
    ])
  }
  if (createdBy || createdAt) rows.push(['Created', [createdAt && formatUtc(createdAt), createdBy && `by ${createdBy}`].filter(Boolean).join(' ')])
  rows.push(['Rotated', rotatedAt ? [formatUtc(rotatedAt), rotatedBy && `by ${rotatedBy}`].filter(Boolean).join(' ') : <span className="text-fg-muted">Never rotated</span>])
  rows.push(['Expires', <Expiry expires={expires} now={at} warnDays={warnDays} />])
  if (lastUsed !== undefined) rows.push(['Last used', lastUsed ? formatUtc(lastUsed, { time: true }) : <span className="text-fg-muted">Never used</span>])

  return (
    <article className={clsx('flex min-w-0 flex-col gap-2 rounded-md border border-line bg-surface-1 p-3 text-xs', className)} aria-label={name}>
      {marking && <MarkingTag marking={marking} caveats={caveats} className="self-start" />}
      <div className="flex flex-wrap items-start gap-2">
        <KeyRound size={15} aria-hidden className="mt-0.5 shrink-0 text-fg-muted" />
        <div className="min-w-0 flex-1">
          <H className="text-sm font-semibold break-words text-fg">{name}</H>
          <p className="text-fg-muted">{type}</p>
        </div>
        {state === 'soon' && <Tag intent="warning" icon={TriangleAlert}>Expires soon</Tag>}
        {state === 'expired' && <Tag intent="danger" icon={CircleX}>Expired</Tag>}
      </div>
      <dl className="grid grid-cols-[minmax(5.5rem,auto)_1fr] gap-x-3 gap-y-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-fg-muted">{k}</dt>
            <dd className="min-w-0 text-fg">{v}</dd>
          </div>
        ))}
      </dl>
      {onRotate && (
        <div>
          <Button size="sm" variant={state === 'ok' ? 'secondary' : 'solid'} intent={state === 'ok' ? 'none' : 'primary'} icon={RefreshCw} onClick={onRotate} aria-label={`${rotateLabel} ${name}`}>
            {rotateLabel}
          </Button>
        </div>
      )}
    </article>
  )
}
