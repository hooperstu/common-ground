import clsx from 'clsx'
import type { LucideIcon } from 'lucide-react'

/**
 * The Noodle mark: a navy tile holding one thin noodle drawn as an N
 * (up, over, down, under, up). It uses the product's own colour and the icon
 * set's line weight, so it reads as part of the interface.
 *
 * 24-unit grid; the tile has a 5-unit radius, the strand a 2.2-unit stroke with
 * round ends. At 16px and below the strand thickens to 2.6 units so it keeps a
 * whole-pixel weight. Colours are tokens (--primary, --primary-fg), so the mark
 * follows the theme. Construction: Foundations → Logo.
 */
const STRAND = 'M7.5 17V10a2.25 2.25 0 0 1 4.5 0v4a2.25 2.25 0 0 0 4.5 0V7'

/**
 * A product's own glyph for the mark: a lucide icon, or the `d` of a path
 * drawn on the 24-unit grid with a 2.2-unit round stroke (like the strand).
 */
export type LogoGlyph = LucideIcon | string

/**
 * The mark. With no `glyph` it is the Noodle strand; a product built on
 * Noodle passes its own glyph and gets the same tile, radius, colours and
 * stroke, so its mark reads as part of the same family.
 */
export function LogoMark({ size = 20, className, title, glyph }: {
  size?: number
  className?: string
  /** Accessible name. Default "Noodle" with the strand; with a glyph, give the product's name. '' hides the mark from screen readers (when a wordmark beside it names it). */
  title?: string
  /** The product's glyph. Default: the Noodle strand. */
  glyph?: LogoGlyph
}) {
  const name = title ?? (glyph ? '' : 'Noodle')
  const stroke = size <= 16 ? 2.6 : 2.2
  const Icon = typeof glyph === 'string' || !glyph ? null : glyph
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role={name ? 'img' : undefined}
      aria-label={name || undefined}
      aria-hidden={name ? undefined : true}
      className={clsx('shrink-0', className)}
    >
      <rect width="24" height="24" rx="5" fill="var(--primary)" />
      {Icon ? (
        // A lucide icon at 14 of 24 units, centred, with the strand's stroke in its own units (24 → 14).
        <Icon x={5} y={5} width={14} height={14} color="var(--primary-fg)" strokeWidth={(stroke * 24) / 14} absoluteStrokeWidth={false} aria-hidden />
      ) : (
        <path
          d={typeof glyph === 'string' ? glyph : STRAND}
          fill="none"
          stroke="var(--primary-fg)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  )
}

/**
 * Mark and wordmark. The wordmark is "Noodle" set in the system's own type
 * (Inter, semibold, tight tracking), so it matches every heading in the
 * product. `size` is the mark's height. Use the full logo where there's room;
 * the mark alone in tight spaces (favicons, collapsed bars).
 */
export function Logo({ size = 20, suffix, name = 'Noodle', glyph, className }: {
  size?: number
  /** A product or area name after the wordmark, e.g. "Design system". */
  suffix?: string
  /** The wordmark: a product built on Noodle puts its own name here. Default "Noodle". */
  name?: string
  /** The product's glyph for the mark (see LogoMark). Default: the Noodle strand. */
  glyph?: LogoGlyph
  className?: string
}) {
  return (
    <span className={clsx('inline-flex items-center gap-2 select-none', className)}>
      <LogoMark size={size} title="" glyph={glyph} />
      <span className="whitespace-nowrap font-semibold tracking-tight text-fg" style={{ fontSize: `${(size * 0.7) / 16}rem` }}>
        {name}
        {suffix && <span className="ml-1.5 font-normal text-fg-muted">{suffix}</span>}
      </span>
    </span>
  )
}
