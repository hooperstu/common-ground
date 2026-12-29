/**
 * OutcomeStrip: a compact strip of recent outcomes, oldest to newest, for a
 * quality test's history (pass, warn, fail, error) or a pipeline's runs
 * (FB-031 item 2, FB-034 item 3). Each mark is an icon over a bar: the icon's
 * shape and the word in its name say the outcome, the colour repeats it, and
 * the bar's height is the duration when durations are given. A summary sits
 * beside it ("8 of 10 passed") and "Show as table" gives the same history as
 * a table.
 */
import { useId, useRef, useState, type KeyboardEvent } from 'react'
import {
  CircleCheck, CircleSlash, CircleX, Hourglass, LoaderCircle, OctagonX, TriangleAlert, type LucideIcon,
} from 'lucide-react'
import clsx from 'clsx'
import { Button } from '../Button'
import { Tag } from '../Tag'
import { Tooltip } from '../Tooltip'
import { formatUtc } from '../time'
import { formatDuration } from '../format'
import type { Intent } from '../intent'
import type { RunStatus } from '../record/types'

/** A test result or a run's state. */
export type Outcome = 'pass' | 'warn' | 'fail' | 'error' | 'skipped' | RunStatus

/** One mark on the strip. */
export type OutcomeItem = {
  id: string
  outcome: Outcome
  /** When it ran (or finished). */
  at: Date | number
  /** Seconds. Sets the bar's height when any item has one. */
  duration?: number
  /** A short note for the tooltip and table: "3 failing rows", "run-1047". */
  label?: string
}

type OutcomeMeta = { label: string; intent: Intent; icon: LucideIcon; bar: string; text: string; passed?: boolean; unfinished?: boolean }

/** Each outcome's word, icon and colours. The icon shapes differ, so colour is never the only signal. */
export const OUTCOMES: Record<Outcome, OutcomeMeta> = {
  pass: { label: 'Passed', intent: 'success', icon: CircleCheck, bar: 'bg-success', text: 'text-success-text', passed: true },
  succeeded: { label: 'Succeeded', intent: 'success', icon: CircleCheck, bar: 'bg-success', text: 'text-success-text', passed: true },
  warn: { label: 'Warning', intent: 'warning', icon: TriangleAlert, bar: 'bg-warning', text: 'text-warning-text' },
  fail: { label: 'Failed', intent: 'danger', icon: CircleX, bar: 'bg-danger', text: 'text-danger-text' },
  failed: { label: 'Failed', intent: 'danger', icon: CircleX, bar: 'bg-danger', text: 'text-danger-text' },
  error: { label: 'Error', intent: 'danger', icon: OctagonX, bar: 'bg-danger', text: 'text-danger-text' },
  skipped: { label: 'Skipped', intent: 'none', icon: CircleSlash, bar: 'bg-fg-subtle', text: 'text-fg-muted' },
  cancelled: { label: 'Cancelled', intent: 'none', icon: CircleSlash, bar: 'bg-fg-subtle', text: 'text-fg-muted' },
  queued: { label: 'Queued', intent: 'none', icon: Hourglass, bar: 'bg-fg-subtle', text: 'text-fg-muted', unfinished: true },
  running: { label: 'Running', intent: 'primary', icon: LoaderCircle, bar: 'bg-primary', text: 'text-primary-text', unfinished: true },
}

const RUN_WORDS = new Set<Outcome>(['queued', 'running', 'succeeded', 'failed', 'cancelled'])

/** "6 December 2026, 09:00 UTC · failed · 4m 12s · 3 failing rows" */
export function outcomeText(item: OutcomeItem): string {
  return [
    formatUtc(item.at, { time: true }),
    OUTCOMES[item.outcome].label.toLowerCase(),
    item.duration !== undefined && formatDuration(item.duration),
    item.label,
  ].filter(Boolean).join(' · ')
}

/** "8 of 10 passed" (or "succeeded" for runs), over finished, not-skipped items. */
export function outcomeSummary(items: OutcomeItem[]): string {
  const finished = items.filter((i) => !OUTCOMES[i.outcome].unfinished && i.outcome !== 'skipped' && i.outcome !== 'cancelled')
  const passed = finished.filter((i) => OUTCOMES[i.outcome].passed).length
  const runs = items.length > 0 && items.every((i) => RUN_WORDS.has(i.outcome))
  return `${passed} of ${finished.length} ${runs ? 'succeeded' : 'passed'}`
}

export type OutcomeStripProps = {
  /** Oldest first, newest last (the way people read left to right). */
  items: OutcomeItem[]
  /** Accessible name: "History of not null on port_code". */
  label: string
  /** Makes marks selectable: open that result or run. */
  onSelect?: (item: OutcomeItem) => void
  /** The selected item's id. */
  selected?: string | null
  /** Replace the summary text. Default `outcomeSummary(items)`. */
  summary?: string
  /** Bar area height in px. Default 28. */
  height?: number
  /** Shown when there are no items. Default "No results yet". */
  empty?: string
  className?: string
}

