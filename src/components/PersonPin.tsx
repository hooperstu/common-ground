import type { Person } from '../engine'
import { initialsOf, textOn } from '../vendor/noodle'

/** A person's initials on their own colour: the same mark in the lists and on the map. */
export function PersonPin({ person }: { person: Person }) {
  return (
    <span
      aria-hidden
      className="flex size-6 shrink-0 items-center justify-center rounded-full border border-line-strong text-2xs font-semibold"
      style={{ background: person.color, color: textOn(person.color) }}
    >
      {initialsOf(person.name)}
    </span>
  )
}
