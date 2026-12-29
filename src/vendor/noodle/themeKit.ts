/**
 * Theme kit: the logic behind brands, shared by the build, the contrast check
 * and the theme builder (Foundations › Theme builder), so a theme edited in the
 * browser is checked by exactly the rules `npm run check` applies and exports
 * exactly what the build would generate.
 *
 *   checkContrast(values)       every CONTRAST_PAIRS row for one set of token values
 *   checkChartSet(colours, …)   the data-viz rules for a categorical set
 *   brandCss / brandSource / brandJson / parseBrandJson   export and import
 *
 * Opt-in: not exported from index.ts, because it needs culori (a build-time
 * package an app may not allow at runtime). Import it from './ds/themeKit'.
 *
 * @opt-in
 */
import { converter, formatHex, parse, wcagContrast, type Color } from 'culori'
import {
  BRANDS, CONTRAST_PAIRS, DEFAULT_FONT, RADIUS, SEMANTIC, brandSelector, brandTokens, chartVars, css, defaultChartSet, resolve,
  brandElevation, type Brand, type BrandChart, type BrandId, type BrandPalette, type Theme,
} from './tokens/index.ts'

type RGB = Color & { r: number; g: number; b: number }
const toRgb = (c: Color) => parse(formatHex(c)) as RGB
const toOklch = converter('oklch')
const toOklab = converter('oklab')

/** A brand as the builder edits it: any id, both modes set. */
export type ThemeDraft = Omit<Brand, 'id' | 'modes'> & { id: string; modes: Record<Theme, BrandPalette> }

/** The colours a brand sets, in editing order, grouped. Every BrandPalette key, required ones first. */
export const PALETTE_GROUPS: { label: string; keys: (keyof BrandPalette)[] }[] = [
  { label: 'Surfaces', keys: ['surface-0', 'surface-1', 'surface-2', 'surface-3', 'surface-hover', 'surface-active', 'field'] },
  { label: 'Lines', keys: ['line', 'line-strong', 'line-field'] },
  { label: 'Text', keys: ['fg', 'fg-muted', 'fg-subtle', 'fg-disabled'] },
  { label: 'Primary', keys: ['primary', 'primary-hover', 'primary-fg', 'primary-text'] },
  { label: 'Success', keys: ['success', 'success-fg', 'success-text'] },
  { label: 'Warning', keys: ['warning', 'warning-fg', 'warning-text'] },
  { label: 'Danger', keys: ['danger', 'danger-fg', 'danger-text'] },
  { label: 'Focus', keys: ['focus'] },
]
export const PALETTE_KEYS = PALETTE_GROUPS.flatMap((g) => g.keys)

/**
 * A token value as an sRGB colour and alpha. Accepts any CSS colour culori
 * parses (hex, oklch()…) and the two color-mix() forms brandTokens() emits:
 *   color-mix(in oklch, C p%, transparent)    -> C at alpha p
 *   color-mix(in oklch, C, white|black p%)     -> C mixed toward white or black in OKLCH
 *   color-mix(in oklch, C1, C2 p%)             -> C1 with p% of C2, in OKLCH
 * Anything else throws, so a new derivation can't be silently skipped.
 */
export function brandColor(value: string): { color: RGB; alpha?: number } {
  const v = value.trim()
  let m = /^color-mix\(in oklch, (.+) (\d+(?:\.\d+)?)%, transparent\)$/.exec(v)
  if (m) return { color: toRgb(parse(m[1])!), alpha: Number(m[2]) / 100 }
  m = /^color-mix\(in oklch, (.+), (white|black) (\d+(?:\.\d+)?)%\)$/.exec(v)
  if (m) {
    const c = toOklch(parse(m[1])!)
    const t = Number(m[3]) / 100
    const target = m[2] === 'white' ? 1 : 0
    // white and black have no hue, so the hue is the colour's own (CSS Color 4 missing-component rule).
    return { color: toRgb({ mode: 'oklch', l: c.l * (1 - t) + target * t, c: (c.c ?? 0) * (1 - t), h: c.h }) }
  }
  // Two colours mixed: C1 with p% of C2 (the brand header tint, surface-1 with a little primary).
  m = /^color-mix\(in oklch, ([^,]+), ([^,]+) (\d+(?:\.\d+)?)%\)$/.exec(v)
  if (m && parse(m[1]) && parse(m[2])) {
    const a = toOklch(parse(m[1])!), b = toOklch(parse(m[2])!)
    const t = Number(m[3]) / 100
    // Shorter-arc hue interpolation, as CSS does; a missing hue takes the other's.
    const ha = a.h ?? b.h ?? 0, hb = b.h ?? a.h ?? 0
    const dh = ((((hb - ha) % 360) + 540) % 360) - 180
    return { color: toRgb({ mode: 'oklch', l: a.l * (1 - t) + b.l * t, c: (a.c ?? 0) * (1 - t) + (b.c ?? 0) * t, h: ha + dh * t }) }
  }
  const p = parse(v)
  if (!p || v.startsWith('color-mix')) throw new Error(`Can't resolve colour ${value}`)
  return { color: toRgb(p) }
}

