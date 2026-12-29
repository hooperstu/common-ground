import { chartFontSize } from './chartTheme'

let pen: CanvasRenderingContext2D | null | undefined

/** How wide the widest of these texts is drawn in the page's font at a type step, in px. Digits count as
 * wide as a 0, as tables line them up (tabular-nums). An estimate where there is no canvas. */
export function widestText(texts: string[], step: Parameters<typeof chartFontSize>[0], weight = 400): number {
  const size = chartFontSize(step)
  pen ??= typeof document === 'undefined' || typeof CanvasRenderingContext2D === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  if (!pen) return Math.max(0, ...texts.map((t) => t.length)) * size * 0.55
  const p = pen
  p.font = `${weight} ${size}px ${getComputedStyle(document.body).fontFamily}`
  return Math.max(0, ...texts.map((t) => p.measureText(t.replace(/\d/g, '0')).width))
}
