/**
 * LiveProgress: background work, live on the page (FB-119, from CAT).
 */
import { useContext, useEffect, useState, type ReactNode } from 'react'
import { ClockContext } from './time'
import { Ban, CircleCheck, CircleDashed, CircleX, MinusCircle } from 'lucide-react'
import { Inline, Stack } from './Layout'
import { List } from './List'
import { ProgressBar, Spinner } from './Spinner'
import { StatusTag } from './status'
import { Text, VisuallyHidden } from './Text'
import { checkedWords, elapsedWords, liveEnded, nextWords, stepWords, type LiveProgressState, type LiveProgressStep } from './liveWords'


/**
 * The time now, moved on every `every` ms while `active`, so "Going for 1 min 12 s" counts on the
 * page. Reads Noodle's ClockContext, so tests and screenshots can fix the time.
 */
function useTicking(active: boolean, every = 1000): number {
  const clock = useContext(ClockContext)
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => setTick((n) => n + 1), every)
    return () => clearInterval(t)
  }, [active, every])
  return clock().getTime()
}

/** Each live state as a StatusTag status and its label (intent, icon and word: never colour alone). */
const TAG: Record<LiveProgressState, { status: string; label: string }> = {
  waiting: { status: 'queued', label: 'Waiting' },
  running: { status: 'running', label: 'Working' },
  watching: { status: 'running', label: 'Watching' },
  done: { status: 'succeeded', label: 'Done' },
  warning: { status: 'succeeded-with-warnings', label: 'Done, with problems' },
  failed: { status: 'failed', label: 'Failed' },
  cancelled: { status: 'cancelled', label: 'Stopped' },
}

const STEP_WORD: Record<LiveProgressStep['state'], string> = { done: 'done', now: 'in progress', todo: 'not started', failed: 'failed', skipped: 'skipped' }

function StepIcon({ state }: { state: LiveProgressStep['state'] }) {
  if (state === 'now') return <Spinner size={14} />
  const Icon = { done: CircleCheck, todo: CircleDashed, failed: CircleX, skipped: MinusCircle }[state] ?? Ban
  const tone = state === 'done' ? 'success' : state === 'failed' ? 'danger' : 'subtle'
  return (
    <Text tone={tone} aria-hidden>
      <Icon size={14} />
    </Text>
  )
}

export type LiveProgressProps = {
  /** What the work is: "Loading regions.csv", "Making the dummy lake for Bravo". */
  title: string
  state: LiveProgressState
  /** What is happening now, in a sentence (shown under the title). */
  now?: ReactNode
  /** The work's steps, in order; the one going is announced as "Step 2 of 4: …". */
  steps?: readonly LiveProgressStep[]
  /** Known progress: "120 of 400 rows", "cell 3 of 7". */
  progress?: { done: number; of: number; unit?: string }
  /** When it started (ISO or ms): the panel counts "Going for 1 min 12 s" every second. */
  startedAt?: string | number | null
  /** The words before the running clock (default "Going for"; "Waiting for" when the page only knows how long it has waited). */
  going?: string
  /** When it ended: "Took 8 s". */
  finishedAt?: string | number | null
  /** When the page last heard from the server (ms): "Checked 3 s ago". */
  checkedAt?: number | null
  /** When the page or the service looks next (ms): "next look in about 20 s". */
  nextAt?: number | null
  /** Why it failed or stopped, in words. Shown with a failed or cancelled state. */
  reason?: ReactNode
  /** What to do now: Open the run, View the table, Try again. */
  action?: ReactNode
  /** One line, for a table cell or a watched list. */
  compact?: boolean
}

/**
 * Background work, live on the page: what it is, its state (as a Noodle StatusTag: word, icon and
 * intent), the step it is on, progress or how long it has been going (counted every second), when
 * the page last heard and looks next, and a clear done or failed state with the reason. The state,
 * title, step and reason are a polite live region, so a screen reader hears each change once; the
 * counting clock sits outside it, so it is not read out every second.
 *
 * RunProgress is for a run of numbered steps in a notebook or a status bar; LiveProgress is for
 * any work the page waits on in the background (a load, a scan, a job), with or without steps.
 */
