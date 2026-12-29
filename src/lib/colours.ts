/** 30 colours, one per person, most distinct first. They identify people, so they are the same in light and dark. */
export const PALETTE = [
  '#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#42d4f4', '#f032e6', '#9a6324', '#469990', '#000075',
  '#800000', '#808000', '#ffe119', '#000000', '#bfef45', '#ff8fab', '#a78bfa', '#6b7280', '#00a36c', '#c71585',
  '#14532d', '#7c2d12', '#0369a1', '#d2b48c', '#93c5fd', '#65a30d', '#ca8a04', '#155e75', '#a3a3a3', '#ff4500',
]

/** The first colour nobody has yet. */
export function nextColour(used: string[]): string {
  return PALETTE.find((c) => !used.includes(c)) ?? PALETTE[used.length % PALETTE.length]
}
