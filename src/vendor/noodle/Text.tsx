/**
 * Text primitives: Text (a run or paragraph of text in a type step and tone),
 * Heading (a heading whose level and size are set separately) and
 * VisuallyHidden (text for assistive technology only).
 *
 * Sizes are the type scale (Foundations > Typography), tones are the fg and
 * intent text tokens, so text never needs a hand-written `text-2xs
 * text-fg-muted`. Intent tones are for words that carry meaning ("Failed"),
 * always with the word itself, never colour alone.
 */
import { createElement, useEffect, useState, type HTMLAttributes, type ReactNode, type Ref } from 'react'
import { useCssVars, type CssVars } from './Layout'
import clsx from 'clsx'
import { TYPE_ROLES, type TypeRole } from './tokens/scales.ts'
import { Truncated } from './Tooltip'

export type TextSize = '2xs' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl'
export type TextTone = 'default' | 'muted' | 'subtle' | 'disabled' | 'danger' | 'warning' | 'success' | 'primary' | 'inherit'
export type TextWeight = 'normal' | 'medium' | 'semibold'
/**
 * How long text breaks: `normal` at spaces; `pre` keeps the text's own line
 * breaks and spaces and wraps (`pre-wrap`); `anywhere` breaks inside long
 * words too (ids, paths, URLs); `nowrap` never breaks.
 */
export type TextWrap = 'normal' | 'pre' | 'anywhere' | 'nowrap'

const SIZE: Record<TextSize, string> = { '2xs': 'text-2xs', xs: 'text-xs', sm: 'text-sm', md: 'text-md', lg: 'text-lg', xl: 'text-xl', '2xl': 'text-2xl' }
const TONE: Record<TextTone, string> = {
  default: 'text-fg', muted: 'text-fg-muted', subtle: 'text-fg-subtle', disabled: 'text-fg-disabled',
  danger: 'text-danger-text', warning: 'text-warning-text', success: 'text-success-text', primary: 'text-primary-text', inherit: '',
}
/** A text role from the type scale (TYPE_ROLES in tokens/scales.ts). */
export type TextKind = keyof typeof TYPE_ROLES
const KIND_WEIGHT: Record<TypeRole['weight'], TextWeight> = { regular: 'normal', medium: 'medium', semibold: 'semibold' }
const WEIGHT: Record<TextWeight, string> = { normal: 'font-normal', medium: 'font-medium', semibold: 'font-semibold' }
const WRAP: Record<TextWrap, string> = { normal: '', pre: 'whitespace-pre-wrap', anywhere: 'break-all whitespace-normal', nowrap: 'whitespace-nowrap' }

type Passthrough = Omit<HTMLAttributes<HTMLElement>, 'className' | 'style' | 'children' | 'color'> & {
  /** The element (React 19 ref as a prop). */
  ref?: Ref<HTMLElement>
  /** CSS custom properties, set through the CSSOM (strict-CSP safe): see Stack. */
  vars?: CssVars
}

export type TextProps = Passthrough & {
  /** The element. Default span (a run inside something); p for a paragraph; div for a block that holds other blocks. */
  as?: 'span' | 'p' | 'div' | 'small' | 'strong' | 'em' | 'code' | 'label' | 'dt' | 'dd' | 'li' | 'figcaption' | 'legend' | 'time' | 'abbr' | 'kbd' | 'samp' | 'var' | 'q' | 'cite' | 'del' | 'ins' | 's' | 'mark'
  /**
   * The job the text does (caption, label, help, table-cell…): sets the step and
   * weight from TYPE_ROLES, so the size follows the scale's use cases. size and
   * weight, when given, win.
   */
  kind?: TextKind
  /** A step of the type scale. Default: inherit from the parent (body text is xs). */
  size?: TextSize
  /** Its colour, as a meaning. Default: inherit. muted for secondary text, subtle for hints. */
  tone?: TextTone
  weight?: TextWeight
  /** The monospace face: code, ids, numbers to compare by eye. */
  mono?: boolean
  /** Tabular, lining figures, so numbers line up in a column. */
  numeric?: boolean
  /** Italic. */
  italic?: boolean
  wrap?: TextWrap
  /**
   * One line, cut with an ellipsis. When the text is cut, hovering or
   * focusing it shows the full text in a tooltip (see `tooltip`).
   */
  truncate?: boolean
  /** Cut after this many lines with an ellipsis; the full text shows on hover and focus, as for truncate. */
  lines?: 2 | 3 | 4
  /**
   * With truncate or lines: show the full text in a tooltip when it is cut.
   * Default true. false only when the full text is already on screen next to it
   * or the text sits inside a tooltip or popup.
   */
  tooltip?: boolean
  /** Align (block elements only). */
  align?: 'start' | 'center' | 'end'
  /** For `as="label"`: the control it names. */
  htmlFor?: string
  /** For `as="time"`: the machine-readable date. */
  dateTime?: string
  /** Layout only (margins, width, flex). */
  className?: string
  children?: ReactNode
}

const LINES = { 2: 'line-clamp-2', 3: 'line-clamp-3', 4: 'line-clamp-4' }
const ALIGN = { start: 'text-start', center: 'text-center', end: 'text-end' }

export function textClasses({ size, tone = 'inherit', weight, mono, numeric, italic, wrap = 'normal', truncate, lines, align }: Pick<TextProps, 'size' | 'tone' | 'weight' | 'mono' | 'numeric' | 'italic' | 'wrap' | 'truncate' | 'lines' | 'align'>) {
  return clsx(
    size && SIZE[size], TONE[tone], weight && WEIGHT[weight], mono && 'font-mono', numeric && 'tabular-nums', italic && 'italic',
    WRAP[wrap], truncate && 'block min-w-0 truncate', lines && LINES[lines], align && ALIGN[align],
  )
}

