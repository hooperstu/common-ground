/**
 * Release numbers for something published again and again, such as a quarterly
 * report. The first number is the period and the second an update to it: 2.0
 * is the report for a new period, 2.1 the same period put right. The number
 * alone doesn't tell a reader that, so the kind is always said beside it.
 */
import { CalendarPlus, PencilLine, type LucideIcon } from 'lucide-react'
import { Tag } from './Tag'
import { VisuallyHidden } from './Text'

/** What a release changed: a new period (2.0), or an update to one (2.1). */
export type VersionChange = 'period' | 'update'

/** Each kind's word and icon. */
export const VERSION_CHANGES: Record<VersionChange, { label: string; icon: LucideIcon }> = {
  period: { label: 'New period', icon: CalendarPlus },
  update: { label: 'Update', icon: PencilLine },
}

const parse = (version: string) => {
  const m = /^v?(\d+)(?:\.(\d+))?$/i.exec(version.trim())
  return m ? { major: Number(m[1]), minor: Number(m[2] ?? 0) } : undefined
}

/** The kind a number says: '2.0' is a new period, '2.1' an update. Undefined for anything that isn't major.minor. */
export function versionChange(version: string): VersionChange | undefined {
  const v = parse(version)
  return v && (v.minor === 0 ? 'period' : 'update')
}

/**
 * The number each choice in a publish dialog gives, from every number released
 * so far, withdrawn ones included (a number is never used twice). An update is
 * to the latest period unless `period` names an earlier one. Nothing released
 * yet: 1.0, and no update to offer.
 */
export function nextVersions(released: readonly string[], period?: number): { period: string; update?: string } {
  const all = released.map(parse).filter((v) => v !== undefined)
  if (!all.length) return { period: '1.0' }
  const latest = Math.max(...all.map((v) => v.major))
  const of = period ?? latest
  const minors = all.filter((v) => v.major === of).map((v) => v.minor)
  return { period: `${latest + 1}.0`, update: minors.length ? `${of}.${Math.max(...minors) + 1}` : undefined }
}

/** A release number with its kind: "2.1 Update". Neutral: whether it is published or withdrawn is a StatusTag beside it. */
export function VersionTag({ version, className }: {
  /** The number, major.minor ("2.1"). Anything else shows as it is, with no kind. */
  version: string
  /** Layout only. */
  className?: string
}) {
  const kind = versionChange(version)
  return (
    <Tag icon={kind && VERSION_CHANGES[kind].icon} className={className}>
      <VisuallyHidden>Version </VisuallyHidden>
      <span data-numeric>{version}</span>
      {kind && ` ${VERSION_CHANGES[kind].label}`}
    </Tag>
  )
}
