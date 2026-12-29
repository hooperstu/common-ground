import { createContext } from 'react'

/**
 * The id of the form a submit Button belongs to when it is drawn outside it:
 * DialogActions puts a form's buttons in the Dialog's footer, and the browser
 * only submits a form from a button inside it or one that names it.
 */
export const SubmitFormContext = createContext<string | undefined>(undefined)
