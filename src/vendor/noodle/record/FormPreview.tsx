/**
 * FormPreview: the form a FormBuilder is editing, in a window of its own, following every change
 * (FB-264). The builder (with `previewWindow`) sends its definition over a BroadcastChannel; this
 * page asks for it when it opens and redraws on each change. Nothing is sent when it is filled in.
 * Same origin only: a BroadcastChannel never crosses origins.
 */
import { useEffect, useRef, useState } from 'react'
import { Eye } from 'lucide-react'
import { CaptureForm } from './CaptureForm'
import { NonIdealState } from '../Callout'
import type { FormDefinition } from './capture'

type Message = { type: 'definition'; definition: FormDefinition } | { type: 'hello' }

const open = (name: string): BroadcastChannel | null => (typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(name))

/** The builder's side: sends each new definition, and the current one to any preview that says hello. */
export function useFormPreviewSender(channel: string | undefined, definition: FormDefinition) {
  const bc = useRef<BroadcastChannel | null>(null)
  const latest = useRef(definition)
  latest.current = definition
  useEffect(() => {
    if (!channel) return
    const c = open(channel)
    if (!c) return
    bc.current = c
    c.onmessage = (e: MessageEvent<Message>) => {
      if (e.data?.type === 'hello') c.postMessage({ type: 'definition', definition: latest.current } satisfies Message)
    }
    c.postMessage({ type: 'definition', definition: latest.current } satisfies Message)
    return () => {
      c.close()
      bc.current = null
    }
  }, [channel])
  useEffect(() => {
    bc.current?.postMessage({ type: 'definition', definition } satisfies Message)
  }, [definition])
}

export type FormPreviewProps = {
  /** The channel the builder was given in `previewWindow.channel`. */
  channel: string
  /** Shown until the builder answers: the definition you loaded, if any. */
  initial?: FormDefinition
  className?: string
}

/** The preview window's page: the form as it will be filled in, live. */
export function FormPreview({ channel, initial, className }: FormPreviewProps) {
  const [def, setDef] = useState<FormDefinition | undefined>(initial)
  useEffect(() => {
    const c = open(channel)
    if (!c) return
    c.onmessage = (e: MessageEvent<Message>) => {
      if (e.data?.type === 'definition') setDef(e.data.definition)
    }
    c.postMessage({ type: 'hello' } satisfies Message)
    return () => c.close()
  }, [channel])
  if (!def) return <NonIdealState icon={Eye} title="Waiting for the form builder" />
  return <CaptureForm key={def.id} definition={def} preview onSubmit={() => undefined} className={className} />
}
