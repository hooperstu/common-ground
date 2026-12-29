import { ArrowRightLeft, Minus, PenLine, Plus, type LucideIcon } from 'lucide-react'
import type { Intent } from './intent'
import { Tag } from './Tag'

export type Change = 'added' | 'removed' | 'moved' | 'changed'

const LOOK: Record<Change, { intent: Intent; icon: LucideIcon; word: string }> = {
  added: { intent: 'success', icon: Plus, word: 'Added' },
  removed: { intent: 'danger', icon: Minus, word: 'Removed' },
  moved: { intent: 'warning', icon: ArrowRightLeft, word: 'Moved' },
  changed: { intent: 'primary', icon: PenLine, word: 'Changed' },
}

/** What happened to a file, a cell or a field between two versions: a sign as well as a colour. */
export function ChangeTag({ change, label }: {
  change: Change
  /** Your own words ("Picture changed"). Default: the change's. */
  label?: string
}) {
  const { intent, icon, word } = LOOK[change]
  return <Tag intent={intent} icon={icon}>{label ?? word}</Tag>
}
