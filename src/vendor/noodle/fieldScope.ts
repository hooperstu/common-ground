import { createContext } from 'react'

/** Whether this sits inside a Field, so a toggle knows to keep its own name and id (FB-353). */
export const InField = createContext(false)
