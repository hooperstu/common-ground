/**
 * CodeEditor's CodeMirror half. Loaded with a dynamic import from
 * CodeEditor.tsx, so CodeMirror lands in its own chunk and apps that never
 * show a code editor don't download it. Not exported from the ds index.
 */
import type { RefObject } from 'react'
import { Compartment, EditorState, Prec, StateEffect, StateField, Transaction, type Extension } from '@codemirror/state'
import {
  EditorView,
  ViewPlugin,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers as lineNumberGutter,
  placeholder as placeholderExt,
  showTooltip,
  type ViewUpdate,
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search'
import {
  HighlightStyle,
  StreamLanguage,
  bracketMatching,
  indentOnInput,
  indentService,
  indentUnit,
  syntaxHighlighting,
  type IndentContext,
} from '@codemirror/language'
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  acceptCompletion,
  completionKeymap,
  completionStatus,
  pickedCompletion,
  startCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete'
import { tags } from '@lezer/highlight'
import type { CodeCompletion, CodeEditorHandle, CodeEditorProps, CodeLanguage, CodeSignature, CodeToken, CodeTokenizer } from './CodeEditor'
import { cspNonce } from './csp'

export type EngineProps = CodeEditorProps & { lineNumbers: boolean; reducedMotion: boolean }
export type EditorHandle = { view: EditorView; api: CodeEditorHandle; sync: () => void; destroy: () => void }

/* ---- Language ----------------------------------------------------------- */

const COMMENTS: Record<CodeLanguage, { line?: string; block?: { open: string; close: string } }> = {
  python: { line: '#' },
  r: { line: '#' },
  sql: { line: '--', block: { open: '/*', close: '*/' } },
  markdown: { block: { open: '<!--', close: '-->' } },
  plain: {},
}

const INDENT: Record<CodeLanguage, string> = { python: '    ', r: '  ', sql: '  ', markdown: '  ', plain: '  ' }

/** Token kind → highlight tag. The kinds are the tokenizer's contract with the app. */
const tokenTable = {
  keyword: tags.keyword,
  string: tags.string,
  number: tags.number,
  comment: tags.comment,
  operator: tags.operator,
  name: tags.variableName,
  function: tags.function(tags.variableName),
  punctuation: tags.punctuation,
}

type LineState = { tokens: CodeToken[]; i: number; carry: unknown }

function runTokenizer(tokenize: CodeTokenizer, line: string, carry: unknown): { tokens: CodeToken[]; state: unknown } {
  let out: ReturnType<CodeTokenizer>
  try {
    out = tokenize(line, carry)
  } catch {
    return { tokens: [], state: undefined }
  }
  const r = Array.isArray(out) ? { tokens: out, state: undefined } : out
  return { tokens: [...r.tokens].filter((t) => t.end > t.start).sort((a, b) => a.start - b.start), state: r.state }
}

/** Adapts a line tokenizer to a CodeMirror StreamLanguage. */
function streamLanguage(name: CodeLanguage, tokenize?: CodeTokenizer) {
  const comments = COMMENTS[name]
  return StreamLanguage.define<LineState>({
    name,
    startState: () => ({ tokens: [], i: 0, carry: undefined }),
    copyState: (s) => ({ ...s }),
    blankLine(s) {
      if (tokenize) s.carry = runTokenizer(tokenize, '', s.carry).state
    },
    token(stream, s) {
      if (!tokenize) {
        stream.skipToEnd()
        return null
      }
      if (stream.sol()) {
        const r = runTokenizer(tokenize, stream.string, s.carry)
        s.tokens = r.tokens
        s.carry = r.state
        s.i = 0
      }
      const pos = stream.pos
      while (s.i < s.tokens.length && s.tokens[s.i].end <= pos) s.i++
      const t = s.tokens[s.i]
      if (!t) {
        stream.skipToEnd()
        return null
      }
      if (t.start > pos) {
        stream.pos = t.start
        return null
      }
      stream.pos = Math.min(stream.string.length, Math.max(t.end, pos + 1))
      s.i++
      return t.kind
    },
    tokenTable,
    languageData: {
      commentTokens: { line: comments.line, block: comments.block },
      indentOnInput: /^\s*[)\]}]$/,
      closeBrackets: { brackets: ['(', '[', '{', "'", '"'] },
    },
  })
}

