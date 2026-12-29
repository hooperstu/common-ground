/**
 * Layout primitives: Stack (a column), Inline (a row), Grid (equal columns),
 * Columns (a main column and a narrower side column), Center.
 *
 * They exist so an app never writes `flex flex-col gap-3` by hand: every gap
 * and padding is a step of the spacing scale (Foundations > Spacing), every
 * side column is one of three widths, so pages built by different people line
 * up. They draw nothing (no border, background or shadow): put a Panel inside
 * for that. `className` is for layout only (width, flex-1, margins).
 */
import { Children, createElement, isValidElement, useCallback, useLayoutEffect, useRef, type ElementType, type HTMLAttributes, type ReactNode, type Ref } from 'react'
import clsx from 'clsx'
import { textClasses, type TextProps } from './Text'

/* ---- Shared scales -------------------------------------------------------- */

/** A step of the spacing scale (one unit is 4px; gap 3 is 12px). */
export type LayoutGap = 0 | 0.5 | 1 | 1.5 | 2 | 3 | 4 | 6
/** Padding steps: 0, then the panel paddings (2 = 8px, 3 = 12px, 4 = 16px), 6 for open canvas. */
export type LayoutPad = 0 | 1 | 2 | 3 | 4 | 6
export type LayoutAlign = 'start' | 'center' | 'end' | 'stretch' | 'baseline'
export type LayoutJustify = 'start' | 'center' | 'end' | 'between'
export type LayoutBreakpoint = 'sm' | 'md' | 'lg' | 'xl'

// Tailwind only sees whole class names, so every value is spelled out.
const GAP: Record<LayoutGap, string> = { 0: 'gap-0', 0.5: 'gap-0.5', 1: 'gap-1', 1.5: 'gap-1.5', 2: 'gap-2', 3: 'gap-3', 4: 'gap-4', 6: 'gap-6' }
const GAP_X: Record<LayoutGap, string> = { 0: 'gap-x-0', 0.5: 'gap-x-0.5', 1: 'gap-x-1', 1.5: 'gap-x-1.5', 2: 'gap-x-2', 3: 'gap-x-3', 4: 'gap-x-4', 6: 'gap-x-6' }
const GAP_Y: Record<LayoutGap, string> = { 0: 'gap-y-0', 0.5: 'gap-y-0.5', 1: 'gap-y-1', 1.5: 'gap-y-1.5', 2: 'gap-y-2', 3: 'gap-y-3', 4: 'gap-y-4', 6: 'gap-y-6' }
const PAD: Record<LayoutPad, string> = { 0: '', 1: 'p-1', 2: 'p-2', 3: 'p-3', 4: 'p-4', 6: 'p-6' }
const PAD_X: Record<LayoutPad, string> = { 0: '', 1: 'px-1', 2: 'px-2', 3: 'px-3', 4: 'px-4', 6: 'px-6' }
const PAD_Y: Record<LayoutPad, string> = { 0: '', 1: 'py-1', 2: 'py-2', 3: 'py-3', 4: 'py-4', 6: 'py-6' }
const ALIGN: Record<LayoutAlign, string> = { start: 'items-start', center: 'items-center', end: 'items-end', stretch: 'items-stretch', baseline: 'items-baseline' }
const JUSTIFY: Record<LayoutJustify, string> = { start: 'justify-start', center: 'justify-center', end: 'justify-end', between: 'justify-between' }

type Pads = {
  /** Padding on every side, a spacing step. */
  pad?: LayoutPad
  /** Horizontal padding (overrides pad on the sides). */
  padX?: LayoutPad
  /** Vertical padding (overrides pad on top and bottom). */
  padY?: LayoutPad
}
const pads = ({ pad = 0, padX, padY }: Pads) => (padX === undefined && padY === undefined ? PAD[pad] : clsx(PAD_X[padX ?? pad], PAD_Y[padY ?? pad]))

