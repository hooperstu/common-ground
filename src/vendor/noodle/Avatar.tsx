import clsx from 'clsx'
import { AVATAR_TEXT, avatarColor } from './tokens/avatar'

/** "Elena Novak" → "EN"; "e.novak" → "EN"; one word → its first two letters. */
export function initialsOf(name: string) {
  const parts = name.trim().split(/[\s._-]+/).filter(Boolean)
  if (!parts.length) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

/**
 * A person as initials in a circle. The name is the accessible text and the
 * tooltip. Each person has one of ten pastels, picked by name. No name: a dashed "Unassigned" circle. Put the name beside it in
 * text when there is room; the avatar alone is for tight spaces (board cards).
 */
export function Avatar({ name, size = 'md', className }: { name: string | null | undefined; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const box = { sm: 'size-6 text-2xs', md: 'size-7 text-2xs', lg: 'size-10 text-sm' }[size]
  if (!name) {
    return (
      <span role="img" aria-label="Unassigned" title="Unassigned" className={clsx('flex shrink-0 items-center justify-center rounded-full border border-dashed border-line-strong text-fg-subtle', box, className)}>
        ?
      </span>
    )
  }
  return (
    <span role="img" aria-label={name} title={name} className={clsx('flex shrink-0 items-center justify-center rounded-full font-semibold', box, className)} style={{ background: avatarColor(name), color: AVATAR_TEXT }}>
      {initialsOf(name)}
    </span>
  )
}
