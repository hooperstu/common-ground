/**
 * Long Markdown as a document: headings get stable ids, and an outline lists
 * them so a reader can jump. RecordPage uses these for every body Markdown
 * field, so any record with a long description reads like a document.
 */
import { Markdown, MARKDOWN_MACROS, markdownOutline, tocMacro, type MarkdownComponents, type MarkdownMacro } from '../Markdown'

// Outline and markdownOutline live in Markdown.tsx (the toc macro needs them); this stays their public home.
export { Outline, markdownOutline, type OutlineHeading } from '../Markdown'

const HEADING_CLASS = {
  1: 'text-lg font-semibold',
  2: 'mt-2 text-md font-semibold',
  3: 'mt-1 text-sm font-semibold',
  4: 'text-xs font-semibold',
  5: 'text-xs font-semibold text-fg-muted',
  6: 'text-2xs font-semibold tracking-wide text-fg-muted uppercase',
} as const

/**
 * Markdown whose level 2 and 3 headings carry the ids markdownOutline() gives,
 * so an outline (or the toc macro) can jump to them. components, macros,
 * allowSchemes and resolveUrl pass through to Markdown. A caller's Heading is
 * still used, wrapped in an element carrying the id.
 */
export function MarkdownDocument({ source, prefix = 'h', className, components, macros, allowSchemes, resolveUrl }: {
  source: string
  prefix?: string
  className?: string
  /** Replace how parts are drawn. A Heading override is wrapped so the ids still land. */
  components?: Partial<MarkdownComponents>
  /** Macros, as on Markdown. The built-in toc is bound to this document's prefix. */
  macros?: Record<string, MarkdownMacro>
  allowSchemes?: string[]
  resolveUrl?: (url: string, kind: 'link' | 'image') => string | null
}) {
  const queue = markdownOutline(source, prefix)
  const Own = components?.Heading
  const all: Partial<MarkdownComponents> = {
    ...components,
    Heading: (p) => {
      const { level, text, children } = p
      const id = (level === 2 || level === 3) && queue[0]?.text === text ? queue.shift()!.id : undefined
      if (Own) return id ? <div id={id} className="scroll-mt-4">{Own(p)}</div> : Own(p)
      const H = `h${level}` as const
      return <H id={id} className={`scroll-mt-4 text-fg ${HEADING_CLASS[level]}`}>{children}</H>
    },
  }
  const bound = macros && macros.toc === MARKDOWN_MACROS.toc && prefix !== 'h' ? { ...macros, toc: tocMacro(prefix) } : macros
  return <Markdown source={source} components={all} macros={bound} allowSchemes={allowSchemes} resolveUrl={resolveUrl} className={className ?? 'max-w-3xl'} />
}
