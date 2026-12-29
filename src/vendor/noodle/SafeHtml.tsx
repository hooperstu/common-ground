import { createElement, useId, useMemo, type CSSProperties, type ReactNode } from 'react'
import { Ban } from 'lucide-react'
import clsx from 'clsx'

/**
 * HTML from somewhere you don't control (a notebook output: pandas and R
 * tables, IPython.display.HTML), drawn in the page under a strict Content
 * Security Policy, without running anything in it.
 *
 * - Parsed with DOMParser into an inert document: nothing in it runs or loads.
 * - Kept to an allow-list: text, tables, lists, headings, links, images that
 *   are data: URLs, inline SVG. Scripts, frames, objects, forms, event
 *   handlers and javascript: links are dropped.
 * - Drawn as React elements, never innerHTML, styled by Noodle tokens.
 *   style="" and the rules of its <style> elements are carried over through
 *   React's style prop (CSSOM, which a CSP allows), minus url(), expression(),
 *   @import, z-index and fixed, sticky and absolute positioning.
 * - The output can't cover the page: it is its own stacking and paint context,
 *   its ids are prefixed, and its class names are not kept (they could name
 *   the page's own utility classes).
 */

/** One node of sanitised HTML: text, or an allowed element with React props. */
export type SafeHtmlNode = string | { tag: string; props: Record<string, string | number | boolean>; style?: Record<string, string>; className?: string; children: SafeHtmlNode[] }

/** The result of sanitiseHtml. */
export type SanitisedHtml = {
  nodes: SafeHtmlNode[]
  /** Script elements, event handlers and javascript: links that were dropped. */
  scripts: number
  /** Other things dropped: frames, embeds, forms, media, images that aren't data: URLs. */
  removed: number
  /** The visible text, for a fallback or a search index. */
  text: string
}

