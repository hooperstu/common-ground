/**
 * ApprovalState: a two-person approval, shown plainly (FB-035): who asked,
 * when and why; whose approval it needs (a role); who approved or rejected it
 * and when, or that it is waiting; and the rule "The approver can't be the
 * person who asked". Approve and Reject appear only when the viewer may
 * approve and is not the person who asked; the person who asked reads a
 * sentence saying why they can't. Once approved, the action's progress shows
 * under it (RunProgress).
 */
import type { ReactNode } from 'react'
import { Check, CircleCheck, CircleX, Hourglass, ShieldCheck, TriangleAlert, X } from 'lucide-react'
import clsx from 'clsx'
import { Button } from '../Button'
import { Tag } from '../Tag'
import { MarkingTag } from '../MarkingBanner'
import { RunProgress, type RunProgressProps } from '../RunProgress'
import { formatUtc } from '../time'

/** A person in an approval: a stable id to compare, and the name to show. */
export type ApprovalPerson = { id: string; name: string }

/** The request: who asked, when and why. */
export type ApprovalRequest = { by: ApprovalPerson; at: Date; reason: string }

/** The decision, once made. */
export type ApprovalDecision = { by: ApprovalPerson; at: Date; decision: 'approved' | 'rejected'; note?: string }

export type ApprovalStateProps = {
  /** What is being approved ("Purge compartment maritime-archive"). */
  action: ReactNode
  /** Who asked, when and why. */
  request: ApprovalRequest
  /** Whose approval it needs: a role ("an owner of the Maritime compartment"). */
  approverRole: string
  /** The decision, or null/absent while waiting. */
  decision?: ApprovalDecision | null
  /** Who is looking, and whether their role lets them approve. Without it, no buttons. */
  viewer?: { id: string; mayApprove: boolean }
  /** Approve. Shown only to a viewer who may approve and did not ask. */
  onApprove?: () => void
  /** Reject. Shown only to a viewer who may approve and did not ask. */
  onReject?: () => void
  /** Busy while the decision is being saved. */
  deciding?: boolean
  /** The action's progress once approved (a RunProgress). */
  progress?: RunProgressProps
  /** The marking of what the action touches, shown first. */
  marking?: string
  /** Caveats after the marking. */
  caveats?: string[]
  /** Layout only. */
  className?: string
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="text-fg-muted">{label}</dt>
      <dd className="min-w-0 text-fg">{children}</dd>
    </div>
  )
}

export function ApprovalState({
  action, request, approverRole, decision, viewer, onApprove, onReject, deciding, progress, marking, caveats, className,
}: ApprovalStateProps) {
  const selfApproved = !!decision && decision.by.id === request.by.id
  const state: 'waiting' | 'approved' | 'rejected' | 'invalid' = !decision ? 'waiting' : selfApproved ? 'invalid' : decision.decision
  const viewerAsked = !!viewer && viewer.id === request.by.id
  const canAct = state === 'waiting' && !!viewer && viewer.mayApprove && !viewerAsked && (!!onApprove || !!onReject)

  const tag = {
    waiting: <Tag intent="warning" icon={Hourglass}>Waiting for approval</Tag>,
    approved: <Tag intent="success" icon={CircleCheck}>Approved</Tag>,
    rejected: <Tag intent="danger" icon={CircleX}>Rejected</Tag>,
    invalid: <Tag intent="danger" icon={TriangleAlert}>Not a valid approval</Tag>,
  }[state]

  return (
    <section aria-label="Approval" className={clsx('flex min-w-0 flex-col gap-2 rounded-md border border-line bg-surface-1 p-3 text-xs', className)}>
      {marking && <MarkingTag marking={marking} caveats={caveats} className="self-start" />}
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 text-sm font-semibold break-words text-fg">{action}</span>
        <span role="status">{tag}</span>
      </div>
      <dl className="grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-3 gap-y-1.5">
        <Row label="Requested by">
          {request.by.name}, {formatUtc(request.at, { time: true })}
        </Row>
        <Row label="Reason">
          <span className="break-words whitespace-pre-wrap">{request.reason}</span>
        </Row>
        <Row label="Needs approval from">{approverRole}</Row>
        <Row label={decision?.decision === 'rejected' ? 'Rejected by' : 'Approved by'}>
          {decision ? (
            <span className="flex flex-col gap-0.5">
              <span>{decision.by.name}, {formatUtc(decision.at, { time: true })}</span>
              {decision.note && <span className="break-words text-fg-muted">“{decision.note}”</span>}
            </span>
          ) : (
            <span className="text-fg-muted">Waiting</span>
          )}
        </Row>
      </dl>
      <p className="flex items-center gap-1.5 text-2xs text-fg-muted">
        <ShieldCheck size={12} aria-hidden className="shrink-0" />
        The approver can't be the person who asked.
      </p>
      {state === 'invalid' && (
        <p className="flex items-start gap-1.5 rounded-sm border border-danger bg-danger-soft px-2 py-1 text-fg">
          <TriangleAlert size={13} aria-hidden className="mt-0.5 shrink-0 text-danger-text" />
          {decision!.by.name} asked for this and decided it too, so it does not count. Someone else must approve it.
        </p>
      )}
      {state === 'waiting' && viewerAsked && (
        <p className="text-fg-muted">You asked for this, so someone else must approve it.</p>
      )}
      {canAct && (
        <div className="flex flex-wrap gap-2">
          {onApprove && <Button size="sm" intent="primary" icon={Check} loading={deciding} onClick={onApprove}>Approve</Button>}
          {onReject && <Button size="sm" variant="secondary" icon={X} disabled={deciding} onClick={onReject}>Reject</Button>}
        </div>
      )}
      {state === 'approved' && progress && <RunProgress {...progress} />}
    </section>
  )
}
