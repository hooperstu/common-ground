/**
 * The design tokens, as data. This is the source of truth:
 * `npm run tokens:build` generates src/ds/generated/tokens.css and
 * tokens.json from it, `npm run tokens:check` validates contrast from it, and
 * the docs site renders its reference tables from it.
 */
import { css, DATA_VIZ, PRIMITIVES, type Oklch, type RampName } from './primitives.ts'
import { SEMANTIC, type Ref, type Theme } from './semantic.ts'

export * from './primitives.ts'
export * from './semantic.ts'
export * from './scales.ts'
export * from './chart.ts'
export * from './brands.ts'
export * from './marking.ts'
export * from './fieldFocus.ts'

/** Resolve a semantic reference to its colour and alpha. */
export function resolve(ref: Ref): { color: Oklch; alpha?: number; ref: string } {
  const [path, alpha] = Array.isArray(ref) ? ref : [ref, undefined]
  const [ramp, step] = path.split('.') as [RampName, string]
  const color = PRIMITIVES[ramp]?.[Number(step)]
  if (!color) throw new Error(`Unknown primitive ${path}`)
  return { color, alpha, ref: path }
}

/** A semantic token's CSS colour value in a theme. */
export function semanticCss(theme: Theme, name: string) {
  if (name.startsWith('chart-')) return css(DATA_VIZ[theme][name.replace('chart-', 'status-')])
  const { color, alpha } = resolve(SEMANTIC[theme][name])
  return css(color, alpha)
}

export { CONTRAST_PAIRS } from './contrast.ts'
