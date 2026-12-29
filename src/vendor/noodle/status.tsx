/**
 * The status vocabulary: the words apps use for the state of a thing, each
 * with one intent, icon, chart tone and label, so "failed" looks the same in
 * every product. Status never relies on colour alone: always intent + icon +
 * word (StatusTag).
 *
 *   lifecycle  active, pending, on-hold, off, retired …   (assets, accounts, records, switches)
 *   run        requested … seal-failed                      (jobs, pipelines, report runs)
 *   freshness  fresh, stale, late, missing, empty           (data, caches)
 *   publish    draft, unpublished, published, withdrawn, binned   (documents, report versions)
 *   check      passed, failing, skipped, never-run, error   (data checks, tests)
 *   approval   in-review, sent-back, approved, confirmed, released, refused, denied   (templates, requests)
 *   health     ok, healthy, degraded, warning, down, unknown, info   (pipelines, services, health checks)
 *   file       received, verifying, loaded … rejected       (landing files, uploads)
 *   backup     completed, verified, provisioning, restoring, expired   (backups and restore)
 *   access     open, closed, expiring                       (access, grants, compartments)
 *   alert      firing, triggered, acknowledged … snoozed    (alerts, incidents)
 *
 * Words are kebab-case. statusMeta also takes snake_case ("timed_out"), any
 * case, and the aliases in STATUS_ALIASES ("success", "pass", "review").
 * Words are added, never renamed: apps store them.
 */
import {
  Activity, AlarmClockOff, Archive, BadgeCheck, Ban, Bandage, BellOff, BellRing, CalendarClock, CalendarX, CircleAlert, CircleCheck,
  CircleDashed, CircleHelp, CirclePause, CircleSlash, CircleStop, CircleX, Clock, ClockAlert, Copy, CornerUpLeft, Eye, FileCheck, FilePen,
  FileQuestionMark, FileWarning, FileX, FileX2, Hand, HeartPulse, Hourglass, Inbox, Info, Layers, LoaderCircle, Lock, LockKeyhole,
  LockOpen, Megaphone, MemoryStick, OctagonAlert, PackageCheck, Plug, Radio, RefreshCw, Rocket, Send, ShieldAlert, ShieldCheck, ShieldX,
  Siren, SkipForward, Sunset, TimerOff, ToggleLeft, ToggleRight, Trash2, TriangleAlert, Unplug, UserCheck, type LucideIcon,
} from 'lucide-react'
import clsx from 'clsx'
import { Tag } from './Tag'
import type { Intent } from './intent'
import type { Tone } from './tokens/chart.ts'

export const STATUS_WORDS = [
  // The first fourteen, in their original order: kept stable.
  'active', 'pending', 'blocked', 'archived',
  'queued', 'running', 'succeeded', 'failed', 'cancelled',
  'fresh', 'stale',
  'draft', 'published', 'withdrawn',
  // Runs.
  'requested', 'scheduled', 'starting', 'sealing', 'paused', 'succeeded-with-warnings', 'timed-out', 'out-of-memory', 'revoked', 'seal-failed',
  // Freshness.
  'empty',
  // Publishing (report versions).
  'unpublished', 'binned',
  // Checks.
  'passed', 'failing', 'skipped', 'never-run', 'error',
  // Approval (templates, requests).
  'in-review', 'awaiting-approval', 'approved', 'released', 'refused', 'denied',
  // Health (pipelines, services, health checks).
  'ok', 'healthy', 'degraded', 'warning', 'down', 'unknown', 'info',
  // Landing files.
  'received', 'verifying', 'loaded', 'loaded-with-issues', 'skipped-duplicate', 'skipped-superseded', 'rejected',
  // Backups and restore.
  'completed', 'verified', 'provisioning', 'restoring', 'expired',
  // Access.
  'open', 'closed', 'expiring',
  // Alerts and incidents.
  'firing', 'triggered', 'acknowledged', 'mitigated', 'resolved', 'silenced', 'snoozed',
  // More lifecycle: feeds, accounts, switches, replaced and retired things.
  'live', 'waiting', 'stopped', 'on-hold', 'locked', 'on', 'off', 'superseded', 'retired',
  // More runs, freshness, checks, approval and health.
  'stopping', 'building', 'built', 'late', 'missing', 'passed-with-warnings', 'sent-back', 'confirmed', 'up',
] as const
export type StatusWord = (typeof STATUS_WORDS)[number]

