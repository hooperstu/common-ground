import PALETTE from './data/person-colours.json'

// 30 colours, one per person, most distinct first. They are data (who is who), not part of the interface,
// so they are the same in light and dark and are not Noodle tokens.
/** The first colour nobody has yet. */
export function nextColour(used: string[]): string {
  return PALETTE.find((c) => !used.includes(c)) ?? PALETTE[used.length % PALETTE.length]
}