/**
 * Indentation without a parser: keep the previous non-blank line's indent,
 * one unit more after an open bracket (or a ':' in Python), one less before
 * a closing bracket.
 */
function indentation(name: CodeLanguage) {
  return indentService.of((cx: IndentContext, pos: number) => {
    let before = cx.lineAt(pos, -1)
    if (before.from === pos && pos > 0) before = cx.lineAt(pos - 1, -1)
    while (!before.text.trim() && before.from > 0) before = cx.lineAt(before.from - 1, -1)
    const unit = cx.unit
    const lead = /^[ \t]*/.exec(before.text)![0]
    let col = 0
    for (const ch of lead) col = ch === '\t' ? col + cx.state.tabSize - (col % cx.state.tabSize) : col + 1
    const text = before.from === cx.lineAt(pos, -1).from ? before.text.slice(0, pos - before.from) : before.text
    const end = text.replace(/(#|--).*$/, '').trimEnd()
    if (/[([{]$/.test(end) || (name === 'python' && end.endsWith(':'))) col += unit
    if (/^\s*[)\]}]/.test(cx.textAfterPos(pos))) col -= unit
    return Math.max(0, col)
  })
}

/* ---- Theme (tokens only) ------------------------------------------------ */

const highlight = HighlightStyle.define([
  { tag: tags.keyword, color: 'var(--primary-text)', fontWeight: '600' },
  { tag: tags.string, color: 'var(--success-text)' },
  { tag: tags.number, color: 'var(--warning-text)' },
  { tag: tags.comment, color: 'var(--fg-subtle)', fontStyle: 'italic' },
  { tag: tags.operator, color: 'var(--fg-muted)' },
  { tag: tags.punctuation, color: 'var(--fg-muted)' },
  { tag: tags.variableName, color: 'var(--fg)' },
  { tag: tags.function(tags.variableName), color: 'var(--chart-tone-purple)' },
])

const theme = EditorView.theme({
  '&': { flex: '1 1 auto', minHeight: '0', backgroundColor: 'transparent', color: 'var(--fg)', fontSize: 'inherit' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', fontVariantLigatures: 'none', fontFeatureSettings: '"liga" 0, "calt" 0', lineHeight: '1.5', overflow: 'auto' },
  '.cm-content': { padding: '0.25rem 0', caretColor: 'var(--fg)' },
  '.cm-line': { padding: '0 0.5rem' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--fg)' },
  '.cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-content ::selection': {
    backgroundColor: 'var(--primary-soft)',
  },
  '.cm-activeLine': { backgroundColor: 'transparent' },
  '&.cm-focused .cm-activeLine': { backgroundColor: 'color-mix(in oklch, var(--surface-hover) 35%, transparent)' },
  '.cm-gutters': { backgroundColor: 'var(--surface-1)', color: 'var(--fg-subtle)', borderRight: '1px solid var(--line)' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 0.5rem 0 0.75rem', minWidth: '2rem', fontVariantNumeric: 'tabular-nums' },
  '&.cm-focused .cm-activeLineGutter': { backgroundColor: 'var(--surface-2)', color: 'var(--fg)' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent' },
  '.cm-placeholder': { color: 'var(--fg-subtle)' },
  // Bracket match: tint plus an outline, so it isn't colour alone.
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'var(--primary-soft)', outline: '1px solid var(--primary)', color: 'inherit' },
  '&.cm-focused .cm-nonmatchingBracket': { backgroundColor: 'var(--danger-soft)', outline: '1px solid var(--danger-text)', color: 'inherit' },
  '.cm-searchMatch': { backgroundColor: 'var(--warning-soft)', outline: '1px solid var(--warning-text)' },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'var(--primary-soft)', outline: '2px solid var(--primary)' },
  '.cm-selectionMatch': { backgroundColor: 'var(--surface-active)' },
  // Find and replace panel
  '.cm-panels': { backgroundColor: 'var(--surface-1)', color: 'var(--fg)', fontFamily: 'var(--font-sans)', fontSize: 'var(--text-2xs)' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--line)' },
  '.cm-panels.cm-panels-bottom': { borderTop: '1px solid var(--line)' },
  '.cm-panel.cm-search': { padding: '0.375rem 1.75rem 0.375rem 0.5rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.25rem' },
  '.cm-panel.cm-search br': { flexBasis: '100%', height: '0' },
  '.cm-panel.cm-search label': { display: 'inline-flex', alignItems: 'center', gap: '0.25rem', color: 'var(--fg-muted)', fontSize: 'inherit' },
  '.cm-panel.cm-search [name=close]': { color: 'var(--fg-muted)', fontSize: 'var(--text-sm)', top: '0.25rem', right: '0.375rem' },
  '.cm-textfield': {
    backgroundColor: 'var(--field)',
    color: 'var(--fg)',
    border: '1px solid var(--line-field)',
    borderRadius: 'var(--radius-sm)',
    padding: '0 0.375rem',
    height: 'var(--size-control-sm)',
    fontSize: 'inherit',
    margin: '0',
  },
  '.cm-textfield:focus-visible': { outline: '3px solid var(--field-focus)', borderColor: 'var(--field-focus-edge)' },
  '.cm-button': {
    backgroundImage: 'none',
    backgroundColor: 'var(--surface-2)',
    color: 'var(--fg)',
    border: '1px solid var(--line-strong)',
    borderRadius: 'var(--radius-sm)',
    padding: '0 0.5rem',
    height: 'var(--size-control-sm)',
    fontSize: 'inherit',
    margin: '0',
  },
  '.cm-button:hover': { backgroundColor: 'var(--surface-hover)' },
  '.cm-button:active': { backgroundImage: 'none', backgroundColor: 'var(--surface-active)' },
  // Popups: completion, completion info, signature help
  '.cm-tooltip': {
    backgroundColor: 'var(--surface-3)',
    color: 'var(--fg)',
    border: '1px solid var(--line)',
    borderRadius: 'var(--radius-sm)',
    boxShadow: 'var(--elevation-2)', // ds-lint-ignore: the elevation token, set inside a CodeMirror theme object
    zIndex: 'var(--layer-popover)',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font-mono)', maxHeight: '14rem', minWidth: '12rem' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '0.125rem 0.5rem', lineHeight: '1.5' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--primary-soft)', color: 'var(--fg)' },
  '.cm-completionDetail': { color: 'var(--fg-subtle)', fontStyle: 'normal', marginLeft: '0.75rem' },
  '.cm-completionMatchedText': { textDecoration: 'none', fontWeight: '700' },
  '.cm-completionIcon': { color: 'var(--fg-subtle)', opacity: '1' },
  '.cm-tooltip.cm-completionInfo': { padding: '0.375rem 0.5rem', maxWidth: '20rem', fontFamily: 'var(--font-sans)', whiteSpace: 'pre-wrap' },
  '.cm-signature': { padding: '0.375rem 0.5rem', maxWidth: 'min(28rem, 90vw)', fontSize: 'var(--text-2xs)', lineHeight: '1rem' },
  '.cm-signature-label': { fontFamily: 'var(--font-mono)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  '.cm-signature-active': { fontWeight: '700', textDecoration: 'underline', textUnderlineOffset: '2px', color: 'var(--primary-text)' },
  '.cm-signature-doc': { marginTop: '0.25rem', color: 'var(--fg-muted)', fontFamily: 'var(--font-sans)', whiteSpace: 'pre-wrap' },
  '.cm-signature-param-doc': { marginTop: '0.25rem', color: 'var(--fg)', fontFamily: 'var(--font-sans)' },
})

/* ---- Signature help ----------------------------------------------------- */

type SigState = { pos: number; help: CodeSignature; argIndex: number }
const setSignature = StateEffect.define<SigState | null>()

function renderSignature({ help, argIndex }: SigState) {
  const dom = document.createElement('div')
  dom.className = 'cm-signature'
  const active = help.activeParameter ?? argIndex
  const param = help.parameters?.[active]
  const label = document.createElement('div')
  label.className = 'cm-signature-label'
  const at = param ? help.label.indexOf(param.label, Math.max(0, help.label.indexOf('('))) : -1
  if (param && at >= 0) {
    const strong = document.createElement('span')
    strong.className = 'cm-signature-active'
    strong.textContent = param.label
    label.append(help.label.slice(0, at), strong, help.label.slice(at + param.label.length))
  } else label.textContent = help.label
  dom.append(label)
  if (param?.documentation) {
    const d = document.createElement('div')
    d.className = 'cm-signature-param-doc'
    d.textContent = `${param.label}: ${param.documentation}`
    dom.append(d)
  }
  if (help.documentation) {
    const d = document.createElement('div')
    d.className = 'cm-signature-doc'
    d.textContent = help.documentation
    dom.append(d)
  }
  return { dom }
}

const signatureField = StateField.define<SigState | null>({
  create: () => null,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setSignature)) return e.value
    if (value && tr.docChanged) return { ...value, pos: tr.changes.mapPos(value.pos) }
    return value
  },
  provide: (f) => showTooltip.from(f, (v) => (v ? { pos: v.pos, above: true, strictSide: false, arrow: false, create: () => renderSignature(v) } : null)),
})