export type StatusGroup = 'lifecycle' | 'run' | 'freshness' | 'publish' | 'check' | 'approval' | 'health' | 'file' | 'backup' | 'access' | 'alert'

/** The groups, in order, with what each is for (the docs table, a legend). */
export const STATUS_GROUPS: { id: StatusGroup; title: string; use: string }[] = [
  { id: 'lifecycle', title: 'Lifecycle', use: 'Assets, accounts, records, feeds and switches.' },
  { id: 'run', title: 'Runs', use: 'Jobs, pipelines, notebook and report runs, from requested to sealed.' },
  { id: 'freshness', title: 'Freshness', use: 'Data and caches.' },
  { id: 'publish', title: 'Publishing', use: 'Documents, reports, report versions.' },
  { id: 'check', title: 'Checks', use: 'Data checks, tests, quality rules.' },
  { id: 'approval', title: 'Approval', use: 'Templates, requests, anything someone else signs off.' },
  { id: 'health', title: 'Health', use: 'Pipelines, services, health checks.' },
  { id: 'file', title: 'Landing files', use: 'Files dropped for loading, and uploads.' },
  { id: 'backup', title: 'Backups and restore', use: 'Backups, restores, environments being made.' },
  { id: 'access', title: 'Access', use: 'Access requests, grants, compartments.' },
  { id: 'alert', title: 'Alerts and incidents', use: 'Where an alert or incident is in its handling. Firing is a rule\'s condition being true; triggered is a page sent to people. How serious it is goes in a SeverityTag beside it.' },
]

export type StatusMeta = {
  label: string
  intent: Intent
  icon: LucideIcon
  /** The chart tone (--chart-tone-*) for this status on a chart. */
  tone: Tone
  /** Which group of words it belongs to. */
  group: StatusGroup
  /** In progress: the icon turns (it stays still under reduced motion). */
  busy?: boolean
}

