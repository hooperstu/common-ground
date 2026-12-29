import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/**
 * What a titled block holds when it holds one record (Panel, PanelHeader, PageSection). A
 * RecordSchema fits `kind` as it is.
 */
export type RecordHeading = {
  /** The kind of record this block holds, before the title: its icon and its name ("Table", "File"). A RecordSchema fits. */
  kind?: { icon: LucideIcon; name: string }
  /** The record's id, in mono after the title. */
  code?: string
  /** The record's state, beside the heading: a StatusTag, or a neutral Tag. */
  status?: ReactNode
}

/** The heading's words: kind, readable name, id. Inline text with real spaces, so it is cut, read out and copied as one line. */
export function headingText(title: ReactNode, { kind, code }: RecordHeading): ReactNode {
  if (!kind && !code) return title
  const Icon = kind?.icon
  return (
    <>
      {kind && Icon && (
        <>
          <Icon size={14} aria-hidden className="mr-1.5 inline-block align-[-2px] text-fg-muted" />
          <span className="mr-1 font-normal text-fg-muted">{kind.name}</span>{' '}
        </>
      )}
      <span data-heading-title="">{title}</span>
      {code && <>{' '}<code className="ml-1 font-mono font-normal text-fg-muted">{code}</code></>}
    </>
  )
}
