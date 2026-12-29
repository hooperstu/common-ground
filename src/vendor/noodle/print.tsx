/**
 * Print (FB-027 6): Noodle pages on paper. The rules live in CSS (base.css
 * and the print block of tokens.css), so the browser's own Print works too:
 *
 *   - light colours on paper whatever the theme (the light tokens, in print)
 *   - page margins from the print tokens (@page)
 *   - app chrome hidden: anything marked data-print="hide" (AppShell's bars,
 *     list toolbars, pagers); data-print="only" shows only on paper
 *   - MarkingBanner fixed to the page edges, so it repeats on every page, with
 *     room kept for it on each page
 *   - table rows, cards and figures never split across pages; table headers
 *     repeat; headings stay with what follows
 *   - an external link in running text prints its address after it
 *   - charts print as an image drawn in the light theme (Chart does this on
 *     beforeprint, through chartToImage)
 *
 * usePrint and PrintButton add a Print button that also opens every closed
 * <details> on the page for printing (and closes them after), so nothing
 * folded away is missing from the paper.
 */
import { useCallback, useEffect, useState } from 'react'
import { Printer } from 'lucide-react'
import { Button, type ButtonProps } from './Button'

/** Closed <details> opened for printing, to close again after. */
const OPENED = 'data-print-opened'

function unfold() {
  for (const d of document.querySelectorAll<HTMLDetailsElement>('details:not([open])')) {
    d.open = true
    d.setAttribute(OPENED, '')
  }
}
function fold() {
  for (const d of document.querySelectorAll<HTMLDetailsElement>(`details[${OPENED}]`)) {
    d.open = false
    d.removeAttribute(OPENED)
  }
}

/**
 * Print the page. `print()` opens the browser's print dialog; `printing` is
 * true from the browser's beforeprint to its afterprint (also when the person
 * prints from the browser's menu). While mounted, printing unfolds every
 * closed <details> and folds them again afterwards.
 */
export function usePrint(): { print: () => void; printing: boolean } {
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    const before = () => {
      unfold()
      setPrinting(true)
    }
    const after = () => {
      fold()
      setPrinting(false)
    }
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [])
  const print = useCallback(() => window.print(), [])
  return { print, printing }
}

/**
 * A Print button: the browser's print dialog, with Noodle's print rules. It
 * hides itself on paper. Text defaults to "Print".
 */
export function PrintButton({ children = 'Print', variant = 'secondary', ...rest }: Omit<ButtonProps, 'onClick'>) {
  const { print } = usePrint()
  return (
    <Button variant={variant} icon={Printer} data-print="hide" onClick={print} {...rest}>
      {children}
    </Button>
  )
}
