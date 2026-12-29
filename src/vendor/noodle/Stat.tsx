import { createContext, useContext, type ReactNode } from 'react'
import { ArrowDownRight, ArrowRight, ArrowUpRight, CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { TEXT, type Intent } from './intent'

const NOTE_ICON: Record<Intent, LucideIcon | null> = {
  none: null,
  primary: Info,
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleAlert,
}

const TREND_ICON: Record<'up' | 'down' | 'flat', LucideIcon> = { up: ArrowUpRight, down: ArrowDownRight, flat: ArrowRight }
const TREND_WORD: Record<'up' | 'down' | 'flat', string> = { up: 'Up', down: 'Down', flat: 'Unchanged' }

/** Set by StatGroup so its Stats render as rows of one shared <dl>. */
const InGroup = createContext(false)

/**
 * A tiny trend line: the shape of the series, not its values. Coloured
 * --chart-1, no axes. Decorative unless `label` is given.
 */
export function Sparkline({ data, label, width = 96, height = 24, className }: {
  data: number[]
  /** Describes the trend for screen readers ("Rising since Monday"). Without it the line is hidden from them. */
  label?: string
  width?: number
  height?: number
  className?: string
}) {
  if (data.length < 2) return null
  const min = Math.min(...data)
  const max = Math.max(...data)
  const span = max - min || 1
  const pad = 1.5
  const points = data
    .map((v, i) => {
      const x = pad + (i / (data.length - 1)) * (width - pad * 2)
      const y = pad + (1 - (v - min) / span) * (height - pad * 2)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
  const last = points.split(' ').at(-1)!.split(',')
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={clsx('block shrink-0 overflow-visible', className)}
    >
      <polyline points={points} fill="none" stroke="var(--chart-1)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={last[0]} cy={last[1]} r={2} fill="var(--chart-1)" />
    </svg>
  )
}

/**
 * One key figure: a label, a big tabular value, and an optional note (a
 * change, a target, a caveat) with an intent. The note's intent always comes
 * with an icon or the trend word, never colour alone. Optional sparkline.
 *
 * Label, value and note wrap: a figure people report from is never cut off.
 *
 * On its own it is a small <dl>; inside a StatGroup the group is the list.
 */
export function Stat({ label, value, unit, note, tag, intent = 'none', trend, icon, spark, sparkLabel, className }: {
  label: ReactNode
  value: ReactNode
  /** Small text after the value: "h", "%", "of 120". */
  unit?: ReactNode
  /** One line under the value: "+3.2 pts vs last week", "Target 95%". */
  note?: ReactNode
  /**
   * A word that classifies the figure, as a Tag or StatusTag with its own
   * intent and icon: "Severe", "On track", "Stale". Sits at the start of the
   * note line; the note (if any) follows it.
   */
  tag?: ReactNode
  /** What the note means. Paired with an icon (or the trend arrow), never colour alone. */
  intent?: Intent
  /** Direction of change. Shows an arrow and an "Up"/"Down" word for screen readers. Direction is not meaning: set `intent` for good or bad. */
  trend?: 'up' | 'down' | 'flat'
  /** Override the note's icon, or `false` for none (only with intent 'none'). */
  icon?: LucideIcon | false
  /** Series for a sparkline under the value. */
  spark?: number[]
  /** Screen-reader description of the sparkline. */
  sparkLabel?: string
  className?: string
}) {
  const inGroup = useContext(InGroup)
  const Icon = icon === false ? null : (icon ?? (trend ? TREND_ICON[trend] : NOTE_ICON[intent]))
  const body = (
    <div
      className={clsx(
        'flex min-w-0 flex-col gap-1 bg-surface-1 px-3 py-2.5 print:break-inside-avoid',
        inGroup && 'border-r border-b border-line',
        className,
      )}
    >
      <dt className="text-2xs font-medium break-words text-fg-muted">{label}</dt>
      <dd className="flex min-w-0 items-end justify-between gap-3">
        <span data-numeric className="min-w-0 text-xl font-semibold break-words text-fg">
          {value}
          {unit && <span className="ml-1 text-xs font-medium text-fg-muted">{unit}</span>}
        </span>
        {spark && <Sparkline data={spark} label={sparkLabel} className="mb-1.5" />}
      </dd>
      {(note || tag) && (
        <dd data-numeric className={clsx('flex min-w-0 items-start gap-1 text-2xs', intent === 'none' ? 'text-fg-muted' : TEXT[intent])}>
          {tag && <span className="mr-1 shrink-0">{tag}</span>}
          {note && Icon && <Icon size={12} aria-hidden className="mt-0.5 shrink-0" />}
          {note && trend && <span className="sr-only">{TREND_WORD[trend]}:</span>}
          {note && <span className="min-w-0 break-words">{note}</span>}
        </dd>
      )}
    </div>
  )
  return inGroup ? body : <dl className="min-w-0">{body}</dl>
}

/**
 * Key figures in a row with shared borders. One column in a narrow container,
 * two from 384px, then `columns` (default 4) from 672px. Widths follow the
 * container, not the window, so it also stacks inside a narrow panel.
 */
export function StatGroup({ label, columns = 4, children, className }: {
  /** Accessible name for the group: "Fleet health this week". */
  label?: string
  /** Columns at full width. */
  columns?: 2 | 3 | 4
  children: ReactNode
  className?: string
}) {
  return (
    <div className={clsx('@container min-w-0', className)}>
      <dl
        aria-label={label}
        className={clsx(
          'grid grid-cols-1 overflow-hidden border-t border-l border-line bg-surface-1 @sm:grid-cols-2 print:break-inside-avoid',
          columns === 3 && '@2xl:grid-cols-3',
          columns === 4 && '@2xl:grid-cols-4',
        )}
      >
        <InGroup.Provider value>{children}</InGroup.Provider>
      </dl>
    </div>
  )
}