/** The call the cursor is inside: the open paren, the name before it, and which argument. */
function callAt(doc: string, pos: number) {
  let depth = 0
  let args = 0
  for (let i = pos - 1, stop = Math.max(0, pos - 4000); i >= stop; i--) {
    const ch = doc[i]
    if (ch === ')' || ch === ']' || ch === '}') depth++
    else if (ch === '(' || ch === '[' || ch === '{') {
      if (depth === 0) {
        if (ch !== '(') return null
        const name = /[\w.$]*$/.exec(doc.slice(Math.max(0, i - 200), i))![0]
        return { callStart: i, name, argIndex: args }
      }
      depth--
    } else if (ch === ',' && depth === 0) args++
  }
  return null
}

function signaturePlugin(props: RefObject<EngineProps>) {
  return ViewPlugin.fromClass(
    class {
      timer: ReturnType<typeof setTimeout> | undefined
      abort: AbortController | undefined
      lastSpoken = ''
      constructor(readonly view: EditorView) {}
      update(u: ViewUpdate) {
        if (u.docChanged || u.selectionSet || u.focusChanged) this.schedule()
      }
      schedule() {
        clearTimeout(this.timer)
        this.timer = setTimeout(() => this.run(), 120)
      }
      clear() {
        this.abort?.abort()
        this.lastSpoken = ''
        if (this.view.state.field(signatureField)) this.view.dispatch({ effects: setSignature.of(null) })
      }
      run() {
        const fn = props.current.signature
        const { state } = this.view
        const sel = state.selection.main
        const call = fn && this.view.hasFocus && sel.empty ? callAt(state.doc.toString(), sel.head) : null
        if (!fn || !call) return this.clear()
        this.abort?.abort()
        const abort = (this.abort = new AbortController())
        const line = state.doc.lineAt(sel.head)
        fn({ text: state.doc.toString(), pos: sel.head, line: line.number, column: sel.head - line.from, ...call, signal: abort.signal })
          .then((help) => {
            if (abort.signal.aborted) return
            if (!help) return this.clear()
            const effects: StateEffect<unknown>[] = [setSignature.of({ pos: call.callStart, help, argIndex: call.argIndex })]
            const param = help.parameters?.[help.activeParameter ?? call.argIndex]
            const spoken = `${help.label}${param ? `. Parameter ${param.label}` : ''}`
            if (spoken !== this.lastSpoken) effects.push(EditorView.announce.of(spoken))
            this.lastSpoken = spoken
            this.view.dispatch({ effects })
          })
          .catch(() => {})
      }
      destroy() {
        clearTimeout(this.timer)
        this.abort?.abort()
      }
    },
  )
}

