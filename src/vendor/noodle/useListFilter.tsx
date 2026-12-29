import { useMemo, useState, type ReactNode } from 'react'
import { Select } from './Overlays'

export type ListFilter<T> = {
  /** The rows in the chosen group: hand them to the Table, which searches them itself. */
  grouped: T[]
  /** The rows in the group that match the search too, for a count. */
  shown: T[]
  /** The Table's `search`. */
  search: { label: string; placeholder: string; text: (row: T) => string; value: string; onChange: (q: string) => void }
  /** The Table's `toolbar`: the group filter. */
  toolbar: ReactNode
  /** The Table's `onClearFilters`: set only while a group is chosen. */
  onClearFilters: (() => void) | undefined
}

/**
 * The pair most lists need: a text search and one filter by group (a team, a site, a kind), whose
 * choices are the groups the rows have.
 *
 *   const f = useListFilter(rows, { text: (r) => r.title, group: (r) => r.team, groupName: 'team', what: 'reports' })
 *   <Table rows={f.grouped} search={f.search} toolbar={f.toolbar} onClearFilters={f.onClearFilters} … />
 */
export function useListFilter<T>(rows: T[], { text, group, groupName, groupsName = `${groupName}s`, what = 'the list' }: {
  /** The words of a row that the search looks in. */
  text: (row: T) => string
  /** A row's group. */
  group: (row: T) => string
  /** What a group is, lower case ("team"). */
  groupName: string
  /** Several of them, when adding an s is wrong ("categories"). */
  groupsName?: string
  /** What the rows are, for the search box's name ("reports"). */
  what?: string
}): ListFilter<T> {
  const [q, setQ] = useState('')
  const [chosen, setChosen] = useState<string | null>(null)
  const groups = useMemo(() => [...new Set(rows.map(group))].sort(), [rows, group])
  const grouped = useMemo(() => (chosen === null ? rows : rows.filter((r) => group(r) === chosen)), [rows, chosen, group])
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return needle ? grouped.filter((r) => text(r).toLowerCase().includes(needle)) : grouped
  }, [grouped, q, text])
  return {
    grouped,
    shown,
    search: { label: `Search ${what}`, placeholder: 'Search', text, value: q, onChange: setQ },
    toolbar: (
      <Select
        size="sm"
        label={groupName[0].toUpperCase() + groupName.slice(1)}
        // A group could itself be called "all", so each choice carries a mark.
        value={chosen === null ? '*' : `=${chosen}`}
        onValueChange={(v: string) => setChosen(v === '*' ? null : v.slice(1))}
        items={[{ value: '*', label: `All ${groupsName}` }, ...groups.map((g) => ({ value: `=${g}`, label: g }))]}
      />
    ),
    onClearFilters: chosen === null ? undefined : () => setChosen(null),
  }
}
