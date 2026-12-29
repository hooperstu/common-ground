/**
 * Chosen backgrounds in the record templates: a RecordPage cover and a
 * Collection board background. Both save through the app's handler, which
 * returns an undo or { error } like any record change.
 */
import { Background, BackgroundPicker, backgroundName, type BackgroundSpec } from '../Background'
import { useToast } from '../Toast'
import type { ChangeResult } from './types'

/** A background the reader may change: its value and, when they may, how to save a new one. */
export type ChosenBackground = {
  value: BackgroundSpec | null
  /** Save a new background (null removes it). Omit for read only. */
  onChange?: (next: BackgroundSpec | null) => ChangeResult
}

/** Save a chosen background and say so, with Undo. */
export function useSaveBackground(what: string, bg: ChosenBackground | undefined) {
  const toast = useToast()
  return (next: BackgroundSpec | null) => {
    if (!bg?.onChange) return
    let result: ChangeResult
    try {
      result = bg.onChange(next)
    } catch (e) {
      result = { error: e instanceof Error ? e.message : 'The change was not saved.' }
    }
    if (result && typeof result === 'object' && 'error' in result) {
      toast({ title: 'Not saved', description: result.error, intent: 'danger' })
      return
    }
    toast({ title: next ? `${what}: ${backgroundName(next)}` : `${what} removed`, intent: 'success', action: typeof result === 'function' ? { label: 'Undo', onClick: result } : undefined })
  }
}

/** The cover band above a record's header. The Change button sits on its own surface, never on the image. */
export function CoverBand({ cover, editable }: { cover: ChosenBackground; editable: boolean }) {
  const save = useSaveBackground('Cover', cover)
  if (!cover.value) return null
  return (
    <div data-cover="" className="relative isolate h-28 shrink-0 overflow-hidden border-b border-line sm:h-40">
      <Background value={cover.value} />
      {editable && cover.onChange && (
        <div className="relative flex h-full items-end justify-end p-2">
          <div className="rounded-md bg-surface-1 shadow-elevation-1">
            <BackgroundPicker label="Change cover" value={cover.value} onChange={save} />
          </div>
        </div>
      )}
    </div>
  )
}
