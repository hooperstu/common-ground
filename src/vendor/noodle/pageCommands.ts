import { useLayoutEffect, useRef } from 'react'
import type { CommandAction } from './CommandPalette'

/** What a page has registered itself, newest last. */
const registered = new Set<{ current: CommandAction[] }>()

/**
 * Offers actions of the page on screen in the command palette's "This page" group, for as long as
 * the page is there. Only for what the palette can't find itself: the buttons in a PageHeader's or
 * a Panel's actions, and a RecordPage's menu, are already offered.
 */
export function usePageCommands(actions: CommandAction[]) {
  const latest = useRef(actions)
  latest.current = actions
  useLayoutEffect(() => {
    registered.add(latest)
    return () => void registered.delete(latest)
  }, [])
}

const words = (el: Element) => (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim()

/** On screen: not in a hidden tab or behind `hidden`. Test DOMs without checkVisibility count as shown. */
const shown = (el: HTMLElement) => (typeof el.checkVisibility === 'function' ? el.checkVisibility({ visibilityProperty: true }) : true)

/**
 * The page's own actions as palette commands. Marked action areas (data-page-commands, set by
 * PageHeader, PageSection and PanelHeader) are read when the palette opens, so a button is offered
 * in its own words with nothing for the page to keep in step. Picking one presses the button, so a
 * confirm still asks. Off buttons, menus' triggers and choices (tabs, toggles) are left out.
 */
export function pageCommands(root: ParentNode = document): CommandAction[] {
  const out: CommandAction[] = []
  const seen = new Set<string>()
  const add = (a: CommandAction) => {
    if (!a.label || seen.has(a.label)) return
    seen.add(a.label)
    out.push(a)
  }
  root.querySelectorAll<HTMLElement>('[data-page-commands]').forEach((area, i) => {
    const of = area.dataset.pageCommands
    area.querySelectorAll<HTMLElement>('button, a[href]').forEach((el, j) => {
      const off = (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true'
      if (off || el.getAttribute('aria-haspopup') === 'menu' || el.hasAttribute('aria-pressed') || (el.hasAttribute('role') && el.getAttribute('role') !== 'button') || !shown(el)) return
      const name = words(el)
      add({ id: `page-${i}-${j}`, label: name && of ? `${name}: ${of}` : name, onSelect: () => el.click() })
    })
  })
  for (const r of registered) for (const a of r.current) if (!a.disabled) add(a)
  return out
}
