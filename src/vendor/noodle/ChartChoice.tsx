import { useRef } from 'react'
import type { ChartColors } from './chartTheme'
import { Button } from './Button'
import { Select } from './Overlays'

/** How strongly the marks that aren't chosen are drawn. CampaignMap and Canvas fade to the same. */
export const CHART_FADE = 0.3

/**
 * The item style of one mark on a chart whose click filters the page (FB-103).
 * Spread it into the mark's own `itemStyle`, so its colour stays:
 *
 *   data: teams.map((t) => ({ name: t.name, value: t.open, itemStyle: { ...chosenMark(team, t.name, k) } }))
 *
 * Nothing chosen: no change. Otherwise the chosen marks get a 2px outline in
 * the text colour and the rest fade.
 */
export function chosenMark(chosen: string | readonly string[] | null | undefined, mark: string, k: Pick<ChartColors, 'fg'>): { opacity?: number; borderColor?: string; borderWidth?: number } {
  const all = chosen == null ? [] : typeof chosen === 'string' ? [chosen] : chosen
  if (!all.length) return {}
  return all.includes(mark) ? { opacity: 1, borderColor: k.fg, borderWidth: 2 } : { opacity: CHART_FADE }
}

/**
 * The line above a chart whose click filters the page: says what is chosen,
 * and is the keyboard's way to choose, since a chart's marks can't take focus.
 * Keep it in place when nothing is chosen, so nothing jumps.
 */
export function ChartChoice({ label, items, value, onValueChange, allLabel = 'All', className }: {
  /** What is being chosen, as the control's accessible name: "Team". */
  label: string
  /** Every mark, by the key the chart uses. */
  items: { value: string; label: string }[]
  /** The chosen mark, or null for all. */
  value: string | null
  onValueChange: (value: string | null) => void
  /** The words for no choice: "All teams". */
  allLabel?: string
  className?: string
}) {
  const row = useRef<HTMLDivElement>(null)
  /** The Clear button goes when used: hand focus to the picker, so it isn't lost. */
  const clear = () => {
    row.current?.querySelector<HTMLElement>('[role=combobox]')?.focus()
    onValueChange(null)
  }
  const name = value === null ? allLabel : (items.find((i) => i.value === value)?.label ?? value)
  return (
    <div className={className}>
      <div ref={row} className="flex min-w-0 flex-wrap items-center gap-2">
        <span aria-hidden className="text-fg-muted">Showing</span>
        <Select<string | null>
          label={label}
          size="sm"
          className="max-w-full"
          items={[{ value: null, label: allLabel }, ...items]}
          value={value}
          onValueChange={onValueChange}
          placeholder={allLabel}
        />
        {value !== null && <Button size="sm" variant="secondary" onClick={clear}>Clear</Button>}
      </div>
      {/* A click on the chart changes the page without moving focus: say so. */}
      <span role="status" className="sr-only">Showing {name}</span>
    </div>
  )
}
