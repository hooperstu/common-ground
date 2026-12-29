import type { ReactNode } from 'react'
import { Search } from 'lucide-react'
import clsx from 'clsx'
import { TextInput } from './Input'

export type ListSearch = {
  /** Accessible name ("Search reports"). */
  label: string
  /** Default: "Search". */
  placeholder?: string
  value: string
  onChange: (q: string) => void
}

/**
 * The strip above a list that holds its search box and filters, laid out the
 * same way on every list (FB-205): the search box first, on the left; filters
 * and list actions (Export, Columns) after it, pushed to the right edge. It
 * wraps on a narrow screen, search first.
 *
 * Table draws this strip itself from its `search` and `toolbar` props. Use
 * ListToolbar for any other list (List, CardGrid, PermissionMatrix, DataGrid,
 * a log) and for a search that covers several lists on one page, directly
 * under the page header. Search and filters never go in a Panel or page
 * header's `actions`.
 */
export function ListToolbar({ search, children, label, className }: {
  /** The search box, on the left. Leave out for a strip of filters only. */
  search?: ListSearch
  /** Filters and list actions, on the right. */
  children?: ReactNode
  /** Accessible name of the strip, when there is more than one on a page ("Filter reports"). */
  label?: string
  className?: string
}) {
  return (
    <div role={search ? 'search' : 'group'} aria-label={label} className={clsx('flex flex-wrap items-center gap-2 px-3 py-2', className)} data-list-toolbar="">
      {search && (
        <TextInput
          type="search"
          size="sm"
          leftIcon={Search}
          aria-label={search.label}
          placeholder={search.placeholder ?? 'Search'}
          value={search.value}
          onChange={(e) => search.onChange(e.target.value)}
          className="w-full max-w-xs"
        />
      )}
      {children && <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{children}</div>}
    </div>
  )
}