/**
 * A run or paragraph of text in a step of the type scale and a tone. With no
 * props it is a plain span that inherits everything.
 *
 *   <Text as="p" size="2xs" tone="muted">Updated 2 minutes ago</Text>
 *   <Text mono wrap="anywhere">{path}</Text>
 */
export function Text({ as = 'span', kind, size, tone, weight, mono, numeric, italic, wrap, truncate, lines, align, tooltip = true, className, children, ref, vars, ...rest }: TextProps) {
  const setRef = useCssVars(vars, ref)
  const el = createElement(
    as,
    {
      ...rest,
      ref: setRef,
      'data-numeric': numeric || undefined,
      className: clsx(textClasses({ size: size ?? (kind && (TYPE_ROLES[kind].step as TextSize)), tone, weight: weight ?? (kind && KIND_WEIGHT[TYPE_ROLES[kind].weight]), mono, numeric, italic, wrap, truncate, lines, align }), as === 'p' && 'm-0', className) || undefined,
    },
    children,
  )
  return (truncate || lines) && tooltip ? <Truncated>{el}</Truncated> : el
}

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6

/** The size a level gets when no size is given: Page's h1 is lg, panel titles sm. */
const LEVEL_SIZE: Record<HeadingLevel, TextSize> = { 1: 'lg', 2: 'md', 3: 'sm', 4: 'xs', 5: 'xs', 6: '2xs' }

/**
 * A heading. `level` is its place in the page's outline (h1 to h6) and `size`
 * how big it looks, set separately, so a small heading inside a panel can
 * still be the right level. A page has exactly one level 1 (Page and
 * StandalonePage draw it). Default size follows the level.
 */
export function Heading({ level, size, tone = 'default', weight = 'semibold', truncate, tooltip = true, id, className, children, ...rest }: Passthrough & {
  /** Its level in the outline. Never skip one to get a smaller look: set size instead. */
  level: HeadingLevel
  size?: TextSize
  tone?: TextTone
  weight?: TextWeight
  /** One line, cut with an ellipsis; the full text shows on hover and focus when it is cut. */
  truncate?: boolean
  /** With truncate: the full-text tooltip. Default true. */
  tooltip?: boolean
  id?: string
  /** Layout only. */
  className?: string
  children: ReactNode
}) {
  const el = createElement(
    `h${level}`,
    { ...rest, id, className: clsx('m-0 text-balance', textClasses({ size: size ?? LEVEL_SIZE[level], tone, weight, truncate }), className) },
    children,
  )
  return truncate && tooltip ? <Truncated>{el}</Truncated> : el
}

/**
 * Text a screen reader reads that isn't drawn: a label for an icon-only
 * thing, the unit after a number, ", 3 unread". With `focusable` it appears
 * when focused (a skip link).
 */
export function VisuallyHidden({ as = 'span', focusable, children, ...rest }: Passthrough & {
  as?: 'span' | 'div' | 'p' | 'h2' | 'h3' | 'label' | 'legend' | 'a'
  /** Show it while it has focus (for a link or button inside). */
  focusable?: boolean
  /** For `as="a"`. */
  href?: string
  /** For `as="label"`. */
  htmlFor?: string
  children: ReactNode
}) {
  return createElement(as, { ...rest, className: clsx('sr-only', focusable && 'focus-within:not-sr-only focus:not-sr-only') }, children)
}

/**
 * Says something to a screen reader without moving focus: how many results a search found, that
 * nothing matches, that a job finished. Mount it with the words or change them later: it waits a
 * moment and then speaks, because words that arrive together with their live region go unheard,
 * and so that typing says the last result only. Parts that say their own (Table, Toast, SaveStatus,
 * LiveProgress) don't need it.
 */
export function Announce({ children }: { children: string }) {
  const [said, setSaid] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setSaid(children), 250)
    return () => clearTimeout(t)
  }, [children])
  return <span role="status" className="sr-only">{said}</span>
}

/** A categorical chart slot, 1 to 8: the same colours as a chart's series, in order. */
export type DataSeries = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
/** Each slot's text version (--chart-text-N): the series colour darkened or lightened until it reads at 4.5:1. */
export const DATA_TEXT: Record<DataSeries, string> = {
  1: 'text-chart-text-1', 2: 'text-chart-text-2', 3: 'text-chart-text-3', 4: 'text-chart-text-4',
  5: 'text-chart-text-5', 6: 'text-chart-text-6', 7: 'text-chart-text-7', 8: 'text-chart-text-8',
}

/**
 * A word or sign in a data colour, outside a chart (FB-092): the + and − of a
 * causal link set in the colours its map uses, a series named in a sentence.
 * Uses the series' text version, so it meets 4.5:1 on every surface while
 * matching the chart's hue. The meaning must still be in the text itself
 * ("+ positive", the series name): never colour alone.
 */
export function DataText({ series, as = 'span', weight = 'semibold', className, children, ...rest }: Passthrough & {
  series: DataSeries
  as?: 'span' | 'strong' | 'em' | 'abbr'
  weight?: TextWeight
  className?: string
  children: ReactNode
}) {
  return createElement(as, { ...rest, className: clsx(DATA_TEXT[series], WEIGHT[weight], className) }, children)
}