/* ---- Completion --------------------------------------------------------- */

/** One app completion as a CodeMirror option. */
function toOption(i: CodeCompletion): Completion {
  const text = i.apply ?? i.label
  const o: Completion = {
    // Keywords are matched as part of the label but not shown (displayLabel).
    label: i.keywords ? `${i.label} ${i.keywords}` : i.label,
    displayLabel: i.keywords ? i.label : undefined,
    type: i.kind,
    detail: i.detail,
    info: i.info,
    section: i.section,
    apply: text,
    ...(i.boost !== undefined && { boost: Math.max(-99, Math.min(99, i.boost)) }),
  }
  if (i.from !== undefined || i.select) {
    // Replace from `from` (e.g. the "/" or "@" before the word), then place the selection.
    o.apply = (view, picked, from, to) => {
      const start = Math.min(i.from ?? from, from)
      view.dispatch({
        changes: { from: start, to, insert: text },
        selection: i.select ? { anchor: start + i.select.from, head: start + i.select.to } : { anchor: start + text.length },
        annotations: pickedCompletion.of(picked),
        userEvent: 'input.complete',
        scrollIntoView: true,
      })
    }
  }
  return o
}

function completionSource(props: RefObject<EngineProps>) {
  return async (cx: CompletionContext): Promise<CompletionResult | null> => {
    const fn = props.current.complete
    if (!fn) return null
    const word = cx.matchBefore(/[\w$]*/)!
    const before = cx.state.sliceDoc(word.from - 1, word.from)
    const triggers = props.current.completeTriggers ?? ['.']
    const trigger = before && triggers.includes(before) ? before : undefined
    if (!cx.explicit && word.from === word.to && !trigger) return null
    const abort = new AbortController()
    cx.addEventListener('abort', () => abort.abort(), { onDocChange: true })
    const line = cx.state.doc.lineAt(cx.pos)
    let items
    try {
      items = await fn({
        text: cx.state.doc.toString(),
        pos: cx.pos,
        line: line.number,
        column: cx.pos - line.from,
        word: { from: word.from, to: word.to, text: word.text },
        explicit: cx.explicit,
        trigger,
        signal: abort.signal,
      })
    } catch {
      return null
    }
    if (!items?.length || cx.aborted) return null
    return {
      from: word.from,
      // The list keeps filtering while the person types word characters after the trigger.
      validFor: /^[\w$]*$/,
      options: items.map(toOption),
      // With keywords in the matched label, highlight only matches inside the shown label.
      getMatch: (c, matched) => {
        const ranges = matched ?? []
        if (!c.displayLabel) return ranges
        const out: number[] = []
        for (let k = 0; k + 1 < ranges.length; k += 2) if (ranges[k] < c.displayLabel.length) out.push(ranges[k], Math.min(ranges[k + 1], c.displayLabel.length))
        return out
      },
    }
  }
}

