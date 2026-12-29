import { useMemo, useRef } from 'react'
import { useToast } from './Toast'

export type Undo = {
  /** Puts it back on the server. Offer no Undo where the server can't. */
  run: () => Promise<unknown>
  /** What the toast says once it is back ("Version 3 is back in the list"). */
  done: string
  /** Read the page again. */
  after?: () => void
}

/**
 * Reports a change with Undo in its toast (the Actions and write-back pattern): Undo asks the server
 * to put it back, then says it did, or why not. `why` words a failure; default the error's message.
 *
 *   const done = useUndoable()
 *   done('Version 3 binned', { run: () => restore(3), done: 'Version 3 is back', after: reload })
 */
export function useUndoable(why: (error: unknown) => string = (e) => (e instanceof Error ? e.message : String(e))) {
  const toast = useToast()
  const words = useRef(why)
  words.current = why
  return useMemo(() => (title: string, undo: Undo, description?: string) => {
    toast({
      title,
      description,
      intent: 'success',
      action: {
        label: 'Undo',
        onClick: () => {
          undo.run().then(
            () => {
              toast({ title: undo.done, intent: 'success' })
              undo.after?.()
            },
            (e: unknown) => { toast({ title: 'Not undone', description: words.current(e), intent: 'danger' }) },
          )
        },
      },
    })
  }, [toast])
}
