/**
 * Tier 1: primitives. Raw colour ramps, never used by components directly.
 *
 * The colours are the Royal Navy Design System's published colour tokens
 * (@royalnavy/design-tokens 4.71, Apache 2.0). Noodle keeps its own step
 * names: a colour ramp's steps 100 to 900 are the Navy's 100 to 900. The greys
 * need more steps than the Navy's twelve, so the ones marked "between" are
 * mixed from the published colours either side.
 *
 * A higher step is darker. How each mode uses the steps: semantic.ts.
 */

export type Oklch = { l: number; c: number; h: number }

/** A published hex colour as OKLCH, precise enough to come back as the same hex. */
export function fromHex(hex: string): Oklch {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const c = Math.hypot(x, y)
  return {
    l: +(0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s).toFixed(4),
    c: c < 0.0005 ? 0 : +c.toFixed(4),
    h: c < 0.0005 ? 0 : +(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360).toFixed(1),
  }
}

const HUE_STEPS = [100, 200, 300, 400, 500, 600, 700, 800, 900]
const ramp = (...hexes: string[]): Record<number, Oklch> => Object.fromEntries(HUE_STEPS.map((s, i) => [s, fromHex(hexes[i])]))
const shades = (steps: Record<number, string>): Record<number, Oklch> => Object.fromEntries(Object.entries(steps).map(([s, hex]) => [s, fromHex(hex)]))

export const PRIMITIVES = {
  /** Navy "Neutral": blue-greys, from white to near-black. */
  gray: shades({
    0: '#ffffff', // white
    25: '#f8fafc', // Neutral 000
    50: '#f1f4f7', // between
    75: '#eaeff3', // between
    100: '#e2e9ee', // Neutral 100
    125: '#dae3e9', // between
    150: '#d2dce3', // between
    200: '#c5d2db', // between
    300: '#b8c7d2', // Neutral 200
    400: '#93a6b4', // between
    500: '#748999', // Neutral 300
    600: '#5a7080', // between
    650: '#4d6474', // between
    675: '#465e6e', // between
    700: '#3e5667', // Neutral 400
    750: '#233745', // Neutral 500
    800: '#1c2d39', // Neutral 600
    850: '#12202b', // Neutral 700
    900: '#0c1720', // Neutral 800
    950: '#0a141b', // Neutral 900
    1000: '#050b10', // below Neutral 900: only the header in dark, and text on a bright fill
  }),
  /** Navy "Action": the product's own colour. The deep end (800, 900) is navy. */
  blue: ramp('#ddf4ff', '#b7dff7', '#85c6f2', '#58aae9', '#3a8fdd', '#2a77c7', '#2661a7', '#274776', '#253b5b'),
  /** Navy "Success". */
  green: ramp('#e5ffd9', '#c6f3b5', '#abe39b', '#8fd57f', '#76c767', '#60b255', '#479442', '#3b6f33', '#3b612c'),
  /** Navy "Warning". */
  amber: ramp('#fffddc', '#fefbb8', '#faed7e', '#f5db54', '#e8c242', '#cf9328', '#ae6d1d', '#8c4f17', '#693a12'),
  /** Navy "Danger". */
  red: ramp('#feeaec', '#fed1d1', '#fea9a9', '#fc7c75', '#f45249', '#ec4138', '#d53229', '#b22820', '#841c1b'),
  /** Navy "Supplementary F", a sea green. Charts only: it is too near success to carry a meaning. */
  teal: ramp('#dfffe9', '#bff4cf', '#8fe2ab', '#5dcd86', '#3fb26d', '#31975e', '#297a4f', '#245c40', '#1f4a35'),
  /** Navy "Supplementary C". The today marker only: no intent uses it, so "now" never reads as a status. */
  purple: ramp('#fee9ff', '#fcd3fd', '#f7b5f9', '#ee89f1', '#e46fe8', '#cc4fd0', '#b43fb8', '#8c358f', '#6c2d6e'),
}

export type RampName = keyof typeof PRIMITIVES

/**
 * Data-visualisation status colours, from the Navy Success, Warning, Danger and
 * Neutral palettes. Validated as a set with the dataviz palette checker (chart.ts
 * repeats them as hex for its tones). Change them only by re-running it.
 */
export const DATA_VIZ: Record<'dark' | 'light', Record<string, Oklch>> = {
  dark: {
    'status-active': fromHex('#479442'),
    'status-pending': fromHex('#e8c242'),
    'status-blocked': fromHex('#ec4138'),
    'status-archived': fromHex('#748999'),
  },
  light: {
    'status-active': fromHex('#3b6f33'),
    'status-pending': fromHex('#cf9328'),
    'status-blocked': fromHex('#d53229'),
    'status-archived': fromHex('#748999'),
  },
}

export function css({ l, c, h }: Oklch, alpha?: number) {
  return `oklch(${+l.toFixed(4)} ${c} ${h}${alpha !== undefined ? ` / ${alpha}` : ''})`
}
