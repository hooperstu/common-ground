import { useCallback, useSyncExternalStore } from 'react'
import { SIZES, type Density } from './tokens/scales.ts'
import { BRANDS, type BrandId } from './tokens/brands.ts'
import { safeStorage } from './storage'

export type Theme = 'dark' | 'light'
export type { Density, BrandId }

/**
 * Display preferences live as data attributes on <html>, so CSS (the
 * generated tokens) does the work and React only flips the attribute.
 */
type Pref<T extends string> = { attr: 'theme' | 'density' | 'brand'; key: string; values: readonly T[]; fallback: T }
const THEME: Pref<Theme> = { attr: 'theme', key: 'noodle-theme', values: ['dark', 'light'], fallback: 'dark' }
const DENSITY: Pref<Density> = { attr: 'density', key: 'noodle-density', values: ['compact', 'default', 'comfortable'], fallback: 'default' }
const BRAND: Pref<BrandId> = { attr: 'brand', key: 'noodle-brand', values: BRANDS.map((b) => b.id), fallback: 'noodle' }

/** High contrast, chosen by the person: kept apart from the brand, so turning it off brings their brand back. */
const CONTRAST_KEY = 'noodle-contrast'

/** The brand under High contrast when the person hasn't saved one: the app's default. */
let appBrand: BrandId = BRAND.fallback

const listeners = new Set<() => void>()
const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

/** Choices this browser wouldn't store (a sandbox, a full disk): kept for the visit. */
const visit = new Map<string, string>()
const recall = (key: string) => visit.get(key) ?? safeStorage.getItem(key)
function remember(key: string, value: string) {
  if (safeStorage.setItem(key, value)) visit.delete(key)
  else visit.set(key, value)
}

/** The person's saved choice, if they made one this page may read. */
function saved<T extends string>(p: Pref<T>): T | null {
  const v = recall(p.key)
  return p.values.includes(v as T) ? (v as T) : null
}

function stored<T extends string>(p: Pref<T>, fallback: T = p.fallback): T {
  return saved(p) ?? (p.values.includes(fallback) ? fallback : p.fallback)
}

const LIGHT_QUERY = '(prefers-color-scheme: light)'
const MORE_CONTRAST_QUERY = '(prefers-contrast: more)'

/** Whether the operating system asks for more contrast; false when it can't be read. */
function wantsMoreContrast(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia(MORE_CONTRAST_QUERY).matches
  } catch {
    return false
  }
}

/** The operating system's light or dark setting; dark when it can't be read. */
function systemTheme(): Theme {
  try {
    return typeof matchMedia === 'function' && matchMedia(LIGHT_QUERY).matches ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

/**
 * Whether High contrast is on: the person's own answer first, then the system's
 * prefers-contrast. A saved or default brand of 'contrast' (how it was chosen
 * before it was a setting) also counts as on.
 */
function highContrastOn(): boolean {
  const choice = recall(CONTRAST_KEY)
  if (choice === 'more' || choice === 'standard') return choice === 'more'
  return (saved(BRAND) ?? appBrand) === 'contrast' || wantsMoreContrast()
}

/** Set data-brand to High contrast when it is on, or to the brand under it. */
function applyBrand() {
  const under = [saved(BRAND), appBrand].find((b) => b && b !== 'contrast') ?? BRAND.fallback
  document.documentElement.dataset.brand = highContrastOn() ? 'contrast' : under
  listeners.forEach((l) => l())
}

/** Turn High contrast on or off for this person, over the system setting. */
function setHighContrast(on: boolean) {
  // An app that set data-brand itself, without initTheme(), gets that brand back.
  const now = document.documentElement.dataset.brand as BrandId | undefined
  if (now && now !== 'contrast' && !saved(BRAND)) appBrand = now
  remember(CONTRAST_KEY, on ? 'more' : 'standard')
  applyBrand()
}

/** Choose a brand. Choosing one while High contrast is on leaves High contrast; choosing 'contrast' turns it on. */
function setBrand(brand: BrandId) {
  if (brand === 'contrast') return setHighContrast(true)
  remember(BRAND.key, brand)
  if (highContrastOn()) remember(CONTRAST_KEY, 'standard')
  applyBrand()
}

const currentBrand = () => (document.documentElement.dataset.brand as BrandId) ?? BRAND.fallback

function usePref<T extends string>(p: Pref<T>) {
  const value = useSyncExternalStore(subscribe, () => (document.documentElement.dataset[p.attr] as T) ?? p.fallback)
  const set = useCallback(
    (v: T) => {
      remember(p.key, v)
      document.documentElement.dataset[p.attr] = v
      listeners.forEach((l) => l())
    },
    [p],
  )
  return [value, set] as const
}

/** An app's starting look, used until the person chooses their own. */
export type ThemeDefaults = { theme?: Theme; density?: Density; brand?: BrandId }

/**
 * Apply saved preferences before React renders, so there's no flash. Call once
 * in main.tsx. `defaults` is the app's own starting look (a reader app starts
 * light, an ops console dark); the person's saved choice always wins. With
 * neither, the theme follows the system's light or dark setting
 * (prefers-color-scheme), live, until the person chooses. When the system asks
 * for more contrast (prefers-contrast: more), High contrast is used, live, over
 * any brand, until the person turns it on or off themselves (useHighContrast):
 * an access need outranks a look. Storage is guarded: in a sandbox that
 * may not use it, choices last for the visit.
 */
export function initTheme(defaults: ThemeDefaults = {}) {
  const root = document.documentElement
  root.dataset.theme = saved(THEME) ?? defaults.theme ?? systemTheme()
  root.dataset.density = stored(DENSITY, defaults.density)
  appBrand = defaults.brand && BRAND.values.includes(defaults.brand) ? defaults.brand : BRAND.fallback
  applyBrand()
  if (typeof matchMedia === 'function') {
    try {
      matchMedia(MORE_CONTRAST_QUERY).addEventListener('change', applyBrand)
    } catch {
      /* no media queries: stays as set */
    }
  }
  // With no saved choice and no app default, keep following the system setting.
  if (!defaults.theme && typeof matchMedia === 'function') {
    try {
      matchMedia(LIGHT_QUERY).addEventListener('change', () => {
        if (saved(THEME)) return
        root.dataset.theme = systemTheme()
        listeners.forEach((l) => l())
      })
    } catch {
      /* no media queries: stays as set */
    }
  }
}

/** The current theme and a setter. Every caller stays in sync. */
export const useTheme = () => usePref(THEME)

/** The current density (compact, default, comfortable) and a setter. */
export const useDensity = () => usePref(DENSITY)

/**
 * The brand on screen (see BRANDS in tokens/brands.ts) and a setter. Saved in
 * localStorage and applied as data-brand on <html>; orthogonal to theme. It is
 * 'contrast' while High contrast is on.
 */
export const useBrand = () => [useSyncExternalStore(subscribe, currentBrand), setBrand] as const

/**
 * Whether High contrast is on, and a setter, for a switch beside light and
 * dark. It works in both themes and keeps the person's brand, which returns
 * when it is turned off. Until the person chooses, it follows the system
 * (prefers-contrast: more). Saved in localStorage (noodle-contrast).
 */
export const useHighContrast = () => [useSyncExternalStore(subscribe, currentBrand) === 'contrast', setHighContrast] as const

/**
 * A size token in pixels for the current density, for code that must measure
 * (virtualised lists). Everything else uses the CSS utility (h-row, h-control).
 */
export function useSize(name: keyof typeof SIZES) {
  const [density] = useDensity()
  return SIZES[name][density]
}
