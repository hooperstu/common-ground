import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { Check, ChevronRight, Copy } from 'lucide-react'
import clsx from 'clsx'
import { IconButton } from './Button'
import { Callout } from './Callout'
import type { Intent } from './intent'
import { Link } from './Link'
import { Table, type TableColumn } from './Table'

/* ---- Types --------------------------------------------------------------- */

type Align = 'left' | 'center' | 'right' | null

/** A parsed block. Exported for code that needs the structure (an outline, sections). */
export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; start: number; tight: boolean; items: { checked: boolean | null; blocks: MarkdownBlock[] }[] }
  /** lang is the info string's first word; info, when present, is the rest of it (raw, trimmed). */
  | { type: 'code'; lang: string; code: string; info?: string }
  | { type: 'quote'; blocks: MarkdownBlock[] }
  | { type: 'table'; head: string[]; align: Align[]; rows: string[][] }
  | { type: 'rule' }

/**
 * Replace how any part is drawn. Each receives already-rendered children
 * (inline content is parsed and escaped first), so an override can't
 * reintroduce raw HTML by accident.
 */
export type MarkdownComponents = {
  Root: (p: { children: ReactNode }) => ReactNode
  Heading: (p: { level: 1 | 2 | 3 | 4 | 5 | 6; text: string; children: ReactNode }) => ReactNode
  Paragraph: (p: { children: ReactNode }) => ReactNode
  List: (p: { ordered: boolean; start: number; depth: number; children: ReactNode }) => ReactNode
  ListItem: (p: { checked: boolean | null; children: ReactNode }) => ReactNode
  Blockquote: (p: { children: ReactNode }) => ReactNode
  CodeBlock: (p: { code: string; lang: string }) => ReactNode
  Table: (p: { head: ReactNode[]; align: Align[]; rows: ReactNode[][] }) => ReactNode
  Rule: () => ReactNode
  Link: (p: { href: string; title?: string; children: ReactNode }) => ReactNode
  Image: (p: { src: string; alt: string; title?: string }) => ReactNode
  Code: (p: { children: ReactNode }) => ReactNode
  Strong: (p: { children: ReactNode }) => ReactNode
  Emphasis: (p: { children: ReactNode }) => ReactNode
  Strikethrough: (p: { children: ReactNode }) => ReactNode
}

/**
 * A macro: a fenced block whose info string's first word names it renders
 * this instead of a code block. "```callout warning Re-run with care" calls
 * macros.callout with args ['warning', 'Re', …], rest 'warning Re-run with care'
 * and body the fence's content.
 */
export type MarkdownMacro = (p: {
  /** The words after the macro name. */
  args: string[]
  /** The info string after the macro name, raw (trimmed). */
  rest: string
  /** The fence's content. */
  body: string
  /** Render nested Markdown with the same components, macros and URL rules. */
  renderMarkdown: (source: string) => ReactNode
  /** The whole document (a table of contents reads its headings). */
  source: string
}) => ReactNode

/* ---- Component ----------------------------------------------------------- */

/**
 * Renders Markdown (CommonMark basics plus GitHub tables, task lists and
 * strikethrough) in Noodle typography. Safe by default: raw HTML in the
 * source is shown as text, never rendered (HTML comments, which a browser
 * hides, are dropped as Jupyter and other CommonMark renderers do), and link and image URLs are
 * limited to http(s), mailto, relative and in-page targets (images may also
 * be data:image/png|jpeg|gif|webp). Pass `resolveUrl` to rewrite or block URLs.
 *
 * `[Bonjour à tous]{lang=fr}` marks words in another language (WCAG 3.1.2), so a
 * screen reader says them properly. The code is a language tag: fr, de, pt-BR.
 */
export function Markdown({ source, components, macros, resolveUrl, allowSchemes, className }: {
  source: string
  /** Replace how parts are drawn (headings, code blocks, links…). */
  components?: Partial<MarkdownComponents>
  /**
   * Fenced blocks whose first info word names a macro render the macro
   * instead of a code block. Opt in to the built-ins with
   * macros={MARKDOWN_MACROS}, or {...MARKDOWN_MACROS, ...yours}.
   */
  macros?: Record<string, MarkdownMacro>
  /**
   * Rewrite or block a URL after the built-in safety check. Return null to drop
   * it (a link becomes plain text; an image shows its alt text).
   */
  resolveUrl?: (url: string, kind: 'link' | 'image') => string | null
  /**
   * Extra link schemes to let through to resolveUrl, for an app's own links
   * ("page:id", "dataset:path"). Usually paired with resolveUrl to turn them
   * into real hrefs. javascript, vbscript, data and file are never allowed.
   */
  allowSchemes?: string[]
  /** On the root: layout only (max width, margins). */
  className?: string
}) {
  const blocks = useMemo(() => parseMarkdown(source), [source])
  const c: MarkdownComponents = { ...DEFAULTS, ...components }
  const ctx: Ctx = { c, resolveUrl, allowSchemes, macros, source }
  const body = renderBlocks(blocks, ctx, 0, false)
  return components?.Root ? <>{c.Root({ children: body })}</> : <div className={clsx('flex min-w-0 flex-col gap-3 text-xs leading-[1.6] text-fg', className)}>{body}</div>
}

