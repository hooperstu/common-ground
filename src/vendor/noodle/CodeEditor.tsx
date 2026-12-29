import { useEffect, useImperativeHandle, useRef, useState, type FocusEvent, type Ref } from 'react'
import clsx from 'clsx'
import { tokenizeMarkdown } from './tokenizeMarkdown'
import { fieldBox } from './Input'
import type { EditorHandle, EngineProps } from './codeEditorEngine'

/* ---- Public types ------------------------------------------------------- */

/** The token kinds a tokenizer can return. Each has its own colour from the theme tokens. */
export type CodeTokenKind = 'keyword' | 'string' | 'number' | 'comment' | 'operator' | 'name' | 'function' | 'punctuation'

/** A run of one line, by character offset in that line: [start, end). Gaps are plain text. */
export type CodeToken = { start: number; end: number; kind: CodeTokenKind }

/**
 * The app's tokenizer: one line of text in, tokens out. For constructs that
 * span lines (triple-quoted strings, block comments) return `{ tokens, state }`;
 * the state comes back as `state` for the next line. Keep it a stable
 * function (module level or useCallback): a new function re-highlights the
 * whole document.
 */
export type CodeTokenizer = (line: string, state: unknown) => CodeToken[] | { tokens: CodeToken[]; state: unknown }

/** Languages the editor knows the comment syntax and indentation of. */
export type CodeLanguage = 'python' | 'r' | 'sql' | 'markdown' | 'plain'

export type CodeCompletionContext = {
  /** The whole document. */
  text: string
  /** Cursor offset in `text`. */
  pos: number
  /** 1-based line and 0-based column of the cursor. */
  line: number
  column: number
  /** The word being typed, which a chosen item replaces. */
  word: { from: number; to: number; text: string }
  /** True when the person asked for completions (Ctrl+Space), not just typing. */
  explicit: boolean
  /**
   * The character just before the word, when it is one of `completeTriggers`
   * (e.g. '.', '/', '@'). Undefined when the word follows anything else.
   */
  trigger?: string
  /** Aborted when the person types on or the popup closes: pass it to fetch. */
  signal: AbortSignal
}

export type CodeCompletion = {
  label: string
  /** Sets the icon: function, method, variable, class, module, keyword, property, constant, type, text. */
  kind?: string
  /** Short text after the label, e.g. a type or signature. */
  detail?: string
  /** Longer text shown beside the selected item (docstring). */
  info?: string
  /** Text to insert, when it differs from the label. May span lines. */
  apply?: string
  /**
   * Replace from this document offset instead of the start of the word, e.g.
   * the offset of the "/" or "@" that opened the list, so the trigger is
   * replaced too. The list still filters on the word typed after it.
   */
  from?: number
  /** After inserting, select this range of the inserted text (offsets relative to its start). Default: cursor at its end. */
  select?: { from: number; to: number }
  /** Extra words the typed text is matched against, not shown (e.g. "h2 title" for "Heading 2"). */
  keywords?: string
  /** Groups items under a heading in the list. Items of one section should be adjacent. */
  section?: string
  /**
   * Moves the item up (positive) or down (negative) among items that match the
   * typed text equally well, -99 to 99. Without it equal matches sort by label;
   * give your ranking here to keep it (keyword arguments before built-ins).
   */
  boost?: number
}

/**
 * Edit the text from outside (a formatting toolbar, an insert menu). Get it
 * with `handleRef`. Every method is a no-op until CodeMirror has loaded, and
 * edits are no-ops when read-only. Edits go through undo history and onChange.
 */
export type CodeEditorHandle = {
  focus(): void
  /** The main selection as document offsets, and its text ('' when it is a cursor). */
  getSelection(): { from: number; to: number; text: string }
  /** Move the selection (offsets are clamped to the document). `to` defaults to `from`. */
  setSelection(from: number, to?: number): void
  /**
   * Replace the selection with `text` (insert at the cursor when empty). `select`
   * is the new selection relative to the start of the inserted text; default is
   * the cursor after it.
   */
  replaceSelection(text: string, select?: { from: number; to: number }): void
  /**
   * Insert `text` as a block: on its own line(s) in place of the selection, with
   * a blank line before and after it where the text around needs one (Markdown
   * blocks). `select` is relative to the start of `text`, as in replaceSelection.
   */
  insertBlock(text: string, select?: { from: number; to: number }): void
}