/** The default brand's semantic colours for a theme, as CSS values (alpha as color-mix, like brand tints). */
export function semanticValues(theme: Theme): Record<string, string> {
  return Object.fromEntries(Object.keys(SEMANTIC[theme]).map((name) => {
    const { color, alpha } = resolve(SEMANTIC[theme][name])
    return [name, alpha === undefined ? css(color) : `color-mix(in oklch, ${css(color)} ${alpha * 100}%, transparent)`]
  }))
}

export type ContrastResult = { fg: string; bg: string; min: number; ratio: number; ok: boolean; fgHex: string; bgHex: string }

/**
 * Every CONTRAST_PAIRS row for one set of token values (a brand's, from
 * brandTokens(), or the default's, from semanticValues()). Translucent tokens
 * are painted on what sits under them: backgrounds on surface-1, text on its
 * background.
 */
export function checkContrast(values: Record<string, string>): ContrastResult[] {
  const token = (name: string) => {
    if (!(name in values)) throw new Error(`No value for ${name}`)
    return brandColor(values[name])
  }
  const painted = (name: string, base: RGB): RGB => {
    const { color: c, alpha } = token(name)
    if (alpha === undefined) return c
    const mix = (k: 'r' | 'g' | 'b') => c[k] * alpha + base[k] * (1 - alpha)
    return { mode: 'rgb', r: mix('r'), g: mix('g'), b: mix('b') }
  }
  const panel = painted('surface-1', { mode: 'rgb', r: 0, g: 0, b: 0 })
  return CONTRAST_PAIRS.map(([fg, bg, min]) => {
    // 'a/b': a painted over b. b may be 'black' or 'white': the worst image under glass.
    const [top, under] = bg.split('/')
    const extreme = (n: string): RGB | undefined => (n === 'black' ? { mode: 'rgb', r: 0, g: 0, b: 0 } : n === 'white' ? { mode: 'rgb', r: 1, g: 1, b: 1 } : undefined)
    const back = painted(top, under ? extreme(under) ?? painted(under, panel) : panel)
    const front = painted(fg, back)
    const ratio = wcagContrast(front, back)
    return { fg, bg, min, ratio, ok: ratio >= min, fgHex: formatHex(front), bgHex: formatHex(back) }
  })
}

/** A brand's or draft's token values for a theme: its own, with derived ones filled in. */
export const draftValues = (draft: ThemeDraft, theme: Theme) => brandTokens(draft as unknown as Brand, theme)!

/** The data-viz lightness band (OKLCH L) a categorical colour must sit in, per theme. */
export const CHART_BAND: Record<Theme, [number, number]> = { light: [0.43, 0.78], dark: [0.48, 0.7] }

export type ChartCheck = { colour: string; lightness: number; chroma: number; inBand: boolean; colourful: boolean; fromPrevious?: number; apart?: boolean }

/**
 * The checks every categorical chart set passes, per colour: inside the
 * lightness band, chroma at least 0.10 (else it reads grey), and at least
 * ΔE 15 (OKLab ×100) from the colour before it. Colour-blind separation needs
 * the dataviz palette checker, which brands.ts records for each built-in set.
 */
export function checkChartSet(colours: string[], theme: Theme): ChartCheck[] {
  const labOf = (h: string) => toOklab(parse(h)!)
  return colours.map((colour, i) => {
    const { l, a, b } = labOf(colour)
    const chroma = Math.hypot(a, b)
    const out: ChartCheck = { colour, lightness: l, chroma, inBand: l >= CHART_BAND[theme][0] && l <= CHART_BAND[theme][1], colourful: chroma >= 0.1 }
    if (i > 0) {
      const p = labOf(colours[i - 1])
      out.fromPrevious = 100 * Math.hypot(l - p.l, a - p.a, b - p.b)
      out.apart = out.fromPrevious >= 15
    }
    return out
  })
}

const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

/** A draft from a built-in brand (the default brand's colours resolved to hex). */
export function draftFrom(brand: Brand): ThemeDraft {
  const modes = Object.fromEntries((['light', 'dark'] as const).map((t) => {
    if (brand.modes) return [t, { ...brand.modes[t] }]
    const values = semanticValues(t)
    const panel = brandColor(values['surface-1']).color
    const hex = (name: string) => {
      const { color, alpha } = brandColor(values[name])
      if (alpha === undefined) return formatHex(color)
      return formatHex({ mode: 'rgb', r: color.r * alpha + panel.r * (1 - alpha), g: color.g * alpha + panel.g * (1 - alpha), b: color.b * alpha + panel.b * (1 - alpha) })
    }
    return [t, Object.fromEntries(PALETTE_KEYS.map((k) => [k, hex(k)])) as BrandPalette]
  })) as Record<Theme, BrandPalette>
  return {
    id: brand.id === 'noodle' ? 'my-brand' : `${brand.id}-custom`,
    label: brand.id === 'noodle' ? 'My brand' : `${brand.label} (custom)`,
    source: `Started from ${brand.label} in the theme builder.`,
    fidelity: 'derived',
    note: '',
    font: brand.font ?? DEFAULT_FONT,
    radius: { sm: RADIUS.sm.px, md: RADIUS.md.px, lg: RADIUS.lg.px, ...brand.radius },
    ...(brand.floatingEdge && { floatingEdge: true }),
    modes,
    chart: brand.chart ? structuredClone(brand.chart) : { light: defaultChartSet('light'), dark: defaultChartSet('dark') },
  }
}

