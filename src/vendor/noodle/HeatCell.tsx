/**
 * HeatCell (FB-124): a number in a table cell shaded by how big it is, from
 * the theme's sequential chart ramp, for a cross-tab or a pivot where the eye
 * should find the large values. The number takes the text colour that reads on
 * its shade (`textOn`), whatever the row around it uses; it is always shown, so
 * the shade is never the only carrier of the value.
 */
import type { ReactNode } from 'react'
import { useBrand, useTheme } from './theme'
import { chartColors, textOn, type ChartColors } from './chartTheme'

export type HeatCellProps = {
  /** How big the value is, 0 (smallest) to 1 (largest). Clamped. Leave out for no shade. */
  level?: number
  /** The value as text: the formatted number. */
  children: ReactNode
  /**
   * The chart colours to shade from, when content has its own (a report drawn in its colour theme,
   * the same set its charts get). Default: the app theme's (useChartColors).
   */
  colors?: Pick<ChartColors, 'sequential'>
}

/** The ramp step for a level: 0 is the first colour, 1 the last. */
export function heatStep(level: number, steps: number): number {
  if (!Number.isFinite(level) || steps < 1) return 0
  return Math.min(steps - 1, Math.max(0, Math.floor(Math.min(1, Math.max(0, level)) * (steps - 1))))
}

/** A table cell's number, shaded by `level` from the theme's sequential chart colours. */
export function HeatCell({ level, children, colors }: HeatCellProps) {
  const [theme] = useTheme()
  const [brand] = useBrand()
  const ramp = colors?.sequential?.length ? colors.sequential : chartColors(theme, brand).sequential
  const shade = level === undefined || !ramp.length ? undefined : ramp[heatStep(level, ramp.length)]
  return (
    <span className="relative block px-1 tabular-nums" data-heat-level={level === undefined ? undefined : Math.round(Math.min(1, Math.max(0, level)) * 100)}>
      {shade && <span aria-hidden className="absolute inset-0" style={{ backgroundColor: shade }} />}
      <span className="relative" style={shade ? { color: textOn(shade) } : undefined}>{children}</span>
    </span>
  )
}
