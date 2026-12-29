/**
 * Avatar colours: ten pastels that belong to people and to nothing else. Kept
 * out of the intents and chart colours on purpose, so a face never reads as a
 * status. The same in every theme and brand, with one dark text colour on all.
 */
export const AVATAR_PASTELS = [
  '#f7c6d9', // rose
  '#fbcfae', // peach
  '#f5e39b', // lemon
  '#d0e6a5', // pistachio
  '#b2e5ca', // mint
  '#aee2ea', // aqua
  '#b8d6fa', // sky
  '#cdc4f7', // lavender
  '#e7c1f0', // lilac
  '#dfcfba', // sand
] as const

export const AVATAR_TEXT = '#22262e'

/** A person's pastel: picked by their name, so it looks random and never changes. */
export function avatarColor(name: string): string {
  let h = 8567
  for (const c of name.trim().toLowerCase()) h = (Math.imul(h, 31) + c.codePointAt(0)!) >>> 0
  h = (h ^ (h >>> 15)) >>> 0
  return AVATAR_PASTELS[h % AVATAR_PASTELS.length]
}