/**
 * The CSS the build generates for this brand: one block per theme, every
 * semantic colour, chart colour, font and radius, on the same selectors.
 * Paste into a stylesheet loaded after tokens.css, then set data-brand="<id>".
 */
export function brandCss(draft: ThemeDraft): string {
  return (['dark', 'light'] as const).map((theme) => {
    const values = draftValues(draft, theme)
    const lines = [
      ...Object.keys(SEMANTIC[theme]).map((n) => `  --${n}: ${values[n]};`),
      ...Object.entries(chartVars(theme, draft.chart?.[theme])).map(([n, v]) => `  --${n}: ${v};`),
      `  --font-sans: ${draft.font ?? DEFAULT_FONT};`,
      ...Object.entries(brandElevation(draft, theme)).map(([n, v]) => `  --${n}: ${v};`),
      ...Object.entries(RADIUS).map(([n, r]) => `  --radius-${n}: ${draft.radius?.[n as 'sm' | 'md' | 'lg'] ?? r.px}px;`),
    ]
    return `${brandSelector(draft.id as BrandId, theme).join(',\n')} {\n${lines.join('\n')}\n}`
  }).join('\n\n') + '\n'
}

const q = (s: string) => `'${s.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`
const paletteSource = (p: BrandPalette, indent: string) => {
  const rows = PALETTE_GROUPS.map((g) => `${indent}${g.keys.map((k) => `${q(k)}: ${q(p[k] ?? "")}`).join(', ')},`)
  return `{\n${rows.join('\n')}\n${indent.slice(2)}}`
}
const chartSource = (c: BrandChart, indent: string) =>
  `{\n${indent}categorical: [${c.categorical.map(q).join(', ')}],\n${indent}sequential: [${c.sequential.map(q).join(', ')}],\n${indent}diverging: [${c.diverging.map(q).join(', ')}],\n${indent}tone: { ${Object.entries(c.tone).map(([k, v]) => `${k}: ${q(v)}`).join(', ')} },\n${indent}reference: ${q(c.reference)},\n${indent.slice(2)}}`

/** The draft as an entry for BRANDS in src/ds/tokens/brands.ts (add its id to BrandId too). */
export function brandSource(d: ThemeDraft): string {
  const r = d.radius
  return `  {
    id: ${q(d.id)},
    label: ${q(d.label)},
    source: ${q(d.source)},
    fidelity: ${q(d.fidelity)},
    note: ${q(d.note)},
    font: ${q(d.font ?? DEFAULT_FONT)},${r ? `\n    radius: { sm: ${r.sm}, md: ${r.md}, lg: ${r.lg} },` : ''}
${d.floatingEdge ? '    floatingEdge: true,\n' : ''}    modes: {
      light: ${paletteSource(d.modes.light, '        ')},
      dark: ${paletteSource(d.modes.dark, '        ')},
    },${d.chart ? `\n    chart: {\n      light: ${chartSource(d.chart.light, '        ')},\n      dark: ${chartSource(d.chart.dark, '        ')},\n    },` : ''}
  },
`
}

/** The draft as JSON: for saving, sharing and importing back into the builder. */
export const brandJson = (d: ThemeDraft) => JSON.stringify({ $schema: 'noodle-brand/1', ...d }, null, 2) + '\n'

/** Read a brand from JSON (brandJson's output). Throws with a plain message when it isn't one. */
export function parseBrandJson(text: string): ThemeDraft {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('That is not JSON.')
  }
  const d = raw as Partial<ThemeDraft> & { $schema?: string }
  if (!d || typeof d !== 'object' || d.$schema !== 'noodle-brand/1') throw new Error('That is not a Noodle brand file (no "$schema": "noodle-brand/1").')
  if (typeof d.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(d.id)) throw new Error('The id must be lower case letters, digits and hyphens, starting with a letter.')
  if (BRANDS.some((b) => b.id === d.id)) throw new Error(`"${d.id}" is a built-in brand. Give the copy its own id.`)
  for (const t of ['light', 'dark'] as const) {
    const p = d.modes?.[t] as Record<string, unknown> | undefined
    if (!p) throw new Error(`No ${t} colours.`)
    for (const k of PALETTE_KEYS) if (!isHex(p[k])) throw new Error(`${t} ${k} must be a hex colour (#rrggbb).`)
    const c = d.chart?.[t]
    if (c && (!Array.isArray(c.categorical) || !c.categorical.every(isHex) || c.categorical.length < 1 || c.categorical.length > 8)) throw new Error(`${t} chart colours must be 1–8 hex colours.`)
  }
  const { $schema: _, ...rest } = d
  return { fidelity: 'derived', source: '', note: '', label: d.id, ...rest } as ThemeDraft
}