/** CSS custom properties to set on the element: `{ '--bar': '42%' }`. */
export type CssVars = Record<`--${string}`, string | number | undefined | null>

/** The HTML attributes a layout box passes through (id, role, aria-*, data-*, events, ref). Never `style`. */
type Passthrough = Omit<HTMLAttributes<HTMLElement>, 'className' | 'style' | 'children'> & {
  /** The element (React 19 ref as a prop): for an editor mounted into it, measuring, focus. */
  ref?: Ref<HTMLElement>
  /**
   * CSS custom properties on the element, set through the CSSOM (allowed
   * under a strict CSP, unlike a style attribute). Read them in classes:
   * `vars={{ '--w': `${pct}%` }} className="w-(--w)"`, or let a colour theme's
   * tokens cascade to everything inside.
   */
  vars?: CssVars
  /**
   * The type of the text inside, from Text's scale: `text={{ size: '2xs',
   * tone: 'muted' }}` for a meta line or a block of help. Children inherit it
   * (a Text inside with its own size or tone wins). Use this, never type or
   * colour classes in className.
   */
  text?: BoxText
}

/** Type for a layout box's contents: Text's size, tone, weight, mono and numeric. */
export type BoxText = Pick<TextProps, 'size' | 'tone' | 'weight' | 'mono' | 'numeric' | 'italic'>