export function LiveProgress({ title, state, now: what, steps, progress, startedAt, going, finishedAt, checkedAt, nextAt, reason, action, compact }: LiveProgressProps) {
  const ended = liveEnded(state)
  const clockOn = !ended || checkedAt != null
  const now = useTicking(clockOn)
  const tag = TAG[state]
  const step = steps ? stepWords(steps) : ''
  const counted = progress ? `${progress.done.toLocaleString('en-GB')} of ${progress.of.toLocaleString('en-GB')}${progress.unit ? ` ${progress.unit}` : ''}` : ''
  const times = [
    startedAt != null && (!ended || finishedAt != null) ? elapsedWords(startedAt, now, ended ? finishedAt : undefined, going) : '',
    !ended && checkedAt != null ? checkedWords(checkedAt, now) : '',
    !ended && nextAt != null ? nextWords(nextAt, now) : '',
  ].filter(Boolean)
  const failedOrStopped = state === 'failed' || state === 'cancelled' || state === 'warning'
  if (compact)
    return (
      <Inline gap={2} rowGap={1} data-live-progress="" data-live-state={state}>
        <Inline as="span" gap={2} rowGap={1} role="status" aria-live="polite" aria-atomic="true">
          <StatusTag status={tag.status} label={tag.label} />
          <Text size="xs" weight="medium">{title}</Text>
          {step && <Text size="xs" tone="muted">{step}</Text>}
          {counted && <Text size="xs" tone="muted" numeric>{counted}</Text>}
          {failedOrStopped && reason && <Text size="xs" tone={state === 'failed' ? 'danger' : 'warning'}>{reason}</Text>}
        </Inline>
        {times.length > 0 && <Text size="xs" tone="subtle" numeric data-live-clock="">{times.join(' · ')}</Text>}
        {action}
      </Inline>
    )
  return (
    <Stack gap={2} pad={3} className="rounded-md border border-line bg-surface-1" data-live-progress="" data-live-state={state} role="group" aria-label={title}>
      <Stack gap={1} role="status" aria-live="polite" aria-atomic="true">
        <Inline gap={2} rowGap={1}>
          <StatusTag status={tag.status} label={tag.label} />
          <Text size="sm" weight="medium">{title}</Text>
        </Inline>
        {what && <Text as="p" size="xs" tone="muted">{what}</Text>}
        {step && !ended && <VisuallyHidden>{step}</VisuallyHidden>}
        {failedOrStopped && reason && (
          <Text as="p" size="xs" tone={state === 'failed' ? 'danger' : 'warning'}>
            {state === 'failed' ? 'Why: ' : ''}
            {reason}
          </Text>
        )}
      </Stack>
      {steps && steps.length > 0 && (
        <List
          ordered
          bare
          gap={1}
          items={steps.map((s, i) => (
            <Inline key={i} as="span" gap={1.5} wrap={false} data-live-step={s.state}>
              <StepIcon state={s.state} />
              <Text size="xs" tone={s.state === 'todo' || s.state === 'skipped' ? 'subtle' : s.state === 'failed' ? 'danger' : undefined} weight={s.state === 'now' ? 'medium' : undefined}>
                {s.label}
              </Text>
              <VisuallyHidden>({STEP_WORD[s.state]})</VisuallyHidden>
            </Inline>
          ))}
        />
      )}
      {progress && progress.of > 0 && (
        <Stack gap={1}>
          <ProgressBar value={progress.done / progress.of} label={`${title}: ${counted}`} intent={state === 'failed' ? 'danger' : ended ? 'success' : 'primary'} className="max-w-96" />
          <Text size="xs" tone="muted" numeric>{counted}</Text>
        </Stack>
      )}
      {times.length > 0 && <Text as="p" size="xs" tone="subtle" numeric data-live-clock="">{times.join(' · ')}</Text>}
      {action && <Inline gap={2}>{action}</Inline>}
    </Stack>
  )
}
