import { createContext, useContext } from 'react'

/**
 * Where popups (menus, selects, popovers, tooltips, dialogs) render. Normally
 * document.body; a full-screen DocumentFrame provides itself, because the
 * browser shows only the full-screen element's subtree. Internal: not exported
 * from the index.
 */
export const PortalContainer = createContext<HTMLElement | null>(null)

/** The container for a Base UI Portal: undefined means document.body. */
export const usePortalContainer = () => useContext(PortalContainer) ?? undefined