/** Set `vars` on the element as CSS custom properties, removing ones that go away; merges the caller's ref. */
export function useCssVars<E extends HTMLElement>(vars: CssVars | undefined, ref?: Ref<E>): (el: E | null) => void {
  const node = useRef<E | null>(null)
  const applied = useRef<string[]>([])
  const key = vars ? JSON.stringify(vars) : ''
  useLayoutEffect(() => {
    const el = node.current
    if (!el) return
    const next = Object.entries(vars ?? {}).filter(([, v]) => v !== undefined && v !== null)
    for (const name of applied.current) if (!next.some(([n]) => n === name)) el.style.removeProperty(name)
    for (const [name, v] of next) el.style.setProperty(name, String(v))
    applied.current = next.map(([n]) => n)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return useCallback((el: E | null) => {
    node.current = el
    if (typeof ref === 'function') ref(el)
    else if (ref) (ref as { current: E | null }).current = el
  }, [ref])
}

type BoxProps = Passthrough & Pads & {
  /** The element to render. Default div. */
  as?: 'div' | 'section' | 'article' | 'aside' | 'header' | 'footer' | 'nav' | 'main' | 'ul' | 'ol' | 'li' | 'span' | 'label' | 'dl' | 'form' | 'fieldset'
  /** Space between children, a spacing step. */
  gap?: LayoutGap
  /** Cross-axis alignment of the children. */
  align?: LayoutAlign
  /** Main-axis distribution of the children. */
  justify?: LayoutJustify
  /** Take the remaining space in a flex parent (flex-1, min-w-0). */
  grow?: boolean
  /** Layout only: width, margins, flex-1, responsive hiding. Never colour or type. */
  className?: string
  children?: ReactNode
}

function Box({ tag, cls, rest, children }: { tag: ElementType; cls: string; rest: Passthrough; children: ReactNode }) {
  const { ref, vars, text, ...attrs } = rest
  const setRef = useCssVars(vars, ref)
  return createElement(tag, { ...attrs, ref: setRef, className: text ? clsx(cls, textClasses(text)) : cls }, children)
}
const box = (tag: ElementType, cls: string, rest: Passthrough, children: ReactNode) => <Box tag={tag} cls={cls} rest={rest}>{children}</Box>

/* ---- Stack ---------------------------------------------------------------- */

/**
 * A box height from the scale, for a pane whose content scrolls or fills it
 * (a terminal, a data grid, an editor): sm 16rem, md 24rem, lg 32rem, xl
 * 40rem, tall 70% of the window (a main working pane). Never a made-up size.
 */
export type LayoutHeight = 'sm' | 'md' | 'lg' | 'xl' | 'tall'
const HEIGHT: Record<LayoutHeight, string> = { sm: 'h-64', md: 'h-96', lg: 'h-128', xl: 'h-160', tall: 'h-[70vh]' }
const MIN_HEIGHT: Record<LayoutHeight, string> = { sm: 'min-h-64', md: 'min-h-96', lg: 'min-h-128', xl: 'min-h-160', tall: 'min-h-[70vh]' }

export type StackProps = BoxProps & {
  /** A fixed height from the scale (see LayoutHeight); the content fills or scrolls inside it. */
  height?: LayoutHeight
  /** At least this tall (see LayoutHeight), growing with its content. */
  minHeight?: LayoutHeight
  /**
   * Scroll inside itself: fills the remaining height of a flex column
   * (`min-h-0 flex-1 overflow-y-auto`). For a pane's body under a header.
   */
  scroll?: boolean
  /** Put a rule between children (a hairline in the line colour). */
  divided?: boolean
  /**
   * Paint the box in a surface colour, with body text in `fg`: for a region
   * that sets a colour theme's tokens with `vars` and must show the theme's
   * own page (0) or panel (1) background, such as a themed report. Tokens set
   * on an element only reach what is painted inside it, so the region paints
   * itself; text colour is set again because inherited text keeps the colour
   * worked out above the region. Not for cards or framed boxes: use Panel.
   */
  surface?: 0 | 1 | 2
}

const SURFACE: Record<0 | 1 | 2, string> = { 0: 'bg-surface-0 text-fg', 1: 'bg-surface-1 text-fg', 2: 'bg-surface-2 text-fg' }

/**
 * Children one under another with a fixed gap: the default shape of a panel
 * body, a form, a page section. Default gap 3 (12px).
 */
export function Stack({ as = 'div', gap = 3, align, justify, grow, scroll, divided, height, minHeight, surface, pad, padX, padY, className, children, ...rest }: StackProps) {
  return box(
    as,
    clsx(
      'flex min-w-0 flex-col', GAP[gap], align && ALIGN[align], justify && JUSTIFY[justify], pads({ pad, padX, padY }),
      grow && 'flex-1', scroll && 'min-h-0 flex-1 overflow-y-auto', divided && 'divide-y divide-line',
      height && HEIGHT[height], minHeight && MIN_HEIGHT[minHeight], surface !== undefined && SURFACE[surface],
      (as === 'ul' || as === 'ol') && 'list-none',
      className,
    ),
    // Safari drops list semantics when the markers go; role="list" puts them back.
    as === 'ul' || as === 'ol' ? { role: 'list', ...rest } : rest,
    children,
  )
}

/* ---- Inline --------------------------------------------------------------- */

export type InlineProps = BoxProps & {
  /** Wrap onto more lines when there isn't room. Default true. */
  wrap?: boolean
  /** Sit in a line of text (inline-flex) instead of taking the full width. */
  inline?: boolean
  /** Vertical gap when it wraps. Default: the same as gap. */
  rowGap?: LayoutGap
}

/**
 * Children side by side, vertically centred, wrapping when there isn't room:
 * a row of buttons, an icon and its label, tags, facts. Default gap 2 (8px).
 * `justify="end"` for a button row at the foot of a form; `"between"` for a
 * title on the left and actions on the right.
 */
export function Inline({ as = 'div', gap = 2, rowGap, align = 'center', justify, wrap = true, inline, grow, pad, padX, padY, className, children, ...rest }: InlineProps) {
  return box(
    as,
    clsx(
      inline ? 'inline-flex' : 'flex', 'min-w-0',
      rowGap === undefined ? GAP[gap] : clsx(GAP_X[gap], GAP_Y[rowGap]),
      ALIGN[align], justify && JUSTIFY[justify], wrap ? 'flex-wrap' : 'flex-nowrap', pads({ pad, padX, padY }),
      grow && 'flex-1', (as === 'ul' || as === 'ol') && 'list-none',
      className,
    ),
    as === 'ul' || as === 'ol' ? { role: 'list', ...rest } : rest,
    children,
  )
}

/* ---- Grid ----------------------------------------------------------------- */

export type GridCols = 1 | 2 | 3 | 4 | 5 | 6
/** Columns at each width: a number for every width, or one per breakpoint (mobile first). */
export type GridColumns = GridCols | { base?: GridCols; sm?: GridCols; md?: GridCols; lg?: GridCols; xl?: GridCols }

const COLS: Record<'base' | LayoutBreakpoint, Record<GridCols, string>> = {
  base: { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-4', 5: 'grid-cols-5', 6: 'grid-cols-6' },
  sm: { 1: 'sm:grid-cols-1', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4', 5: 'sm:grid-cols-5', 6: 'sm:grid-cols-6' },
  md: { 1: 'md:grid-cols-1', 2: 'md:grid-cols-2', 3: 'md:grid-cols-3', 4: 'md:grid-cols-4', 5: 'md:grid-cols-5', 6: 'md:grid-cols-6' },
  lg: { 1: 'lg:grid-cols-1', 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4', 5: 'lg:grid-cols-5', 6: 'lg:grid-cols-6' },
  xl: { 1: 'xl:grid-cols-1', 2: 'xl:grid-cols-2', 3: 'xl:grid-cols-3', 4: 'xl:grid-cols-4', 5: 'xl:grid-cols-5', 6: 'xl:grid-cols-6' },
}
const SPAN: Record<GridCols | 'full', string> = { 1: 'col-span-1', 2: 'col-span-2', 3: 'col-span-3', 4: 'col-span-4', 5: 'col-span-5', 6: 'col-span-6', full: 'col-span-full' }

export function gridColumnClasses(cols: GridColumns): string {
  if (typeof cols === 'number') return COLS.base[cols]
  return clsx(COLS.base[cols.base ?? 1], cols.sm && COLS.sm[cols.sm], cols.md && COLS.md[cols.md], cols.lg && COLS.lg[cols.lg], cols.xl && COLS.xl[cols.xl])
}

export type GridProps = Omit<BoxProps, 'justify'> & {
  /** Equal columns, at each width. `{ base: 1, lg: 2 }` stacks on narrow screens. Default 1. */
  cols?: GridColumns
  /** Vertical gap between rows. Default: the same as gap. */
  rowGap?: LayoutGap
  /**
   * Fit as many columns as there's room for, each at least this wide
   * (`sm` 12rem, `md` 16rem, `lg` 20rem). Overrides cols.
   */
  fit?: 'sm' | 'md' | 'lg'
  /**
   * Columns that aren't equal: one entry per column, each a share of the
   * free space (a number: `[1, 2]` is one third and two thirds), `'auto'`
   * (as wide as its content: a label, a button) or a width from the scale
   * (`'xs'` 6rem, `'sm'` 10rem, `'md'` 16rem, `'lg'` 22rem, `'xl'` 28rem: a
   * short field such as a port or a type). Below `stackBelow` (default sm)
   * the columns stack. Overrides cols and fit.
   */
  tracks?: GridTrack[]
  /** With tracks: below this width the columns stack into one. Default sm; 'never' keeps them side by side. */
  stackBelow?: 'sm' | 'md' | 'lg' | 'never'
}

/** One column of a Grid with tracks: a share of the free space, 'auto', or a width from the scale. */
export type GridTrack = number | 'auto' | 'xs' | 'sm' | 'md' | 'lg' | 'xl'
const TRACK_WIDTH = { xs: '6rem', sm: '10rem', md: '16rem', lg: '22rem', xl: '28rem' } as const
const TRACKS_AT = { never: 'grid-cols-(--grid-tracks)', sm: 'sm:grid-cols-(--grid-tracks)', md: 'md:grid-cols-(--grid-tracks)', lg: 'lg:grid-cols-(--grid-tracks)' }

/** The grid-template-columns value for tracks (exported for tests and print). */
export function gridTracks(tracks: GridTrack[]): string {
  return tracks.map((t) => (typeof t === 'number' ? `minmax(0,${Math.max(0, t)}fr)` : t === 'auto' ? 'auto' : TRACK_WIDTH[t])).join(' ')
}

const FIT = { sm: 'grid-cols-[repeat(auto-fill,minmax(min(12rem,100%),1fr))]', md: 'grid-cols-[repeat(auto-fill,minmax(min(16rem,100%),1fr))]', lg: 'grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))]' }

/**
 * Children in equal columns: stat tiles, a form's fields side by side, cards.
 * For a main column with a narrower side column, use Columns.
 */
export function Grid({ as = 'div', cols = 1, fit, tracks, stackBelow = 'sm', gap = 3, rowGap, align, grow, pad, padX, padY, className, children, vars, ...rest }: GridProps) {
  const withTracks = tracks && tracks.length > 0
  return box(
    as,
    clsx(
      'grid min-w-0', withTracks ? clsx(stackBelow !== 'never' && 'grid-cols-1', TRACKS_AT[stackBelow]) : fit ? FIT[fit] : gridColumnClasses(cols),
      rowGap === undefined ? GAP[gap] : clsx(GAP_X[gap], GAP_Y[rowGap]),
      align && ALIGN[align], grow && 'flex-1', pads({ pad, padX, padY }), (as === 'ul' || as === 'ol') && 'list-none',
      className,
    ),
    { ...(as === 'ul' || as === 'ol' ? { role: 'list', ...rest } : rest), vars: withTracks ? { ...vars, '--grid-tracks': gridTracks(tracks) } : vars },
    children,
  )
}

/** A Grid child that spans more than one column. */
export function GridItem({ span = 1, as = 'div', className, children, ...rest }: Passthrough & {
  /** Columns to span, or 'full' for the whole row. */
  span?: GridCols | 'full'
  as?: 'div' | 'section' | 'li' | 'article'
  className?: string
  children?: ReactNode
}) {
  return box(as, clsx('min-w-0', SPAN[span], className), rest, children)
}

/* ---- Columns (main + side) ------------------------------------------------ */

/** Standard side-column widths, so pages line up: 16rem, 22rem, 28rem. */
export type ColumnsSideWidth = 'sm' | 'md' | 'lg'
export const COLUMNS_SIDE_WIDTH: Record<ColumnsSideWidth, string> = { sm: '16rem', md: '22rem', lg: '28rem' }

// [stackBelow][side][width]: the grid template once the columns sit side by side.
const TEMPLATE: Record<'md' | 'lg' | 'xl', Record<'start' | 'end', Record<ColumnsSideWidth, string>>> = {
  md: {
    end: { sm: 'md:grid-cols-[minmax(0,1fr)_16rem]', md: 'md:grid-cols-[minmax(0,1fr)_22rem]', lg: 'md:grid-cols-[minmax(0,1fr)_28rem]' },
    start: { sm: 'md:grid-cols-[16rem_minmax(0,1fr)]', md: 'md:grid-cols-[22rem_minmax(0,1fr)]', lg: 'md:grid-cols-[28rem_minmax(0,1fr)]' },
  },
  lg: {
    end: { sm: 'lg:grid-cols-[minmax(0,1fr)_16rem]', md: 'lg:grid-cols-[minmax(0,1fr)_22rem]', lg: 'lg:grid-cols-[minmax(0,1fr)_28rem]' },
    start: { sm: 'lg:grid-cols-[16rem_minmax(0,1fr)]', md: 'lg:grid-cols-[22rem_minmax(0,1fr)]', lg: 'lg:grid-cols-[28rem_minmax(0,1fr)]' },
  },
  xl: {
    end: { sm: 'xl:grid-cols-[minmax(0,1fr)_16rem]', md: 'xl:grid-cols-[minmax(0,1fr)_22rem]', lg: 'xl:grid-cols-[minmax(0,1fr)_28rem]' },
    start: { sm: 'xl:grid-cols-[16rem_minmax(0,1fr)]', md: 'xl:grid-cols-[22rem_minmax(0,1fr)]', lg: 'xl:grid-cols-[28rem_minmax(0,1fr)]' },
  },
}
const STICKY: Record<'md' | 'lg' | 'xl', string> = { md: 'md:sticky md:top-0 md:self-start', lg: 'lg:sticky lg:top-0 lg:self-start', xl: 'xl:sticky xl:top-0 xl:self-start' }
const ORDER_FIRST: Record<'md' | 'lg' | 'xl', string> = { md: 'order-first md:order-none', lg: 'order-first lg:order-none', xl: 'order-first xl:order-none' }
const ORDER_LAST: Record<'md' | 'lg' | 'xl', string> = { md: 'order-last md:order-none', lg: 'order-last lg:order-none', xl: 'order-last xl:order-none' }

export type ColumnsProps = Pads & Omit<Passthrough, 'role'> & {
  /** Which side the narrow column is on. 'end' (right): a detail page's properties and actions. 'start' (left): the list in list-and-detail. Default end. */
  side?: 'start' | 'end'
  /** The side column's width: sm 16rem, md 22rem, lg 28rem. Default md. */
  sideWidth?: ColumnsSideWidth
  /** Below this width the two stack, one above the other. Default lg. */
  stackBelow?: 'md' | 'lg' | 'xl'
  /**
   * When stacked, which comes first. Default: the order of the children in
   * the code, which is the reading order (put Side first in the code for a
   * list-and-detail page). 'main' or 'side' moves one first visually only, so
   * keep the code order the reading order where you can.
   */
  stackOrder?: 'source' | 'main' | 'side'
  /** Space between the columns (and between them when stacked). Default 3. */
  gap?: LayoutGap
  /** Fill the remaining height of a flex column, each column scrolling on its own. */
  fill?: boolean
  /** A rule between the columns when they are side by side (an editor's tree beside its canvas). Use with gap 0 for panes that meet. */
  divided?: boolean
  /** Layout only. */
  className?: string
  /** A ColumnsMain and a ColumnsSide, in reading order. */
  children: ReactNode
}

function ColumnsRoot({ side = 'end', sideWidth = 'md', stackBelow = 'lg', stackOrder = 'source', gap = 3, fill, divided, pad, padX, padY, className, children, ref, vars, ...rest }: ColumnsProps) {
  const setRef = useCssVars(vars, ref)
  const kids = Children.toArray(children).map((child) => {
    if (!isValidElement<ColumnProps>(child)) return child
    const isSide = child.type === ColumnsSide
    const first = stackOrder === 'main' ? !isSide : stackOrder === 'side' ? isSide : false
    const last = stackOrder !== 'source' && !first
    return { ...child, props: { ...child.props, _bp: stackBelow, _fill: fill, _rule: divided && isSide ? RULE[stackBelow][side] : undefined, _order: first ? ORDER_FIRST[stackBelow] : last ? ORDER_LAST[stackBelow] : undefined } } as typeof child
  })
  return (
    <div
      {...rest}
      ref={setRef}
      data-columns-side={side}
      className={clsx(
        'grid min-w-0 grid-cols-1', TEMPLATE[stackBelow][side][sideWidth], GAP[gap], pads({ pad, padX, padY }),
        fill && 'min-h-0 flex-1',
        className,
      )}
    >
      {kids}
    </div>
  )
}

type ColumnProps = Passthrough & {
  /** Layout only. */
  className?: string
  children?: ReactNode
  /** Space between the column's children. Default 3. */
  gap?: LayoutGap
  /** @internal set by Columns */ _bp?: 'md' | 'lg' | 'xl'
  /** @internal */ _fill?: boolean
  /** @internal */ _order?: string
  /** @internal the side column's rule toward the main column (Columns divided) */ _rule?: string
}

/** Columns divided: the side column's edge toward the main column, once side by side. */
const RULE: Record<'md' | 'lg' | 'xl', Record<'start' | 'end', string>> = {
  md: { start: 'border-line md:border-r', end: 'border-line md:border-l' },
  lg: { start: 'border-line lg:border-r', end: 'border-line lg:border-l' },
  xl: { start: 'border-line xl:border-r', end: 'border-line xl:border-l' },
}

/** The wide column. */
export function ColumnsMain({ className, children, gap = 3, _fill, _order, _bp: _ignored, _rule: _noRule, ref, vars, ...rest }: ColumnProps) {
  void _ignored
  void _noRule
  const setRef = useCssVars(vars, ref)
  return <div {...rest} ref={setRef} className={clsx('flex min-w-0 flex-col', GAP[gap], _fill && 'min-h-0 overflow-y-auto', _order, className)}>{children}</div>
}

/**
 * The narrow column. With `label` it is an `<aside>` (supporting content:
 * properties, history, "used in"); without, a plain div (the list in
 * list-and-detail, which is not supporting content).
 */
export function ColumnsSide({ label, sticky, className, children, gap = 3, _bp = 'lg', _fill, _order, _rule, ref, vars, ...rest }: ColumnProps & {
  /** Names the aside for assistive technology ("Details"). Makes it an `<aside>`. */
  label?: string
  /** Stay in view while the main column scrolls (side by side only). */
  sticky?: boolean
}) {
  const cls = clsx('flex min-w-0 flex-col', GAP[gap], sticky && STICKY[_bp], _fill && 'min-h-0 overflow-y-auto', _order, _rule, className)
  const setRef = useCssVars(vars, ref)
  return label
    ? <aside {...rest} ref={setRef} aria-label={label} className={cls}>{children}</aside>
    : <div {...rest} ref={setRef} className={cls}>{children}</div>
}

/**
 * A page body with a main column and a narrower side column of a standard
 * width (16, 22 or 28rem), stacking below a breakpoint. Not resizable and the
 * page scrolls as a whole (for a resizable split, SplitPane).
 *
 *   <Columns side="end" sideWidth="md">
 *     <Columns.Main>…</Columns.Main>
 *     <Columns.Side label="Details" sticky>…</Columns.Side>
 *   </Columns>
 */
export const Columns = Object.assign(ColumnsRoot, { Main: ColumnsMain, Side: ColumnsSide })

/* ---- Center --------------------------------------------------------------- */

const MIN_H = { none: '', sm: 'min-h-32', md: 'min-h-64', lg: 'min-h-96', screen: 'min-h-dvh' }

/**
 * Fills its parent and centres its content both ways: a spinner while a pane
 * loads, an empty state, a lone button. For an empty or error message, put a
 * NonIdealState inside (Center only places it).
 */
export function Center({ as = 'div', minHeight = 'none', fill = true, gap = 3, pad, padX, padY, className, children, ...rest }: Passthrough & Pads & {
  as?: 'div' | 'section' | 'main'
  /** A floor on its height, so it still has room in a short parent: sm 8rem, md 16rem, lg 24rem, screen the full window. */
  minHeight?: keyof typeof MIN_H
  /** Grow to fill a flex parent. Default true. */
  fill?: boolean
  /** Space between children (they stack). Default 3. */
  gap?: LayoutGap
  className?: string
  children?: ReactNode
}) {
  return box(
    as,
    clsx('flex min-w-0 flex-col items-center justify-center text-center', fill && 'flex-1', MIN_H[minHeight], GAP[gap], pads({ pad, padX, padY }), className),
    rest,
    children,
  )
}
