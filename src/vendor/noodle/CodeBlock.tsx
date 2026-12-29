import { Truncated } from './Tooltip'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { Check, Copy, WrapText } from 'lucide-react'
import { Button, IconButton } from './Button'
import type { CodeLanguage, CodeToken, CodeTokenKind, CodeTokenizer } from './CodeEditor'
import { tokenizeMarkdown } from './tokenizeMarkdown'

/**
 * Languages CodeBlock knows by name. Markdown, JSON and shell are highlighted
 * out of the box; python, r and sql (as in CodeEditor) are plain unless the app
 * passes its own tokenizer.
 */
export type CodeBlockLanguage = CodeLanguage | 'json' | 'shell'

export type CodeBlockProps = {
  /** The text, shown as is. Copy copies exactly this. */
  code: string
  /** Picks the built-in highlighting (markdown, json, shell) and the label in the header. Default 'plain'. */
  language?: CodeBlockLanguage
  /** Highlighting from the app, the same CodeTokenizer CodeEditor takes. Wins over the built-in one. */
  tokenize?: CodeTokenizer
  /** Shown in the header, e.g. a file name. Default: the language, unless it is plain. */
  title?: ReactNode
  /** Accessible name of the scrolling code region. Default: the title when it is a string, else "<language> code". */
  'aria-label'?: string
  /** Show line numbers. They are not copied and not read out. */
  lineNumbers?: boolean
  /** Wrap long lines at first. People can change it with the Wrap button. */
  defaultWrap?: boolean
  /** Show the Wrap button. Default true. */
  wrapToggle?: boolean
  /** Show the Copy button. Default true. */
  copyButton?: boolean
  /** Called after the text is copied. */
  onCopy?: (code: string) => void
  /** Grow to this, then scroll: sm 10rem, md 20rem, lg 32rem. Default 'none' (grow with the text). Print always shows all of it. */
  maxHeight?: 'none' | 'sm' | 'md' | 'lg'
  /** Text size: sm text-2xs, md text-xs, lg text-sm. Default 'sm'. */
  size?: 'sm' | 'md' | 'lg'
  /** Layout only: width and margins. */
  className?: string
  'data-testid'?: string
}

/* ---- Built-in tokenizers ------------------------------------------------- */

const push = (tokens: CodeToken[], start: number, end: number, kind: CodeTokenKind) => {
  if (end > start) tokens.push({ start, end, kind })
}

const stringEnd = (line: string, i: number) => {
  const q = line[i]
  let j = i + 1
  while (j < line.length && line[j] !== q) j += line[j] === '\\' ? 2 : 1
  return Math.min(line.length, j + 1)
}

/** JSON: keys, strings, numbers, true / false / null, punctuation. */
const tokenizeJson: CodeTokenizer = (line) => {
  const tokens: CodeToken[] = []
  let i = 0
  while (i < line.length) {
    const ch = line[i]
    if (ch === '"') {
      const end = stringEnd(line, i)
      push(tokens, i, end, /^\s*:/.test(line.slice(end)) ? 'name' : 'string')
      i = end
    } else if (/[-0-9]/.test(ch)) {
      const m = /^-?\d+(\.\d+)?([eE][+-]?\d+)?/.exec(line.slice(i))
      const n = m ? m[0].length : 1
      push(tokens, i, i + n, m ? 'number' : 'operator')
      i += n
    } else if (/[a-z]/.test(ch)) {
      const m = /^[a-z]+/.exec(line.slice(i))![0]
      push(tokens, i, i + m.length, m === 'true' || m === 'false' || m === 'null' ? 'keyword' : 'name')
      i += m.length
    } else {
      if (/[{}[\],:]/.test(ch)) push(tokens, i, i + 1, 'punctuation')
      i++
    }
  }
  return tokens
}

