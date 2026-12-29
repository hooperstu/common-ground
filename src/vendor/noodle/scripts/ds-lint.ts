/**
 * Design-system lint: enforces the rules in src/ds/README.md that a type
 * checker can't. Runs in every `npm run check` and `npm run build`.
 *
 *   npm run ds:lint
 *
 * Projects that vendor the design system run it over their own code:
 *
 *   node path/to/ds-lint.ts --root <project root> --src <source dir> --ds <design system dir>
 *
 * --root defaults to this script's parent folder, --src to "src", --ds to
 * "src/ds" (both relative to --root). The design system's own folder may use
 * Base UI directly and its tokens/ and generated/ folders hold raw values.
 *
 * Silence a line, with a reason, by putting either on it or on the line above:
 *
 *   // ds-lint-ignore: <reason>              (on the line itself)
 *   // ds-lint-ignore-next-line: <reason>    (on the line above; in JSX, {/* ds-lint-ignore-next-line: … *\/})
 *
 * Every ignore and its reason is listed in the evidence file, so they stay visible.
 */
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : undefined
}
const ROOT = resolve(arg('root') ?? new URL('..', import.meta.url).pathname)
const SRC = join(ROOT, arg('src') ?? 'src')
const DS = (arg('ds') ?? 'src/ds').replace(/\/$/, '') + '/'

/** Token sources and generated output are where raw values are supposed to live. */
const EXEMPT = [`${DS}tokens/`, `${DS}generated/`]

const PALETTE = 'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white'
const COLOUR_UTIL = 'bg|text|border|border-[trblxy]|ring|ring-offset|fill|stroke|outline|from|to|via|divide|decoration|accent|caret|placeholder'

type Rule = {
  id: string
  level: 'error' | 'warn'
  /** A pattern, or a function returning the first bad match on a line (index and text), or null. */
  test: RegExp | ((line: string) => { index: number; text: string } | null)
  /** Only lint files matching this. */
  files?: RegExp
  /** Skip files matching this. */
  skip?: RegExp
  message: string
}

/** A rule that needs the whole file (comments stripped), not one line. Returns every bad spot. */
type FileRule = Omit<Rule, 'test'> & { scan: (src: string) => { index: number; text: string }[] }

/**
 * Primary buttons, per region (FB-140). Noodle's Button guidance: primary is
 * the one main action of a page, panel, dialog or toolbar; row actions are
 * never primary. This reads JSX tags with a pattern, not a parser, so it
 * misses some spots (a tag with very deeply nested props, buttons drawn in a
 * loop, a page built from parts in other files) and never guesses beyond them.
 *
 * - A region is one of REGIONS below. Its own props (footer, actions) are inside it.
 * - A dialog's `trigger` sits on the page, so it counts in the region around the dialog.
 * - Inside a table column's `cell:` a primary button is always wrong.
 */