/* ---- Editor ------------------------------------------------------------- */

/** The smallest single replacement turning a into b, so the cursor survives an outside edit. */
function diff(a: string, b: string) {
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) endA--, endB--
  return { from: start, to: endA, insert: b.slice(start, endB) }
}

const external = Transaction.userEvent.of('noodle.external')

export function createEditor(parent: HTMLElement, props: RefObject<EngineProps>): EditorHandle {
  const p = props.current
  const lang = new Compartment()
  const readOnly = new Compartment()
  const gutter = new Compartment()
  const wrap = new Compartment()
  const attrs = new Compartment()
  const hint = new Compartment()
  let applied = { language: p.language ?? 'plain', tokenize: p.tokenize }

  const langExt = (name: CodeLanguage, tokenize?: CodeTokenizer): Extension => [
    streamLanguage(name, tokenize),
    indentUnit.of(INDENT[name]),
    indentation(name),
  ]
  const readOnlyExt = (ro: boolean) => EditorState.readOnly.of(ro)
  const attrExt = (q: EngineProps) =>
    EditorView.contentAttributes.of({
      'aria-label': q['aria-label'],
      ...(q.tabStop === false && { tabindex: '-1' }),
      'aria-multiline': 'true',
      ...(q['aria-describedby'] && { 'aria-describedby': q['aria-describedby'] }),
      ...(q.readOnly && { 'aria-readonly': 'true' }),
    })

  const runKeys = Prec.high(
    keymap.of([
      { key: 'Shift-Enter', run: (v) => (props.current.onRun ? (props.current.onRun(v.state.doc.toString()), true) : false) },
      { key: 'Mod-Enter', run: (v) => (props.current.onRunInPlace ? (props.current.onRunInPlace(v.state.doc.toString()), true) : false) },
      { key: 'Escape', run: () => (props.current.onEscape ? (props.current.onEscape(), true) : false) },
      ...['Mod-Shift--', 'Mod-Shift-_'].map((key) => ({
        key,
        run: (v: EditorView) => {
          if (!props.current.onSplit) return false
          const doc = v.state.doc.toString()
          const at = v.state.selection.main.head
          props.current.onSplit(doc.slice(0, at).replace(/\n$/, ''), doc.slice(at).replace(/^\n/, ''))
          return true
        },
      })),
    ]),
  )
  // Escape closes the signature tooltip before it reaches onEscape.
  const sigEscape = Prec.highest(
    keymap.of([
      {
        key: 'Escape',
        run: (v) => {
          if (!v.state.field(signatureField, false)) return false
          v.dispatch({ effects: setSignature.of(null) })
          return true
        },
      },
    ]),
  )

  // Tab completes, as in Jupyter, IDEs and editors: with the list open it takes the selected item;
  // after a word character or a trigger it opens the list; anywhere else it indents.
  const tabKeys = keymap.of([
    {
      key: 'Tab',
      run: (v) => {
        const q = props.current
        if (!q.complete || !q.tabCompletes) return false
        const status = completionStatus(v.state)
        if (status === 'active') return acceptCompletion(v)
        if (status === 'pending') return true
        const sel = v.state.selection.main
        if (!sel.empty) return false
        const before = v.state.sliceDoc(Math.max(0, sel.head - 1), sel.head)
        const triggers = q.completeTriggers ?? ['.']
        if (!/[\w$]/.test(before) && !triggers.includes(before)) return false
        return startCompletion(v)
      },
    },
  ])

  const nonce = p.cspNonce ?? cspNonce()
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: p.value,
      extensions: [
        ...(nonce ? [EditorView.cspNonce.of(nonce)] : []),
        gutter.of(p.lineNumbers ? [lineNumberGutter(), highlightActiveLineGutter()] : []),
        highlightSpecialChars(),
        history(),
        drawSelection({ cursorBlinkRate: p.reducedMotion ? 0 : 1200 }),
        EditorState.allowMultipleSelections.of(false),
        indentOnInput(),
        syntaxHighlighting(highlight),
        bracketMatching(),
        closeBrackets(),
        autocompletion({ override: [completionSource(props)], icons: true, closeOnBlur: true }),
        highlightActiveLine(),
        highlightSelectionMatches(),
        search({ top: true }),
        signatureField,
        signaturePlugin(props),
        sigEscape,
        runKeys,
        tabKeys,
        keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...completionKeymap, indentWithTab]),
        lang.of(langExt(applied.language, applied.tokenize)),
        readOnly.of(readOnlyExt(!!p.readOnly)),
        wrap.of(p.lineWrapping ? EditorView.lineWrapping : []),
        attrs.of(attrExt(p)),
        hint.of(p.placeholder ? placeholderExt(p.placeholder) : []),
        theme,
        EditorView.updateListener.of((u) => {
          if (u.docChanged && !u.transactions.every((t) => t.isUserEvent('noodle.external'))) props.current.onChange?.(u.state.doc.toString())
        }),
      ],
    }),
  })

  let last = { ...p }
  function sync() {
    const q = props.current
    const effects: StateEffect<unknown>[] = []
    const language = q.language ?? 'plain'
    if (language !== applied.language || q.tokenize !== applied.tokenize) {
      applied = { language, tokenize: q.tokenize }
      effects.push(lang.reconfigure(langExt(language, q.tokenize)))
    }
    if (!!q.readOnly !== !!last.readOnly) effects.push(readOnly.reconfigure(readOnlyExt(!!q.readOnly)))
    if (q.lineNumbers !== last.lineNumbers) effects.push(gutter.reconfigure(q.lineNumbers ? [lineNumberGutter(), highlightActiveLineGutter()] : []))
    if (!!q.lineWrapping !== !!last.lineWrapping) effects.push(wrap.reconfigure(q.lineWrapping ? EditorView.lineWrapping : []))
    if (q['aria-label'] !== last['aria-label'] || q['aria-describedby'] !== last['aria-describedby'] || !!q.readOnly !== !!last.readOnly || q.tabStop !== last.tabStop) effects.push(attrs.reconfigure(attrExt(q)))
    if (q.placeholder !== last.placeholder) effects.push(hint.reconfigure(q.placeholder ? placeholderExt(q.placeholder) : []))
    last = { ...q }
    const doc = view.state.doc.toString()
    const changes = q.value !== doc ? diff(doc, q.value) : undefined
    if (effects.length || changes) {
      view.dispatch({ changes, effects, annotations: changes ? [external, Transaction.addToHistory.of(false)] : [] })
    }
  }

  const clamp = (n: number) => Math.max(0, Math.min(view.state.doc.length, n))
  const api: CodeEditorHandle = {
    focus: () => view.focus(),
    getSelection() {
      const { from, to } = view.state.selection.main
      return { from, to, text: view.state.sliceDoc(from, to) }
    },
    setSelection(from, to = from) {
      view.dispatch({ selection: { anchor: clamp(from), head: clamp(to) }, scrollIntoView: true })
    },
    replaceSelection(text, select) {
      if (view.state.readOnly) return
      const { from, to } = view.state.selection.main
      view.dispatch({
        changes: { from, to, insert: text },
        selection: select ? { anchor: from + select.from, head: from + select.to } : { anchor: from + text.length },
        userEvent: 'input.format',
        scrollIntoView: true,
      })
    },
    insertBlock(text, select) {
      if (view.state.readOnly) return
      const { doc } = view.state
      const { from, to } = view.state.selection.main
      // Markdown blocks need a blank line between them and the text around.
      const before = doc.sliceString(Math.max(0, from - 2), from)
      const after = doc.sliceString(to, to + 2)
      const pre = from === 0 || before === '\n\n' || (from === 1 && before === '\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
      const post = to === doc.length ? '\n' : after === '\n\n' ? '' : after.startsWith('\n') ? '\n' : '\n\n'
      const start = from + pre.length
      view.dispatch({
        changes: { from, to, insert: pre + text + post },
        selection: select ? { anchor: start + select.from, head: start + select.to } : { anchor: start + text.length },
        userEvent: 'input.format',
        scrollIntoView: true,
      })
    },
  }

  return { view, api, sync, destroy: () => view.destroy() }
}
