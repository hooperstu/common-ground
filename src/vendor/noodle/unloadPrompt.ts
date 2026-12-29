import { useEffect } from 'react'

/** While `on`, closing the tab, reloading or typing another address asks first, in the browser's own words. */
export function useUnloadPrompt(on: boolean) {
  useEffect(() => {
    if (!on) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      // Older browsers need a value set; every browser shows its own words.
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [on])
}
