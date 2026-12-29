import { createContext, useContext, type ReactNode } from 'react'
import clsx from 'clsx'

/** One help topic: what the panel shows for an InfoLink. */
export type HelpTopic = {
  /** The panel's title: the name of the thing on screen ("Retention"). */
  title: string
  /** A few short paragraphs or a list: what it is, what each choice does, what follows from it. */
  body: ReactNode
  /** Ids of other topics, shown as links at the foot of the panel. Help links to help: nothing leaves the app. */
  related?: string[]
}

type HelpApi = {
  /** Opens the panel on a topic, or switches it if it is already open. */
  open: (topic: string) => void
  close: () => void
  /** The open topic's id, or null. */
  current: string | null
  topics: Record<string, HelpTopic>
}

export const HelpContext = createContext<HelpApi | null>(null)

/** The help panel's controls, from the nearest HelpProvider. Throws outside one. */
export function useHelp(): HelpApi {
  const api = useContext(HelpContext)
  if (!api) throw new Error('useHelp and InfoLink need a HelpProvider above them')
  return api
}

/**
 * "Info" beside a heading or a field label: opens that topic in the help
 * panel. A button, not a link, because it opens a panel rather than going
 * anywhere. Its name says which topic ("Info: Retention").
 */
export function InfoLink({ topic, label = 'Info', className }: {
  /** A topic id in the HelpProvider's topics. */
  topic: string
  /** Visible text. Keep it short; the accessible name adds the topic's title. */
  label?: string
  className?: string
}) {
  const help = useHelp()
  const title = help.topics[topic]?.title
  return (
    <button
      type="button"
      aria-label={title ? `${label}: ${title}` : undefined}
      aria-haspopup="dialog"
      aria-expanded={help.current === topic}
      onClick={() => help.open(topic)}
      className={clsx('rounded-sm text-xs font-medium text-primary-text underline-offset-2 hover:underline focus-visible:underline', className)}
    >
      {label}
    </button>
  )
}