export function OutcomeStrip({ items, label, onSelect, selected, summary, height = 28, empty = 'No results yet', className }: OutcomeStripProps) {
  const [asTable, setAsTable] = useState(false)
  const [active, setActive] = useState<string | null>(null)
  const refs = useRef(new Map<string, HTMLButtonElement>())
  const summaryId = useId()
  const longest = Math.max(0, ...items.map((i) => i.duration ?? 0))
  const tabStop = [active, selected].find((id) => id && items.some((i) => i.id === id)) ?? items[items.length - 1]?.id

  if (!items.length) return <p className={clsx('text-xs text-fg-muted', className)}>{empty}</p>

  const onKey = (e: KeyboardEvent, index: number) => {
    const to = e.key === 'ArrowLeft' ? index - 1 : e.key === 'ArrowRight' ? index + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : null
    if (to === null) return
    e.preventDefault()
    const item = items[Math.max(0, Math.min(items.length - 1, to))]
    setActive(item.id)
    refs.current.get(item.id)?.focus()
  }

  return (
    <div className={clsx('flex min-w-0 flex-col gap-2', className)}>
      <div className="flex flex-wrap items-end gap-x-3 gap-y-1.5">
        {!asTable && (
          <div role="group" aria-label={label} aria-describedby={summaryId} className="flex items-end gap-0.5 overflow-x-auto pb-0.5">
            {items.map((item, index) => {
              const m = OUTCOMES[item.outcome]
              const Icon = m.icon
              const text = outcomeText(item)
              const barHeight = longest > 0 && item.duration !== undefined ? Math.max(0.15, item.duration / longest) * height : longest > 0 ? 0.15 * height : height * 0.6
              const isSelected = item.id === selected
              return (
                <Tooltip key={item.id} content={text} side="top">
                  <button
                    type="button"
                    ref={(el) => {
                      if (el) refs.current.set(item.id, el)
                      else refs.current.delete(item.id)
                    }}
                    aria-label={text}
                    aria-current={isSelected || undefined}
                    tabIndex={item.id === tabStop ? 0 : -1}
                    onKeyDown={(e) => onKey(e, index)}
                    onFocus={() => setActive(item.id)}
                    onClick={() => onSelect?.(item)}
                    className={clsx(
                      'flex w-3.5 shrink-0 flex-col items-center justify-end gap-0.5 rounded-sm pt-0.5',
                      'focus-visible:outline focus-visible:outline-1 focus-visible:outline-focus',
                      onSelect ? 'cursor-pointer hover:bg-surface-hover' : 'cursor-default',
                      isSelected && 'bg-surface-active outline outline-1 outline-line-strong',
                    )}
                    style={{ height: height + 16 }}
                  >
                    <Icon size={11} aria-hidden className={clsx('shrink-0', m.text)} />
                    <span aria-hidden className={clsx('w-2 shrink-0 rounded-t-sm', m.bar)} style={{ height: barHeight }} />
                  </button>
                </Tooltip>
              )
            })}
          </div>
        )}
        <p id={summaryId} className="text-xs text-fg">
          {summary ?? outcomeSummary(items)}
          <span className="text-fg-muted"> · last {OUTCOMES[items[items.length - 1].outcome].label.toLowerCase()}</span>
        </p>
        <Button size="sm" variant="secondary" className="print:hidden" onClick={() => setAsTable((v) => !v)}>
          {asTable ? 'Show as strip' : 'Show as table'}
        </Button>
      </div>
      {asTable && (
        <div className="overflow-x-auto">
          <table aria-label={label} className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line text-2xs text-fg-muted">
                <th scope="col" className="py-1 pr-3 font-medium">When</th>
                <th scope="col" className="py-1 pr-3 font-medium">Outcome</th>
                <th scope="col" className="py-1 pr-3 font-medium">Duration</th>
                <th scope="col" className="py-1 font-medium">Note</th>
              </tr>
            </thead>
            <tbody>
              {[...items].reverse().map((item) => {
                const m = OUTCOMES[item.outcome]
                return (
                  <tr key={item.id} aria-current={item.id === selected || undefined} className="border-b border-line text-fg">
                    <td className="py-1 pr-3 whitespace-nowrap">
                      {onSelect ? (
                        <button type="button" className="text-primary-text underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-1 focus-visible:outline-focus" onClick={() => onSelect(item)}>
                          {formatUtc(item.at, { time: true })}
                        </button>
                      ) : formatUtc(item.at, { time: true })}
                    </td>
                    <td className="py-1 pr-3"><Tag intent={m.intent} icon={m.icon}>{m.label}</Tag></td>
                    <td className="py-1 pr-3" data-numeric>{item.duration !== undefined ? formatDuration(item.duration) : '—'}</td>
                    <td className="py-1 text-fg-muted">{item.label ?? ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
