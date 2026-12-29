import { Truncated } from './Tooltip'
import type { ReactNode } from 'react'
import { X, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { PILL, SOLID, type Intent } from './intent'

/**
 * A compact label: a status, a category, an applied filter. `minimal` (the
 * default) is a tint; `solid` is for counts or the one thing that must stand
 * out. Removable tags get a real button with its own accessible name.
 */
export function Tag({ intent = 'none', variant = 'minimal', icon: Icon, onRemove, removeLabel, round, children, className }: {
  intent?: Intent
  variant?: 'minimal' | 'solid'
  icon?: LucideIcon
  onRemove?: () => void
  /** Accessible name of the remove button; defaults to "Remove <text>". */
  removeLabel?: string
  round?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={clsx(
        'inline-flex h-4.5 max-w-full items-center gap-1 px-1.5 text-2xs font-medium whitespace-nowrap',
        round ? 'rounded-full' : 'rounded-sm',
        variant === 'solid' ? SOLID[intent].replace(/hover:\S+|active:\S+/g, '') : PILL[intent],
        className,
      )}
    >
      {Icon && <Icon size={11} aria-hidden className="shrink-0" />}
      <Truncated><span className="truncate">{children}</span></Truncated>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={removeLabel ?? `Remove ${typeof children === 'string' ? children : 'tag'}`}
          className="-mr-1 flex size-3.5 items-center justify-center rounded-sm opacity-70 hover:bg-current/15 hover:opacity-100"
        >
          <X size={10} />
        </button>
      )}
    </span>
  )
}

/** Keyboard shortcut. */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd className={clsx('inline-flex h-4 min-w-4 items-center justify-center rounded-sm border border-line bg-surface-2 px-1 font-mono text-2xs text-fg-muted', className)}>
      {children}
    </kbd>
  )
}

/** A small colour swatch for legends. Shape tells charts apart: square for bars, round for points. */
export function Swatch({ color, shape = 'square', outlined }: {
  color: string
  shape?: 'square' | 'round'
  /** A hairline ring, where the colour may match what is behind it (a theme's page and panel colours). */
  outlined?: boolean
}) {
  return <span aria-hidden className={clsx('inline-block size-2 shrink-0 forced-color-adjust-none', shape === 'round' ? 'rounded-full' : 'rounded-[2px]', outlined && 'outline-1 outline-line-strong outline-solid')} style={{ background: color }} />
}

/** How a legend item is keyed: a colour swatch (default), a line, a dashed or dotted line, or a glyph (an icon, or text such as ‖ or R). */
export type LegendMark = 'swatch' | 'line' | 'dashed' | 'dotted' | LucideIcon | { text: string }

export type LegendItem = {
  label: string
  /** The swatch's, line's or glyph's colour (a CSS colour, e.g. var(--chart-1)). Default: the text colour. */
  color?: string
  /** Default 'swatch'. Lines and glyphs key a diagram's line styles and symbols (FB-092). */
  mark?: LegendMark
}

/** A legend item's key, 16 px wide so lines read as lines. */
function LegendKey({ mark = 'swatch', color, shape }: { mark?: LegendMark; color?: string; shape?: 'square' | 'round' }) {
  if (mark === 'swatch') return <Swatch color={color ?? 'currentColor'} shape={shape} />
  if (mark === 'line' || mark === 'dashed' || mark === 'dotted') {
    return (
      <svg aria-hidden width="16" height="8" viewBox="0 0 16 8" className="shrink-0 overflow-visible" style={color ? { color } : undefined}>
        <line x1="1" y1="4" x2="15" y2="4" stroke="currentColor" strokeWidth={mark === 'dotted' ? 2 : 1.5} strokeLinecap="round" strokeDasharray={mark === 'dashed' ? '4 3' : mark === 'dotted' ? '0.1 3.5' : undefined} />
      </svg>
    )
  }
  if (typeof mark === 'object' && 'text' in mark) {
    return <span aria-hidden className="inline-flex min-w-4 shrink-0 justify-center font-semibold" style={color ? { color } : undefined}>{mark.text}</span>
  }
  const Icon = mark as LucideIcon
  return <Icon aria-hidden size={12} className="shrink-0" style={color ? { color } : undefined} />
}

/**
 * Legend row: always shown for two or more series, so colour is never the
 * only key. Items key with a swatch, or with a line style or glyph (`mark`),
 * for a diagram: solid and dashed links, a delay mark ‖, R and B loops.
 */
export function Legend({ items, shape, className }: {
  items: LegendItem[]
  shape?: 'square' | 'round'
  className?: string
}) {
  return (
    <ul aria-label="Legend" className={clsx('flex flex-wrap items-center gap-3 text-2xs text-fg-muted', className)}>
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1">
          <LegendKey mark={i.mark} color={i.color} shape={shape} />
          {i.label}
        </li>
      ))}
    </ul>
  )
}