/* ---- Default parts ------------------------------------------------------- */

const HEADING = {
  1: 'text-lg font-semibold',
  2: 'mt-2 text-md font-semibold',
  3: 'mt-1 text-sm font-semibold',
  4: 'text-xs font-semibold',
  5: 'text-xs font-semibold text-fg-muted',
  6: 'text-2xs font-semibold tracking-wide text-fg-muted uppercase',
} as const

function CodeBlockView({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null)
  const copy = async () => {
    let ok = true
    try {
      if (!navigator.clipboard) throw new Error('no clipboard')
      await navigator.clipboard.writeText(code)
    } catch {
      ok = false
    }
    setCopied(ok ? 'yes' : 'failed')
    setTimeout(() => setCopied(null), 1500)
  }
  return (
    <div className="group relative">
      <pre className="overflow-x-auto rounded-md border border-line bg-surface-0 p-3 font-mono text-2xs leading-[1.65] text-fg">
        <code data-lang={lang || undefined}>{code}</code>
      </pre>
      <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-0 transition-opacity duration-(--duration-fast) group-focus-within:opacity-100 group-hover:opacity-100">
        {lang && <span className="font-mono text-2xs text-fg-subtle">{lang}</span>}
        <IconButton label={copied === 'yes' ? 'Copied' : copied === 'failed' ? "Couldn't copy" : 'Copy code'} icon={copied === 'yes' ? Check : Copy} size="sm" onClick={copy} />
        <span role="status" className="sr-only">
          {copied === 'yes' ? 'Copied to clipboard' : copied === 'failed' ? "Couldn't copy. Select the text and copy it instead." : ''}
        </span>
      </div>
    </div>
  )
}

function TableView({ head, align, rows }: { head: ReactNode[]; align: Align[]; rows: ReactNode[][] }) {
  const columns: TableColumn<ReactNode[]>[] = head.map((h, i) => ({
    key: String(i),
    header: h,
    cell: (r) => r[i],
    align: align[i] === 'right' ? 'right' : undefined,
    stacked: i === 0 ? 'title' : undefined,
  }))
  const at = new Map(rows.map((r, i) => [r, i]))
  const label = head.map((h) => (typeof h === 'string' ? h : '')).filter(Boolean).join(', ') || 'Table'
  return (
    <div className="overflow-hidden rounded-md border border-line">
      <Table label={label} columns={columns} rows={rows} rowKey={(r) => String(at.get(r))} stackBelow={520} />
    </div>
  )
}