const REGIONS = /^(?:Page|PageHeader|StandalonePage|Panel|Card|Dialog|ConfirmDialog|Drawer|Sheet|Popover|Form|Toolbar|Callout)$/
const TRIGGER_OWNERS = /^(?:Dialog|ConfirmDialog|Drawer|Sheet|Popover)$/
const TAG = /<(\/?)([A-Z][\w.]*)((?:[^<>"'{}]|"[^"]*"|'[^']*'|\{(?:[^{}]|\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\})*\})*?)(\/?)>/g
const isPrimary = (name: string, attrs: string) =>
  /^(?:Button|IconButton)$/.test(name) && /\bintent=(?:"primary"|\{\s*'primary'\s*\})/.test(attrs) && !/\bvariant=(?:"(?:secondary|outline|minimal)"|\{\s*'(?:secondary|outline|minimal)'\s*\})/.test(attrs)

/** The text of `name={…}` in a tag's props, with its start offset, or null. */
function propSpan(attrs: string, name: string): [number, number] | null {
  const m = new RegExp(`\\b${name}=\\{`).exec(attrs)
  if (!m) return null
  let depth = 0
  for (let i = m.index + m[0].length - 1; i < attrs.length; i++) {
    if (attrs[i] === '{') depth++
    else if (attrs[i] === '}' && --depth === 0) return [m.index, i + 1]
  }
  return null
}

/** Character ranges of every `cell: …` in a column list, to the end of the expression. */
function cellRanges(src: string): [number, number][] {
  const out: [number, number][] = []
  for (const c of src.matchAll(/\bcell\s*:/g)) {
    let depth = 0
    let started = false
    let i = c.index! + c[0].length
    for (; i < src.length; i++) {
      const ch = src[i]
      if ('({['.includes(ch)) { depth++; started = true }
      else if (')}]'.includes(ch)) { if (depth === 0) break; depth-- }
      else if (depth === 0 && started && (ch === ',' || ch === '\n')) break
    }
    out.push([c.index!, i])
  }
  return out
}

function primaryButtons(src: string): { index: number; text: string }[] {
  const hits: { index: number; text: string }[] = []
  const cells = cellRanges(src)
  type Frame = { name: string; primaries: number[] }
  const stack: Frame[] = [{ name: '', primaries: [] }]
  // `a ? <Button…/> : <Button…/>` draws one of the two: count them once.
  const alternatives = (a: number, b: number) => /(?:\/>|<\/\w+>)\s*\)?\s*:\s*\(?\s*$/.test(src.slice(a, b))
  const close = (f: Frame) => {
    const drawn = f.primaries.filter((at, i) => i === 0 || !alternatives(f.primaries[i - 1], at))
    for (const at of drawn.slice(1)) hits.push({ index: at, text: `second primary Button in one <${f.name}>: make it variant="secondary"` })
  }
  const walk = (text: string, offset: number) => {
    TAG.lastIndex = 0
    const tags = [...text.matchAll(TAG)]
    for (const m of tags) {
      const [whole, closing, name, attrs = '', self] = m
      const at = offset + m.index!
      const base = name.split('.')[0]
      if (closing) {
        const top = stack[stack.length - 1]
        if (REGIONS.test(base) && stack.length > 1 && top.name === base) close(stack.pop()!)
        continue
      }
      const attrsAt = at + whole.indexOf(attrs)
      if (isPrimary(base, attrs)) {
        if (cells.some(([a, b]) => at > a && at < b)) hits.push({ index: at, text: 'primary Button in a table cell: row actions are never primary' })
        else stack[stack.length - 1].primaries.push(at)
      }
      if (!attrs.includes('<')) {
        if (REGIONS.test(base) && !self) stack.push({ name: base, primaries: [] })
        continue
      }
      // Props can hold JSX (footer, actions, trigger): read them too, in the right region.
      const trig = TRIGGER_OWNERS.test(base) ? propSpan(attrs, 'trigger') : null
      if (trig) walk(attrs.slice(trig[0], trig[1]), attrsAt + trig[0])
      const rest = trig ? attrs.slice(0, trig[0]) + ' '.repeat(trig[1] - trig[0]) + attrs.slice(trig[1]) : attrs
      if (REGIONS.test(base)) {
        const frame = { name: base, primaries: [] as number[] }
        stack.push(frame)
        walk(rest, attrsAt)
        if (self) close(stack.pop()!)
      } else walk(rest, attrsAt)
    }
  }
  walk(src, 0)
  return hits.sort((a, b) => a.index - b.index)
}

/**
 * Cancel buttons (FB-187). Noodle's Button guidance: Cancel, the button that
 * backs out of a dialog, form or confirmation, is always `variant="secondary"`
 * (bordered), never minimal and never solid. Finds a Button whose whole text is
 * "Cancel" and whose variant is anything else (or missing).
 */
function cancelButtons(src: string): { index: number; text: string }[] {
  const hits: { index: number; text: string }[] = []
  TAG.lastIndex = 0
  for (const m of src.matchAll(TAG)) {
    const [whole, closing, name, attrs = '', self] = m
    if (closing || self || name !== 'Button') continue
    const after = m.index! + whole.length
    if (!/^\s*Cancel\s*<\/Button>/.test(src.slice(after, after + 40))) continue
    // No variant draws secondary (FB-188), so only a variant that names another kind is wrong.
    const v = /\bvariant=(?:"([^"]*)"|\{([^}]*)\})/.exec(attrs)
    if (!v || /^(?:secondary|\s*'secondary'\s*)$/.test(v[1] ?? v[2])) continue
    hits.push({ index: m.index!, text: `Cancel Button with variant=${v[1] ?? v[2]}: make it variant="secondary"` })
  }
  return hits
}

/**
 * Button kinds (FB-188). Noodle has three: primary (`intent="primary"`),
 * secondary (`variant="secondary"`, bordered) and tertiary (`variant="minimal"`).
 * This flags the looks that are none of them, or the wrong one for the place:
 *
 * - `variant="outline"`: the old name of secondary. One name, one look.
 * - `variant="solid"` with no `intent`: a filled grey button. A pressed state is `active`.
 * - a text Button that is `minimal` outside a Toolbar: tertiary is only for
 *   icon-only buttons and buttons in a Toolbar (or a component's `toolbar` prop).
 *
 * Cancel buttons are left to `cancel-is-secondary` (FB-187). Like
 * one-primary-per-region this reads tags with a pattern, so a Button whose
 * Toolbar is in another file is flagged: silence it with a reason.
 */
const TOOLBARS = /^(?:Toolbar)$/
const ANY_TAG = new RegExp(TAG.source.replace('[A-Z][\\w.]*', '[A-Za-z][\\w.]*'), 'g')
const isToolbar = (name: string, attrs: string) => TOOLBARS.test(name) || /\brole="(?:toolbar|menubar)"/.test(attrs)
const variantValues = (attrs: string): string[] => {
  const lit = /\bvariant="([a-z]+)"/.exec(attrs)
  if (lit) return [lit[1]]
  const span = propSpan(attrs, 'variant')
  if (!span) return []
  return [...attrs.slice(span[0], span[1]).matchAll(/'([a-z]+)'|"([a-z]+)"/g)].map((m) => m[1] ?? m[2])
}

function buttonKinds(src: string): { index: number; text: string }[] {
  const hits: { index: number; text: string }[] = []
  /** Every open element, with whether it is (or is inside) a toolbar. */
  const walk = (text: string, offset: number, inToolbar: boolean) => {
    const open: { name: string; bar: boolean }[] = []
    const here = () => inToolbar || open.some((o) => o.bar)
    for (const m of text.matchAll(new RegExp(ANY_TAG.source, 'g'))) {
      const [whole, closing, name, attrs = '', self] = m
      const at = offset + m.index!
      const base = name.split('.')[0]
      if (closing) {
        const i = open.map((o) => o.name).lastIndexOf(name)
        if (i >= 0) open.length = i
        continue
      }
      const bar = isToolbar(base, attrs)
      if (base === 'Button' || base === 'IconButton') {
        const values = variantValues(attrs)
        const after = self ? '' : text.slice(m.index! + whole.length)
        const label = self ? '' : (/^([^<]*)<\/Button>/.exec(after)?.[1] ?? '').trim()
        const cancel = /^Cancel$/.test(label) || /\bchildren="Cancel"/.test(attrs)
        if (values.includes('outline')) hits.push({ index: at, text: 'variant="outline" is retired: use variant="secondary"' })
        if (base === 'Button' && values.includes('solid') && !/\bintent=/.test(attrs)) hits.push({ index: at, text: 'solid Button with no intent is filled grey: use intent="primary", variant="secondary", or active for a pressed state' })
        const hasText = base === 'Button' && (!self || /\bchildren=/.test(attrs))
        if (hasText && values.includes('minimal') && !here() && !cancel) hits.push({ index: at, text: 'text Button with variant="minimal" outside a Toolbar: use variant="secondary"' })
      }
      if (attrs.includes('<')) {
        // Props can hold JSX (actions, trigger, footer). A `toolbar` prop holds a toolbar.
        const attrsAt = at + whole.indexOf(attrs)
        const tb = propSpan(attrs, 'toolbar')
        if (tb) walk(attrs.slice(tb[0], tb[1]), attrsAt + tb[0], true)
        const rest = tb ? attrs.slice(0, tb[0]) + ' '.repeat(tb[1] - tb[0]) + attrs.slice(tb[1]) : attrs
        walk(rest, attrsAt, here() || bar)
      }
      if (!self) open.push({ name, bar })
    }
  }
  walk(src, 0, false)
  return hits.sort((a, b) => a.index - b.index)
}

/**
 * FB-205: a list's search box and filters sit in the strip above the list (Table search/toolbar,
 * ListToolbar), never in a header's `actions`. Finds inputs inside the actions of a Page,
 * PageHeader, StandalonePage, Panel or PanelHeader. SegmentedControl and ToggleGroup are left
 * alone: in a header they are view toggles. A control there that really is not a filter (a
 * person to add) carries `ds-lint-ignore` with the reason.
 */
const HEADER_OWNERS = /^(?:Page|PageHeader|StandalonePage|Panel|PanelHeader)$/
const LIST_CONTROL = /<(TextInput|Select|Combobox|DateInput|QueryBar)\b/g
/**
 * An overlay a header button opens (Dialog, Drawer, Popover, Menu, ConfirmDialog) is not the
 * header: a form inside it, such as a New workspace dialog's name field, is no list filter
 * (CAT, FB-272). Blanks each overlay's element, children and props included, keeping offsets.
 */
const OVERLAY = /^(?:Dialog|ConfirmDialog|Drawer|Popover|Menu)$/
function withoutOverlays(text: string): string {
  let out = text
  const open: { name: string; start: number }[] = []
  for (const m of text.matchAll(new RegExp(TAG.source, 'g'))) {
    const [whole, closing, name, , self] = m
    const start = m.index!
    if (!closing && OVERLAY.test(name)) {
      if (self) out = out.slice(0, start) + ' '.repeat(whole.length) + out.slice(start + whole.length)
      else open.push({ name, start })
    } else if (closing && open.length && open[open.length - 1].name === name) {
      const o = open.pop()!
      if (!open.length) out = out.slice(0, o.start) + ' '.repeat(start + whole.length - o.start) + out.slice(start + whole.length)
    }
  }
  return out
}
function listControlsInHeader(src: string): { index: number; text: string }[] {
  const hits: { index: number; text: string }[] = []
  TAG.lastIndex = 0
  for (const m of src.matchAll(TAG)) {
    const [whole, closing, name, attrs = ''] = m
    if (closing || !HEADER_OWNERS.test(name) || !attrs.includes('actions=')) continue
    const span = propSpan(attrs, 'actions')
    if (!span) continue
    const at = m.index! + whole.indexOf(attrs) + span[0]
    for (const c of withoutOverlays(attrs.slice(span[0], span[1])).matchAll(LIST_CONTROL)) {
      hits.push({ index: at + c.index!, text: `<${c[1]}> in the actions of <${name}>: search and filters go in the strip above the list (Table search/toolbar, or ListToolbar)` })
    }
  }
  return hits
}

/**
 * Every table column has a visible label (Stuart, 21 Dec 2026: "Unlabelled columns must NEVER BE
 * ALLOWED ANYWHERE", FB-242). A column `header` that is empty, null, or text only a screen reader
 * gets (VisuallyHidden, sr-only) is an error. Row actions are headed "Actions".
 */
const UNLABELLED = /\bheader:\s*(?:''|""|``|null\b|undefined\b|<VisuallyHidden\b|<span className="sr-only")/g
function unlabelledColumns(src: string): { index: number; text: string }[] {
  return [...src.matchAll(UNLABELLED)].map((m) => ({ index: m.index!, text: `a table column with no visible header (${m[0].replace(/^header:\s*/, '')}): name it ("Actions" for row actions)` }))
}

/**
 * Whatever opens a page is a link (FB-273, FB-294): a Table or DataGrid row through
 * `rowHref`, a menu item, record or notification through `href`. A click handler that calls the router has no address and no new tab.
 */
const ROUTES = /\bnavigate\(|\blocation\.(?:assign|replace)\(|\blocation(?:\.(?:href|hash))?\s*=(?!=)|\brouter\.(?:push|replace)\(/
/** Labels of buttons that navigate but do start or end something: they stay buttons (Button guidance). */
const STARTS = /^\s*(?:New|Make|Create|Copy|Cancel|Discard|Sign|Download|Export|Continue with)\b/
/** A handler that only goes to a page. One that does something first (deletes, then leaves) is an action. */
const ONLY_ROUTES = new RegExp(`^on\\w+=\\{\\s*(?:\\([^()]*\\)|\\w+)\\s*=>\\s*[({]?\\s*(?:void\\s+)?(?:${ROUTES.source})`)
function pageLinks(src: string): { index: number; text: string }[] {
  const hits: { index: number; text: string }[] = []
  // The prop itself, not the tag: a Table's columns nest too deep for TAG, and generics (<Table<Row> …>) hide it.
  for (const m of src.matchAll(/\b(onRowClick|onActivate|onOpen)=\{|<MenuItem\b[^>]*?\bonClick=\{/g)) {
    const prop = m[1] ?? 'onClick'
    const at = m.index! + m[0].length - prop.length - 2
    const span = propSpan(src.slice(at), prop)
    if (!span) continue
    const handler = src.slice(at, at + span[1])
    if (!(prop === 'onClick' ? ONLY_ROUTES : ROUTES).test(handler)) continue
    if (prop === 'onOpen' && /\.href\b/.test(handler)) continue // the item has its address already (TemplateGallery)
    const fix = prop === 'onClick' ? 'href' : prop === 'onOpen' ? "the schema's or the item's href" : 'rowHref'
    hits.push({ index: at, text: `${prop === 'onClick' ? '<MenuItem onClick>' : prop} goes to another page: use ${fix}, so it is a link` })
  }
  // A Button that only opens a page (FB-295). One that starts or cancels something is an action, and stays a Button.
  // Each is read from its own start: a scan of TAG would swallow the ones inside another tag's props (Page actions).
  for (const start of src.matchAll(/<(?:Button|IconButton)\b/g)) {
    const m = new RegExp(TAG.source).exec(src.slice(start.index))
    if (!m || m.index !== 0) continue
    const [whole, , name, attrs, self] = m
    const span = propSpan(attrs, 'onClick')
    if (!span) continue
    if (!ONLY_ROUTES.test(attrs.slice(...span).replace(/\w+\.stopPropagation\(\);\s*/, ''))) continue
    const label = self ? (/\b(?:aria-label|label|children)=\{?["'`]([^"'`]*)/.exec(attrs)?.[1] ?? '') : src.slice(start.index + whole.length)
    // A download fetches a file, it does not open a page, whatever its label ("PDF").
    if (STARTS.test(label) || /\bicon=\{\w*Download\w*\}/.test(attrs)) continue
    hits.push({ index: start.index, text: `<${name} onClick> goes to another page: use a Link (crumbs for going back)` })
  }
  return hits
}

/**
 * FB-290: a Panel's header names the view and never counts its rows, in the title or in the
 * actions; the rows already show how many there are. Finds a count drawn in either: a number
 * put into the title's text ("${rows.length} assets", "{total} rows"), "12 of 40" or "(3)" typed
 * out, or a count drawn as text or a Tag in the actions. A count on a control (a Button's or
 * Toggle's own label) and anything in a dialog the header opens are left alone. Like the other
 * rules it reads patterns, so a title built in a variable first is not seen.
 */
const COUNTED_HEADERS = /^(?:Panel|PanelHeader|PageSection)$/
const COUNT_VALUE = /\.(?:length|size)\b|\b(?:count|counts|total|totals)\b|\bnum\(|\.toLocaleString\(/
const COUNT_TYPED = /\b\d[\d,]* of \d[\d,]*\b|\(\d[\d,]*\)/
const HEADER_CONTROL = /<(Button|IconButton|Toggle|SegmentedControl|ToggleGroup|MenuItem)\b(?:(?!<\/\1>)[\s\S])*?<\/\1>/g
/** The text with every prop value (`x={…}`) blanked, keeping offsets: a value there is not text in the header. */
function withoutProps(text: string): string {
  let out = text
  for (const m of text.matchAll(/(?<=\w)=\{/g)) {
    if (out[m.index!] === ' ') continue // inside one already blanked
    let depth = 0
    let i = m.index! + 1
    for (; i < text.length; i++) {
      if (text[i] === '{') depth++
      else if (text[i] === '}' && --depth === 0) break
    }
    out = out.slice(0, m.index!) + text.slice(m.index!, i + 1).replace(/[^\n]/g, ' ') + out.slice(i + 1)
  }
  return out
}
/** Every `{…}` drawn as text and every `${…}` in a template: its start and its expression. Props are skipped. */
function drawnValues(source: string, templates: boolean): { index: number; expr: string }[] {
  const text = withoutProps(source)
  const out: { index: number; expr: string }[] = []
  for (const m of text.matchAll(templates ? /\$?\{/g : /(?<!\$)\{/g)) {
    let depth = 0
    let i = m.index! + m[0].length - 1
    const from = i + 1
    for (; i < text.length; i++) {
      if (text[i] === '{') depth++
      else if (text[i] === '}' && --depth === 0) break
    }
    // Only the value itself: not a choice between values, a list being drawn, or markup.
    const expr = text.slice(from, i).trim()
    if (expr && !/[?<]|=>|&&|\|\|/.test(expr)) out.push({ index: m.index!, expr })
  }
  return out
}
function panelCounts(src: string): { index: number; text: string }[] {
  const hits: { index: number; text: string }[] = []
  const walk = (text: string, offset: number) => {
    for (const m of text.matchAll(new RegExp(TAG.source, 'g'))) {
      const [whole, closing, name, attrs = ''] = m
      if (closing) continue
      const attrsAt = offset + m.index! + whole.indexOf(attrs)
      if (COUNTED_HEADERS.test(name)) {
        const typed = /\btitle="([^"]*)"/.exec(attrs)
        if (typed && COUNT_TYPED.test(typed[1])) hits.push({ index: attrsAt + typed.index, text: `a count in the title of <${name}> ("${typed[1]}")` })
        for (const prop of ['title', 'actions'] as const) {
          const span = propSpan(attrs, prop)
          if (!span) continue
          const start = span[0] + prop.length + 2
          const blank = (s: string) => s.replace(/[^\n]/g, ' ')
          const value = prop === 'title' ? attrs.slice(start, span[1] - 1) : withoutOverlays(attrs.slice(start, span[1] - 1)).replace(HEADER_CONTROL, blank)
          const bare = value.trim()
          const direct = !/[?<`]|=>|&&|\|\|/.test(bare) && COUNT_VALUE.test(bare)
          const drawn = drawnValues(value, prop === 'title').find((v) => COUNT_VALUE.test(v.expr))
          const literal = prop === 'title' ? COUNT_TYPED.exec(value) : null
          if (direct || drawn || literal) hits.push({ index: attrsAt + start + (drawn?.index ?? literal?.index ?? 0), text: `a count in the ${prop} of <${name}> (${(drawn?.expr ?? literal?.[0] ?? bare).replace(/\s+/g, ' ').slice(0, 60)})` })
        }
      }
      if (attrs.includes('<')) walk(attrs, attrsAt)
    }
  }
  walk(src, 0)
  return hits
}

/**
 * A coloured Tag is a status (Status vocabulary, FB-281): success, warning and danger say how a
 * thing is doing, so the tag needs its icon and the vocabulary's look, which StatusTag and
 * SeverityTag give. Flags a <Tag> with no `icon` whose intent is one of those, or is worked out in
 * the page from anything but neutral literals (statusIntent(x), INTENT[x]). Left alone: a tag with
 * its own icon, `variant="solid"` (counts), and an intent the caller's data carries (`item.intent`).
 */
const NEUTRAL_INTENT = /^(?:none|primary|info)$/
function colouredTags(src: string): { index: number; text: string }[] {
  const hits: { index: number; text: string }[] = []
  for (const m of src.matchAll(/<Tag(?=[\s>])/g)) {
    let depth = 0
    let end = m.index!
    while (end < src.length && !(src[end] === '>' && depth === 0)) {
      if (src[end] === '{') depth++
      else if (src[end] === '}') depth--
      end++
    }
    const attrs = src.slice(m.index!, end)
    if (/\sicon=/.test(attrs) || /\svariant="solid"/.test(attrs)) continue
    const lit = /\sintent="([a-z]+)"/.exec(attrs)?.[1]
    const span = lit ? null : propSpan(attrs, 'intent')
    if (!lit && !span) continue
    if (lit && NEUTRAL_INTENT.test(lit)) continue
    if (span) {
      const expr = attrs.slice(span[0], span[1]).replace(/^intent=\{\s*|\s*\}$/g, '')
      if (/^[\w$.?]+\.intent$/.test(expr)) continue
      const results = expr.includes('?') ? expr.slice(expr.indexOf('?')) : expr
      const words = [...results.matchAll(/'([a-z]+)'/g)].map((w) => w[1])
      if (words.length && words.every((w) => NEUTRAL_INTENT.test(w)) && !/[\w$]+[([]/.test(results)) continue
    }
    hits.push({ index: m.index!, text: `<Tag intent=${lit ? `"${lit}"` : '{…}'}> with no icon: a status is a <StatusTag status="…" />` })
  }
  return hits
}

/** The plain text of `name="…"`, `name={'…'}` or `name={`…`}` in a tag's props; null when it is anything else. */
function textProp(attrs: string, name: string): { text: string; at: number } | null {
  const m = new RegExp(`(?<![\\w-])${name}=(?:"([^"]*)"|\\{\\s*(?:'((?:[^'\\\\]|\\\\.)*)'|"([^"]*)"|\`([^\`]*)\`)\\s*\\})`).exec(attrs)
  return m && { text: m[1] ?? m[2] ?? m[3] ?? m[4] ?? '', at: m.index }
}
/** Sentences in a run of text: ends followed by a space and a capital, or the end of the text. */
const sentences = (s: string) => s.trim().replace(/[.!?]+$/, '').split(/[.!?]\s+(?=[A-Z])/).length

/**
 * How much text a page may carry (FB-133): a subtitle is one sentence of about
 * 60 characters, an empty state's description one or two of about 100. The
 * limits here leave a little room, so a finding is always worth fixing. Reads
 * literal text only: a string from a variable passes.
 */
const SUBTITLE_MAX = 80
const EMPTY_MAX = 130
function textLimits(src: string): { index: number; text: string }[] {
  const hits: { index: number; text: string }[] = []
  for (const m of src.matchAll(TAG)) {
    const [, closing, name, attrs = ''] = m
    if (closing) continue
    const attrsAt = m.index! + 1 + name.length
    const check = (prop: string, max: number, most: number) => {
      const t = textProp(attrs, prop)
      if (!t) return
      const n = sentences(t.text)
      if (t.text.length > max || n > most) hits.push({ index: attrsAt + t.at, text: `${name} ${prop}: ${t.text.length} characters, ${n} sentence${n === 1 ? '' : 's'}` })
    }
    if (/^(?:Page|PageHeader|StandalonePage)$/.test(name)) check('subtitle', SUBTITLE_MAX, 1)
    if (name === 'NonIdealState') check('description', EMPTY_MAX, 2)
  }
  return hits
}

/** Runs of on-screen text of three sentences or more, over 200 characters: an explanation, which belongs in help (FB-133). */
function longText(src: string): { index: number; text: string }[] {
  const hits: { index: number; text: string }[] = []
  for (const m of src.matchAll(/(?<==?>|["'}\w/]>)([^<>{}]{200,})(?=<)/g)) {
    const text = m[1].replace(/\s+/g, ' ').trim()
    if (text.length < 200 || /[;=]|=>/.test(text) || sentences(text) < 3) continue
    hits.push({ index: m.index! + (m[1].length - m[1].trimStart().length), text: `${text.slice(0, 60)}… (${text.length} characters)` })
  }
  return hits
}

/** Noodle's components, by name, from the design system's own index. */
const DS_COMPONENTS = new Set<string>()
try {
  for (const m of readFileSync(join(ROOT, `${DS}index.ts`), 'utf8').matchAll(/export \{([^}]*)\}/g))
    for (const part of m[1].split(',')) {
      const name = part.trim()
      if (!name.startsWith('type ') && /^[A-Z][a-z]\w*$/.test(name)) DS_COMPONENTS.add(name)
    }
} catch { /* no index: nothing to look for */ }
/** Components that draw content, so they sit well among styled HTML. */
const CONTENT_PARTS = new Set(['Markdown', 'SafeHtml', 'Image', 'Link', 'Frame', 'Chart', 'ChartFigure'])

/**
 * Noodle components under the content style (FB-137). `noodle-content` styles
 * bare table, input, list and heading tags, so it restyles any component put
 * inside it. Finds components inside an element whose class list says
 * noodle-content, or in a DocumentFrame without contentStyle={false}. Sees one
 * file's JSX only.
 */
function componentsInContent(src: string): { index: number; text: string }[] {
  const hits: { index: number; text: string }[] = []
  const open: { name: string; content: boolean }[] = []
  for (const m of src.matchAll(ANY_TAG)) {
    const [, closing, name, attrs = '', self] = m
    if (closing) {
      const at = open.map((o) => o.name).lastIndexOf(name)
      if (at >= 0) open.length = at
      continue
    }
    if (open.some((o) => o.content) && DS_COMPONENTS.has(name) && !CONTENT_PARTS.has(name)) hits.push({ index: m.index!, text: `<${name}> inside the content style` })
    if (self) continue
    const content = /\bclassName=(?:"[^"]*\bnoodle-content\b|\{[^}]*['"`\s]noodle-content\b)/.test(attrs) || (name === 'DocumentFrame' && !/\bcontentStyle=\{/.test(attrs))
    open.push({ name, content })
  }
  return hits
}

/**
 * A List straight inside a Panel with no inset (FB-317): a List has none of its own, so its labels
 * touch the panel's edge. Passes with `padded`, with padding in the Panel's `bodyClassName`, or with
 * padding on the List. Sees a List that is the Panel's first child, written there or behind a condition.
 */
const HAS_PADDING = /(?:^|[\s"'`:])p[xl]?-(?!0\b)/
function flushLists(src: string): { index: number; text: string }[] {
  const hits: { index: number; text: string }[] = []
  for (const m of src.matchAll(new RegExp(TAG.source, 'g'))) {
    const [whole, closing, name, attrs = '', self] = m
    if (closing || self || name !== 'Panel') continue
    if (/(?:^|\s)padded(?=\s|$|=\{(?!false\}))/.test(attrs) || HAS_PADDING.test(/\bbodyClassName=("[^"]*"|\{[^}]*\})/.exec(attrs)?.[1] ?? '')) continue
    const after = m.index! + whole.length
    const child = /^\s*(?:\{[^<>{}]*(?:&&|\?)\s*\(?\s*)?<(?:List|PropertyList)(?=[\s/>])/.exec(src.slice(after, after + 400))
    if (!child) continue
    const at = after + child[0].lastIndexOf('<')
    const tag = new RegExp(TAG.source, 'y')
    tag.lastIndex = at
    if (HAS_PADDING.test(/\bclassName=("[^"]*"|\{[^}]*\})/.exec(tag.exec(src)?.[3] ?? '')?.[1] ?? '')) continue
    hits.push({ index: at, text: '<List> straight inside a <Panel> with no `padded`' })
  }
  return hits
}

const FILE_RULES: FileRule[] = [
  {
    id: 'panel-padding',
    level: 'error',
    scan: flushLists,
    files: /\.tsx$/,
    skip: /\/__tests__\//,
    message: 'A List has no inset of its own, so it touches the panel\'s edge. Give the Panel `padded` (Panel guidance, FB-317). A Table, Collection, chart or map needs none.',
  },
  {
    id: 'text-limits',
    level: 'error',
    scan: textLimits,
    files: /\.tsx$/,
    skip: /\/__tests__\//,
    message: 'A subtitle is one sentence of about 60 characters, or left out; an empty state\'s description is one or two short sentences, about 100 characters, saying what to do (Page and NonIdealState guidance, FB-133). Explanations go in the help pages.',
  },
  {
    id: 'long-text',
    level: 'warn',
    scan: longText,
    files: /\.tsx$/,
    // The docs site is prose.
    skip: /\/__tests__\/|^src\/design\//,
    message: 'A long run of text on a screen. If it explains how the product works, move it to the help pages (Page guidance, FB-133).',
  },
  {
    id: 'component-in-content-style',
    level: 'error',
    scan: componentsInContent,
    files: /\.tsx$/,
    skip: /\/__tests__\//,
    message: 'noodle-content is for plain HTML: it restyles Noodle components inside it (Content style, FB-137). Put it on the HTML only, or give DocumentFrame contentStyle={false}.',
  },
  {
    id: 'page-link',
    level: 'error',
    scan: pageLinks,
    files: /\.tsx$/,
    skip: /\/__tests__\//,
    message: 'What opens a page is a link (Button, Table and Menu guidance, FB-273, FB-294, FB-295): Link in place of a Button, rowHref on Table and DataGrid, href on MenuItem, records and items. onRowClick, onActivate and onOpen open in place.',
  },
  {
    id: 'status-tag',
    level: 'error',
    scan: colouredTags,
    files: /\.tsx$/,
    skip: /\/__tests__\//,
    message: 'A success, warning or danger Tag is a status: use StatusTag (or SeverityTag, or RagTag for a red, amber or green rating), so it has its icon and the vocabulary\'s look (Status vocabulary, FB-281). `label` narrows the word.',
  },
  {
    id: 'panel-count',
    level: 'error',
    scan: panelCounts,
    files: /\.tsx$/,
    skip: /\/__tests__\//,
    message: 'A Panel header names the view and never counts its rows (Panel guidance, README rule 14, FB-290). Use a plain noun title; when a list is cut short, say so under it ("Showing 100 of 2,400 rows"); a figure people act on is a Stat.',
  },
  {
    id: 'column-label',
    level: 'error',
    scan: unlabelledColumns,
    files: /\.tsx?$/,
    skip: /\/__tests__\//,
    message: 'Every table column has a visible header (Table guidance, FB-242). Row actions are headed "Actions"; a column is never headed by nothing or by screen-reader-only text.',
  },
  {
    id: 'button-kind',
    level: 'error',
    scan: buttonKinds,
    files: /\.tsx$/,
    skip: /\/__tests__\//,
    message: 'Buttons come in three kinds (Button guidance, FB-188): intent="primary" (one per region), variant="secondary" (bordered: every other text button), variant="minimal" (icon-only buttons and buttons in a Toolbar only).',
  },
  {
    id: 'one-primary-per-region',
    level: 'error',
    scan: primaryButtons,
    files: /\.tsx$/,
    skip: /\/__tests__\//,
    message: 'One primary action per page, panel, dialog or toolbar, and none in table rows (Button guidance). Use variant="secondary" or "minimal".',
  },
  {
    id: 'cancel-is-secondary',
    level: 'error',
    scan: cancelButtons,
    files: /\.tsx$/,
    skip: /\/__tests__\//,
    message: 'Cancel is always variant="secondary" (bordered), never minimal or solid (Button guidance, FB-187).',
  },
  {
    id: 'list-controls-in-header',
    level: 'error',
    scan: listControlsInHeader,
    files: /\.tsx$/,
    skip: /\/__tests__\//,
    message: 'Search left, filters right, in the strip above the list (README rule 12, FB-205). Use Table search and toolbar, or ListToolbar; never a header\'s actions.',
  },
]

/**
 * Colour tokens Tailwind knows: every --color-* in the design system's
 * generated tokens.css and base.css (so a vendored copy checks against its own).
 */
function colourTokens(): Set<string> {
  const names = new Set(['transparent', 'current', 'inherit'])
  for (const f of [`${DS}generated/tokens.css`, `${DS}base.css`]) {
    let text = ''
    try { text = readFileSync(join(ROOT, f), 'utf8') } catch { continue }
    for (const m of text.matchAll(/--color-([a-z0-9-]+)\s*:/g)) names.add(m[1])
  }
  return names
}
const COLOURS = colourTokens()

/** Font-size tokens (--text-md, --text-3xs…): text-md is a size, not an unknown colour. */
const TEXT_SIZES = new Set<string>()
for (const f of [`${DS}generated/tokens.css`, `${DS}base.css`]) {
  try { for (const m of readFileSync(join(ROOT, f), 'utf8').matchAll(/--text-([a-z0-9]+)\s*:/g)) TEXT_SIZES.add(m[1]) } catch { /* not there */ }
}

/** The non-colour values of the colour utilities (sizes, widths, styles, alignment…). */
const NOT_COLOUR: Record<string, RegExp> = {
  text: /^(?:\d?xs|sm|base|lg|\d?xl|left|center|right|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip)$/,
  bg: /^(?:none|fixed|local|scroll|clip-.+|origin-.+|repeat.*|no-repeat|cover|contain|auto|center|top|bottom|left|right|(?:left|right)-(?:top|bottom)|blend-.+|linear-.+|radial.*|conic.*|gradient-.+|size-.+|position-.+)$/,
  border: /^(?:\d+|[trblxyse](?:-\d+)?|solid|dashed|dotted|double|hidden|none|collapse|separate|spacing.*)$/,
  ring: /^(?:\d+|inset|offset-\d+)$/,
  'ring-offset': /^\d+$/,
  outline: /^(?:\d+|none|hidden|solid|dashed|dotted|double|offset-.+)$/,
  fill: /^none$/,
  stroke: /^(?:\d+|none)$/,
  divide: /^(?:x|y|x-\d+|y-\d+|x-reverse|y-reverse|solid|dashed|dotted|double|none)$/,
  decoration: /^(?:solid|double|dotted|dashed|wavy|auto|from-font|\d+|clone|slice)$/,
  accent: /^auto$/,
  caret: /^auto$/,
  from: /^\d+%$/, to: /^\d+%$/, via: /^\d+%$/,
}
const BORDER_SIDE = /^border-[trblxyse]$/

/** A colour utility whose value is not a colour token (border-border, text-muted, bg-accent…). */
function unknownColourClass(line: string): { index: number; text: string } | null {
  // Only inside string literals: class lists live there, prose about classes doesn't.
  for (const lit of line.matchAll(/(["'`])((?:(?!\1)[^\\]|\\.)*)\1/g)) {
    const body = lit[2]
    // A one-word string is a class list only beside className/clsx (else a slug like 'text-input').
    if (!/\s/.test(body.trim()) && !/class(?:Name)?\s*=|clsx\(|\bcn\(/.test(line)) continue
    // Prose, not a class list: a capitalised word, or punctuation followed by a space.
    if (/(?:^|\s)[A-Z][a-z]|[,;.?!:]\s/.test(body)) continue
    let offset = lit.index! + 1
    for (const word of body.split(/(\s+)/)) {
      const at = offset
      offset += word.length
      if (!word || /\s/.test(word)) continue
      const cls = word.replace(/^.*:(?![^[(]*[\])])/, '').replace(/^!|!$/g, '').replace(/^-/, '')
      const m = /^(text|bg|border(?:-[trblxyse])?|ring-offset|ring|outline|fill|stroke|divide|decoration|accent|caret|from|to|via)-(.+)$/.exec(cls)
      if (!m) continue
      const value = m[2].replace(/\/(?:\d+|\[[^\]]+\]|\([^)]+\))$/, '')
      if (/^[[(]/.test(value)) continue // arbitrary values: no-raw-colour checks those
      const kind = BORDER_SIDE.test(m[1]) ? 'border' : m[1]
      if (NOT_COLOUR[kind]?.test(value)) continue
      if (COLOURS.has(value) || (kind === 'text' && TEXT_SIZES.has(value))) continue
      if (!/^[a-z][a-z0-9-]*$/.test(value)) continue // not a class (a path, a sentence)
      return { index: at, text: word }
    }
  }
  return null
}

const RULES: Rule[] = [
  {
    id: 'no-raw-colour',
    level: 'error',
    test: /#[0-9a-fA-F]{3,8}\b(?![\w-])|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/,
    files: /\.(tsx?|css)$/,
    // index.css styles third-party widgets with tokens; it must not hold raw colours either, so it is linted too.
    message: 'Raw colour. Use a semantic token (bg-surface-1, text-fg-muted, var(--line)…). See Foundations → Colour.',
  },
  {
    id: 'no-palette-class',
    level: 'error',
    test: new RegExp(`(?<![\\w-])(?:[a-z0-9-]+:)*(?:${COLOUR_UTIL})-(?:${PALETTE})(?:-\\d{2,3})?(?:\\/\\d+)?(?![\\w-])`),
    files: /\.tsx?$/,
    message: 'Tailwind palette colour. Use a semantic token: text-fg-muted, bg-primary, border-line…',
  },
  {
    id: 'no-raw-z',
    level: 'error',
    test: /(?<![\w-])-?z-(?:\d+|\[[^\]]+\])(?![\w-])|zIndex\s*:\s*\d/,
    message: 'Raw z-index. Use a layer token: z-(--layer-popover), z-(--layer-modal)… See Foundations → Elevation and layers.',
  },
  {
    id: 'no-raw-shadow',
    level: 'error',
    test: /(?<![\w-])shadow-(?:2xs|xs|sm|md|lg|xl|2xl|inner|\[[^\]]+\])(?![\w-])|boxShadow\s*:/,
    message: 'Raw shadow. Use shadow-elevation-0…3.',
  },
  {
    // FB-151: every font size is a step of the type scale (TYPE in tokens/scales.ts), in rem, so it
    // follows the reader's browser text size and never drops below 12px. Charts use chartFontSize(step).
    id: 'type-scale-only',
    level: 'error',
    test: /(?<![\w-])(?:[a-z0-9-]+:)*text-(?:\[(?:length:)?[\d.]+[a-z%]*\]|\(length:[^)]+\)|(?:3xs|base|[3-9]xl))(?![\w-])|\bfont(?:Size|-size)\s*:\s*(?:-?[\d.]+(?![\w.])|['"`]?-?[\d.]+(?:px|pt|em|rem|%|vw|vh)\b)/,
    message: 'Font size off the type scale. Use a step (text-2xs … text-2xl, <Text kind="caption">), or chartFontSize(step) in a chart option. The smallest is text-2xs (12px). See Foundations → Typography.',
  },
  {
    id: 'no-raw-duration',
    level: 'error',
    test: /(?<![\w-])(?:duration|delay)-\d+(?![\w-])/,
    message: 'Raw duration. Use duration-(--duration-fast|base|slow) so reduced motion is respected.',
  },
  {
    id: 'no-unknown-colour-token',
    level: 'error',
    test: unknownColourClass,
    files: /\.tsx?$/,
    skip: /\/__tests__\//,
    message: 'Not a colour token: Tailwind makes no style for it, so it silently does nothing. Use a semantic token (border-line, text-fg-muted, bg-surface-2…). See Foundations → Colour.',
  },
  {
    id: 'no-inline-color-mix',
    level: 'error',
    test: /color-mix\(\s*in[\s_]/,
    files: /\.tsx?$/,
    // The design system derives its own tints; apps use its tokens.
    skip: new RegExp(`^${DS.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}`),
    message: 'color-mix in a style. Use a token or a utility with an opacity (bg-primary/10); if a mix is needed, propose a token.',
  },
  {
    // Tailwind v4: outline-none sets --tw-outline-style: none, and outline-2 keeps that style,
    // so `outline-none focus-visible:outline-2` draws no ring at all (found by audit:contrast on Canvas).
    id: 'focus-ring-needs-style',
    level: 'error',
    test: (line) => {
      if (!/(?<![\w:-])outline-none(?![\w-])/.test(line)) return null
      const m = /(?<![\w-])((?:[a-z-]+(?:-\[[^\]]+\])?:)+)outline-(?:\d|\[)/.exec(line)
      if (!m) return null
      const variant = m[1]
      // Bare `outline` sets the style too (outline-style: solid in Tailwind v4).
      const styled = new RegExp(`(?<![\\w:-])${variant.replace(/[[\]]/g, '\\$&')}outline(?:-solid|-dashed|-dotted|-double)?(?![\\w-])`).test(line)
      return styled ? null : { index: m.index, text: m[0] }
    },
    files: /\.tsx?$/,
    message: 'outline-none then a width on focus draws nothing (the style stays none). Add the same variant with outline-solid: focus-visible:outline-solid.',
  },
  {
    id: 'no-base-ui-outside-ds',
    level: 'error',
    test: /from ['"]@base-ui\/react/,
    skip: new RegExp(`^${DS.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}`),
    message: "Import components from './ds'. Base UI is an implementation detail of the design system.",
  },
  {
    // FB-060: a host's DownloadProvider must see every file a component saves, so only download.tsx saves files.
    id: 'no-direct-download',
    level: 'error',
    test: /\.download\s*=(?!=)|\bdownload\s*:\s*[`'"$\w]|<a\b[^>]*\sdownload(?:[\s=>]|$)|\b(?:downloadText|saveBlob)\(/,
    files: new RegExp(`^${DS.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}.*\\.tsx?$`),
    skip: new RegExp(`^${DS.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?:download\\.tsx$|__tests__/)`),
    message: 'A component saving a file itself skips the host\'s DownloadProvider. Use useDownload().save(name, contents) or DownloadLink (src/ds/download.tsx).',
  },
  {
    // FB-250: where access is only granted, these words lead nowhere and confirm a hidden thing exists.
    // A warning: a product that does take access requests keeps its words, with an ignore and the reason.
    id: 'access-request',
    level: 'warn',
    test: /\b(?:request(?:s|ed|ing)?|apply for) access\b|\bask(?:ing)? [^.;:"`<>{}]{1,60}?(?:\bfor access\b|\bto (?:add you|give you access|grant)\b)|\bask (?:your|an|the) access manager\b/i,
    files: /\.tsx?$/,
    skip: /\/__tests__\//,
    message: 'Words that invite an access request. What a person may not see reads as not found, and nothing on screen says to ask for it (Error page guidance, README rule 15, FB-250).',
  },
  {
    id: 'no-arbitrary-height',
    level: 'warn',
    test: /(?<![\w-])h-\[(?:2[0-9]|3[0-9]|4[0-4])px\](?![\w-])/,
    files: /\.tsx$/,
    message: 'Fixed control-like height. Use h-control-sm / h-control / h-control-lg / h-row / h-header so density applies.',
  },
]

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

/** Strip // and /* *\/ comments so prose about raw values doesn't trip the rules (keeps line numbers). */
function stripComments(src: string) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`\\])\/\/.*$/gm, (_m, pre: string) => pre)
}

type Finding = { file: string; line: number; col: number; rule: Rule; text: string }
const findings: Finding[] = []

const files = walk(SRC).filter((f) => /\.(tsx?|css)$/.test(f))
for (const abs of files) {
  const file = relative(ROOT, abs)
  if (EXEMPT.some((e) => file.startsWith(e))) continue
  const raw = readFileSync(abs, 'utf8')
  const rawLines = raw.split('\n')
  const lines = stripComments(raw).split('\n')
  lines.forEach((line, i) => {
    if (/ds-lint-ignore/.test(rawLines[i]) || (i > 0 && /ds-lint-ignore-next-line/.test(rawLines[i - 1]))) return
    for (const rule of RULES) {
      if (rule.files && !rule.files.test(file)) continue
      if (rule.skip && rule.skip.test(file)) continue
      const m = typeof rule.test === 'function' ? rule.test(line) : (() => { const r = (rule.test as RegExp).exec(line); return r ? { index: r.index, text: r[0] } : null })()
      if (m) findings.push({ file, line: i + 1, col: m.index + 1, rule, text: m.text.trim() })
    }
  })
  const stripped = lines.join('\n')
  for (const rule of FILE_RULES) {
    if (rule.files && !rule.files.test(file)) continue
    if (rule.skip && rule.skip.test(file)) continue
    for (const hit of rule.scan(stripped)) {
      const i = stripped.slice(0, hit.index).split('\n').length - 1
      if (/ds-lint-ignore/.test(rawLines[i]) || (i > 0 && /ds-lint-ignore-next-line/.test(rawLines[i - 1]))) continue
      findings.push({ file, line: i + 1, col: hit.index - stripped.lastIndexOf('\n', hit.index - 1), rule: rule as unknown as Rule, text: hit.text })
    }
  }
}

const errors = findings.filter((f) => f.rule.level === 'error')
const warns = findings.filter((f) => f.rule.level === 'warn')

for (const f of findings) {
  const tag = f.rule.level === 'error' ? '\x1b[31merror\x1b[0m' : '\x1b[33mwarn \x1b[0m'
  console.log(`${tag} ${f.file}:${f.line}:${f.col}  ${f.rule.id}  \x1b[2m${f.text}\x1b[0m\n       ${f.rule.message}`)
}
console.log(`\nds:lint · ${files.length} files · ${errors.length} errors · ${warns.length} warnings`)

// --evidence <file>: also write the result as JSON (Noodle's own run feeds the docs Evidence page).
const evidence = arg('evidence')
if (evidence) {
  const ignores = files.flatMap((abs) =>
    readFileSync(abs, 'utf8').split('\n').flatMap((l, i) => {
      const m = /ds-lint-ignore(?:-next-line)?:?\s*(.*?)\s*(?:\*\/|\}|$)/.exec(l)
      return m ? [{ file: relative(ROOT, abs), line: i + 1, reason: m[1] || '(no reason given)' }] : []
    }),
  )
  mkdirSync(dirname(resolve(evidence)), { recursive: true })
  writeFileSync(
    resolve(evidence),
    JSON.stringify(
      {
        $description: 'ds-lint result. Written by `npm run ds:lint` (scripts/ds-lint.ts --evidence).',
        summary: { files: files.length, errors: errors.length, warnings: warns.length, ignores: ignores.length, rules: RULES.length + FILE_RULES.length, ok: errors.length === 0, date: new Date().toISOString() },
        rules: [...RULES, ...FILE_RULES].map((r) => ({ id: r.id, level: r.level, message: r.message })),
        findings: findings.map((f) => ({ file: f.file, line: f.line, rule: f.rule.id, level: f.rule.level, text: f.text })),
        ignores,
      },
      null,
      2,
    ) + '\n',
  )
}
process.exit(errors.length ? 1 : 0)
