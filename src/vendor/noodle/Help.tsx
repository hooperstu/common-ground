import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { Drawer } from './Overlays'
import { Tag } from './Tag'
import { HelpContext, type HelpTopic } from './InfoLink'

export { InfoLink, useHelp, type HelpTopic } from './InfoLink'

/**
 * Holds the app's help topics and renders the help panel: a non-modal Drawer
 * on the right, so the person can read the help and keep working on the page
 * beside it. Escape or Close shuts it; clicking the page does not. Put it once,
 * around the app (inside AppShell's children or around AppShell).
 */
export function HelpProvider({ topics, width = 320, children }: {
  topics: Record<string, HelpTopic>
  /** Panel width in px. */
  width?: number
  children: ReactNode
}) {
  const [current, setCurrent] = useState<string | null>(null)
  const open = useCallback((id: string) => setCurrent(id), [])
  const close = useCallback(() => setCurrent(null), [])
  const api = useMemo(() => ({ open, close, current, topics }), [open, close, current, topics])
  const topic = current ? topics[current] : undefined
  return (
    <HelpContext.Provider value={api}>
      {children}
      <Drawer open={!!topic} onOpenChange={(o) => { if (!o) close() }} side="right" modal={false} title={topic?.title ?? 'Help'} width={width}>
        {topic && (
          <div className="flex flex-col gap-4 p-4 text-sm text-fg">
            <div className="flex flex-col gap-2 leading-relaxed">{topic.body}</div>
            {!!topic.related?.length && (
              <nav aria-label="Related help" className="border-t border-line pt-3">
                <div className="mb-1 text-xs font-semibold text-fg-muted">Related</div>
                <ul className="flex flex-col gap-1">
                  {topic.related.filter((id) => topics[id]).map((id) => (
                    <li key={id}>
                      <button type="button" onClick={() => open(id)} className="rounded-sm text-left text-primary-text underline-offset-2 hover:underline focus-visible:underline">
                        {topics[id].title}
                      </button>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
          </div>
        )}
      </Drawer>
    </HelpContext.Provider>
  )
}

/** Today as YYYY-MM-DD in the person's own time zone. */
const localDate = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Marks a feature as New or Beta. New is temporary by rule: it hides itself
 * the day after `until`, so a release never has to remember to take it off.
 * Beta stays until the feature is stable, then you delete it in the same
 * change that makes it stable.
 */
export function FeatureBadge(props: { kind: 'new'; /** Last day it shows (YYYY-MM-DD, local time): launch day plus 30 days. */ until: string; className?: string } | { kind: 'beta'; className?: string }) {
  if (props.kind === 'new' && localDate() > props.until) return null
  return (
    <Tag intent={props.kind === 'new' ? 'primary' : 'none'} round className={props.className}>
      {props.kind === 'new' ? 'New' : 'Beta'}
    </Tag>
  )
}

