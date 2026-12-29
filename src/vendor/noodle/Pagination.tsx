import clsx from 'clsx'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from './Button'

export type PaginationProps = {
  /** What is paged, for the landmark's name: "Tables" names it "Tables pages". Required. */
  label: string
  /** The page shown, counted from 0. */
  page: number
  onPageChange: (page: number) => void
  /** How many items a page holds. */
  pageSize: number
  /** How many items there are over every page. */
  total: number
  className?: string
}

/**
 * Pages of a long list that isn't a Table: panels, cards, sections. It says which items are showing
 * ("21–40 of 340") and steps with Previous and Next. Put it under the list. Table and Collection page
 * themselves with the same strip (`pageSize`), so a page has one way to turn pages.
 *
 * Draws nothing when everything fits on one page.
 */
export function Pagination({ label, page, onPageChange, pageSize, total, className }: PaginationProps) {
  if (total <= pageSize) return null
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const at = Math.min(Math.max(0, page), pages - 1)
  const first = at * pageSize + 1
  const last = Math.min(total, (at + 1) * pageSize)
  return (
    <nav aria-label={`${label} pages`} className={clsx('flex items-center gap-2 text-2xs text-fg-muted', className)}>
      <span data-numeric aria-live="polite">{first.toLocaleString()}–{last.toLocaleString()} of {total.toLocaleString()}</span>
      <span className="ml-auto flex gap-1">
        <Button size="sm" variant="secondary" icon={ChevronLeft} disabled={at === 0} onClick={() => onPageChange(at - 1)}>Previous</Button>
        <Button size="sm" variant="secondary" rightIcon={ChevronRight} disabled={at >= pages - 1} onClick={() => onPageChange(at + 1)}>Next</Button>
      </span>
    </nav>
  )
}
