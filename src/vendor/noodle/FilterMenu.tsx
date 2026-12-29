import { Filter, X } from 'lucide-react'
import { Button } from './Button'
import { Menu, MenuCheckboxItem, MenuLabel, MenuSeparator, Submenu } from './Overlays'
import { Tag } from './Tag'
import { ToggleGroup } from './ToggleGroup'
import { Truncated } from './Tooltip'

/** One thing a list can be narrowed by, with the values chosen. */
export type FilterField = {
  key: string
  /** The field's name ("Assignee"). */
  label: string
  /** The choices. `count` shows how many records have it. A field with none is left out. */
  options: { value: string; label: string; count?: number }[]
  value: string[]
  onChange: (value: string[]) => void
}

/** A one-click filter ("Only my issues"): on or off. */
export type FilterToggle = { id: string; label: string; on: boolean; onChange: (on: boolean) => void }

/** Up to this many filters each get their own button; past it they share one. */
export const FILTERS_SHOWN = 3

const usable = (fields: FilterField[]) => fields.filter((f) => f.options.length > 0)
/** Do these filters share one button? */
export const filtersShareMenu = (fields: FilterField[], toggles: FilterToggle[] = []) => usable(fields).length + toggles.length > FILTERS_SHOWN

function Choices({ field: f }: { field: FilterField }) {
  return f.options.map((o) => (
    <MenuCheckboxItem key={o.value} checked={f.value.includes(o.value)} onCheckedChange={(on) => f.onChange(on ? [...f.value, o.value] : f.value.filter((v) => v !== o.value))} closeOnClick={false}>
      {o.count === undefined ? o.label : (
        <span className="flex w-full items-center justify-between gap-3">
          <Truncated><span className="truncate">{o.label}</span></Truncated>
          <span data-numeric className="text-fg-muted">{o.count.toLocaleString('en-GB')}</span>
        </span>
      )}
    </MenuCheckboxItem>
  ))
}

const Chosen = ({ n }: { n: number }) => (n > 0 ? <span data-numeric className="ml-1 text-fg-muted">{n}</span> : null)

/**
 * A list's filters, for the right of its strip (ListToolbar). Up to three show
 * as a button each. More share one Filter button, with a submenu per field, so
 * the strip stays one line; pair it with FilterChips to show what is on.
 */
export function FilterMenu({ fields, toggles = [] }: { fields: FilterField[]; toggles?: FilterToggle[] }) {
  const shown = usable(fields)
  if (!filtersShareMenu(fields, toggles)) {
    return (
      <>
        {shown.map((f) => (
          <Menu key={f.key} trigger={<Button variant="secondary" size="sm" icon={Filter} active={f.value.length > 0}>{f.label}<Chosen n={f.value.length} /></Button>}>
            <MenuLabel>{f.label}</MenuLabel>
            <Choices field={f} />
          </Menu>
        ))}
        {toggles.length > 0 && (
          <ToggleGroup
            label="Quick filters"
            clearable={false}
            options={toggles.map((t) => ({ value: t.id, label: t.label }))}
            value={toggles.filter((t) => t.on).map((t) => t.id)}
            onValueChange={(ids) => toggles.find((t) => t.on !== ids.includes(t.id))?.onChange(!toggles.find((t) => t.on !== ids.includes(t.id))!.on)}
          />
        )}
      </>
    )
  }
  const n = shown.reduce((sum, f) => sum + f.value.length, 0) + toggles.filter((t) => t.on).length
  return (
    <Menu align="end" trigger={<Button variant="secondary" size="sm" icon={Filter} active={n > 0}>Filter<Chosen n={n} /></Button>}>
      {toggles.map((t) => <MenuCheckboxItem key={t.id} checked={t.on} onCheckedChange={t.onChange} closeOnClick={false}>{t.label}</MenuCheckboxItem>)}
      {toggles.length > 0 && shown.length > 0 && <MenuSeparator />}
      {shown.map((f) => <Submenu key={f.key} label={<>{f.label}<Chosen n={f.value.length} /></>}><Choices field={f} /></Submenu>)}
    </Menu>
  )
}

/** The filters that are on, each with a remove button, and Clear for all of them. Nothing when none is on. */
export function FilterChips({ fields, toggles = [], onClear }: { fields: FilterField[]; toggles?: FilterToggle[]; onClear: () => void }) {
  const on = [
    ...toggles.filter((t) => t.on).map((t) => ({ key: t.id, text: t.label, remove: () => t.onChange(false) })),
    ...fields.flatMap((f) => f.value.map((v) => ({
      key: `${f.key}:${v}`, text: `${f.label}: ${f.options.find((o) => o.value === v)?.label ?? v}`, remove: () => f.onChange(f.value.filter((x) => x !== v)),
    }))),
  ]
  if (!on.length) return null
  return (
    <div role="group" aria-label="Filters on" className="flex w-full flex-wrap items-center gap-2">
      {on.map((c) => <Tag key={c.key} intent="primary" onRemove={c.remove}>{c.text}</Tag>)}
      <Button size="sm" variant="secondary" icon={X} onClick={onClear}>Clear</Button>
    </div>
  )
}
