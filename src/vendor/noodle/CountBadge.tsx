/**
 * A count of things waiting: a small numeric badge for a sidebar row, an
 * app tile, the app launcher's button or any button. The number is drawn for
 * sighted readers only (aria-hidden): the control it sits on says what it
 * means in words ("Soup, 3 jobs waiting"), so the count never rests on colour
 * or on the badge alone. Hidden at 0; 100 or more shows "99+".
 */
import clsx from 'clsx'

export function CountBadge({ count, tone = 'strong', className }: {
  count: number
  /**
   * strong: the primary colour, for a badge over an icon (launcher, app tile,
   * header button). soft: a tint, for a badge inside a row (NavList). panel:
   * the panel surface, for a badge on a selected row, where the tint would
   * stack on the selection and lose contrast.
   */
  tone?: 'strong' | 'soft' | 'panel'
  className?: string
}) {
  if (!(count > 0)) return null
  return (
    <span
      data-numeric
      data-count-badge=""
      aria-hidden
      className={clsx(
        'inline-flex min-w-4 items-center justify-center rounded-sm px-1 text-2xs leading-4 font-semibold',
        tone === 'strong' ? 'bg-primary text-primary-fg ring-2 ring-surface-1' : tone === 'panel' ? 'bg-surface-1 text-primary-text' : 'bg-primary-soft text-primary-text',
        className,
      )}
    >
      {count > 99 ? '99+' : count.toLocaleString()}
    </span>
  )
}
