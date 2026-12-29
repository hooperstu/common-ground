/**
 * CompartmentFilter: which compartments a list shows (FB-029 item 4). Every
 * Soup list has one, always in the same place. It offers only the
 * compartments the person may open; none ticked means all of them. It never
 * lists or counts compartments the person can't see.
 */
import { Check, Lock, Shield } from 'lucide-react'
import { Button } from '../Button'
import { Menu, MenuCheckboxItem, MenuItem, MenuLabel, MenuSeparator } from '../Overlays'
import type { FieldOption } from '../record/types'

export type CompartmentFilterProps = {
  /** The compartments this person may see. Ones with `access: 'denied'` are left out of the choices. */
  compartments: FieldOption[]
  /** The ticked compartment values. Empty means every compartment the person may open. */
  value: string[]
  onChange: (value: string[]) => void
  /** Counts per compartment, from the source's facets. Optional. */
  counts?: Record<string, number>
  className?: string
}

/** What the filter says it is showing: "All compartments", "Maritime", "2 compartments". */
export function compartmentFilterText(compartments: FieldOption[], value: string[]): string {
  const open = compartments.filter((c) => c.access !== 'denied')
  const chosen = value.filter((v) => open.some((c) => c.value === v))
  if (!chosen.length || chosen.length === open.length) return 'All compartments'
  if (chosen.length === 1) return open.find((c) => c.value === chosen[0])!.label
  return `${chosen.length} compartments`
}

export function CompartmentFilter({ compartments, value, onChange, counts, className }: CompartmentFilterProps) {
  const open = compartments.filter((c) => c.access !== 'denied')
  const text = compartmentFilterText(compartments, value)
  const toggle = (v: string, on: boolean) => onChange(on ? [...value, v] : value.filter((x) => x !== v))
  return (
    <span className={className}>
      <Menu
        trigger={
          <Button size="sm" variant="secondary" icon={Shield} aria-label={`Compartments: ${text}`}>
            {text}
          </Button>
        }
      >
        <MenuLabel>Show compartments</MenuLabel>
        <MenuItem icon={value.length ? undefined : Check} onClick={() => onChange([])}>All your compartments</MenuItem>
        <MenuSeparator />
        {open.map((c) => (
          <MenuCheckboxItem key={c.value} checked={value.includes(c.value)} onCheckedChange={(on) => toggle(c.value, on)}>
            <span className="flex w-full items-center justify-between gap-3">
              <span>{c.label}</span>
              {counts?.[c.value] !== undefined && <span data-numeric className="text-fg-muted">{counts[c.value].toLocaleString('en-GB')}</span>}
            </span>
          </MenuCheckboxItem>
        ))}
        {!open.length && (
          <MenuItem icon={Lock} disabled>
            You have no compartments
          </MenuItem>
        )}
      </Menu>
    </span>
  )
}