const DEFAULTS: MarkdownComponents = {
  Root: ({ children }) => children,
  Heading: ({ level, children }) => {
    const H = `h${level}` as const
    return <H className={clsx('text-fg', HEADING[level])}>{children}</H>
  },
  Paragraph: ({ children }) => <p className="max-w-[68ch]">{children}</p>,
  List: ({ ordered, start, children }) =>
    ordered ? (
      <ol start={start !== 1 ? start : undefined} className="flex max-w-[68ch] list-decimal flex-col gap-1 pl-5 marker:text-fg-subtle">{children}</ol>
    ) : (
      <ul className="flex max-w-[68ch] list-disc flex-col gap-1 pl-4 marker:text-fg-subtle [&_ul]:list-[circle]">{children}</ul>
    ),
  ListItem: ({ checked, children }) =>
    checked === null ? (
      <li className="[&>ol]:mt-1 [&>ul]:mt-1">{children}</li>
    ) : (
      <li className="-ml-4 flex list-none items-start gap-1.5 [&>ol]:mt-1 [&>ul]:mt-1">
        <span
          role="img"
          aria-label={checked ? 'Done' : 'Not done'}
          className={clsx('mt-0.5 flex size-3.5 shrink-0 items-center justify-center rounded-sm border', checked ? 'border-primary bg-primary text-primary-fg' : 'border-line-field')}
        >
          {checked && <Check size={10} aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">{children}</div>
      </li>
    ),
  Blockquote: ({ children }) => <blockquote className="flex max-w-[68ch] flex-col gap-2 border-l-2 border-line-strong pl-3 text-fg-muted">{children}</blockquote>,
  CodeBlock: (p) => <CodeBlockView {...p} />,
  Table: (p) => <TableView {...p} />,
  Rule: () => <hr className="border-line" />,
  Link: ({ href, title, children }) => {
    const external = /^https?:\/\//i.test(href)
    return <Link href={href} title={title} external={external} underline="always">{children}</Link>
  },
  Image: ({ src, alt, title }) => <img src={src} alt={alt} title={title} loading="lazy" className="inline-block h-auto max-w-full rounded-sm" />,
  Code: ({ children }) => <code className="rounded-sm bg-surface-2 px-1 py-px font-mono text-fg">{children}</code>,
  Strong: ({ children }) => <strong className="font-semibold text-fg">{children}</strong>,
  Emphasis: ({ children }) => <em>{children}</em>,
  Strikethrough: ({ children }) => <del className="text-fg-muted">{children}</del>,
}

/* ---- Rendering ----------------------------------------------------------- */

type Ctx = {
  c: MarkdownComponents
  resolveUrl?: (url: string, kind: 'link' | 'image') => string | null
  allowSchemes?: string[]
  macros?: Record<string, MarkdownMacro>
  /** The whole document, for macros. */
  source: string
}

function renderBlocks(blocks: MarkdownBlock[], ctx: Ctx, depth: number, tight: boolean): ReactNode[] {
  return blocks.map((b, i) => <BlockView key={i} block={b} ctx={ctx} depth={depth} tight={tight} />)
}

function BlockView({ block: b, ctx, depth, tight }: { block: MarkdownBlock; ctx: Ctx; depth: number; tight: boolean }) {
  const { c } = ctx
  switch (b.type) {
    case 'heading':
      return <>{c.Heading({ level: b.level, text: b.text, children: inline(b.text, ctx) })}</>
    case 'paragraph':
      // In a tight list item, a paragraph is just its text.
      return tight ? <>{inline(b.text, ctx)}</> : <>{c.Paragraph({ children: inline(b.text, ctx) })}</>
    case 'list':
      return (
        <>
          {c.List({
            ordered: b.ordered,
            start: b.start,
            depth,
            children: b.items.map((it, i) => (
              <ListItemView key={i} checked={it.checked} ctx={ctx}>
                {renderBlocks(it.blocks, ctx, depth + 1, b.tight)}
              </ListItemView>
            )),
          })}
        </>
      )
    case 'code': {
      const macro = b.lang && ctx.macros && Object.hasOwn(ctx.macros, b.lang) ? ctx.macros[b.lang] : undefined
      if (macro) {
        const rest = b.info ?? ''
        return (
          <>
            {macro({
              args: rest.split(/\s+/).filter(Boolean),
              rest,
              body: b.code,
              renderMarkdown: (src) => <div className="flex min-w-0 flex-col gap-2">{renderBlocks(parseMarkdown(src), ctx, depth, false)}</div>,
              source: ctx.source,
            })}
          </>
        )
      }
      return <>{c.CodeBlock({ code: b.code, lang: b.lang })}</>
    }
    case 'quote':
      return <>{c.Blockquote({ children: renderBlocks(b.blocks, ctx, depth, false) })}</>
    case 'table':
      return <>{c.Table({ head: b.head.map((h) => inline(h, ctx)), align: b.align, rows: b.rows.map((r) => b.head.map((_, i) => inline(r[i] ?? '', ctx))) })}</>
    case 'rule':
      return <>{c.Rule()}</>
  }
}

function ListItemView({ checked, ctx, children }: { checked: boolean | null; ctx: Ctx; children: ReactNode }) {
  return <>{ctx.c.ListItem({ checked, children })}</>
}

/* ---- URL safety ---------------------------------------------------------- */

/** Schemes no option can allow: they run code or reach the local machine. */
const NEVER = new Set(['javascript', 'vbscript', 'data', 'file', 'blob'])

/**
 * Allowed: http(s), mailto, relative paths and #anchors; images also
 * data:image (raster only); links also any scheme in `allowSchemes` that is
 * not javascript, vbscript, data, file or blob.
 */
export function safeUrl(url: string, kind: 'link' | 'image', allowSchemes: string[] = []): string | null {
  // Strip control characters and whitespace browsers ignore, which can hide a scheme ("java\tscript:").
  // eslint-disable-next-line no-control-regex
  const u = url.trim().replace(/[\u0000-\u001F\u007F\s]+/g, '')
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(u)?.[1]?.toLowerCase()
  if (!scheme) return u // relative or #anchor
  if (scheme === 'http' || scheme === 'https') return u
  if (kind === 'link' && scheme === 'mailto') return u
  if (kind === 'link' && !NEVER.has(scheme) && allowSchemes.some((a) => a.toLowerCase() === scheme)) return u
  if (kind === 'image' && /^data:image\/(png|jpe?g|gif|webp);/i.test(u)) return u
  return null
}

/* ---- Inline parsing ------------------------------------------------------ */

const PUNCT = /[!-/:-@[-`{-~]/

/*
 * Limits, so text somebody else wrote can't freeze the page or run out of
 * stack (FB-302). Past one, the marks that are left show as typed.
 */
/** Quotes and lists inside each other, and links and emphasis inside each other. */
const MAX_NESTING = 32
/** Cells of one table, counting the empty ones its short rows are padded with. */
const MAX_CELLS = 200_000
/** What looking for closing marks may cost: characters read, per character of the text, plus a start. */
const SCAN_RATE = 100
const SCAN_START = 10_000
type Scan = { left: number }

/**
 * An HTML comment as CommonMark 0.31 and marked (Jupyter) read one inline:
 * <!-->, <!---> or <!-- … -->, across lines. It is raw HTML that a browser
 * hides, so Markdown drops it; the source keeps it.
 */
const INLINE_COMMENT = /^<!--(?:-?>|[\s\S]*?-->)/

/** Text with its inline comments dropped; code spans and escapes are kept as typed. */
function dropComments(s: string): string {
  let out = ''
  let i = 0
  const lastClose = s.lastIndexOf('-->')
  while (i < s.length) {
    if (s[i] === '\\' && i + 1 < s.length) { out += s.slice(i, i + 2); i += 2; continue }
    if (s[i] === '`') {
      const run = /^`+/.exec(s.slice(i))![0]
      const end = s.indexOf(run, i + run.length)
      const stop = end > 0 ? end + run.length : i + run.length
      out += s.slice(i, stop)
      i = stop
      continue
    }
    const m = s[i] === '<' && i < lastClose ? INLINE_COMMENT.exec(s.slice(i)) : null
    if (m) { i += m[0].length; continue }
    out += s[i++]
  }
  return out
}

function inline(text: string, ctx: Ctx): ReactNode {
  const out = parseInline(text, ctx, { left: text.length * SCAN_RATE + SCAN_START }, 0)
  return out.length === 1 ? out[0] : <>{out}</>
}

function resolve(url: string, kind: 'link' | 'image', ctx: Ctx) {
  const safe = safeUrl(url, kind, ctx.allowSchemes)
  if (safe === null) return null
  return ctx.resolveUrl ? ctx.resolveUrl(safe, kind) : safe
}

const isSpace = (ch: string | undefined) => ch !== undefined && /\s/.test(ch)
const skipSpace = (s: string, i: number) => { while (isSpace(s[i])) i++; return i }

/** (url "title") from its opening bracket: the parts and where it ends, or null. */
function linkTarget(s: string, open: number, scan: Scan): { url: string; title?: string; end: number } | null {
  const start = skipSpace(s, open + 1)
  /** What may follow the address: a title, then the closing bracket. */
  const finish = (url: string, at: number) => {
    const gap = skipSpace(s, at)
    scan.left -= gap - open
    if (gap > at && s[gap] === '"') {
      const quote = s.indexOf('"', gap + 1)
      scan.left -= (quote < 0 ? s.length : quote) - gap
      const close = quote < 0 ? -1 : skipSpace(s, quote + 1)
      if (close > 0 && s[close] === ')') return { url, title: s.slice(gap + 1, quote), end: close + 1 }
    }
    return s[gap] === ')' ? { url, end: gap + 1 } : null
  }
  if (s[start] === '<') {
    const close = s.indexOf('>', start)
    scan.left -= (close < 0 ? s.length : close) - start
    const found = close < 0 ? null : finish(s.slice(start + 1, close), close + 1)
    if (found) return found
  }
  let at = start
  while (at < s.length && s[at] !== ')' && !isSpace(s[at])) at++
  return finish(s.slice(start, at).replace(/^<|>$/g, ''), at)
}

/** Where the ] is that closes the [ at i, past nested brackets, code and escapes; the text's length when there is none. */
function closing(s: string, i: number, scan: Scan): number {
  let depth = 0
  let j = i
  for (; j < s.length; j++) {
    if (s[j] === '\\') { j++; continue }
    if (s[j] === '`') { const k = s.indexOf('`', j + 1); if (k > 0) j = k; continue }
    if (s[j] === '[') depth++
    else if (s[j] === ']' && --depth === 0) break
  }
  scan.left -= j - i
  return j
}

/** {lang=fr} after a bracket, as Pandoc writes it. */
const LANG = /^\{lang=(?:"([A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*)"|([A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*))\}/

/** The same around its words, for places that show a heading as plain text. */
const LANG_SPAN = /\[([^[\]]*)\]\{lang="?[A-Za-z][A-Za-z0-9-]*"?\}/g

/** [text](url "title") or [text]{lang=fr}: returns the parts and where it ends, or null. */
function linkAt(s: string, i: number, scan: Scan): { text: string; url: string; title?: string; lang?: string; end: number } | null {
  if (scan.left <= 0) return null
  const j = closing(s, i, scan)
  if (j >= s.length) return null
  if (s[j + 1] === '{') {
    const m = LANG.exec(s.slice(j + 1, j + 60))
    return m && { text: s.slice(i + 1, j), url: '', lang: m[1] ?? m[2], end: j + 1 + m[0].length }
  }
  if (s[j + 1] !== '(') return null
  const target = linkTarget(s, j + 1, scan)
  return target && { text: s.slice(i + 1, j), ...target }
}

function parseInline(s: string, ctx: Ctx, scan: Scan, depth: number): ReactNode[] {
  if (depth >= MAX_NESTING) return [s]
  const inside = (text: string) => parseInline(text, ctx, scan, depth + 1)
  const lastComment = s.lastIndexOf('-->')
  const { c } = ctx
  const out: ReactNode[] = []
  let buf = ''
  let key = 0
  const flush = () => {
    if (buf) out.push(buf)
    buf = ''
  }
  const push = (node: ReactNode) => {
    flush()
    out.push(<Fragment key={key++}>{node}</Fragment>)
  }
  const alnum = (ch: string | undefined) => !!ch && /[\p{L}\p{N}]/u.test(ch)

  let i = 0
  while (i < s.length) {
    const ch = s[i]
    // Escapes
    if (ch === '\\' && i + 1 < s.length && PUNCT.test(s[i + 1])) { buf += s[i + 1]; i += 2; continue }
    // Hard line break: two spaces or a backslash before a newline.
    if (ch === '\n') {
      // Read from the source: buf can be a long paragraph, and this runs on each of its lines.
      if (buf && (s[i - 1] === '\\' || (s[i - 1] === ' ' && s[i - 2] === ' '))) { buf = buf.replace(/( {2,}|\\)$/, ''); push(<br />) }
      else buf += ' '
      i++
      continue
    }
    // Code span
    if (ch === '`') {
      const run = /^`+/.exec(s.slice(i))![0]
      const end = s.indexOf(run, i + run.length)
      if (end > 0) {
        let code = s.slice(i + run.length, end).replace(/\n/g, ' ')
        if (/^ .* $/.test(code)) code = code.slice(1, -1)
        push(c.Code({ children: code }))
        i = end + run.length
        continue
      }
      buf += run
      i += run.length
      continue
    }
    // Image
    if (ch === '!' && s[i + 1] === '[') {
      const l = linkAt(s, i + 1, scan)
      if (l && !l.lang) {
        const src = resolve(l.url, 'image', ctx)
        const alt = l.text.replace(/\\(.)/g, '$1')
        if (src) push(c.Image({ src, alt, title: l.title }))
        else buf += alt
        i = l.end
        continue
      }
    }
    // Link
    if (ch === '[') {
      const l = linkAt(s, i, scan)
      if (l?.lang) {
        push(<span lang={l.lang}>{inside(l.text)}</span>)
        i = l.end
        continue
      }
      if (l) {
        const href = resolve(l.url, 'link', ctx)
        const children = inside(l.text)
        if (href) push(c.Link({ href, title: l.title, children }))
        else push(<>{children}</>)
        i = l.end
        continue
      }
    }
    // HTML comment: raw HTML a browser never shows, so it renders as nothing (FB-075).
    if (ch === '<' && i < lastComment && s.startsWith('<!--', i)) {
      const m = INLINE_COMMENT.exec(s.slice(i))
      if (m) { i += m[0].length; continue }
    }
    // Autolink <https://…> or <mailto:…>
    if (ch === '<') {
      const m = /^<((?:https?:\/\/|mailto:)[^\s<>]+)>/i.exec(s.slice(i))
      if (m) {
        const href = resolve(m[1], 'link', ctx)
        if (href) push(c.Link({ href, children: m[1].replace(/^mailto:/i, '') }))
        else buf += m[1]
        i += m[0].length
        continue
      }
    }
    // Strikethrough
    if (ch === '~' && s[i + 1] === '~') {
      const end = s.indexOf('~~', i + 2)
      if (end > i + 2 && s[i + 2] !== ' ') {
        push(c.Strikethrough({ children: inside(s.slice(i + 2, end)) }))
        i = end + 2
        continue
      }
    }
    // Strong and emphasis. `_` never opens or closes inside a word (snake_case stays as typed).
    if (ch === '*' || ch === '_') {
      const double = s[i + 1] === ch
      const delim = double ? ch + ch : ch
      const after = s[i + delim.length]
      const canOpen = after !== undefined && after !== ' ' && after !== '\n' && !(ch === '_' && alnum(s[i - 1]))
      if (canOpen && scan.left > 0) {
        let end = -1
        let j = i + delim.length + 1
        for (; j <= s.length - delim.length; j++) {
          if (s[j - 1] === '\\') continue
          if (s[j] === '`') { const k = s.indexOf('`', j + 1); if (k > 0) { j = k; continue } }
          if (s.startsWith(delim, j) && s[j - 1] !== ' ' && (double || s[j + 1] !== ch) && !(ch === '_' && alnum(s[j + delim.length]))) {
            end = j
            break
          }
        }
        scan.left -= j - i
        if (end > 0) {
          const children = inside(s.slice(i + delim.length, end))
          push(double ? c.Strong({ children }) : c.Emphasis({ children }))
          i = end + delim.length
          continue
        }
      }
      buf += delim
      i += delim.length
      continue
    }
    buf += ch
    i++
  }
  flush()
  return out
}

/* ---- Block parsing ------------------------------------------------------- */

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^`\s]*)(.*)$/
/** "## Text ##": its level and text, or null. */
function headingOf(line: string): { level: 1 | 2 | 3 | 4 | 5 | 6; text: string } | null {
  const m = /^ {0,3}(#{1,6})(.*)$/.exec(line)
  if (!m) return null
  const level = m[1].length as 1 | 2 | 3 | 4 | 5 | 6
  if (/^#*\s*$/.test(m[2])) return { level, text: '' }
  if (!isSpace(m[2][0])) return null
  const text = m[2].trim()
  let end = text.length
  while (text[end - 1] === '#') end--
  return { level, text: text.slice(0, end).trimEnd() }
}
const RULE_RE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/
const LIST_RE = /^( *)([-*+]|\d{1,9}[.)])(?:( +)(.*))?$/
const QUOTE_RE = /^ {0,3}> ?/
/** A line that opens an HTML block of CommonMark type 2 (a comment). */
const COMMENT_START = /^ {0,3}<!--/
/** Of a trimmed line. */
const DELIM_ROW = /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?$/

const indentOf = (line: string) => /^ */.exec(line)![0].length
const blank = (line: string | undefined) => line === undefined || !line.trim()

function splitRow(line: string): string[] {
  let t = line.trim()
  if (t.startsWith('|')) t = t.slice(1)
  if (t.endsWith('|') && !t.endsWith('\\|')) t = t.slice(0, -1)
  const cells: string[] = []
  let cur = ''
  let inCode = false
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\' && t[i + 1] === '|') { cur += '|'; i++; continue }
    if (t[i] === '`') inCode = !inCode
    if (t[i] === '|' && !inCode) { cells.push(cur.trim()); cur = '' }
    else cur += t[i]
  }
  cells.push(cur.trim())
  return cells
}

const isTableStart = (lines: string[], i: number) => lines[i].includes('|') && i + 1 < lines.length && lines[i + 1].includes('-') && DELIM_ROW.test(lines[i + 1].trim())

/** Does this line start a block other than a paragraph (so it ends one)? */
function startsBlock(lines: string[], i: number) {
  const l = lines[i]
  return !!(FENCE.test(l) || COMMENT_START.test(l) || headingOf(l) || RULE_RE.test(l) || QUOTE_RE.test(l) || LIST_RE.test(l) || isTableStart(lines, i))
}

/** Parse Markdown source into blocks. */
export function parseMarkdown(src: string): MarkdownBlock[] {
  const lines = src.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n')
  return parseLines(lines, 0)
}

function parseLines(lines: string[], depth: number): MarkdownBlock[] {
  if (depth >= MAX_NESTING) return lines.some((l) => !blank(l)) ? [{ type: 'paragraph', text: lines.join('\n').trim() }] : []
  const blocks: MarkdownBlock[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (blank(line)) { i++; continue }

    /* An HTML comment block (CommonMark type 2): from a line starting with
       <!-- to the line holding -->, blank lines and all, or to the end. It is
       raw HTML the browser hides, as in Jupyter; any other raw HTML on those
       lines is shown as text, as everywhere else (FB-075). */
    if (COMMENT_START.test(line)) {
      let j = i
      while (j < lines.length && !lines[j].includes('-->')) j++
      const html = lines.slice(i, j + 1).join('\n')
      i = j + 1
      const left = j < lines.length ? dropComments(html).trim() : ''
      if (left) blocks.push({ type: 'paragraph', text: left })
      continue
    }

    const fence = FENCE.exec(line)
    if (fence) {
      const marker = fence[1]
      const indent = indentOf(line)
      const body: string[] = []
      i++
      while (i < lines.length && !new RegExp(`^ {0,3}${marker[0]}{${marker.length},}\\s*$`).test(lines[i])) {
        body.push(lines[i].slice(Math.min(indent, indentOf(lines[i]))))
        i++
      }
      i++ // closing fence (or end of input)
      const info = (fence[3] ?? '').trim()
      blocks.push(info ? { type: 'code', lang: fence[2] ?? '', code: body.join('\n'), info } : { type: 'code', lang: fence[2] ?? '', code: body.join('\n') })
      continue
    }

    const h = headingOf(line)
    if (h) {
      blocks.push({ type: 'heading', level: h.level, text: dropComments(h.text).trim() })
      i++
      continue
    }

    if (RULE_RE.test(line)) { blocks.push({ type: 'rule' }); i++; continue }

    if (QUOTE_RE.test(line)) {
      const inner: string[] = []
      while (i < lines.length && !blank(lines[i]) && (QUOTE_RE.test(lines[i]) || !startsBlock(lines, i))) {
        inner.push(lines[i].replace(QUOTE_RE, ''))
        i++
      }
      blocks.push({ type: 'quote', blocks: parseLines(inner, depth + 1) })
      continue
    }

    if (isTableStart(lines, i)) {
      const head = splitRow(line)
      const align: Align[] = splitRow(lines[i + 1]).map((d) => (d.startsWith(':') && d.endsWith(':') ? 'center' : d.endsWith(':') ? 'right' : d.startsWith(':') ? 'left' : null))
      i += 2
      const rows: string[][] = []
      while (i < lines.length && !blank(lines[i]) && lines[i].includes('|') && (rows.length + 1) * head.length <= MAX_CELLS) rows.push(splitRow(lines[i++]))
      blocks.push({ type: 'table', head, align: head.map((_, k) => align[k] ?? null), rows })
      continue
    }

    const lm = LIST_RE.exec(line)
    if (lm) {
      const r = parseList(lines, i, depth)
      blocks.push(r.block)
      i = r.end
      continue
    }

    // Paragraph: until a blank line or another block starts.
    // Lines keep their trailing spaces: two at the end of a line is a hard break.
    const para: string[] = [line.trimStart()]
    i++
    while (i < lines.length && !blank(lines[i]) && !startsBlock(lines, i)) para.push(lines[i++].trimStart())
    blocks.push({ type: 'paragraph', text: para.join('\n').trimEnd() })
  }
  return blocks
}

function parseList(lines: string[], start: number, depth: number): { block: MarkdownBlock; end: number } {
  const first = LIST_RE.exec(lines[start])!
  const base = first[1].length
  const ordered = /\d/.test(first[2])
  const bullet = ordered ? first[2].slice(-1) : first[2]
  const items: { checked: boolean | null; lines: string[] }[] = []
  let tight = true
  let contentAt = 0
  let i = start
  let sawBlank = false

  while (i < lines.length) {
    const line = lines[i]
    if (blank(line)) {
      // A blank line continues the list only if more of it follows.
      let k = i + 1
      while (k < lines.length && blank(lines[k])) k++
      if (k >= lines.length) break
      const next = LIST_RE.exec(lines[k])
      const sameList = next && next[1].length <= base + 1 && (ordered ? /\d/.test(next[2]) && next[2].endsWith(bullet) : next[2] === bullet)
      if (indentOf(lines[k]) >= contentAt || sameList) {
        sawBlank = true
        for (let b = i; b < k; b++) items[items.length - 1].lines.push('')
        i = k
        continue
      }
      break
    }
    const m = LIST_RE.exec(line)
    const indent = indentOf(line)
    if (m && indent <= base + 1) {
      const sameType = ordered ? /\d/.test(m[2]) && m[2].endsWith(bullet) : m[2] === bullet
      if (!sameType) break
      if (sawBlank) tight = false
      sawBlank = false
      let rest = m[4] ?? ''
      let checked: boolean | null = null
      const task = /^\[([ xX])\]\s+/.exec(rest)
      if (task) { checked = task[1] !== ' '; rest = rest.slice(task[0].length) }
      contentAt = indent + m[2].length + Math.min((m[3] ?? ' ').length, 4)
      items.push({ checked, lines: [rest] })
      i++
      continue
    }
    if (!items.length) break
    if (indent >= contentAt || (indent > base && m)) {
      // Belongs to the item: drop its indent.
      if (sawBlank) tight = false
      sawBlank = false
      items[items.length - 1].lines.push(line.slice(Math.min(indent, contentAt)))
      i++
      continue
    }
    // Lazy continuation: a plain line straight after the item's text.
    if (!sawBlank && !startsBlock(lines, i)) {
      items[items.length - 1].lines.push(line.trim())
      i++
      continue
    }
    break
  }
  const parsed = items.map((it) => ({ checked: it.checked, blocks: parseLines(it.lines, depth + 1) }))
  // Blank lines between blocks inside one item also make the list loose.
  if (tight && items.some((it) => it.lines.slice(0, -1).some((l, k) => blank(l) && !blank(it.lines[k + 1])))) tight = false
  return { block: { type: 'list', ordered, start: ordered ? parseInt(first[2], 10) : 1, tight, items: parsed }, end: i }
}

/* ---- Outline ------------------------------------------------------------- */
/* Lives here (not in record/Document) so the toc macro can use it without an
   import cycle; record/Document re-exports it. */

export type OutlineHeading = { level: 2 | 3; text: string; id: string }

const slugOf = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

/** The level 2 and 3 headings of a Markdown source, with unique ids ('h-acceptance', 'h-acceptance-2'). */
export function markdownOutline(source: string, prefix = 'h'): OutlineHeading[] {
  const seen = new Map<string, number>()
  return parseMarkdown(source)
    .filter((b): b is Extract<MarkdownBlock, { type: 'heading' }> => b.type === 'heading' && (b.level === 2 || b.level === 3))
    .map((h) => {
      const b = { ...h, text: h.text.replace(LANG_SPAN, '$1') }
      const base = `${prefix}-${slugOf(b.text) || 'section'}`
      const n = seen.get(base) ?? 0
      seen.set(base, n + 1)
      return { level: b.level as 2 | 3, text: b.text, id: n ? `${base}-${n + 1}` : base }
    })
}

/** "On this page": the headings as a list of jumps. Moves focus to the heading, for keyboard and screen-reader users. */
export function Outline({ headings, label = 'On this page' }: { headings: OutlineHeading[]; label?: string }) {
  if (!headings.length) return null
  return (
    <nav aria-label={label}>
      <ul className="flex flex-col gap-0.5 border-l border-line">
        {headings.map((h) => (
          <li key={h.id}>
            <a
              href={`#${h.id}`}
              onClick={(e) => {
                // Hash routes own the URL fragment: scroll and focus instead of navigating.
                e.preventDefault()
                const el = document.getElementById(h.id)
                el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                el?.setAttribute('tabindex', '-1')
                el?.focus({ preventScroll: true })
              }}
              className={`-ml-px block border-l border-transparent py-0.5 pr-1 text-xs text-fg-muted hover:border-line-strong hover:text-fg ${h.level === 3 ? 'pl-5' : 'pl-2.5'}`}
            >
              {h.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/* ---- Built-in macros ----------------------------------------------------- */

const CALLOUT_INTENT: Record<string, Intent> = { info: 'primary', note: 'none', success: 'success', warning: 'warning', danger: 'danger' }

/**
 * The toc macro for a heading id prefix. MarkdownDocument binds its own
 * prefix; MARKDOWN_MACROS.toc uses 'h', MarkdownDocument's default.
 * Internal: not exported from the index.
 */
export function tocMacro(prefix = 'h'): MarkdownMacro {
  return function toc({ source }) {
    const headings = markdownOutline(source, prefix)
    if (!headings.length) return null
    return (
      <div className="max-w-[68ch] rounded-md border border-line bg-surface-1 px-3 py-2">
        <div aria-hidden className="mb-1 text-2xs font-semibold text-fg-muted">Contents</div>
        <Outline headings={headings} label="Contents" />
      </div>
    )
  }
}

/**
 * The built-in macros. Opt in with macros={MARKDOWN_MACROS}.
 *
 *   ```callout info|note|success|warning|danger [title words]   a Callout; body is Markdown
 *   ```expand Title words                                       a disclosure (details/summary); body is Markdown
 *   ```toc                                                      the document's level 2 and 3 headings
 */
export const MARKDOWN_MACROS: Record<string, MarkdownMacro> = {
  callout: ({ args, body, renderMarkdown }) => {
    const known = args[0] !== undefined && Object.hasOwn(CALLOUT_INTENT, args[0].toLowerCase())
    const intent = known ? CALLOUT_INTENT[args[0].toLowerCase()] : 'none'
    const title = (known ? args.slice(1) : args).join(' ')
    return (
      <Callout intent={intent} title={title || undefined} className="max-w-[68ch]">
        {body.trim() ? renderMarkdown(body) : undefined}
      </Callout>
    )
  },
  expand: ({ rest, body, renderMarkdown }) => (
    <details className="group max-w-[68ch] rounded-md border border-line bg-surface-1">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-md px-3 py-1.5 font-medium text-fg select-none hover:bg-surface-hover [&::-webkit-details-marker]:hidden">
        <ChevronRight size={14} aria-hidden className="shrink-0 text-fg-muted transition-transform duration-(--duration-fast) group-open:rotate-90 motion-reduce:transition-none" />
        {rest || 'Details'}
      </summary>
      <div className="border-t border-line px-3 py-2">{renderMarkdown(body)}</div>
    </details>
  ),
  toc: tocMacro('h'),
}
