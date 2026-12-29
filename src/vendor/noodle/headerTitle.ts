import { useEffect, useRef, type RefObject } from 'react'

/** "12 of 40 reports", "Versions (3)", "5 assets", "1,204 rows": a title that counts its rows. */
const COUNTS_ROWS = /\b\d[\d,]* of \d|\(\d[\d,]*\)|^\d[\d,]* \p{L}+$/u

/** Whether a header's title counts rows instead of naming the view (README rule 14, FB-290). */
export const titleCountsRows = (text: string) => COUNTS_ROWS.test(text.replace(/\s+/g, ' ').trim())

/**
 * The one guard for every titled block (PanelHeader, PageSection): in development it warns when the
 * title drawn on screen counts rows. ds-lint's `panel-count` reads the source and fails the build;
 * this reads the result, so a count built in a variable or another component is seen too.
 */
export function useNamedHeader<T extends HTMLElement>(component: string): RefObject<T | null> {
  const ref = useRef<T>(null)
  useEffect(() => {
    if (!import.meta.env?.DEV) return
    const h2 = ref.current?.querySelector('h2')
    // One record's name (`kind`) may start with a number ("5 assets"): it names, it doesn't count.
    const title = h2?.querySelector('[data-heading-title]') ? '' : (h2?.textContent ?? '')
    if (titleCountsRows(title)) console.warn(`Noodle ${component}: the title "${title}" counts rows. Name the view instead (README rule 14).`)
  })
  return ref
}
