import { Truncated } from './Tooltip'
import type { ReactNode } from 'react'
import clsx from 'clsx'
import { ArrowRight } from 'lucide-react'
import { Button } from './Button'
import { ProgressBar } from './Spinner'
import { StatusTag } from './status'
import { formatDuration } from './format'

export type RunProgressStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'

export type RunProgressProps = {
  status: RunProgressStatus
  /** Where the run is: "Cell 4 of 12". `label` names the step ("Building the summary table"). */
  step?: { at: number; of: number; label?: string }
  /** What one step is called: "cell" (default), "step", "query". */
  unit?: string
  /** Time taken so far, or in all, in seconds. */
  seconds?: number
  /**
   * Why it failed: the message, where (a cell number, a line), and a way to go
   * there. The button reads "Go to cell 4" (from `unit` and `step`) unless you name it.
   */
  error?: { message: string; where?: string; onJump?: () => void; jumpLabel?: string }
  /** What to do next, shown when the run has ended (Publish, View report, Run again). */
  action?: ReactNode
  /** Inline, for a status bar: no bar, one line. */
  compact?: boolean
  className?: string
}

/**
 * A run of many steps, as it goes: its state (as a StatusTag), "cell 4 of 12"
 * with a bar, the error with a link to the step that failed, and what to do
 * next when it has ended. A report run in a notebook, a pipeline, an import.
 * A live region, so the steps and the end are announced.
 */
export function RunProgress({ status, step, unit = 'cell', seconds, error, action, compact, className }: RunProgressProps) {
  const ended = status === 'succeeded' || status === 'failed' || status === 'cancelled'
  const Unit = unit.charAt(0).toUpperCase() + unit.slice(1)
  const where = step ? `${Unit} ${step.at} of ${step.of}` : null
  const time = seconds !== undefined ? formatDuration(seconds) : null
  return (
    <div role="status" className={clsx(compact ? 'inline-flex flex-wrap items-center gap-x-2 gap-y-1' : 'flex flex-col gap-1.5', 'text-2xs text-fg-muted', className)}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <StatusTag status={status} />
        {where && <span data-numeric className="text-fg">{where}</span>}
        {step?.label && !compact && <Truncated><span className="min-w-0 truncate">{step.label}</span></Truncated>}
        {time && <span data-numeric>{ended ? `in ${time}` : time}</span>}
        {compact && ended && action}
      </div>
      {!compact && step && status === 'running' && <ProgressBar value={(step.at - 1) / Math.max(1, step.of)} label={`${where} running`} className="max-w-80" />}
      {status === 'failed' && error && (
        <div className={clsx('flex flex-wrap items-center gap-x-2 gap-y-1', !compact && 'rounded-sm border border-danger bg-danger-soft px-2 py-1')}>
          <span className="min-w-0 font-mono text-fg">{error.where ? `${error.where}: ` : ''}{error.message}</span>
          {error.onJump && (
            <Button size="sm" variant="secondary" rightIcon={ArrowRight} onClick={error.onJump}>
              {error.jumpLabel ?? (step ? `Go to ${unit} ${step.at}` : `Go to the ${unit}`)}
            </Button>
          )}
        </div>
      )}
      {!compact && ended && action && <div className="flex flex-wrap gap-2">{action}</div>}
    </div>
  )
}
