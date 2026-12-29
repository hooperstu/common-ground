/**
 * A red, amber or green rating as a tag: a judgement somebody or a rule made
 * (a report's RAG column, a project's rating), in that report's own words.
 * It is not a status from the vocabulary (StatusTag) or how bad an alert is
 * (SeverityTag). The rating picks the colour and the icon, so it is never
 * colour alone; the words are yours.
 */
import type { LucideIcon } from 'lucide-react'
import { Tag } from './Tag'
import type { Intent } from './intent'
import { normalise, ragLabel, type RagStatus } from './reportkit/rag.ts'
import { STATUS } from './status'

/** A rating. Blue is complete or closed; grey is not rated. */
export type RagRating = RagStatus

/** Every rating's intent and icon. Red, amber and green share the icons of failing, warning and ok; blue and grey have none. */
export const RAG_RATINGS: Record<RagRating, { intent: Intent; icon?: LucideIcon }> = {
  red: { intent: 'danger', icon: STATUS.failing.icon },
  amber: { intent: 'warning', icon: STATUS.warning.icon },
  green: { intent: 'success', icon: STATUS.ok.icon },
  blue: { intent: 'info' },
  grey: { intent: 'none' },
}

/** A rating as a tag. `label` is the report's own words ("On track"); without one it says the colour ("Green"). */
export function RagTag({ rating, label, className }: {
  /** The colour, in any spelling a RAG rule reads ("green", "G", "amber", "yellow"). Anything else shows neutral with its own text. */
  rating: RagRating | (string & {})
  /** The report's own words for it ("On track", "East: Green"). */
  label?: string
  /** Layout only. */
  className?: string
}) {
  const { status, ok } = normalise(rating)
  const look = RAG_RATINGS[status]
  return <Tag intent={look.intent} icon={look.icon} className={className}>{label ?? (ok ? ragLabel(status) : rating)}</Tag>
}
