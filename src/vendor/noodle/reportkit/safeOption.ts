/**
 * An ECharts option written by an analyst (a report's `chart` node, or a notebook output under
 * application/vnd.noodle.chart+json) is drawn in every reader's page, so the parts ECharts turns
 * into HTML or navigation are made inert here before the option reaches Noodle's Chart (audit
 * F-92c3cfc8d3, X-a7b4be4279, F-3b10689a41):
 *
 * - a tooltip's string `formatter` is an HTML template: it is escaped, keeping only line breaks;
 *   `extraCssText`, `className`, `enterable`, `appendTo` and `appendToBody` are dropped;
 * - a title's `link`, `sublink`, `target` and `subtarget` are dropped (no navigation on click);
 * - the toolbox's `dataView` (an HTML view of the data) is dropped;
 * - a Lines series gets a tooltip formatter that escapes its item names (see guardLinesTooltip),
 *   in every series list ECharts reads: option, baseOption, options[] and media[].option.
 *
 * Functions cannot arrive through JSON: any there are the app's own and are kept as they are.
 */

const MAX_DEPTH = 64

export const escapeHTML = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)

/** A tooltip template with its markup escaped; `<br>` stays a line break. */
const escapeTemplate = (s: string) => escapeHTML(s).replace(/&lt;br\s*\/?&gt;/gi, '<br/>')

const TOOLTIP_DROP = new Set(['extraCssText', 'className', 'enterable', 'appendTo', 'appendToBody'])
const TITLE_DROP = new Set(['link', 'sublink', 'target', 'subtarget'])

type Where = 'tooltip' | 'title' | 'toolbox' | 'feature' | ''

function walk(v: unknown, where: Where, depth: number): unknown {
  if (depth > MAX_DEPTH) return undefined
  if (Array.isArray(v)) return v.map((x) => walk(x, where, depth + 1))
  if (!v || typeof v !== 'object') return v // functions too
  const out: Record<string, unknown> = {}
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (where === 'tooltip' && TOOLTIP_DROP.has(k)) continue
    if (where === 'tooltip' && k === 'formatter') {
      if (typeof x === 'string') out[k] = escapeTemplate(x)
      else if (typeof x === 'function') out[k] = x // the app's own code; JSON cannot carry one
      continue
    }
    if (where === 'title' && TITLE_DROP.has(k)) continue
    if (where === 'feature' && k === 'dataView') continue
    const next: Where = k === 'tooltip' ? 'tooltip' : k === 'title' ? 'title' : k === 'toolbox' ? 'toolbox' : where === 'toolbox' && k === 'feature' ? 'feature' : ''
    out[k] = walk(x, next, depth + 1)
  }
  return out
}

/**
 * ECharts before 6.1.0 puts a Lines series item's `name` into the HTML tooltip unescaped
 * (GHSA-fgmj-fm8m-jvvx, CVE-2026-45249) when no tooltip formatter is given. Pass-through options
 * can carry lake data as those names, so such a series gets a formatter that escapes them. The CSP
 * already stops script; this stops injected markup. Remove once Noodle ships ECharts >= 6.1.0.
 * Every series list ECharts reads is covered: the option's, baseOption's, each options[i]'s and
 * each media[i].option's.
 */
export function guardLinesTooltip(option: Record<string, unknown>): Record<string, unknown> {
  const top = option.tooltip as { formatter?: unknown } | undefined
  const topFormatted = !!top && !Array.isArray(top) && top.formatter !== undefined
  const guard = (holder: unknown) => {
    if (!holder || typeof holder !== 'object') return
    const h = holder as Record<string, unknown>
    const tip = h.tooltip as { formatter?: unknown } | undefined
    if (topFormatted || (tip && !Array.isArray(tip) && tip.formatter !== undefined)) return
    const list = Array.isArray(h.series) ? h.series : h.series ? [h.series] : []
    for (const s of list as Record<string, unknown>[]) {
      if (!s || s.type !== 'lines') continue
      const own = (s.tooltip ?? {}) as Record<string, unknown>
      if (own.formatter !== undefined) continue
      s.tooltip = { ...own, formatter: (p: { name?: unknown; seriesName?: unknown }) => escapeHTML(p.name || p.seriesName) }
    }
  }
  guard(option)
  guard(option.baseOption)
  if (Array.isArray(option.options)) option.options.forEach(guard)
  if (Array.isArray(option.media)) for (const m of option.media) guard((m as { option?: unknown } | null)?.option)
  return option
}

/** A copy of an analyst-written ECharts option that is safe to draw in a reader's page. */
export function safeChartOption(option: unknown): Record<string, unknown> {
  const out = walk(option, '', 0)
  return guardLinesTooltip(out && typeof out === 'object' && !Array.isArray(out) ? (out as Record<string, unknown>) : {})
}
