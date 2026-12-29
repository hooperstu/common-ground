/**
 * UploadQueue: files being uploaded in parts (FB-033). It shows, per file, the
 * name and size, parts sent of the total with a progress bar, the speed and
 * time left, the state, a "Resumed" note after a reload, and the checksum
 * check; and offers Pause, Resume, Retry and Remove.
 *
 * The app owns the upload (chunking, the part requests, resuming after a
 * reload, hashing): the queue is the display and the controls, calling back
 * to the app. It never polls; the app updates `items` as parts land.
 */
import { Truncated } from '../Tooltip'
import { useEffect, useRef, useState } from 'react'
import {
  CircleAlert, CircleCheck, CircleDashed, FileUp, Hourglass, LoaderCircle, Pause, Play, RotateCcw, ShieldCheck, ShieldX, Trash2,
  type LucideIcon,
} from 'lucide-react'
import clsx from 'clsx'
import { Button } from '../Button'
import { ProgressBar } from '../Spinner'
import { Tag } from '../Tag'
import { MarkingTag } from '../MarkingBanner'
import { formatBytes, formatDuration } from '../format'
import type { Intent } from '../intent'
import type { MarkingValue } from '../record/types'

/** Where one file is in its upload. */
export type UploadState = 'waiting' | 'uploading' | 'paused' | 'verifying' | 'done' | 'failed'

/** The result of comparing the file's checksum with what the server received. */
export type UploadChecksum = {
  state: 'pending' | 'match' | 'mismatch'
  /** "SHA-256". */
  algorithm?: string
  /** The hash of the file on this computer. */
  expected?: string
  /** The hash the server computed from the parts it holds. */
  actual?: string
}

/** One file in the queue. */
export type UploadItem = {
  id: string
  /** File name as picked ("ais_positions_2026-12-06.csv"). */
  name: string
  /** Bytes. */
  size: number
  state: UploadState
  /** Parts the server holds. */
  partsDone: number
  partsTotal: number
  /** Measured speed while uploading, bytes per second. */
  bytesPerSecond?: number
  /** Parts that were already sent before this page loaded: shown as "Resumed: 12 of 40 parts already sent". */
  resumedParts?: number
  checksum?: UploadChecksum
  /** Why it failed, in words ("Part 13 was refused: the connection closed"). */
  error?: string
}

const STATE: Record<UploadState, { label: string; intent: Intent; icon: LucideIcon }> = {
  waiting: { label: 'Waiting', intent: 'none', icon: Hourglass },
  uploading: { label: 'Uploading', intent: 'primary', icon: LoaderCircle },
  paused: { label: 'Paused', intent: 'warning', icon: Pause },
  verifying: { label: 'Checking', intent: 'primary', icon: CircleDashed },
  done: { label: 'Done', intent: 'success', icon: CircleCheck },
  failed: { label: 'Failed', intent: 'danger', icon: CircleAlert },
}

const plural = (n: number, one: string) => `${n.toLocaleString('en-GB')} ${one}${n === 1 ? '' : 's'}`
const short = (hash: string) => (hash.length > 12 ? `${hash.slice(0, 8)}…${hash.slice(-4)}` : hash)

/** "12 of 40 parts · 4.2 MB/s · about 3m left". */
function progressText(it: UploadItem) {
  const parts = [`${it.partsDone.toLocaleString('en-GB')} of ${plural(it.partsTotal, 'part')}`]
  if (it.state === 'uploading' && it.bytesPerSecond && it.bytesPerSecond > 0) {
    parts.push(`${formatBytes(it.bytesPerSecond)}/s`)
    const left = it.partsTotal > 0 ? (it.size * (1 - it.partsDone / it.partsTotal)) / it.bytesPerSecond : 0
    if (left >= 1) parts.push(`about ${formatDuration(left)} left`)
  }
  return parts.join(' · ')
}

export type UploadQueueProps = {
  /** The files, in the order to show them. */
  items: UploadItem[]
  /** Stop sending parts. Shown while uploading. */
  onPause?: (item: UploadItem) => void
  /** Carry on from the next part. Shown while paused. */
  onResume?: (item: UploadItem) => void
  /** Start again from the first missing part. Shown when failed (and when the checksum did not match). */
  onRetry?: (item: UploadItem) => void
  /** Take the file out of the queue (and abandon what was sent). Not offered while checking. */
  onRemove?: (item: UploadItem) => void
  /** The marking the files will carry once loaded, shown first. */
  marking?: MarkingValue | string
  /** Accessible name of the list. */
  label?: string
  /** Layout. */
  className?: string
}

/**
 * Files being uploaded in parts, with Pause, Resume, Retry and Remove. State
 * changes (done, failed, paused) are announced in a polite live region.
 */
