import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import clsx from 'clsx'
import {
  Bold,
  ChevronDown,
  ChevronsUpDown,
  CircleCheck,
  Code,
  Heading2,
  Heading3,
  Info,
  Italic,
  Link,
  List,
  ListOrdered,
  ListTodo,
  ListTree,
  Minus,
  OctagonAlert,
  Plus,
  SquareCode,
  StickyNote,
  Table,
  TextQuote,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import { CodeEditor, type CodeCompletion, type CodeCompletionContext, type CodeEditorHandle } from './CodeEditor'
import { Button, ButtonGroup } from './Button'
import { Divider, Toolbar } from './Panel'
import { Menu, MenuItem, MenuLabel, MenuSeparator } from './Overlays'
import { Tooltip } from './Tooltip'

/* ---- Public types ------------------------------------------------------- */

/** One thing the slash menu and the Insert menu can put into the page. */
export type MarkdownCommand = {
  /** Stable id, unique in the list. */
  id: string
  /** What the person sees and types to find it, e.g. "Heading 2". */
  label: string
  /** One line on what it inserts, shown beside the selected item. */
  description?: string
  /** Extra words that find it when typed after "/" (not shown), e.g. "h2 title". */
  keywords?: string
  /** Heading it is listed under in the Insert menu and the slash menu. */
  group?: string
  icon?: LucideIcon
  /**
   * The Markdown to insert. A function gets the selected text ('' from the
   * slash menu or with no selection) and returns the text that replaces it,
   * e.g. a quote prefixes each line with "> ".
   */
  insert: string | ((selection: string) => string)
  /** Inserted on its own line(s) with blank lines around, as Markdown blocks need. Default true. */
  block?: boolean
  /**
   * Text inside the inserted Markdown to select afterwards, so the person types
   * over it (e.g. "lang" in a code fence). Only when nothing was selected. Default: cursor after the insert.
   */
  select?: string
}

/** A character that opens a list of the app's items, e.g. "@" for people or "#" for pages. */
export type MarkdownTrigger = {
  /** One character: '@', '#', '!'… Opens the list after a space or at the start of a line. */
  char: string
  /** What it does, for the hint line: "Mention a person" reads "@ to mention a person". */
  label: string
  /**
   * Items for the text typed after the character when the list opens (usually
   * ''); the list then filters on label as the person types. `insert` replaces
   * the character and the typed text.
   */
  items: (query: string) => MarkdownTriggerItem[] | Promise<MarkdownTriggerItem[]>
}

export type MarkdownTriggerItem = { label: string; detail?: string; insert: string }

export type MarkdownEditorProps = {
  /** The Markdown. Controlled: pair with onChange. */
  value: string
  onChange: (value: string) => void
  /** Accessible name of the text area, e.g. "Page body". */
  'aria-label': string
  /** The slash menu and Insert menu. Default MARKDOWN_COMMANDS; extend with [...MARKDOWN_COMMANDS, ...yours]. */
  commands?: MarkdownCommand[]
  /** Characters that open the app's own lists (mentions, page links). */
  triggers?: MarkdownTrigger[]
  /** Renders the live preview. When given, the preview sits beside the editor at md and up, and a Write/Preview toggle shows one at a time below md. */
  preview?: (source: string) => ReactNode
  placeholder?: string
  autoFocus?: boolean
  minHeight?: number | string
  maxHeight?: number | string
  /** On the root: layout only. */
  className?: string
}

/* ---- Default commands --------------------------------------------------- */

const eachLine = (s: string, f: (line: string, i: number) => string) => s.split('\n').map(f).join('\n')
const stripList = (l: string) => l.replace(/^\s*(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/, '')
const stripHeading = (l: string) => l.replace(/^#{1,6}\s+/, '')

const callout = (kind: 'info' | 'note' | 'success' | 'warning' | 'danger', label: string, icon: LucideIcon, keywords: string): MarkdownCommand => ({
  id: `callout-${kind}`,
  label,
  description: `A ${kind} panel around the text`,
  keywords: `callout panel admonition ${kind} ${keywords}`,
  group: 'Panels',
  icon,
  insert: (s) => `\`\`\`callout ${kind}\n${s || 'Text'}\n\`\`\``,
  select: 'Text',
})

/**
 * The built-in commands, generic to any Markdown page. Panels, expand and
 * table of contents are Noodle Markdown macro fences (```callout info,
 * ```expand Title, ```toc).
 */
export const MARKDOWN_COMMANDS: MarkdownCommand[] = [
  { id: 'heading-2', label: 'Heading 2', description: 'A section heading', keywords: 'h2 title section', group: 'Text', icon: Heading2, insert: (s) => `## ${stripHeading(s)}` },
  { id: 'heading-3', label: 'Heading 3', description: 'A subsection heading', keywords: 'h3 subtitle subsection', group: 'Text', icon: Heading3, insert: (s) => `### ${stripHeading(s)}` },
  { id: 'quote', label: 'Quote', description: 'Quoted text', keywords: 'blockquote cite', group: 'Text', icon: TextQuote, insert: (s) => (s ? eachLine(s, (l) => `> ${l}`) : '> ') },
  { id: 'bulleted-list', label: 'Bulleted list', description: 'A list with bullets', keywords: 'ul unordered bullet', group: 'Lists', icon: List, insert: (s) => (s ? eachLine(s, (l) => `- ${stripList(l)}`) : '- ') },
  { id: 'numbered-list', label: 'Numbered list', description: 'A list with numbers', keywords: 'ol ordered number steps', group: 'Lists', icon: ListOrdered, insert: (s) => (s ? eachLine(s, (l, i) => `${i + 1}. ${stripList(l)}`) : '1. ') },
  { id: 'task-list', label: 'Task list', description: 'A checklist', keywords: 'todo checkbox checklist', group: 'Lists', icon: ListTodo, insert: (s) => (s ? eachLine(s, (l) => `- [ ] ${stripList(l)}`) : '- [ ] ') },
  {
    id: 'table',
    label: 'Table',
    description: 'Three columns with a header row',
    keywords: 'grid columns rows',
    group: 'Blocks',
    icon: Table,
    insert: '| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |',
    select: 'Column 1',
  },
  { id: 'code-block', label: 'Code block', description: 'Code with a language for highlighting', keywords: 'pre fence snippet sql python', group: 'Blocks', icon: SquareCode, insert: (s) => `\`\`\`lang\n${s}\n\`\`\``, select: 'lang' },
  { id: 'divider', label: 'Divider', description: 'A horizontal rule', keywords: 'hr rule line separator', group: 'Blocks', icon: Minus, insert: '---' },
  { id: 'expand', label: 'Expand', description: 'A section that opens on click', keywords: 'collapse details toggle disclosure accordion', group: 'Blocks', icon: ChevronsUpDown, insert: (s) => `\`\`\`expand Title\n${s || 'Hidden text'}\n\`\`\``, select: 'Title' },
  { id: 'toc', label: 'Table of contents', description: 'Lists the headings of the page', keywords: 'toc contents outline headings', group: 'Blocks', icon: ListTree, insert: '```toc\n```' },
  callout('info', 'Info panel', Info, 'information'),
  callout('note', 'Note panel', StickyNote, 'aside'),
  callout('success', 'Success panel', CircleCheck, 'done tip'),
  callout('warning', 'Warning panel', TriangleAlert, 'caution'),
  callout('danger', 'Danger panel', OctagonAlert, 'error critical'),
]

const byId = (id: string) => MARKDOWN_COMMANDS.find((c) => c.id === id)!

/* ---- Helpers ------------------------------------------------------------ */

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)

/** Blank lines needed around a block replacing [from, to) in text. Matches CodeEditorHandle.insertBlock. */
function blockPadding(text: string, from: number, to: number) {
  const before = text.slice(Math.max(0, from - 2), from)
  const after = text.slice(to, to + 2)
  const pre = from === 0 || before === '\n\n' || (from === 1 && before === '\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
  const post = to === text.length ? '\n' : after === '\n\n' ? '' : after.startsWith('\n') ? '\n' : '\n\n'
  return { pre, post }
}

const textOf = (cmd: MarkdownCommand, selection: string) => (typeof cmd.insert === 'function' ? cmd.insert(selection) : cmd.insert)

/** Selection of the command's placeholder inside its text, when nothing was selected. */
function placeholderRange(cmd: MarkdownCommand, text: string, hadSelection: boolean) {
  if (!cmd.select || hadSelection) return undefined
  const at = text.indexOf(cmd.select)
  return at < 0 ? undefined : { from: at, to: at + cmd.select.length }
}

/** "Mention a person" → "@ to mention a person". */
const hintPart = (t: { char: string; label: string }) => `${t.char} to ${t.label.charAt(0).toLowerCase()}${t.label.slice(1)}`

type Inline = { id: string; label: string; icon: LucideIcon; key?: string; run: (h: CodeEditorHandle, doc: string) => void }

/** Wrap the selection in a marker, or unwrap it when it is already wrapped. */
function wrap(marker: string, placeholder: string) {
  return (h: CodeEditorHandle, doc: string) => {
    const { from, to, text } = h.getSelection()
    const m = marker.length
    if (text.length >= 2 * m && text.startsWith(marker) && text.endsWith(marker)) {
      const inner = text.slice(m, text.length - m)
      h.replaceSelection(inner, { from: 0, to: inner.length })
    } else if (text && doc.slice(from - m, from) === marker && doc.slice(to, to + m) === marker) {
      h.setSelection(from - m, to + m)
      h.replaceSelection(text, { from: 0, to: text.length })
    } else {
      const inner = text || placeholder
      h.replaceSelection(`${marker}${inner}${marker}`, { from: m, to: m + inner.length })
    }
  }
}

const INLINE: Inline[] = [
  { id: 'bold', label: 'Bold', icon: Bold, key: 'b', run: wrap('**', 'bold text') },
  { id: 'italic', label: 'Italic', icon: Italic, key: 'i', run: wrap('_', 'italic text') },
  { id: 'code', label: 'Inline code', icon: Code, run: wrap('`', 'code') },
  {
    id: 'link',
    label: 'Link',
    icon: Link,
    key: 'k',
    run: (h) => {
      const { text } = h.getSelection()
      if (text) h.replaceSelection(`[${text}](url)`, { from: text.length + 3, to: text.length + 6 })
      else h.replaceSelection('[link text](url)', { from: 1, to: 10 })
    },
  },
]

const TOOLBAR_BLOCKS: (string | '|')[] = ['heading-2', 'heading-3', '|', 'bulleted-list', 'numbered-list', 'task-list', 'quote', '|', 'code-block', 'table']

/* ---- Component ---------------------------------------------------------- */

/**
 * A Markdown page editor: CodeEditor as the writing surface, with a
 * formatting toolbar, an Insert menu, slash commands ("/"), app triggers
 * ("@" mentions, "#" page links), Ctrl/Cmd+B, I and K, and an optional live
 * preview. The text stays Markdown: what people type is what is saved.
 */
export function MarkdownEditor({
  value,
  onChange,
  'aria-label': label,
  commands = MARKDOWN_COMMANDS,
  triggers,
  preview,
  placeholder,
  autoFocus,
  minHeight = 160,
  maxHeight,
  className,
}: MarkdownEditorProps) {
  const editor = useRef<CodeEditorHandle>(null)
  const hintId = useId()
  const [showPreview, setShowPreview] = useState(false)
  const mac = useMemo(isMac, [])
  const modName = mac ? 'Cmd' : 'Ctrl'

  // The latest text and lists, read by callbacks the editor holds on to.
  const doc = useRef(value)
  doc.current = value
  const lists = useRef({ commands, triggers })
  lists.current = { commands, triggers }

  const change = useCallback((v: string) => {
    doc.current = v
    onChange(v)
  }, [onChange])

  /** Run a command from the toolbar or the Insert menu, on the selection. */
  const run = useCallback((cmd: MarkdownCommand) => {
    const h = editor.current
    if (!h) return
    const block = cmd.block !== false
    let sel = h.getSelection()
    if (block && typeof cmd.insert === 'function') {
      // A block command works on whole lines: the selected lines, or the cursor's line when it has text.
      const text = doc.current
      const ls = text.lastIndexOf('\n', sel.from - 1) + 1
      const le = text.indexOf('\n', sel.to) < 0 ? text.length : text.indexOf('\n', sel.to)
      if (text.slice(ls, le).trim() && (ls !== sel.from || le !== sel.to)) {
        h.setSelection(ls, le)
        sel = h.getSelection()
      }
    } else if (typeof cmd.insert === 'string' && sel.text) {
      // A fixed insert never replaces what was selected: it goes after it.
      h.setSelection(sel.to)
      sel = h.getSelection()
    }
    const text = textOf(cmd, sel.text)
    const select = placeholderRange(cmd, text, !!sel.text)
    if (block) h.insertBlock(text, select)
    else h.replaceSelection(text, select)
    h.focus()
  }, [])

  const runInline = useCallback((a: Inline) => {
    const h = editor.current
    if (!h) return
    a.run(h, doc.current)
    h.focus()
  }, [])

  /** Completions: "/" lists the commands; a trigger character lists the app's items. */
  const complete = useCallback(async (cx: CodeCompletionContext): Promise<CodeCompletion[] | null> => {
    if (!cx.trigger) return null
    const at = cx.word.from - 1
    const prev = at > 0 ? cx.text[at - 1] : ''
    if (prev && !/\s/.test(prev)) return null // only at the start of a line or after a space: not in URLs, paths or emails
    if (cx.trigger === '/') {
      return lists.current.commands.map((cmd) => {
        const block = cmd.block !== false
        const text = textOf(cmd, '')
        const { pre, post } = block ? blockPadding(cx.text, at, cx.pos) : { pre: '', post: '' }
        const ph = placeholderRange(cmd, text, false)
        const select = ph ? { from: pre.length + ph.from, to: pre.length + ph.to } : { from: pre.length + text.length, to: pre.length + text.length }
        return { label: cmd.label, keywords: cmd.keywords, info: cmd.description, section: cmd.group, apply: pre + text + post, from: at, select }
      })
    }
    const trigger = lists.current.triggers?.find((t) => t.char === cx.trigger)
    if (!trigger) return null
    const items = await trigger.items(cx.word.text)
    if (cx.signal.aborted) return null
    return items.map((i) => ({ label: i.label, detail: i.detail, apply: i.insert, from: at }))
  }, [])

  const completeTriggers = useMemo(() => ['/', ...(triggers ?? []).map((t) => t.char)], [triggers])

  /** Ctrl/Cmd+B, I and K inside the editor, before CodeMirror's own keymap sees them. */
  const onEditorKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const mod = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
    if (!mod || e.shiftKey || e.altKey) return
    const action = INLINE.find((a) => a.key && a.key === e.key.toLowerCase())
    if (!action) return
    e.preventDefault()
    e.stopPropagation()
    runInline(action)
  }

  /* Toolbar roving focus: one tab stop, arrows move between buttons. */
  const bar = useRef<HTMLDivElement>(null)
  const active = useRef(0)
  const buttons = () =>
    Array.from(bar.current?.querySelectorAll<HTMLButtonElement>('[role=toolbar] button:not(:disabled)') ?? []).filter((b) => b.checkVisibility?.() ?? true)
  useLayoutEffect(() => {
    bar.current?.querySelector('[role=toolbar]')?.setAttribute('aria-label', `${label} formatting`)
    const all = buttons()
    if (active.current >= all.length) active.current = 0
    all.forEach((b, i) => (b.tabIndex = i === active.current ? 0 : -1))
  })
  const onBarKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const all = buttons()
    const i = all.indexOf(document.activeElement as HTMLButtonElement)
    if (i < 0) return
    const next = e.key === 'ArrowRight' ? (i + 1) % all.length : e.key === 'ArrowLeft' ? (i - 1 + all.length) % all.length : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : -1
    if (next < 0) return
    e.preventDefault()
    all[next].focus()
  }
  const onBarFocus = () => {
    const all = buttons()
    const i = all.indexOf(document.activeElement as HTMLButtonElement)
    if (i < 0) return
    active.current = i
    all.forEach((b, j) => (b.tabIndex = j === i ? 0 : -1))
  }

  // Keep the editor's selection and focus when a toolbar button is clicked.
  const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault()

  const shortcut = (key?: string) => (key ? { aria: `${mac ? 'Meta' : 'Control'}+${key.toUpperCase()}`, text: `${modName}+${key.toUpperCase()}` } : undefined)

  const tool = (id: string, text: string, Icon: LucideIcon | undefined, onClick: () => void, key?: string) => {
    const k = shortcut(key)
    return (
      <Tooltip key={id} content={k ? `${text} (${k.text})` : text}>
        <Button aria-label={text} aria-keyshortcuts={k?.aria} icon={Icon ?? Plus} variant="minimal" size="sm" onMouseDown={keepFocus} onClick={onClick} />
      </Tooltip>
    )
  }

  const groups = useMemo(() => {
    const out = new Map<string, MarkdownCommand[]>()
    for (const c of commands) {
      const g = c.group ?? 'Other'
      out.set(g, [...(out.get(g) ?? []), c])
    }
    return [...out]
  }, [commands])

  const hint = `Type ${[{ char: '/', label: 'Insert a block' }, ...(triggers ?? [])].map(hintPart).join(', ')}. ${modName}+B bold, ${modName}+I italic, ${modName}+K link.`

  // After a menu pick, focus goes back to the text once the menu has closed (it hands focus to its trigger first).
  const picked = useRef(false)
  const pick = (cmd: MarkdownCommand) => {
    run(cmd)
    picked.current = true
  }
  const menuClosed = (open: boolean) => {
    if (open || !picked.current) return
    picked.current = false
    requestAnimationFrame(() => editor.current?.focus())
  }

  const editorBox = (
    <div onKeyDownCapture={onEditorKey} className="min-w-0">
      <CodeEditor
        handleRef={editor}
        aria-label={label}
        aria-describedby={hintId}
        language="markdown"
        value={value}
        onChange={change}
        complete={complete}
        completeTriggers={completeTriggers}
        lineWrapping
        lineNumbers={false}
        placeholder={placeholder}
        autoFocus={autoFocus}
        minHeight={minHeight}
        maxHeight={maxHeight}
      />
    </div>
  )

  return (
    <div className={clsx('flex min-w-0 flex-col gap-1.5', className)}>
      {preview && (
        <ButtonGroup className="self-start md:hidden">
          <Button size="sm" variant="secondary" active={!showPreview} onClick={() => setShowPreview(false)}>Write</Button>
          <Button size="sm" variant="secondary" active={showPreview} onClick={() => setShowPreview(true)}>Preview</Button>
        </ButtonGroup>
      )}
      <div ref={bar} onKeyDown={onBarKey} onFocus={onBarFocus}>
        <Toolbar className="overflow-x-auto rounded-sm border border-line">
          {INLINE.map((a) => tool(a.id, a.label, a.icon, () => runInline(a), a.key))}
          <Divider vertical />
          {TOOLBAR_BLOCKS.map((id, i) => {
            if (id === '|') return <Divider key={`d${i}`} vertical />
            const cmd = byId(id)
            return tool(id, cmd.label, cmd.icon, () => run(cmd))
          })}
          <Divider vertical />
          <Menu onOpenChangeComplete={menuClosed} trigger={<Button variant="minimal" size="sm" icon={Plus} rightIcon={ChevronDown}>Insert</Button>}>
            <div className="max-h-[min(26rem,var(--available-height))] overflow-y-auto">
              {groups.map(([group, cmds], i) => (
                <div key={group} role="group" aria-label={group}>
                  {i > 0 && <MenuSeparator />}
                  <MenuLabel>{group}</MenuLabel>
                  {cmds.map((cmd) => (
                    <MenuItem key={cmd.id} icon={cmd.icon} onClick={() => pick(cmd)}>{cmd.label}</MenuItem>
                  ))}
                </div>
              ))}
            </div>
          </Menu>
        </Toolbar>
      </div>
      {preview ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className={clsx('min-w-0', showPreview && 'hidden md:block')}>{editorBox}</div>
          <section
            aria-label={`${label} preview`}
            className={clsx('min-w-0 overflow-y-auto rounded-sm border border-line bg-surface-1 p-3', !showPreview && 'hidden md:block')}
            style={{ minHeight, maxHeight }}
          >
            {value.trim() ? preview(value) : <p className="text-xs text-fg-subtle">Nothing to preview yet.</p>}
          </section>
        </div>
      ) : (
        editorBox
      )}
      <p id={hintId} className="text-2xs text-fg-muted">{hint}</p>
    </div>
  )
}