const HTML_TAGS = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'blockquote', 'br', 'caption', 'cite', 'code', 'col', 'colgroup', 'dd', 'del', 'details', 'dfn', 'div',
  'dl', 'dt', 'em', 'figcaption', 'figure', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'ins', 'kbd', 'li', 'mark', 'meter', 'ol',
  'p', 'pre', 'progress', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th',
  'thead', 'time', 'tr', 'u', 'ul', 'var', 'wbr',
])
/** Kept as the element on the right. */
const RENAME: Record<string, string> = {
  center: 'div', font: 'span', section: 'div', article: 'div', header: 'div', footer: 'div', main: 'div', nav: 'div', aside: 'div', address: 'div', tt: 'code', strike: 's', big: 'span',
}
/** SVG elements, by lower-case name → their real name. */
const SVG_TAGS: Record<string, string> = Object.fromEntries(
  ['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'title', 'desc', 'defs', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'pattern', 'use', 'symbol', 'marker']
    .map((t) => [t.toLowerCase(), t]),
)
const SCRIPT_TAGS = new Set(['script'])
/** Dropped with everything in them, and counted. */
const REMOVED_TAGS = new Set(['iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'portal', 'input', 'button', 'select', 'textarea', 'option', 'audio', 'video', 'source', 'track', 'canvas', 'picture', 'dialog', 'foreignobject', 'image', 'animate', 'animatemotion', 'animatetransform', 'set', 'feimage'])
/** Dropped with everything in them, silently (not content). */
const SILENT_TAGS = new Set(['style', 'noscript', 'template', 'link', 'meta', 'base', 'head', 'title', 'param'])
const VOID = new Set(['br', 'hr', 'img', 'col', 'wbr'])
/** Whitespace between these is not content, and React would warn about it. */
const TABLE_PARTS = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr', 'colgroup'])

/** HTML attributes kept, by element ('*' for all), lower-case name → React prop name. */
const HTML_ATTRS: Record<string, Record<string, string>> = {
  '*': { title: 'title', lang: 'lang', dir: 'dir' },
  a: { href: 'href' },
  img: { src: 'src', alt: 'alt', width: 'width', height: 'height' },
  td: { colspan: 'colSpan', rowspan: 'rowSpan' },
  th: { colspan: 'colSpan', rowspan: 'rowSpan', scope: 'scope' },
  col: { span: 'span' },
  colgroup: { span: 'span' },
  ol: { start: 'start', reversed: 'reversed', type: 'type' },
  li: { value: 'value' },
  time: { datetime: 'dateTime' },
  details: { open: 'open' },
  meter: { value: 'value', min: 'min', max: 'max', low: 'low', high: 'high', optimum: 'optimum' },
  progress: { value: 'value', max: 'max' },
  abbr: { title: 'title' },
}
const NUMERIC = new Set(['colSpan', 'rowSpan', 'span', 'start', 'value', 'min', 'max', 'low', 'high', 'optimum', 'width', 'height'])
const BOOLEAN = new Set(['reversed', 'open'])

/** SVG attributes kept, lower-case → React prop name. */
const SVG_ATTRS: Record<string, string> = Object.fromEntries(
  [
    'viewBox', 'width', 'height', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'fx', 'fy', 'dx', 'dy', 'd', 'points', 'transform', 'opacity',
    'fill', 'stroke', 'offset', 'gradientUnits', 'gradientTransform', 'spreadMethod', 'preserveAspectRatio', 'markerWidth', 'markerHeight', 'refX', 'refY', 'orient',
    'patternUnits', 'patternContentUnits', 'clipPathUnits', 'maskUnits', 'textLength', 'lengthAdjust', 'rotate',
  ].map((a) => [a.toLowerCase(), a]).concat(
    ['stroke-width', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-opacity', 'stroke-miterlimit', 'fill-opacity', 'fill-rule',
      'clip-rule', 'clip-path', 'mask', 'marker-start', 'marker-mid', 'marker-end', 'text-anchor', 'dominant-baseline', 'alignment-baseline', 'font-size', 'font-family',
      'font-weight', 'font-style', 'letter-spacing', 'stop-color', 'stop-opacity', 'vector-effect', 'shape-rendering', 'paint-order']
      .map((a) => [a, a.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())]),
  ),
)

/** Noodle's look for the elements notebook HTML uses. Class names, never style markup. */
const LOOK: Record<string, string> = {
  table: 'my-1 border-collapse text-left text-2xs tabular-nums text-fg',
  caption: 'caption-top pb-1 text-left text-2xs text-fg-muted',
  th: 'border-b border-line-strong px-2 py-1 text-right align-bottom font-semibold whitespace-nowrap',
  td: 'border-b border-line px-2 py-1 text-right align-top',
  pre: 'my-1 overflow-x-auto font-mono text-2xs leading-5 whitespace-pre',
  code: 'font-mono',
  kbd: 'rounded-sm border border-line px-1 font-mono text-2xs',
  samp: 'font-mono',
  a: 'text-primary-text underline underline-offset-2 hover:no-underline',
  ul: 'my-1 list-disc pl-5',
  ol: 'my-1 list-decimal pl-5',
  dl: 'my-1',
  dt: 'font-semibold',
  dd: 'mb-1 ml-4',
  p: 'my-1',
  h1: 'mt-3 mb-1 text-xl font-semibold',
  h2: 'mt-3 mb-1 text-lg font-semibold',
  h3: 'mt-2 mb-1 text-md font-semibold',
  h4: 'mt-2 mb-1 text-sm font-semibold',
  h5: 'mt-2 mb-1 text-xs font-semibold',
  h6: 'mt-2 mb-1 text-xs font-semibold text-fg-muted',
  blockquote: 'my-1 border-l-2 border-line-strong pl-3 text-fg-muted',
  hr: 'my-2 border-line',
  img: 'max-w-full',
  svg: 'max-w-full',
  mark: 'bg-warning-soft text-fg',
  small: 'text-2xs',
  summary: 'cursor-pointer',
  figcaption: 'text-2xs text-fg-muted',
}
/** Row headers (pandas' index) and striped body rows. */
const BODY_TH = 'border-b border-line px-2 py-1 text-right align-top font-semibold whitespace-nowrap'
const BODY_TR = 'even:bg-surface-2'
/** The notebook class names Noodle draws its own way: pandas' tables and IRkernel's inline lists. */
const KNOWN_CLASSES: Record<string, string> = {
  dataframe: '',
  'list-inline': "flex list-none flex-wrap gap-x-1 pl-0 [&>li:not(:last-child)]:after:pl-1 [&>li:not(:last-child)]:after:text-fg-subtle [&>li:not(:last-child)]:after:content-['·']",
  'dl-inline': "flex flex-wrap items-baseline gap-x-1 [&>dd]:mr-3 [&>dd]:ml-0 [&>dd]:mb-0 [&>dt]:after:content-[':']",
}

/* ---- CSS: declarations kept through React's style prop ------------------------- */

const BAD_VALUE = /url\s*\(|image-set\s*\(|expression\s*\(|javascript:|vbscript:|@import|\\|<|>|behaviou?r|-moz-binding/i
const BAD_PROPS = new Set(['z-index', 'content', 'behavior', 'cursor', 'pointer-events', 'mask', 'mask-image', 'filter', 'backdrop-filter', 'clip-path', 'zoom', 'transition', 'animation'])

/** Parse `a: b; c: d` into React style keys, keeping only safe declarations. */
export function safeStyle(css: string, into: Record<string, string> = {}): Record<string, string> {
  for (const decl of css.split(';')) {
    const i = decl.indexOf(':')
    if (i < 0) continue
    const prop = decl.slice(0, i).trim().toLowerCase()
    const value = decl.slice(i + 1).replace(/!\s*important/gi, '').trim()
    // Plain property names only: no custom properties (they could set Noodle's tokens) and no vendor prefixes.
    if (!/^[a-z][a-z-]*$/.test(prop) || !value || BAD_VALUE.test(value) || BAD_PROPS.has(prop) || prop.startsWith('animation') || prop.startsWith('transition')) continue
    if (prop === 'position' && !/^(static|relative)$/i.test(value)) continue
    into[prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = value
  }
  return into
}

/** Rough CSS specificity (ids, classes and attributes, types) as one number. */
function specificity(sel: string): number {
  const s = sel.replace(/"[^"]*"|'[^']*'/g, '')
  const ids = (s.match(/#[\w-]+/g) ?? []).length
  const classes = (s.match(/\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+/g) ?? []).length
  const types = (s.replace(/#[\w-]+|\.[\w-]+|\[[^\]]*\]|:+[\w-]+(\([^)]*\))?/g, ' ').match(/[a-zA-Z][\w-]*/g) ?? []).length
  return ids * 10000 + classes * 100 + types
}

/** CSS with its comments dropped; one that never ends runs to the end, as in a browser. */
function dropCssComments(css: string): string {
  let out = ''
  let i = 0
  for (;;) {
    const open = css.indexOf('/*', i)
    if (open < 0) return out + css.slice(i)
    out += css.slice(i, open)
    const close = css.indexOf('*/', open + 2)
    if (close < 0) return out
    i = close + 2
  }
}

/**
 * How much styling one output may ask for (FB-303). Each rule is matched
 * against every element and applied to each match, so a small file can ask for
 * billions of steps. Past either limit the remaining rules are left out: the
 * content still shows, less styled. A pandas Styler table of 20,000 cells with
 * a rule for each is well inside both.
 */
const MAX_ELEMENTS_TRIED = 20_000_000
const MAX_DECLARATIONS = 1_000_000
const MAX_SELECTOR = 500

/** The rules of the document's <style> elements, as declarations per element (cascade: specificity, then order). */
function styleRules(doc: Document): Map<Element, Record<string, string>> {
  const found = new Map<Element, { spec: number; order: number; decls: Record<string, string> }[]>()
  let order = 0
  const size = doc.getElementsByTagName('*').length
  let tried = 0
  let applied = 0
  for (const st of Array.from(doc.querySelectorAll('style'))) {
    const css = dropCssComments(st.textContent ?? '')
    let i = 0
    while (i < css.length) {
      const open = css.indexOf('{', i)
      if (open < 0) break
      const prelude = css.slice(i, open).trim()
      // Find the matching close brace (at-rules nest).
      let depth = 1
      let j = open + 1
      while (j < css.length && depth) {
        if (css[j] === '{') depth++
        else if (css[j] === '}') depth--
        j++
      }
      const body = css.slice(open + 1, j - 1)
      i = j
      // @media, @supports, @font-face, @keyframes, @import: not applied.
      if (!prelude || prelude.startsWith('@') || body.includes('{')) continue
      const decls = safeStyle(body)
      const count = Object.keys(decls).length
      if (!count) continue
      for (const raw of prelude.split(',')) {
        const sel = raw.trim()
        if (!sel || /::|:(hover|focus|focus-visible|focus-within|active|visited|link|target|checked|before|after|placeholder|selection)/i.test(sel)) continue
        // :has() looks through everything under each element, so its cost can't be told from the outside.
        if (sel.length > MAX_SELECTOR || /:has\(/i.test(sel)) continue
        // A plain id is a lookup; anything else tries each element, and each step of the selector climbs from it.
        tried += /^#[\w-]+$/.test(sel) ? 1 : size * (sel.match(/[\s>+~]+/g)?.length ?? 1)
        if (tried > MAX_ELEMENTS_TRIED) return cascade(found)
        let els: Element[]
        try {
          els = Array.from(doc.querySelectorAll(sel))
        } catch {
          continue
        }
        applied += els.length * count
        if (applied > MAX_DECLARATIONS) return cascade(found)
        const spec = specificity(sel)
        for (const el of els) {
          const list = found.get(el) ?? []
          list.push({ spec, order, decls })
          found.set(el, list)
        }
        order++
      }
    }
  }
  return cascade(found)
}

/** Each element's declarations: the most specific rule wins, then the last. */
function cascade(found: Map<Element, { spec: number; order: number; decls: Record<string, string> }[]>): Map<Element, Record<string, string>> {
  const out = new Map<Element, Record<string, string>>()
  for (const [el, list] of found) {
    const style: Record<string, string> = {}
    for (const r of list.sort((a, b) => a.spec - b.spec || a.order - b.order)) Object.assign(style, r.decls)
    out.set(el, style)
  }
  return out
}

/* ---- The sanitiser ------------------------------------------------------------- */

const IMAGE_DATA = /^data:image\/(png|jpeg|gif|webp|svg\+xml)[;,]/i
const SAFE_HREF = /^(https?:|mailto:)/i

type Walk = { prefix: string; sheet: Map<Element, Record<string, string>>; scripts: number; removed: number; plainLinks: boolean }

/** An SVG paint or reference: only url(#id) inside the output (prefixed), or a plain value. */
function svgValue(v: string, w: Walk): string | null {
  if (/javascript:|expression\s*\(|\\/i.test(v)) return null
  if (!/url\s*\(/i.test(v)) return v
  const m = /^\s*url\(\s*['"]?#([\w.-]+)['"]?\s*\)\s*$/i.exec(v)
  return m ? `url(#${w.prefix}${m[1]})` : null
}

function element(el: Element, w: Walk, parent: string, svg: boolean): SafeHtmlNode[] {
  const lower = el.tagName.toLowerCase()
  if (SCRIPT_TAGS.has(lower)) { w.scripts++; return [] }
  if (REMOVED_TAGS.has(lower)) { w.removed++; return [] }
  if (SILENT_TAGS.has(lower) && !(svg && lower === 'title')) return []
  const inSvg = svg || lower === 'svg'
  const svgTag = inSvg ? SVG_TAGS[lower] : undefined
  const tag = svgTag ?? (inSvg ? undefined : HTML_TAGS.has(lower) ? lower : RENAME[lower])
  const children = (): SafeHtmlNode[] => Array.from(el.childNodes).flatMap((c) => walk(c, w, tag ?? parent, inSvg))
  // Event handlers count as scripts wherever they are.
  for (const a of Array.from(el.attributes)) if (/^on/i.test(a.name)) w.scripts++
  // Anything else unknown: keep its content, not the element.
  if (!tag) return children()

  const props: Record<string, string | number | boolean> = {}
  const style: Record<string, string> = { ...w.sheet.get(el) }
  let className: string | undefined
  for (const a of Array.from(el.attributes)) {
    const name = a.name.toLowerCase()
    const v = a.value
    if (name.startsWith('on')) continue
    if (name === 'style') { safeStyle(v, style); continue }
    if (name === 'class') {
      const known = v.split(/\s+/).filter((c) => c in KNOWN_CLASSES).map((c) => KNOWN_CLASSES[c])
      if (known.length) className = known.join(' ')
      continue
    }
    if (name === 'id') { props.id = `${w.prefix}${v}`; continue }
    if (inSvg) {
      if ((name === 'href' || name === 'xlink:href') && tag === 'use') {
        if (/^#[\w.-]+$/.test(v.trim())) props.href = `#${w.prefix}${v.trim().slice(1)}`
        continue
      }
      const reactName = SVG_ATTRS[name]
      if (!reactName) continue
      const safe = svgValue(v, w)
      if (safe !== null) props[reactName] = safe
      continue
    }
    if (name === 'align' && /^(left|right|center|justify)$/i.test(v)) { style.textAlign ??= v.toLowerCase(); continue }
    if (name === 'valign' && /^(top|middle|bottom|baseline)$/i.test(v)) { style.verticalAlign ??= v.toLowerCase(); continue }
    if (lower === 'font' && name === 'color') { safeStyle(`color: ${v}`, style); continue }
    const reactName = HTML_ATTRS[tag]?.[name] ?? HTML_ATTRS['*'][name]
    if (!reactName) continue
    if (name === 'href') {
      const href = v.trim()
      if (/^\s*(javascript|vbscript):/i.test(href)) { w.scripts++; continue }
      if (href.startsWith('#')) { props.href = `#${w.prefix}${href.slice(1)}`; continue }
      if (!SAFE_HREF.test(href)) continue
      if (w.plainLinks && tag === 'a') {
        // A link out of the page, written as its text and the address (as a printed document does).
        const kids = children()
        const shown = textOf(kids).trim()
        const address = href.replace(/^mailto:/i, '')
        return shown === href || shown === address ? kids : [...kids, ` (${address})`]
      }
      props.href = href
      props.target = '_blank'
      props.rel = 'noopener noreferrer'
      continue
    }
    if (name === 'src') {
      if (IMAGE_DATA.test(v.trim())) props.src = v.trim()
      continue
    }
    if (BOOLEAN.has(reactName)) { props[reactName] = true; continue }
    if (NUMERIC.has(reactName)) {
      const n = Number(v)
      if (Number.isFinite(n)) props[reactName] = n
      continue
    }
    props[reactName] = v
  }
  if (lower === 'center') style.textAlign ??= 'center'
  // An image that isn't a data: URL would load from elsewhere: dropped.
  if (tag === 'img' && !props.src) { w.removed++; return [] }
  const look = tag === 'th' && parent === 'tbody' ? BODY_TH : tag === 'tr' && parent === 'tbody' ? BODY_TR : LOOK[tag]
  return [{
    tag,
    props,
    ...(Object.keys(style).length && { style }),
    ...((look || className) && { className: clsx(look, className) }),
    children: VOID.has(tag) ? [] : children(),
  }]
}

function walk(node: Node, w: Walk, parent: string, svg: boolean): SafeHtmlNode[] {
  if (node.nodeType === 3) {
    const t = node.textContent ?? ''
    if (TABLE_PARTS.has(parent) && !t.trim()) return []
    return t ? [t] : []
  }
  if (node.nodeType !== 1) return []
  return element(node as Element, w, parent, svg)
}

const BREAKS = new Set(['td', 'th', 'tr', 'p', 'div', 'li', 'br', 'dt', 'dd', 'caption', 'pre', 'table', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'figcaption', 'summary'])
const textOf = (nodes: SafeHtmlNode[]): string => nodes.map((n) => (typeof n === 'string' ? n : textOf(n.children) + (BREAKS.has(n.tag) ? ' ' : ''))).join('')

/**
 * Sanitise HTML to an allow-list, as plain data (render it with SafeHtml, or
 * walk it yourself). Nothing is fetched or run while this works. `idPrefix`
 * is put before every id and in-output link, so ids can't clash with the
 * page's own (SafeHtml gives each output its own).
 */
export function sanitiseHtml(html: string, { idPrefix = 'out-', plainLinks = false }: {
  idPrefix?: string
  /**
   * Links out of the output become their text followed by the address in
   * brackets, with no link: for read-only documents (a published report) where
   * a click must not leave the page. Links inside the output (#id) still work.
   */
  plainLinks?: boolean
} = {}): SanitisedHtml {
  if (typeof DOMParser === 'undefined') return { nodes: [], scripts: 0, removed: 0, text: '' }
  const doc = new DOMParser().parseFromString(`<!doctype html><html><head></head><body>${html}</body></html>`, 'text/html')
  const w: Walk = { prefix: idPrefix, sheet: styleRules(doc), scripts: 0, removed: 0, plainLinks }
  // Scripts in <head> (a full document) count too; nothing else there is content.
  w.scripts += doc.head.querySelectorAll('script').length
  for (const a of Array.from(doc.body.attributes)) if (/^on/i.test(a.name)) w.scripts++
  const nodes = Array.from(doc.body.childNodes).flatMap((c) => walk(c, w, 'body', false))
  return { nodes, scripts: w.scripts, removed: w.removed, text: textOf(nodes).replace(/\s+/g, ' ').trim() }
}

function toReact(nodes: SafeHtmlNode[]): ReactNode[] {
  return nodes.map((n, i) => {
    if (typeof n === 'string') return n
    const props: Record<string, unknown> = { key: i, ...n.props }
    if (n.className) props.className = n.className
    if (n.style) props.style = n.style as CSSProperties
    return VOID.has(n.tag) ? createElement(n.tag, props) : createElement(n.tag, props, ...toReact(n.children))
  })
}

/**
 * Untrusted HTML drawn safely in the page (see sanitiseHtml). HTML that runs
 * scripts is not drawn: it says so, and shows `fallback` (the output's
 * text/plain) when there is one.
 */
export function SafeHtml({ html, fallback, label, plainLinks = false, className }: {
  html: string
  /** Links out of the output show as text with the address, not as links (see sanitiseHtml). */
  plainLinks?: boolean
  /** Plain text to show instead when the HTML runs scripts (a notebook output's text/plain). */
  fallback?: string
  /** Accessible name for the region, e.g. "Output 2 of cell 4". */
  label?: string
  className?: string
}) {
  const id = useId()
  const prefix = `h${id.replace(/[^\w-]/g, '')}-`
  const clean = useMemo(() => sanitiseHtml(html, { idPrefix: prefix, plainLinks }), [html, prefix, plainLinks])
  const scripted = clean.scripts > 0
  const body = scripted ? null : toReact(clean.nodes)
  return (
    <div
      role={label ? 'group' : undefined}
      aria-label={label}
      data-safe-html=""
      // Its own stacking and paint context: nothing inside can be drawn outside the box.
      className={clsx('relative isolate max-w-full min-w-0 overflow-auto contain-paint text-xs text-fg', className)}
    >
      {scripted ? (
        <>
          <p className="flex items-center gap-1.5 text-2xs text-fg-muted">
            <Ban size={13} aria-hidden className="shrink-0" />
            This output runs scripts, which aren't allowed here.
          </p>
          {fallback?.trim() ? <pre className="mt-1 font-mono text-2xs leading-5 whitespace-pre-wrap break-words text-fg">{fallback}</pre> : null}
        </>
      ) : (
        <>
          {body}
          {clean.removed > 0 && (
            <p className="mt-1 text-2xs text-fg-muted">
              {clean.removed === 1 ? 'One part' : `${clean.removed.toLocaleString('en-GB')} parts`} of this output {clean.removed === 1 ? "isn't" : "aren't"} shown: frames, forms, media and images from other places aren't allowed here.
            </p>
          )}
        </>
      )}
    </div>
  )
}
