/**
 * localStorage that never throws. In a sandboxed iframe without
 * allow-same-origin even reading `window.localStorage` throws a SecurityError;
 * in private mode or when full, setItem throws. Preferences then last for this
 * visit only, and the page still works.
 */

/** The browser's localStorage, or null when this page may not use it. */
function raw(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

/** A Storage-shaped wrapper whose every call is guarded (for libraries that take a `storage`). */
export const safeStorage = {
  getItem(key: string): string | null {
    try {
      return raw()?.getItem(key) ?? null
    } catch {
      return null
    }
  },
  /** Whether the value was kept: false where storage is refused or full, so an app that saves here can say "Not saved". */
  setItem(key: string, value: string): boolean {
    try {
      const store = raw()
      store?.setItem(key, value)
      return store !== null
    } catch {
      return false // not allowed or full: kept for this visit only
    }
  },
  removeItem(key: string): void {
    try {
      raw()?.removeItem(key)
    } catch {
      /* not allowed */
    }
  },
}

/** Whether this page can keep anything in localStorage at all. */
export const storageAvailable = () => raw() !== null