export const STATUS: Record<StatusWord, StatusMeta> = {
  active: { label: 'Active', intent: 'success', icon: CircleCheck, tone: 'green', group: 'lifecycle' },
  pending: { label: 'Pending', intent: 'warning', icon: Clock, tone: 'yellow', group: 'lifecycle' },
  blocked: { label: 'Blocked', intent: 'danger', icon: Ban, tone: 'red', group: 'lifecycle' },
  archived: { label: 'Archived', intent: 'none', icon: Archive, tone: 'grey', group: 'lifecycle' },
  queued: { label: 'Queued', intent: 'none', icon: Hourglass, tone: 'grey', group: 'run' },
  running: { label: 'Running', intent: 'primary', icon: LoaderCircle, tone: 'blue', group: 'run', busy: true },
  succeeded: { label: 'Succeeded', intent: 'success', icon: CircleCheck, tone: 'green', group: 'run' },
  failed: { label: 'Failed', intent: 'danger', icon: CircleX, tone: 'red', group: 'run' },
  cancelled: { label: 'Cancelled', intent: 'none', icon: CircleSlash, tone: 'grey', group: 'run' },
  fresh: { label: 'Fresh', intent: 'success', icon: RefreshCw, tone: 'green', group: 'freshness' },
  stale: { label: 'Stale', intent: 'warning', icon: TriangleAlert, tone: 'orange', group: 'freshness' },
  draft: { label: 'Draft', intent: 'none', icon: FilePen, tone: 'grey', group: 'publish' },
  published: { label: 'Published', intent: 'success', icon: Megaphone, tone: 'green', group: 'publish' },
  withdrawn: { label: 'Withdrawn', intent: 'danger', icon: FileX, tone: 'red', group: 'publish' },

  requested: { label: 'Requested', intent: 'none', icon: Send, tone: 'grey', group: 'run' },
  scheduled: { label: 'Scheduled', intent: 'none', icon: CalendarClock, tone: 'grey', group: 'run' },
  starting: { label: 'Starting', intent: 'primary', icon: LoaderCircle, tone: 'blue', group: 'run', busy: true },
  sealing: { label: 'Sealing', intent: 'primary', icon: LoaderCircle, tone: 'blue', group: 'run', busy: true },
  paused: { label: 'Paused', intent: 'warning', icon: CirclePause, tone: 'yellow', group: 'run' },
  'succeeded-with-warnings': { label: 'Succeeded with warnings', intent: 'warning', icon: CircleAlert, tone: 'yellow', group: 'run' },
  'timed-out': { label: 'Timed out', intent: 'danger', icon: TimerOff, tone: 'red', group: 'run' },
  'out-of-memory': { label: 'Out of memory', intent: 'danger', icon: MemoryStick, tone: 'red', group: 'run' },
  revoked: { label: 'Revoked', intent: 'danger', icon: ShieldX, tone: 'red', group: 'run' },
  'seal-failed': { label: 'Seal failed', intent: 'danger', icon: ShieldAlert, tone: 'red', group: 'run' },

  empty: { label: 'Empty', intent: 'none', icon: CircleDashed, tone: 'grey', group: 'freshness' },

  unpublished: { label: 'Unpublished', intent: 'none', icon: FilePen, tone: 'grey', group: 'publish' },
  binned: { label: 'In the bin', intent: 'none', icon: Trash2, tone: 'grey', group: 'publish' },

  passed: { label: 'Passed', intent: 'success', icon: CircleCheck, tone: 'green', group: 'check' },
  failing: { label: 'Failing', intent: 'danger', icon: CircleX, tone: 'red', group: 'check' },
  skipped: { label: 'Skipped', intent: 'none', icon: SkipForward, tone: 'grey', group: 'check' },
  'never-run': { label: 'Never run', intent: 'none', icon: CircleDashed, tone: 'grey', group: 'check' },
  error: { label: 'Error', intent: 'danger', icon: OctagonAlert, tone: 'red', group: 'check' },

  'in-review': { label: 'In review', intent: 'warning', icon: Eye, tone: 'yellow', group: 'approval' },
  'awaiting-approval': { label: 'Awaiting approval', intent: 'warning', icon: Hourglass, tone: 'yellow', group: 'approval' },
  approved: { label: 'Approved', intent: 'success', icon: BadgeCheck, tone: 'green', group: 'approval' },
  released: { label: 'Released', intent: 'success', icon: Rocket, tone: 'green', group: 'approval' },
  refused: { label: 'Refused', intent: 'danger', icon: CircleX, tone: 'red', group: 'approval' },
  denied: { label: 'Denied', intent: 'danger', icon: Ban, tone: 'red', group: 'approval' },

  ok: { label: 'OK', intent: 'success', icon: CircleCheck, tone: 'green', group: 'health' },
  healthy: { label: 'Healthy', intent: 'success', icon: HeartPulse, tone: 'green', group: 'health' },
  degraded: { label: 'Degraded', intent: 'warning', icon: Activity, tone: 'orange', group: 'health' },
  warning: { label: 'Warning', intent: 'warning', icon: TriangleAlert, tone: 'yellow', group: 'health' },
  down: { label: 'Down', intent: 'danger', icon: Unplug, tone: 'red', group: 'health' },
  unknown: { label: 'Unknown', intent: 'none', icon: CircleHelp, tone: 'grey', group: 'health' },
  info: { label: 'Info', intent: 'info', icon: Info, tone: 'grey', group: 'health' },

  received: { label: 'Received', intent: 'primary', icon: Inbox, tone: 'blue', group: 'file' },
  verifying: { label: 'Verifying', intent: 'primary', icon: LoaderCircle, tone: 'blue', group: 'file', busy: true },
  loaded: { label: 'Loaded', intent: 'success', icon: FileCheck, tone: 'green', group: 'file' },
  'loaded-with-issues': { label: 'Loaded with issues', intent: 'warning', icon: FileWarning, tone: 'yellow', group: 'file' },
  'skipped-duplicate': { label: 'Skipped: duplicate', intent: 'none', icon: Copy, tone: 'grey', group: 'file' },
  'skipped-superseded': { label: 'Skipped: superseded', intent: 'none', icon: Layers, tone: 'grey', group: 'file' },
  rejected: { label: 'Rejected', intent: 'danger', icon: FileX2, tone: 'red', group: 'file' },

  completed: { label: 'Completed', intent: 'success', icon: CircleCheck, tone: 'green', group: 'backup' },
  verified: { label: 'Verified', intent: 'success', icon: ShieldCheck, tone: 'green', group: 'backup' },
  provisioning: { label: 'Provisioning', intent: 'primary', icon: LoaderCircle, tone: 'blue', group: 'backup', busy: true },
  restoring: { label: 'Restoring', intent: 'primary', icon: LoaderCircle, tone: 'blue', group: 'backup', busy: true },
  expired: { label: 'Expired', intent: 'none', icon: CalendarX, tone: 'grey', group: 'backup' },

  open: { label: 'Open', intent: 'primary', icon: LockOpen, tone: 'blue', group: 'access' },
  closed: { label: 'Closed', intent: 'none', icon: Lock, tone: 'grey', group: 'access' },
  expiring: { label: 'Expiring', intent: 'warning', icon: CalendarClock, tone: 'yellow', group: 'access' },

  firing: { label: 'Firing', intent: 'danger', icon: Siren, tone: 'red', group: 'alert' },
  triggered: { label: 'Triggered', intent: 'danger', icon: BellRing, tone: 'red', group: 'alert' },
  acknowledged: { label: 'Acknowledged', intent: 'warning', icon: UserCheck, tone: 'yellow', group: 'alert' },
  mitigated: { label: 'Mitigated', intent: 'primary', icon: Bandage, tone: 'blue', group: 'alert' },
  resolved: { label: 'Resolved', intent: 'success', icon: CircleCheck, tone: 'green', group: 'alert' },
  silenced: { label: 'Silenced', intent: 'none', icon: BellOff, tone: 'grey', group: 'alert' },
  snoozed: { label: 'Snoozed', intent: 'none', icon: AlarmClockOff, tone: 'grey', group: 'alert' },

  live: { label: 'Live', intent: 'success', icon: Radio, tone: 'green', group: 'lifecycle' },
  waiting: { label: 'Waiting', intent: 'none', icon: Clock, tone: 'grey', group: 'lifecycle' },
  stopped: { label: 'Stopped', intent: 'none', icon: CircleStop, tone: 'grey', group: 'lifecycle' },
  'on-hold': { label: 'On hold', intent: 'warning', icon: Hand, tone: 'yellow', group: 'lifecycle' },
  locked: { label: 'Locked', intent: 'warning', icon: LockKeyhole, tone: 'yellow', group: 'lifecycle' },
  on: { label: 'On', intent: 'success', icon: ToggleRight, tone: 'green', group: 'lifecycle' },
  off: { label: 'Off', intent: 'none', icon: ToggleLeft, tone: 'grey', group: 'lifecycle' },
  superseded: { label: 'Superseded', intent: 'none', icon: Layers, tone: 'grey', group: 'lifecycle' },
  retired: { label: 'Retired', intent: 'none', icon: Sunset, tone: 'grey', group: 'lifecycle' },

  stopping: { label: 'Stopping', intent: 'primary', icon: LoaderCircle, tone: 'blue', group: 'run', busy: true },
  building: { label: 'Building', intent: 'primary', icon: LoaderCircle, tone: 'blue', group: 'run', busy: true },
  built: { label: 'Built', intent: 'success', icon: PackageCheck, tone: 'green', group: 'run' },
  late: { label: 'Late', intent: 'warning', icon: ClockAlert, tone: 'orange', group: 'freshness' },
  missing: { label: 'Missing', intent: 'danger', icon: FileQuestionMark, tone: 'red', group: 'freshness' },
  'passed-with-warnings': { label: 'Passed with warnings', intent: 'warning', icon: CircleAlert, tone: 'yellow', group: 'check' },
  'sent-back': { label: 'Sent back', intent: 'warning', icon: CornerUpLeft, tone: 'yellow', group: 'approval' },
  confirmed: { label: 'Confirmed', intent: 'success', icon: BadgeCheck, tone: 'green', group: 'approval' },
  up: { label: 'Up', intent: 'success', icon: Plug, tone: 'green', group: 'health' },
}