export function UploadQueue({ items, onPause, onResume, onRetry, onRemove, marking, label = 'Uploads', className }: UploadQueueProps) {
  const m = typeof marking === 'string' ? { marking } : marking

  /* Announce state changes, not every part. */
  const [announce, setAnnounce] = useState('')
  const prev = useRef<Map<string, UploadState> | null>(null)
  useEffect(() => {
    const before = prev.current
    prev.current = new Map(items.map((it) => [it.id, it.state]))
    if (!before) return
    const changed = items.filter((it) => before.has(it.id) && before.get(it.id) !== it.state)
    if (changed.length) setAnnounce(changed.map((it) => `${it.name}: ${STATE[it.state].label.toLowerCase()}`).join('. '))
  }, [items])

  const counts = (Object.keys(STATE) as UploadState[])
    .map((s) => ({ s, n: items.filter((it) => it.state === s).length }))
    .filter((c) => c.n > 0)

  return (
    <section aria-label={label} className={clsx('flex flex-col gap-2 text-xs', className)}>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {m && <MarkingTag marking={m.marking} caveats={m.caveats} />}
        <span className="font-semibold text-fg">{plural(items.length, 'file')}</span>
        {counts.length > 0 && <span className="text-fg-muted">{counts.map((c) => `${c.n} ${STATE[c.s].label.toLowerCase()}`).join(' · ')}</span>}
      </header>
      {items.length === 0 ? (
        <p className="text-fg-muted">No files yet.</p>
      ) : (
        <ul aria-label={label} className="flex flex-col divide-y divide-line rounded-md border border-line bg-surface-1">
          {items.map((it) => <Row key={it.id} item={it} onPause={onPause} onResume={onResume} onRetry={onRetry} onRemove={onRemove} />)}
        </ul>
      )}
      <div role="status" aria-live="polite" className="sr-only">{announce}</div>
    </section>
  )
}

function Row({ item: it, onPause, onResume, onRetry, onRemove }: { item: UploadItem } & Pick<UploadQueueProps, 'onPause' | 'onResume' | 'onRetry' | 'onRemove'>) {
  const s = STATE[it.state]
  const fraction = it.partsTotal > 0 ? it.partsDone / it.partsTotal : 0
  const bar: 'primary' | 'success' | 'warning' | 'danger' =
    it.state === 'failed' || it.checksum?.state === 'mismatch' ? 'danger' : it.state === 'done' ? 'success' : it.state === 'paused' ? 'warning' : 'primary'
  const mismatch = it.checksum?.state === 'mismatch'
  const canRetry = !!onRetry && (it.state === 'failed' || (it.state === 'done' && mismatch))
  return (
    <li className="flex flex-col gap-1.5 px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <FileUp size={14} aria-hidden className="shrink-0 text-fg-muted" />
        <Truncated><span className="min-w-0 flex-1 truncate font-mono text-fg">{it.name}</span></Truncated>
        <span className="text-fg-muted" data-numeric>{formatBytes(it.size)}</span>
        <Tag intent={s.intent} icon={s.icon}>{s.label}</Tag>
      </div>
      <ProgressBar value={fraction} intent={bar} label={`${it.name}: ${it.partsDone} of ${plural(it.partsTotal, 'part')} sent`} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-fg-muted" data-numeric>{progressText(it)}</span>
        {it.resumedParts !== undefined && it.resumedParts > 0 && (
          <span className="inline-flex items-center gap-1 text-fg-muted">
            <RotateCcw size={12} aria-hidden />
            Resumed: {it.resumedParts.toLocaleString('en-GB')} of {plural(it.partsTotal, 'part')} already sent
          </span>
        )}
        {it.checksum && <Checksum checksum={it.checksum} />}
      </div>
      {it.state === 'failed' && it.error && (
        <p className="flex items-start gap-1 text-danger-text"><CircleAlert size={12} aria-hidden className="mt-0.5 shrink-0" />{it.error}</p>
      )}
      <div className="flex flex-wrap gap-1">
        {it.state === 'uploading' && onPause && <Button size="sm" variant="secondary" icon={Pause} onClick={() => onPause(it)} aria-label={`Pause ${it.name}`}>Pause</Button>}
        {it.state === 'paused' && onResume && <Button size="sm" variant="secondary" icon={Play} onClick={() => onResume(it)} aria-label={`Resume ${it.name}`}>Resume</Button>}
        {canRetry && <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => onRetry!(it)} aria-label={`Retry ${it.name}`}>Retry</Button>}
        {onRemove && it.state !== 'verifying' && (
          <Button size="sm" variant="secondary" icon={Trash2} onClick={() => onRemove(it)} aria-label={`Remove ${it.name}`}>Remove</Button>
        )}
      </div>
    </li>
  )
}

function Checksum({ checksum: c }: { checksum: UploadChecksum }) {
  const alg = c.algorithm ? ` (${c.algorithm})` : ''
  if (c.state === 'pending') return <span className="inline-flex items-center gap-1 text-fg-muted"><CircleDashed size={12} aria-hidden />Checksum not checked yet</span>
  if (c.state === 'match') return <span className="inline-flex items-center gap-1 text-success-text"><ShieldCheck size={12} aria-hidden />Checksum matches{alg}</span>
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-danger-text">
      <ShieldX size={12} aria-hidden />
      Checksum does not match{alg}
      {c.expected && c.actual && <span className="font-mono" title={`Expected ${c.expected}, received ${c.actual}`}>: expected {short(c.expected)}, received {short(c.actual)}</span>}
    </span>
  )
}