export type CodeSignatureContext = {
  text: string
  pos: number
  line: number
  column: number
  /** Offset of the open parenthesis of the call the cursor is in. */
  callStart: number
  /** The name before the parenthesis (may include dots), or '' for a bare group. */
  name: string
  /** 0-based index of the argument the cursor is in (commas at depth 0). */
  argIndex: number
  signal: AbortSignal
}

export type CodeSignature = {
  /** The whole signature, e.g. "read_csv(path, sep=',', header='infer')". */
  label: string
  /** Parameter labels as they appear in `label`, in order. */
  parameters?: { label: string; documentation?: string }[]
  /** Defaults to the context's argIndex. */
  activeParameter?: number
  documentation?: string
}

export type CodeEditorProps = {
  /** The text. Controlled: pair with onChange. */
  value: string
  onChange?: (value: string) => void
  /** Sets comment syntax (python and r '#', sql '--', markdown '<!-- -->'), indent unit and indent rules. */
  language?: CodeLanguage
  /** Highlighting, supplied by the app. Markdown is built in (tokenizeMarkdown); other languages without one are plain. */
  tokenize?: CodeTokenizer
  /** Accessible name. Required: a code box has no visible label of its own. */
  'aria-label': string
  /** Id(s) of elements describing the editor (a hint line, an error), set on the text area. */
  'aria-describedby'?: string
  /** Text can be read, selected, searched and copied, not changed. Still focusable. */
  readOnly?: boolean
  /** Show the line-number gutter. */
  lineNumbers?: boolean
  /** Wrap long lines instead of scrolling sideways. */
  lineWrapping?: boolean
  /** Shown when the editor is empty. */
  placeholder?: string
  /** Shift+Enter. Gets the current text. */
  onRun?: (value: string) => void
  /** Ctrl+Enter (Cmd+Enter on macOS). */
  onRunInPlace?: (value: string) => void
  /** Ctrl+Shift+Minus (Cmd on macOS): the text before and after the cursor, to split a notebook cell. */
  onSplit?: (before: string, after: string) => void
  /** Escape, after any popup, tooltip or panel has closed (e.g. to enter command mode). */
  onEscape?: () => void
  /** Async completions. Return null for none. */
  complete?: (context: CodeCompletionContext) => Promise<CodeCompletion[] | null>
  /**
   * Characters that open completions as soon as they are typed (the word after
   * them filters the list). The one typed is passed as `context.trigger`.
   * Default ['.']. Without a trigger, completions open as a word is typed or on Ctrl+Space.
   */
  completeTriggers?: string[]
  /**
   * Tab completes, as in Jupyter and code editors: after a word character or a
   * trigger it opens the list, and with the list open it takes the selected item.
   * Elsewhere (start of a line, after a space) Tab still indents. Needs `complete`.
   */
  tabCompletes?: boolean
  /** Imperative handle for editing from outside: focus, selection, replace, insert a block. See CodeEditorHandle. */
  handleRef?: Ref<CodeEditorHandle>
  /** Async signature help, shown in a tooltip above the call while the cursor is inside it. */
  signature?: (context: CodeSignatureContext) => Promise<CodeSignature | null>
  autoFocus?: boolean
  /**
   * False takes the editor out of the Tab order, for a parent that opens it another way (a notebook
   * cell: Enter). Inside an editor Tab indents, so one that Tab walks into stops a keyboard user going on.
   */
  tabStop?: boolean
  onFocus?: (e: FocusEvent<HTMLDivElement>) => void
  onBlur?: (e: FocusEvent<HTMLDivElement>) => void
  /** Fixed height (px or CSS length). Without it the editor grows with its content. */
  height?: number | string
  minHeight?: number | string
  /** The editor grows to this, then scrolls. */
  maxHeight?: number | string
  className?: string
  'data-testid'?: string
  /**
   * The page's CSP nonce, for apps whose policy forbids inline styles. The
   * editor's base styles are injected as a <style> tagged with it. Default:
   * the content of <meta name="csp-nonce"> (see cspNonce).
   */
  cspNonce?: string
}

