import { useLayoutEffect, useRef } from 'react'
import { safeStorage } from './storage'

/** One key, or keys pressed together, and what they do. */
export type Shortcut = {
  /**
   * 'mod+s', 'shift+mod+k', '/', 'alt+arrowup'. `mod` is ⌘ on a Mac and Ctrl elsewhere. Write a symbol as
   * the character itself ('?', not 'shift+/'), so it works on every keyboard layout.
   */
  keys: string
  /** What it does, in the words of its button. Shown in ShortcutsDialog. */
  label: string
  /** Its heading in ShortcutsDialog. Default "This page". */
  group?: string
  onPress: () => void
  /** Not now: the key does nothing and isn't listed. */
  disabled?: boolean
  /** Also inside dialogs and menus, and for a single key while typing. */
  everywhere?: boolean
}

export const THIS_PAGE = 'This page'

/** What is on screen now, newest last. */
const registered = new Set<{ current: Shortcut[] }>()

const OFF_KEY = 'noodle-single-keys'
/** The choice for this visit, where the browser won't store it. */
let unsaved: 'on' | 'off' | null = null
/** Whether shortcuts without Ctrl, ⌘ or Alt work. People who use speech input press them by accident (WCAG 2.1.4). */
export const singleKeysOn = () => (unsaved ?? safeStorage.getItem(OFF_KEY)) !== 'off'
export function setSingleKeys(on: boolean) {
  const choice = on ? 'on' : 'off'
  unsaved = safeStorage.setItem(OFF_KEY, choice) ? null : choice
}

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform)

function parse(keys: string) {
  const parts = keys.toLowerCase().split('+')
  const key = parts.pop() || '+'
  return { key: key === 'space' ? ' ' : key, mod: parts.includes('mod'), alt: parts.includes('alt'), shift: parts.includes('shift') }
}

const isLetter = (k: string) => /^[a-z]$/.test(k)

function matches(e: KeyboardEvent, keys: string) {
  const want = parse(keys)
  // AltGr is how some keyboards type symbols; Windows reports it as Ctrl+Alt.
  const altGr = e.getModifierState('AltGraph')
  if ((!altGr && (e.metaKey || e.ctrlKey)) !== want.mod || (!altGr && e.altKey) !== want.alt) return false
  const key = e.key.toLowerCase()
  const same = key === want.key || (isLetter(want.key) && !isLetter(key) && e.code === `Key${want.key.toUpperCase()}`)
  // Whether a symbol needs Shift depends on the keyboard layout, so only the symbol counts.
  const symbol = want.key.length === 1 && !isLetter(want.key) && want.key !== ' '
  return same && (e.shiftKey === want.shift || (symbol && !want.shift))
}

const inside = (e: KeyboardEvent, selector: string) => e.target instanceof Element && !!e.target.closest(selector)
const TYPING = 'input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=range]), textarea, select, [contenteditable]:not([contenteditable=false])'
const OVERLAY = '[role=dialog], [role=alertdialog], [role=menu], [role=listbox]'

const newestFirst = () => [...registered].reverse().flatMap((r) => r.current).filter((s) => !s.disabled)

function onKeyDown(e: KeyboardEvent) {
  // A component that handled the key keeps it. An unfinished character (IME) isn't a shortcut.
  if (e.defaultPrevented || e.isComposing) return
  const hit = newestFirst().find((s) => matches(e, s.keys) && allowed(e, s))
  if (!hit) return
  e.preventDefault()
  hit.onPress()
}

function allowed(e: KeyboardEvent, s: Shortcut) {
  const { mod, alt } = parse(s.keys)
  if (!mod && !alt && !singleKeysOn()) return false
  if (s.everywhere) return true
  return !inside(e, OVERLAY) && (mod || !inside(e, TYPING))
}

/**
 * Binds keyboard shortcuts for as long as the component is on screen, and lists them in
 * ShortcutsDialog. When two parts bind the same keys, the one that appeared last has them.
 */
export function useShortcuts(shortcuts: Shortcut[]) {
  const latest = useRef(shortcuts)
  latest.current = shortcuts
  useLayoutEffect(() => {
    if (!registered.size) window.addEventListener('keydown', onKeyDown)
    registered.add(latest)
    return () => {
      registered.delete(latest)
      if (!registered.size) window.removeEventListener('keydown', onKeyDown)
    }
  }, [])
}

/** What works now, by heading: this page first. Keys bound twice show only what they do now; two ways to do one thing share a row. */
export function currentShortcuts() {
  const seen = new Set<string>()
  const groups = new Map<string, Map<string, string[]>>([[THIS_PAGE, new Map()]])
  for (const s of newestFirst()) {
    if (seen.has(s.keys)) continue
    seen.add(s.keys)
    const heading = s.group ?? THIS_PAGE
    const rows = groups.get(heading) ?? new Map<string, string[]>()
    rows.set(s.label, [...(rows.get(s.label) ?? []), shortcutText(s.keys)])
    groups.set(heading, rows)
  }
  return [...groups].filter(([, rows]) => rows.size).map(([heading, rows]) => ({ heading, rows: [...rows].map(([label, keys]): [string[], string] => [keys, label]) }))
}

const NAMES: Record<string, string> = { arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→', ' ': 'Space', escape: 'Esc', pageup: 'Page Up', pagedown: 'Page Down' }

/** The keys as this platform writes them: 'mod+s' is "⌘S" on a Mac and "Ctrl+S" elsewhere. For Kbd and MenuItem's shortcut. */
export function shortcutText(keys: string) {
  const { key, mod, alt, shift } = parse(keys)
  const mac = isMac()
  const name = mac && key === 'enter' ? '↵' : NAMES[key] ?? key[0].toUpperCase() + key.slice(1)
  return mac
    ? `${alt ? '⌥' : ''}${shift ? '⇧' : ''}${mod ? '⌘' : ''}${name}`
    : [mod && 'Ctrl', alt && 'Alt', shift && 'Shift', name].filter(Boolean).join('+')
}
