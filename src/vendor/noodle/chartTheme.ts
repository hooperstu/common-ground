/**
 * The Noodle look for Apache ECharts, built from the tokens. Colours are hex
 * because ECharts mixes colours itself (hover, fades) and can't read oklch().
 */
import { BRAND_BY_ID, SEMANTIC, TYPE, brandTokens, defaultChartSet, resolve, type BrandId, type Oklch, type Theme, type Tone } from './tokens/index.ts'

function oklchToHex({ l, c, h }: Oklch, alpha = 1) {
  const a = c * Math.cos((h * Math.PI) / 180)
  const b = c * Math.sin((h * Math.PI) / 180)
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
  const rgb = [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ].map((x) => {
    const v = Math.max(0, Math.min(1, x))
    return Math.round((v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055) * 255)
  })
  // ds-lint-ignore-next-line: converts a token to a colour ECharts can parse
  return alpha < 1 ? `rgba(${rgb.join(',')},${alpha})` : `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

/**
 * A semantic colour token as a colour ECharts can read. Under a brand that
 * sets the token, the brand's own value (brand values are hex).
 */
export function tokenColor(theme: Theme, name: string, brand: BrandId = 'noodle') {
  const b = BRAND_BY_ID.get(brand)
  const own = b && brandTokens(b, theme)?.[name]
  if (own && own.startsWith('#')) return own
  const { color, alpha } = resolve(SEMANTIC[theme][name])
  return oklchToHex(color, alpha)
}

export type ChartColors = {
  /** Series colours, in order. Never cycle them: fold extra series into "Other". */
  categorical: string[]
  /** Magnitude, low to high. */
  sequential: string[]
  /** Below to above, 7 steps; index 3 is "no difference". */
  diverging: string[]
  /** Meaning colours for vocabularies (RAG, answer scales, priorities). */
  tone: Record<Tone, string>
  /** Target lines, "today", averages. */
  reference: string
  /** Chart chrome, for options that need it (labels on marks, gaps between fills). */
  fg: string
  fgMuted: string
  fgSubtle: string
  line: string
  lineStrong: string
  surface: string
  surface2: string
  /** Faint fill for bands and shading (alternating periods, ranges). */
  band: string
}

/**
 * Every colour a chart uses, for a theme and brand. A brand with its own chart
 * set (RNDS) gives the series colours; every brand gives the chrome
 * (text, lines, surfaces), so charts match the page around them.
 */
export function chartColors(theme: Theme, brand: BrandId = 'noodle'): ChartColors {
  const set = BRAND_BY_ID.get(brand)?.chart?.[theme] ?? defaultChartSet(theme)
  const t = (name: string) => tokenColor(theme, name, brand)
  return {
    categorical: set.categorical,
    sequential: set.sequential,
    diverging: set.diverging,
    tone: set.tone,
    reference: set.reference,
    fg: t('fg'),
    fgMuted: t('fg-muted'),
    fgSubtle: t('fg-subtle'),
    line: t('line'),
    lineStrong: t('line-strong'),
    surface: t('surface-1'),
    surface2: t('surface-2'),
    band: t('surface-hover'),
  }
}

/**
 * The reader's text scale: the root font size over the 16px default. ECharts
 * draws text in pixels, not rem, so chart text multiplies by this to follow
 * the reader's browser text size like the rest of the page (WCAG 1.4.4). 1
 * outside a browser.
 */
export function textScale(): number {
  if (typeof document === 'undefined' || !document.documentElement) return 1
  const px = parseFloat(getComputedStyle(document.documentElement).fontSize)
  return Number.isFinite(px) && px > 0 ? Math.round((px / 16) * 100) / 100 : 1
}

/**
 * A type-scale step in pixels for text that a canvas or ECharts draws, scaled
 * to the reader's text size. Use it for any fontSize in a chart option:
 * `fontSize: chartFontSize('xl')`, never a number.
 */
export function chartFontSize(step: keyof typeof TYPE, scale = textScale()): number {
  return Math.round(TYPE[step].size * scale * 100) / 100
}

/**
 * The ECharts theme object: chrome is recessive, data carries the colour. <Chart> registers it
 * itself; it is exported for ECharts that runs where <Chart> can't (a sandboxed report frame):
 * send it in and `echarts.registerTheme(name, theme)` there. Override `color` with a report's own
 * colours; never hand-write the axes and text.
 */
export function echartsTheme(theme: Theme, fontFamily: string, brand: BrandId = 'noodle', scale = 1) {
  const k = chartColors(theme, brand)
  const small = chartFontSize('2xs', scale)
  const body = chartFontSize('xs', scale)
  const axisCommon = {
    axisLine: { show: true, lineStyle: { color: k.lineStrong } },
    axisTick: { show: false },
    // The font is named here too: ECharts makes room for axis words measured in its own default font when they
    // only inherit one, and long labels lost their first letters off the edge (FB-374).
    axisLabel: { color: k.fgMuted, fontSize: small, fontFamily, hideOverlap: true },
    nameTextStyle: { color: k.fgSubtle, fontSize: small, fontFamily },
    splitLine: { show: false, lineStyle: { color: k.line, type: [3, 3] } },
    splitArea: { show: false, areaStyle: { color: ['transparent', k.band] } },
  }
  const valueAxis = { ...axisCommon, axisLine: { show: false, lineStyle: { color: k.lineStrong } }, splitLine: { ...axisCommon.splitLine, show: true } }
  return {
    // ECharts guesses light or dark from the background, and a transparent one reads as light: values beside
    // bars and at line ends were dark letters with a white outline on the dark theme (FB-373).
    darkMode: theme === 'dark',
    color: k.categorical,
    backgroundColor: 'transparent',
    textStyle: { fontFamily, color: k.fgMuted, fontSize: small },
    title: { textStyle: { color: k.fg, fontSize: chartFontSize('sm', scale), fontWeight: 600 }, subtextStyle: { color: k.fgSubtle, fontSize: small } },
    // top: 0 keeps the legend above the plot, as in ECharts 5 (ECharts 6 moved its default to the bottom,
    // where it would sit on the x axis labels). An option's own bottom still wins.
    legend: { top: 0, textStyle: { color: k.fgMuted, fontSize: small }, icon: 'roundRect', itemWidth: 10, itemHeight: 10, itemGap: 14, inactiveColor: k.line, pageTextStyle: { color: k.fgMuted } },
    tooltip: {
      confine: true,
      // The pointer may move onto the tip, to read or select its words; Escape hides it (Chart). WCAG 1.4.13.
      enterable: true,
      backgroundColor: k.surface2,
      borderColor: k.lineStrong,
      borderWidth: 1,
      padding: [6, 8],
      textStyle: { color: k.fg, fontSize: body, fontFamily },
      extraCssText: 'box-shadow: var(--elevation-2); border-radius: 4px;',
      // z 1: the hover band and crosshair sit behind the marks (series draw at z 2), so the
      // hovered row or column is highlighted, never covered by an opaque band.
      axisPointer: { z: 1, lineStyle: { color: k.lineStrong }, crossStyle: { color: k.lineStrong }, shadowStyle: { color: k.band } },
    },
    axisPointer: { lineStyle: { color: k.lineStrong }, label: { backgroundColor: k.surface2, color: k.fg, fontSize: small } },
    categoryAxis: axisCommon,
    valueAxis,
    logAxis: valueAxis,
    timeAxis: { ...axisCommon, splitLine: { ...axisCommon.splitLine, show: false } },
    grid: { left: 8, right: 16, top: 24, bottom: 8, containLabel: true },
    line: { lineStyle: { width: 2 }, symbol: 'circle', symbolSize: 6, showSymbol: false, emphasis: { lineStyle: { width: 2 } } },
    bar: { barMaxWidth: 32, itemStyle: { borderRadius: 0 } },
    scatter: { symbolSize: 8, itemStyle: { borderColor: k.surface, borderWidth: 1 } },
    pie: { itemStyle: { borderColor: k.surface, borderWidth: 2 }, label: { color: k.fgMuted, fontSize: small } },
    graph: { label: { color: k.fg, fontSize: small }, lineStyle: { color: k.lineStrong }, itemStyle: { borderColor: k.surface, borderWidth: 1 } },
    sankey: { label: { color: k.fg, fontSize: small }, lineStyle: { color: 'gradient', opacity: 0.35 }, itemStyle: { borderWidth: 0 } },
    treemap: { itemStyle: { borderColor: k.surface, gapWidth: 2 }, label: { fontSize: small }, breadcrumb: { itemStyle: { color: k.surface2, textStyle: { color: k.fgMuted } } } },
    sunburst: { itemStyle: { borderColor: k.surface, borderWidth: 2 }, label: { fontSize: small } },
    funnel: { itemStyle: { borderColor: k.surface, borderWidth: 2 }, label: { color: k.fg, fontSize: small } },
    radar: { axisName: { color: k.fgMuted, fontSize: small }, splitLine: { lineStyle: { color: k.line } }, splitArea: { show: false }, axisLine: { lineStyle: { color: k.line } } },
    gauge: { axisLabel: { color: k.fgMuted }, title: { color: k.fgMuted }, detail: { color: k.fg } },
    candlestick: { itemStyle: { color: k.categorical[0], color0: k.categorical[1], borderColor: k.categorical[0], borderColor0: k.categorical[1] } },
    heatmap: { itemStyle: { borderColor: k.surface, borderWidth: 2 } },
    // Sizes only for piecewise keys: a continuous visualMap keeps ECharts' own bar length.
    visualMap: { textStyle: { color: k.fgMuted, fontSize: small }, itemSymbol: 'roundRect' },
    calendar: {
      itemStyle: { color: 'transparent', borderColor: k.surface, borderWidth: 2 },
      splitLine: { show: true, lineStyle: { color: k.lineStrong, width: 1 } },
      dayLabel: { color: k.fgMuted, fontSize: small },
      monthLabel: { color: k.fgMuted, fontSize: small },
      yearLabel: { color: k.fgSubtle, fontSize: small },
    },
    parallelAxis: {
      axisLine: { lineStyle: { color: k.lineStrong } },
      axisTick: { show: false },
      axisLabel: { color: k.fgMuted, fontSize: small },
      nameTextStyle: { color: k.fg, fontSize: small },
    },
    dataZoom: {
      borderColor: k.line,
      fillerColor: k.band,
      handleStyle: { color: k.surface2, borderColor: k.lineStrong },
      moveHandleStyle: { color: k.lineStrong },
      textStyle: { color: k.fgMuted, fontSize: small },
      dataBackground: { lineStyle: { color: k.lineStrong }, areaStyle: { color: k.band } },
      selectedDataBackground: { lineStyle: { color: k.categorical[0] }, areaStyle: { color: k.band } },
    },
    timeline: {
      lineStyle: { color: k.lineStrong },
      itemStyle: { color: k.lineStrong },
      checkpointStyle: { color: k.categorical[0], borderColor: k.surface },
      controlStyle: { color: k.fgMuted, borderColor: k.fgMuted },
      label: { color: k.fgMuted, fontSize: small },
      emphasis: { label: { color: k.fg }, itemStyle: { color: k.fg }, controlStyle: { color: k.fg, borderColor: k.fg } },
    },
    markLine: { lineStyle: { color: k.reference } },
  }
}

function luminance(hex: string) {
  const v = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(v.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio between two hex colours. */
export function contrastRatio(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/**
 * The text colour that reads on a filled mark (a heatmap cell, a funnel step,
 * a shaded table cell): whichever of near-black and near-white has the higher
 * contrast with `fill`. On a mid-tone neither reaches 4.5:1, so it goes to full
 * black or white, one of which always does. Use it for labels on colour; never
 * put series colours on text.
 */
export function textOn(fill: string) {
  const dark = '#0c1720' // ds-lint-ignore: gray-900, the light theme's fg
  const light = '#f8fafc' // ds-lint-ignore: gray-25, the dark theme's fg-on-fill
  const best = contrastRatio(fill, dark) >= contrastRatio(fill, light) ? dark : light
  if (!(contrastRatio(fill, best) < 4.5)) return best
  return contrastRatio(fill, '#000000') >= contrastRatio(fill, '#ffffff') ? '#000000' : '#ffffff' // ds-lint-ignore: the most contrast there is
}