/**
 * Other words apps use for the same states, mapped to the vocabulary's word.
 * statusMeta follows them, so "success" shows as Succeeded.
 */
export const STATUS_ALIASES: Record<string, StatusWord> = {
  success: 'succeeded',
  complete: 'completed',
  pass: 'passed',
  fail: 'failed',
  review: 'in-review',
  awaiting: 'awaiting-approval',
  oom: 'out-of-memory',
  duplicate: 'skipped-duplicate',
  canceled: 'cancelled',
  ack: 'acknowledged',
  acked: 'acknowledged',
  muted: 'silenced',
  alerting: 'firing',
  returned: 'sent-back',
  warn: 'warning',
  never: 'never-run',
  done: 'completed',
}

/**
 * The vocabulary's word for any spelling: any case, snake_case or spaces
 * ("TIMED_OUT", "timed out"), or an alias ("success"). Undefined when the
 * word isn't in the vocabulary.
 */
export function statusWord(word: string): StatusWord | undefined {
  const w = word.trim().toLowerCase().replace(/[_\s]+/g, '-')
  if (Object.prototype.hasOwnProperty.call(STATUS, w)) return w as StatusWord
  return Object.prototype.hasOwnProperty.call(STATUS_ALIASES, w) ? STATUS_ALIASES[w] : undefined
}

