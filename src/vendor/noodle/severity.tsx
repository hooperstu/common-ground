/**
 * The severity scale: how serious an alert, incident or finding is, in a
 * fixed order so lists can sort by it and a summary can show the worst. Each
 * level has one label, rank, intent, icon and chart tone. Severity never
 * relies on colour alone: the icon's bars and the word carry the rank too.
 *
 * Severity is how bad a thing is; its status (firing, acknowledged,
 * resolved: the `alert` status group) is where it is in its handling. Show
 * both.
 */
import { Info, OctagonAlert, SignalHigh, SignalLow, SignalMedium, type LucideIcon } from 'lucide-react'
import { Tag } from './Tag'
import type { Intent } from './intent'
import type { Tone } from './tokens/chart.ts'

/** The levels, most serious first. Levels are added, never renamed: apps store them. */
export const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'] as const
export type Severity = (typeof SEVERITIES)[number]

export type SeverityMeta = {
  label: string
  /** Higher is more serious: critical 4, info 0. */
  rank: number
  intent: Intent
  icon: LucideIcon
  /** The chart tone (--chart-tone-*) for this level on a chart. */
  tone: Tone
}

export const SEVERITY: Record<Severity, SeverityMeta> = {
  critical: { label: 'Critical', rank: 4, intent: 'danger', icon: OctagonAlert, tone: 'red' },
  high: { label: 'High', rank: 3, intent: 'danger', icon: SignalHigh, tone: 'orange' },
  medium: { label: 'Medium', rank: 2, intent: 'warning', icon: SignalMedium, tone: 'yellow' },
  low: { label: 'Low', rank: 1, intent: 'none', icon: SignalLow, tone: 'blue' },
  info: { label: 'Info', rank: 0, intent: 'info', icon: Info, tone: 'grey' },
}

/** Other words tools use for the same levels (PagerDuty's error and warning, Grafana's warning). */
export const SEVERITY_ALIASES: Record<string, Severity> = {
  crit: 'critical',
  major: 'high',
  error: 'high',
  moderate: 'medium',
  warning: 'medium',
  warn: 'medium',
  minor: 'low',
  informational: 'info',
}

/** The scale's level for any case or an alias ("CRIT", "warning"). Undefined outside the scale. */
export function severityWord(word: string): Severity | undefined {
  const w = word.trim().toLowerCase()
  if (Object.prototype.hasOwnProperty.call(SEVERITY, w)) return w as Severity
  return Object.prototype.hasOwnProperty.call(SEVERITY_ALIASES, w) ? SEVERITY_ALIASES[w] : undefined
}

/** A level's rank (critical 4 … info 0), for sorting; -1 outside the scale. */
export function severityRank(word: string): number {
  const s = severityWord(word)
  return s ? SEVERITY[s].rank : -1
}

/**
 * The most serious of several levels: what a summary, a group row or a page
 * header shows. Ties keep the first given; empty, missing and unknown values
 * are skipped.
 */
export function highestSeverity(...levels: (string | null | undefined)[]): Severity | undefined {
  let top: Severity | undefined
  for (const l of levels) {
    const s = l ? severityWord(l) : undefined
    if (s && (top === undefined || SEVERITY[s].rank > SEVERITY[top].rank)) top = s
  }
  return top
}

/**
 * A severity as a tag: intent, icon and word. Critical is solid, so it stands
 * out from high at a glance. An unknown word shows neutral with its own text.
 */
export function SeverityTag({ severity, label, className }: { severity: Severity | (string & {}); label?: string; className?: string }) {
  const s = severityWord(severity)
  if (!s) return <Tag className={className}>{label ?? severity}</Tag>
  const m = SEVERITY[s]
  return (
    <Tag intent={m.intent} icon={m.icon} variant={s === 'critical' ? 'solid' : 'minimal'} className={className}>
      {label ?? m.label}
    </Tag>
  )
}
