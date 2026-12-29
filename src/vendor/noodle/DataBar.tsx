/**
 * DataBar (FB-115): a value drawn as a horizontal bar against its maximum.
 * Use it for a table cell's share, a report's bar beside a number, a
 * mock-up of a colour's use. It is the sanctioned way to draw such a bar:
 * layout parts (Stack, Inline) take layout classes only, never colour.
 */
import clsx from 'clsx'
import type { DataSeries } from './Text'

export type DataBarIntent = 'primary' | 'success' | 'warning' | 'danger' | 'neutral'

const INTENT_FILL: Record<DataBarIntent, string> = {
  primary: 'bg-primary', success: 'bg-success', warning: 'bg-warning', danger: 'bg-danger', neutral: 'bg-fg-subtle',
}
const SERIES_FILL: Record<DataSeries, string> = {
  1: 'bg-chart-1', 2: 'bg-chart-2', 3: 'bg-chart-3', 4: 'bg-chart-4', 5: 'bg-chart-5', 6: 'bg-chart-6', 7: 'bg-chart-7', 8: 'bg-chart-8',
}

export type DataBarProps = {
  /** The value. Clamped to 0…max. */
  value: number
  /** The value a full bar stands for. Default 1 (so value is a fraction). */
  max?: number
  /** What is measured: read with the value ("Losses, 42%"). */
  label: string
  /** The value as words. Default: the share as a whole percentage. */
  valueText?: string
  /** Show valueText after the bar. Default false: then show the number nearby, since a bar's length alone is not a reading. */
  showValue?: boolean
  /** Colour as meaning. Default 'primary'. Ignored when series is set. */
  intent?: DataBarIntent
  /** A categorical chart slot, 1 to 8, when the bar stands for a chart's series. */
  series?: DataSeries
  /** 'sm' 4px, 'md' 8px (default). */
  size?: 'sm' | 'md'
  /** Layout only: width, margins, flex-1. */
  className?: string
}

/** The share of max as a whole percentage, 0 to 100. */
export function dataBarPercent(value: number, max = 1): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0
  return Math.round(Math.min(1, Math.max(0, value / max)) * 100)
}

/**
 * A value as a bar against its maximum, with an accessible reading. A meter
 * (role="meter"), so a screen reader says the label and the value. The width
 * is set through the CSSOM, so it works under a strict CSP.
 */
export function DataBar({ value, max = 1, label, valueText, showValue = false, intent = 'primary', series, size = 'md', className }: DataBarProps) {
  const pct = dataBarPercent(value, max)
  const text = valueText ?? `${pct}%`
  const fill = series ? SERIES_FILL[series] : INTENT_FILL[intent]
  return (
    <div className={clsx('flex min-w-0 items-center gap-2', className)}>
      <div
        role="meter"
        aria-label={label}
        aria-valuenow={Math.min(max, Math.max(0, value))}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuetext={text}
        className={clsx('min-w-0 flex-1 overflow-hidden rounded-sm bg-surface-active forced-colors:outline forced-colors:outline-line', size === 'sm' ? 'h-1' : 'h-2')}
      >
        <div data-data-bar-fill="" className={clsx('h-full rounded-sm', series && 'forced-color-adjust-none', fill)} style={{ width: `${pct}%` }} />
      </div>
      {showValue && <span aria-hidden className="shrink-0 text-2xs text-fg-muted tabular-nums">{text}</span>}
    </div>
  )
}