/* ---- Lazy engine -------------------------------------------------------- */

/** CodeMirror is ~120 kB gzipped: load it once, on first use, in its own chunk. */
let engine: Promise<typeof import('./codeEditorEngine')> | undefined
const loadEngine = () => (engine ??= import('./codeEditorEngine'))

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * A code editor for Python, R, SQL and Markdown cells, built on CodeMirror 6
 * in the Noodle look. The app supplies the tokenizer and the language
 * services (completion, signature help); the editor supplies editing:
 * line numbers, undo/redo, find and replace, bracket matching, auto-indent,
 * toggle comment and the notebook run keys.
 *
 * CodeMirror loads in its own chunk on first use. Until then the text shows
 * read-only in a plain <pre>.
 */
export function CodeEditor(props: CodeEditorProps) {
  const { value, height, minHeight, maxHeight, className, onFocus, onBlur, lineNumbers = true } = props
  const host = useRef<HTMLDivElement>(null)
  const handle = useRef<EditorHandle | null>(null)
  const [ready, setReady] = useState(false)

  // Callbacks and options read through a ref so the editor is created once.
  const latest = useRef<EngineProps>(null as unknown as EngineProps)
  latest.current = { ...props, tokenize: props.tokenize ?? (props.language === 'markdown' ? tokenizeMarkdown : undefined), lineNumbers, reducedMotion: reducedMotion() }

  useEffect(() => {
    let alive = true
    loadEngine().then(({ createEditor }) => {
      if (!alive || !host.current) return
      handle.current = createEditor(host.current, latest)
      setReady(true)
      if (latest.current.autoFocus) {
        // A just-mounted editor can refuse focus until it has been laid out: try again next frame.
        const view = handle.current.view
        view.focus()
        if (!view.hasFocus) requestAnimationFrame(() => { if (alive) view.focus() })
      }
    })
    return () => {
      alive = false
      handle.current?.destroy()
      handle.current = null
      setReady(false)
    }
  }, [])

  useImperativeHandle(
    props.handleRef,
    () => ({
      focus: () => handle.current?.api.focus(),
      getSelection: () => handle.current?.api.getSelection() ?? { from: 0, to: 0, text: '' },
      setSelection: (from, to) => handle.current?.api.setSelection(from, to),
      replaceSelection: (text, select) => handle.current?.api.replaceSelection(text, select),
      insertBlock: (text, select) => handle.current?.api.insertBlock(text, select),
    }),
    [],
  )

  // Push prop changes into the editor after each render.
  useEffect(() => {
    handle.current?.sync()
  })

  return (
    <div
      data-testid={props['data-testid']}
      onFocus={onFocus}
      onBlur={onBlur}
      className={clsx(
        'relative flex min-w-0 flex-col overflow-hidden font-mono text-xs in-data-[density=comfortable]:text-sm',
        fieldBox,
        className,
      )}
      style={{ height, minHeight, maxHeight }}
    >
      {!ready && (
        <pre
          aria-label={props['aria-label']}
          aria-busy="true"
          tabIndex={props.tabStop === false ? -1 : 0}
          className={clsx(
            'm-0 min-h-0 flex-1 overflow-auto py-1 outline-none pr-2 leading-normal whitespace-pre text-fg',
            lineNumbers ? 'pl-10' : 'pl-2',
          )}
        >
          {value || (props.placeholder && <span className="text-fg-subtle">{props.placeholder}</span>)}
        </pre>
      )}
      <div ref={host} className={clsx('flex min-h-0 flex-1 flex-col', !ready && 'hidden')} />
    </div>
  )
}