/** Shell command lines: comments, strings, the command word, flags, variables, pipes and redirects. */
const tokenizeShell: CodeTokenizer = (line) => {
  const tokens: CodeToken[] = []
  let i = 0
  let command = true
  while (i < line.length) {
    const ch = line[i]
    if (/\s/.test(ch)) {
      i++
    } else if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
      push(tokens, i, line.length, 'comment')
      break
    } else if (ch === '"' || ch === "'") {
      const end = stringEnd(line, i)
      push(tokens, i, end, 'string')
      i = end
      command = false
    } else if (ch === '$') {
      const m = /^\$(\{[^}]*\}|\(|[A-Za-z_][\w]*|[0-9@#?*$!-])?/.exec(line.slice(i))![0]
      push(tokens, i, i + m.length, 'name')
      i += m.length
      command = false
    } else if (/[|&;<>]/.test(ch)) {
      const m = /^(\|\||&&|>>|[|&;<>])/.exec(line.slice(i))![0]
      push(tokens, i, i + m.length, 'operator')
      i += m.length
      command = m !== '>' && m !== '>>' && m !== '<'
    } else if (ch === '\\' && i === line.length - 1) {
      push(tokens, i, i + 1, 'operator')
      i++
    } else {
      const m = /^[^\s|&;<>"'$]+/.exec(line.slice(i))![0]
      const kind: CodeTokenKind | null = command && !m.includes('=') ? 'function' : m.startsWith('-') ? 'keyword' : /^\d+$/.test(m) ? 'number' : null
      if (kind) push(tokens, i, i + m.length, kind)
      if (!m.includes('=')) command = false
      i += m.length
    }
  }
  return tokens
}

const BUILT_IN: Partial<Record<CodeBlockLanguage, CodeTokenizer>> = {
  markdown: tokenizeMarkdown,
  json: tokenizeJson,
  shell: tokenizeShell,
}

/* ---- Rendering ----------------------------------------------------------- */

/** Token kind → classes. Colours are text/surface-1 pairs checked in CONTRAST_PAIRS; weight and style also carry the kind. */
const KIND: Record<CodeTokenKind, string> = {
  keyword: 'font-semibold text-primary-text',
  string: 'text-success-text',
  number: 'text-warning-text',
  comment: 'italic text-fg-subtle',
  operator: 'text-fg-muted',
  punctuation: 'text-fg-muted',
  name: 'text-fg',
  function: 'font-medium text-fg',
}

const MAX_H = { none: '', sm: 'max-h-40', md: 'max-h-80', lg: 'max-h-[32rem]' } as const
const SIZE = { sm: 'text-2xs', md: 'text-xs', lg: 'text-sm' } as const
const GUTTER = ['w-[2ch]', 'w-[3ch]', 'w-[4ch]', 'w-[5ch]', 'w-[6ch]', 'w-[7ch]', 'w-[8ch]']

type Segment = { text: string; kind?: CodeTokenKind }

function toSegments(line: string, tokens: CodeToken[]): Segment[] {
  const out: Segment[] = []
  let at = 0
  for (const t of tokens) {
    const start = Math.max(at, Math.min(t.start, line.length))
    const end = Math.min(t.end, line.length)
    if (end <= start) continue
    if (start > at) out.push({ text: line.slice(at, start) })
    out.push({ text: line.slice(start, end), kind: t.kind })
    at = end
  }
  if (at < line.length) out.push({ text: line.slice(at) })
  return out
}

/** Splits code into highlighted lines. A tokenizer that throws leaves the rest of the block plain. */
export function highlightLines(code: string, tokenize?: CodeTokenizer): Segment[][] {
  const lines = code.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n')
  let state: unknown
  let broken = !tokenize
  return lines.map((line) => {
    if (broken) return line ? [{ text: line }] : []
    try {
      const r = tokenize!(line, state)
      const { tokens, state: next } = Array.isArray(r) ? { tokens: r, state: undefined } : r
      state = next
      return toSegments(line, [...tokens].sort((a, b) => a.start - b.start))
    } catch {
      broken = true
      return line ? [{ text: line }] : []
    }
  })
}

/**
 * Read-only code or text with highlighting, a Wrap toggle, Copy and optional
 * line numbers: release notes, a manifest, the command line to run. Plain DOM
 * with token classes, so no CodeMirror, no inline styles and nothing injected:
 * safe under a strict CSP. Prints in full, wrapped, without its buttons.
 */
export function CodeBlock({
  code, language = 'plain', tokenize, title, 'aria-label': ariaLabel, lineNumbers = false, defaultWrap = false,
  wrapToggle = true, copyButton = true, onCopy, maxHeight = 'none', size = 'sm', className, 'data-testid': testId,
}: CodeBlockProps) {
  const [wrap, setWrap] = useState(defaultWrap)
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const tokenizer = tokenize ?? BUILT_IN[language]
  const lines = useMemo(() => highlightLines(code, tokenizer), [code, tokenizer])
  const heading = title ?? (language === 'plain' ? null : language)
  const name = ariaLabel ?? (typeof heading === 'string' ? heading : `${language === 'plain' ? 'Text' : language} code`)
  const gutter = GUTTER[Math.min(GUTTER.length - 1, String(lines.length).length - 1)]

  const copy = async () => {
    clearTimeout(timer.current)
    try {
      if (!navigator.clipboard) throw new Error('no clipboard')
      await navigator.clipboard.writeText(code)
      setCopied('yes')
      onCopy?.(code)
    } catch {
      setCopied('failed')
    }
    timer.current = setTimeout(() => setCopied(null), 2000)
  }

  const toolbar = heading != null || wrapToggle || copyButton
  return (
    <div className={clsx('flex min-w-0 flex-col overflow-hidden rounded-md border border-line bg-surface-1', className)} data-testid={testId} data-language={language}>
      {toolbar && (
        <div className="flex min-h-8 items-center gap-1 border-b border-line py-0.5 pr-1 pl-3">
          <Truncated><span className="min-w-0 flex-1 truncate font-mono text-2xs text-fg-muted">{heading}</span></Truncated>
          <span data-print="hide" className="flex shrink-0 items-center gap-0.5">
            {wrapToggle && (
              <Button variant="secondary" size="sm" icon={WrapText} active={wrap} onClick={() => setWrap((w) => !w)}>
                Wrap
              </Button>
            )}
            {copyButton && (
              <IconButton size="sm" icon={copied === 'yes' ? Check : Copy} label={copied === 'yes' ? 'Copied' : 'Copy code'} onClick={copy} />
            )}
          </span>
          <span aria-live="polite" className="sr-only">
            {copied === 'yes' ? 'Copied to clipboard' : copied === 'failed' ? 'Could not copy. Select the text and copy it instead.' : ''}
          </span>
        </div>
      )}
      <div
        role="region"
        aria-label={name}
        tabIndex={0}
        data-print="flow"
        className={clsx(
          'min-h-0 overflow-auto outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus',
          MAX_H[maxHeight],
          'print:max-h-none print:overflow-visible',
        )}
      >
        <pre className={clsx('m-0 py-2 font-mono leading-[1.65] text-fg', SIZE[size], !wrap && 'w-max min-w-full')}>
          <code data-lang={language === 'plain' ? undefined : language} className="block">
            {lines.map((segments, i) => (
              <span key={i} className="flex min-h-[1lh] px-3">
                {lineNumbers && (
                  <span aria-hidden="true" data-line-number="" className={clsx('shrink-0 pr-3 text-right text-fg-subtle tabular-nums select-none', gutter)}>
                    {i + 1}
                  </span>
                )}
                <span className={clsx('min-w-0 flex-1 print:break-all print:whitespace-pre-wrap', wrap ? 'break-all whitespace-pre-wrap' : 'whitespace-pre')}>
                  {segments.map((s, j) => (s.kind ? <span key={j} className={KIND[s.kind]}>{s.text}</span> : s.text))}
                  {i < lines.length - 1 ? '\n' : null}
                </span>
              </span>
            ))}
          </code>
        </pre>
      </div>
    </div>
  )
}