/** Meta for any word: a known one (any spelling statusWord accepts), or a neutral fallback that still shows the word. */
export function statusMeta(word: string): StatusMeta {
  const known = statusWord(word)
  if (known) return STATUS[known]
  const text = word.replace(/[_-]+/g, ' ')
  return { label: text.charAt(0).toUpperCase() + text.slice(1), intent: 'none', icon: CircleDashed, tone: 'grey', group: 'lifecycle' }
}

/**
 * Lifecycle statuses as chart series, in their validated order (dataviz
 * palette checker, as neighbours in exactly this sequence). Colours are the
 * --chart-active… tokens.
 */
export const STATUS_SERIES: { status: 'active' | 'pending' | 'blocked' | 'archived'; label: string; color: string; token: string }[] = [
  { status: 'active', label: 'Active', color: 'var(--chart-active)', token: '--chart-active' },
  { status: 'pending', label: 'Pending', color: 'var(--chart-pending)', token: '--chart-pending' },
  { status: 'blocked', label: 'Blocked', color: 'var(--chart-blocked)', token: '--chart-blocked' },
  { status: 'archived', label: 'Archived', color: 'var(--chart-archived)', token: '--chart-archived' },
]

/** A status as a tag: intent, icon and word, never colour alone. Unknown words show neutral. */
export function StatusTag({ status, label, className }: { status: StatusWord | (string & {}); label?: string; className?: string }) {
  const m = statusMeta(status)
  return (
    <Tag intent={m.intent} icon={m.icon} className={clsx(m.busy && '[&>svg:first-child]:animate-spin motion-reduce:[&>svg:first-child]:animate-none', className)}>
      {label ?? m.label}
    </Tag>
  )
}

/**
 * A token's value as hex, for renderers that can't read CSS variables or
 * parse OKLCH (WebGL maps, canvas). The browser converts: paint one pixel in
 * the token's colour and read it back.
 */
let ctx: CanvasRenderingContext2D | null = null
export function tokenHex(name: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  ctx ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  if (!ctx || !value) return 'gray' // ds-lint-ignore: last-resort fallback when the token is missing
  ctx.clearRect(0, 0, 1, 1)
  ctx.fillStyle = value
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')
}
