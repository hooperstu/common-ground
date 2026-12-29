/**
 * Chart colours. Every chart in every product takes its colours from here, by
 * the job the colour does:
 *
 *   categorical  identity: one hue per series, in this fixed order, never cycled
 *   sequential   magnitude: one hue, light to dark (heatmaps, choropleths)
 *   diverging    polarity: two hues either side of a grey midpoint
 *   tone         meaning: the words a vocabulary gives a value (red, amber,
 *                green...). The same meaning is the same colour on every chart.
 *
 * Every colour is a published step of the Royal Navy Design System's palettes
 * (primitives.ts). Blue then gold come first, so a chart with one or two series
 * looks like the product; violet waits until the sixth.
 *
 * The categorical sets were validated with the dataviz palette checker against
 * surface-1 in each theme (lightness band, chroma, colour-blind separation of
 * neighbours, normal-vision separation, contrast). Light-theme slots 2 and 8 sit
 * under 3:1 on the surface, so charts always carry tooltips and either direct
 * labels or a legend. All values are hex: ECharts blends colours itself and
 * can't parse oklch(). Change them only by re-running the checker:
 *   node validate_palette.js "<hex,…>" --mode light --surface "#f8fafc"
 */
import type { Theme } from './semantic.ts'

type ByTheme<T> = Record<Theme, T>

export const CATEGORICAL: ByTheme<string[]> = {
  light: ['#2661a7', '#cf9328', '#d84b67', '#8c358f', '#c25c1d', '#603fb8', '#b22820', '#3fb26d'],
  dark: ['#2a77c7', '#ae6d1d', '#f35d7b', '#b43fb8', '#e0712c', '#936fe8', '#d53229', '#3fb26d'],
}

/** Blue, low to high. In the dark theme low values recede into the dark surface. */
const BLUE = ['#b7dff7', '#85c6f2', '#58aae9', '#3a8fdd', '#2a77c7', '#2661a7', '#274776']
export const SEQUENTIAL: ByTheme<string[]> = { light: BLUE, dark: [...BLUE].reverse() }

/**
 * Negative (orange) to positive (blue), grey in the middle: 7 steps, index 3
 * is "no difference". Matches the "below / above" direction vocabulary.
 */
export const DIVERGING: ByTheme<string[]> = {
  light: ['#9d4712', '#e0712c', '#fecaa9', '#e2e9ee', '#85c6f2', '#2a77c7', '#274776'],
  dark: ['#fca975', '#e0712c', '#853a0c', '#233745', '#274776', '#3a8fdd', '#85c6f2'],
}

/**
 * Meaning colours, named after the vocabularies' tones. Green, yellow, red and
 * grey are the status colours (--chart-active…) as hex, so a RAG chart and a
 * status tag agree. Always paired with a label: never colour alone.
 */
export const TONES = ['red', 'orange', 'yellow', 'green', 'blue', 'grey', 'purple'] as const
export type Tone = (typeof TONES)[number]
export const TONE: ByTheme<Record<Tone, string>> = {
  light: {
    red: '#d53229',
    orange: '#e0712c',
    yellow: '#cf9328',
    green: '#3b6f33',
    blue: '#2661a7',
    grey: '#748999',
    purple: '#b43fb8',
  },
  dark: {
    red: '#ec4138',
    orange: '#f48b49',
    yellow: '#e8c242',
    green: '#479442',
    blue: '#3a8fdd',
    grey: '#748999',
    purple: '#e46fe8',
  },
}

/** Reference marks: target lines, "today", averages. Neutral, so they never read as a series. */
export const REFERENCE: ByTheme<string> = { light: '#3e5667', dark: '#b8c7d2' }

/** One theme's chart colours: the default sets, or a brand's (BrandChart in brands.ts). */
export type ChartSet = { categorical: string[]; sequential: string[]; diverging: string[]; tone: Record<Tone, string>; reference: string }

/** The default chart set for a theme. */
export const defaultChartSet = (theme: Theme): ChartSet => ({
  categorical: CATEGORICAL[theme], sequential: SEQUENTIAL[theme], diverging: DIVERGING[theme], tone: TONE[theme], reference: REFERENCE[theme],
})

/**
 * Every chart CSS variable for a theme, as name → value. Always 8 categorical
 * and 7 sequential slots, so a brand block resets every one: a shorter brand
 * set repeats its last colour in the spare slots (CSS users only; charts take
 * the true length from chartColors and fold extra series into "Other").
 */
export function chartVars(theme: Theme, set: ChartSet = defaultChartSet(theme)): Record<string, string> {
  const fill = (a: string[], n: number) => Array.from({ length: n }, (_, i) => a[Math.min(i, a.length - 1)])
  return {
    ...Object.fromEntries(fill(set.categorical, 8).map((c, i) => [`chart-${i + 1}`, c])),
    ...Object.fromEntries(fill(set.categorical, 8).map((c, i) => [`chart-text-${i + 1}`, chartTextColor(c, theme)])),
    ...Object.fromEntries(fill(set.sequential, 7).map((c, i) => [`chart-seq-${i + 1}`, c])),
    ...Object.fromEntries(set.diverging.map((c, i) => [`chart-div-${i + 1}`, c])),
    ...Object.fromEntries(TONES.map((t) => [`chart-tone-${t}`, set.tone[t]])),
    'chart-reference': set.reference,
  }
}

/*
 * Words in a data colour (FB-092): a categorical colour as text. Several
 * slots sit under 3:1 on a light surface, so each gets a text version: the
 * colour mixed toward black (light theme) or white (dark) in sRGB, in 2%
 * steps, until it reaches 4.5:1 on TEXT_GROUND, a ground a little darker
 * (light) or lighter (dark) than every surface. Plain hex, so it works in
 * ECharts, SVG and under a strict CSP. Used by DataText and Legend.
 */
const TEXT_GROUND: Record<Theme, string> = { light: '#cdd8e0', dark: '#233745' }

const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** WCAG contrast of two hex colours. */
export function hexContrast(a: string, b: string): number {
  const la = luminance(rgbOf(a)), lb = luminance(rgbOf(b))
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** A categorical colour made readable as text in a theme (4.5:1 on any surface). */
export function chartTextColor(hex: string, theme: Theme): string {
  const ground = TEXT_GROUND[theme]
  const target = theme === 'light' ? 0 : 1
  const rgb = rgbOf(hex)
  for (let t = 0; t <= 1; t += 0.02) {
    const mixed = rgb.map((c) => c * (1 - t) + target * t)
    const out = '#' + mixed.map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('')
    if (hexContrast(out, ground) >= 4.5) return out
  }
  return theme === 'light' ? '#000000' : '#ffffff'
}
