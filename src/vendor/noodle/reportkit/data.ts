/**
 * The report data engine in the browser: rows, fixed and live filters, grouping, the seven
 * aggregates and chart frames. It mirrors kit/document (Dataset, Measure) and kit/charts (Frame) in
 * Go, so a chart on screen and the same chart in the PDF show the same numbers; data.test.ts holds
 * the shared cases.
 */
import type { Column, Dataset, Doc, Measure, NumberFormat, Scalar, Term } from './types.ts'

export type Rows = Scalar[][]
export type Filter = Record<string, Scalar | Scalar[]>

/** A dataset with its rows loaded (inline, or fetched from the bundle's data/ file). */
export type Table = { name: string; columns: Column[]; rows: Rows }

export const key = (v: unknown): string =>
  v === null || v === undefined ? '' : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? String(v) : String(v)

export function num(v: unknown): number | undefined {
  if (typeof v === 'number' && !Number.isNaN(v)) return v
  if (typeof v === 'boolean') return v ? 1 : 0
  return undefined
}

export function table(name: string, d: Dataset, fetched?: Rows): Table {
  return { name, columns: d.columns, rows: fetched ?? d.inline ?? [] }
}

export const index = (t: Table, field: string) => t.columns.findIndex((c) => c.name === field)
export const column = (t: Table, field: string) => t.columns.find((c) => c.name === field)
export const title = (c: Column | undefined, field = '') => c?.label || c?.name || field

const matches = (v: Scalar, want: Scalar | Scalar[]) =>
  Array.isArray(want) ? want.some((w) => key(w) === key(v)) : key(want) === key(v)

/** Rows matching every condition ({field: value or [values]}). Values compare as text. */
export function filter(t: Table, f: Filter | undefined): Table {
  if (!f || Object.keys(f).length === 0) return t
  const idx = Object.entries(f).map(([field, want]) => [index(t, field), want] as const)
  return { ...t, rows: t.rows.filter((r) => idx.every(([i, want]) => i >= 0 && matches(r[i], want))) }
}

/** A filter on a range: [from, to] inclusive, compared as numbers or as ISO text. */
export function between(t: Table, field: string, from?: Scalar, to?: Scalar): Table {
  const i = index(t, field)
  if (i < 0) return t
  const cmp = (a: Scalar, b: Scalar) => (typeof a === 'number' && typeof b === 'number' ? a - b : key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)
  return {
    ...t,
    rows: t.rows.filter((r) => r[i] !== null && (from == null || from === '' || cmp(r[i], from) >= 0) && (to == null || to === '' || cmp(r[i], to) <= 0)),
  }
}

export type Group = { keys: Scalar[]; rows: Rows }

/** Rows split by the values of fields, in the order each key first appears. */
export function groupBy(t: Table, ...fields: string[]): Group[] {
  const idx = fields.map((f) => index(t, f))
  const pos = new Map<string, number>()
  const out: Group[] = []
  for (const r of t.rows) {
    const keys = idx.map((i) => (i >= 0 ? r[i] : null))
    const k = keys.map(key).join('\u0000')
    let g = pos.get(k)
    if (g === undefined) {
      g = out.length
      pos.set(k, g)
      out.push({ keys, rows: [] })
    }
    out[g].rows.push(r)
  }
  return out
}

export type ParsedMeasure = { agg: '' | 'count' | 'count_distinct' | 'sum' | 'mean' | 'median' | 'min' | 'max'; field: string }

export function parseMeasure(m: Measure): ParsedMeasure {
  if (typeof m === 'string') return { agg: '', field: m }
  const [agg, field] = Object.entries(m)[0] ?? ['count', '*']
  return { agg: agg as ParsedMeasure['agg'], field: field ?? '*' }
}

export const parseMeasures = (m: Measure | Measure[]) => (Array.isArray(m) ? m : [m]).map(parseMeasure)

export function measureLabel(t: Table, m: ParsedMeasure): string {
  const name = title(column(t, m.field), m.field)
  switch (m.agg) {
    case '':
      return name
    case 'count':
      return m.field === '*' ? 'Count' : `Count of ${name}`
    case 'count_distinct':
      return `Distinct ${name}`
    case 'mean':
      return `Mean ${name}`
    default:
      return `${m.agg[0].toUpperCase()}${m.agg.slice(1)} of ${name}`
  }
}

/** A measure over rows. A plain field sums its numbers. Undefined when there is nothing to show. */
export function apply(t: Table, m: ParsedMeasure, rows: Rows): number | undefined {
  if (m.agg === 'count' && m.field === '*') return rows.length
  const i = index(t, m.field)
  if (i < 0) return undefined
  if (m.agg === 'count') return rows.filter((r) => r[i] !== null).length
  if (m.agg === 'count_distinct') return new Set(rows.filter((r) => r[i] !== null).map((r) => key(r[i]))).size
  const xs = rows.map((r) => num(r[i])).filter((x): x is number => x !== undefined)
  if (xs.length === 0) return undefined
  switch (m.agg) {
    case '':
    case 'sum':
      return xs.reduce((a, b) => a + b, 0)
    case 'mean':
      return xs.reduce((a, b) => a + b, 0) / xs.length
    case 'median': {
      const s = [...xs].sort((a, b) => a - b)
      const n = s.length
      return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2
    }
    case 'min':
      return xs.reduce((a, b) => (b < a ? b : a))
    case 'max':
      return xs.reduce((a, b) => (b > a ? b : a))
  }
}

/** Word-list lookups. */
export function termOf(doc: Doc, list: string | undefined, code: unknown): Term | undefined {
  if (!list) return undefined
  return doc.terms?.[list]?.find((t) => key(t.code) === key(code))
}

export function termOrder(doc: Doc, c: Column | undefined): Map<string, number> | undefined {
  if (c?.type !== 'term' || !c.terms) return undefined
  return new Map((doc.terms?.[c.terms] ?? []).map((t, i) => [key(t.code), t.order ?? i]))
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** The text shown for a value of a column: a term label, a formatted date or number, or the value. */
export function label(doc: Doc, c: Column | undefined, v: unknown): string {
  if (v === null || v === undefined) return '(none)'
  if (c?.type === 'term') return termOf(doc, c.terms, v)?.label ?? key(v)
  // A whole day written as text (2026-01-11, what SQL's strftime gives) reads as a date too.
  const day = c?.type === 'string' && typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v)
  if ((day || c?.type === 'date' || c?.type === 'datetime') && typeof v === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(v)
    if (m) {
      const d = `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`
      return c?.type === 'datetime' && m[4] ? `${d} ${m[4]}:${m[5]}` : d
    }
  }
  if (typeof v === 'number') return formatNumber(v, c?.format)
  return key(v)
}

/** en-GB numbers, matching kit/charts NumberFormat.Format in Go. */
export function formatNumber(v: number, f: NumberFormat = {}): string {
  if (!Number.isFinite(v)) return '–'
  if (f.bytes) return bytesWords(v, f.digits)
  if (f.seconds) return secondsWords(v)
  let x = f.percent ? v * 100 : v
  let suffix = ''
  if (f.compact) {
    const a = Math.abs(x)
    if (a >= 1e12) [x, suffix] = [x / 1e12, 'tn']
    else if (a >= 1e9) [x, suffix] = [x / 1e9, 'bn']
    else if (a >= 1e6) [x, suffix] = [x / 1e6, 'm']
    else if (a >= 1e3) [x, suffix] = [x / 1e3, 'k']
  }
  let digits = f.digits
  if (digits === undefined) {
    const max = suffix ? 1 : 2
    digits = max
    for (let d = 0; d < max; d++) {
      const p = 10 ** d
      if (Math.abs(Math.round(x * p) - x * p) < 1e-9 * Math.max(1, Math.abs(x * p))) {
        digits = d
        break
      }
    }
  }
  let s = Math.abs(x).toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits })
  if (suffix && f.digits === undefined && s.includes('.')) s = s.replace(/\.?0+$/, '')
  const neg = x < 0 && /[1-9]/.test(s)
  let out = (neg ? '−' : '') + (f.prefix ?? '') + s + suffix
  if (f.percent) out += '%'
  if (f.unit) out += ` ${f.unit}`
  return out
}

/** A duration in seconds, in the largest step that reads naturally: 250 ms, 45 s, 12 min, 3 h, 2 d. */
export function secondsWords(v: number): string {
  if (!Number.isFinite(v)) return '–'
  const a = Math.abs(v)
  const r = (x: number) => (Math.abs(x) < 10 ? Math.round(x * 10) / 10 : Math.round(x))
  if (a === 0) return '0 s'
  if (a < 1) return `${Math.round(v * 1000)} ms`
  if (a < 120) return `${r(v)} s`
  if (a < 7200) return `${r(v / 60)} min`
  if (a < 172800) return `${r(v / 3600)} h`
  return `${r(v / 86400)} d`
}

/** A size in bytes in binary steps: "512 B", "1.5 KB", "2.3 GB". */
export function bytesWords(v: number, digits?: number): string {
  if (!Number.isFinite(v)) return '–'
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  let n = Math.abs(v)
  let i = 0
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i++
  }
  const d = digits ?? (n < 10 && i > 0 ? 1 : 0)
  return `${v < 0 ? '−' : ''}${n.toFixed(d)} ${units[i]}`
}

export type Series = { name: string; key: string; colour?: string; values: (number | undefined)[] }
export type Frame = { categories: string[]; keys: Scalar[]; isTime: boolean; series: Series[]; xLabel: string; yLabel: string }

/** The frame of an x/y chart (x field, y measures, optional series field), as kit/charts XYFrame. */
export function xyFrame(doc: Doc, t: Table, n: { x: string; y: Measure | Measure[]; series?: string; sort?: string; x_name?: string; y_name?: string }, tone: (name: string) => string | undefined): Frame {
  const xcol = column(t, n.x)
  const measures = parseMeasures(n.y)
  const groups = groupBy(t, n.x)
  const order = termOrder(doc, xcol)
  const isTime = xcol?.type === 'date' || xcol?.type === 'datetime'
  const isNum = xcol?.type === 'integer' || xcol?.type === 'number'
  groups.sort((a, b) => {
    const x = a.keys[0]
    const y = b.keys[0]
    if (order) return (order.get(key(x)) ?? 0) - (order.get(key(y)) ?? 0)
    if (isTime) return key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0
    if (isNum) return (num(x) ?? 0) - (num(y) ?? 0)
    return 0
  })
  const f: Frame = {
    categories: groups.map((g) => label(doc, xcol, g.keys[0])),
    keys: groups.map((g) => g.keys[0]),
    isTime,
    series: [],
    xLabel: n.x_name || title(xcol, n.x),
    yLabel: '',
  }
  const pos = new Map(f.keys.map((k, i) => [key(k), i]))
  if (n.series) {
    const scol = column(t, n.series)
    const sorder = termOrder(doc, scol)
    const sgroups = groupBy(t, n.series)
    if (sorder) sgroups.sort((a, b) => (sorder.get(key(a.keys[0])) ?? 0) - (sorder.get(key(b.keys[0])) ?? 0))
    for (const sg of sgroups) {
      const values: (number | undefined)[] = new Array(f.keys.length).fill(undefined)
      for (const g of groupBy({ ...t, rows: sg.rows }, n.x)) values[pos.get(key(g.keys[0]))!] = apply(t, measures[0], g.rows)
      const term = scol?.type === 'term' ? termOf(doc, scol.terms, sg.keys[0]) : undefined
      f.series.push({ name: label(doc, scol, sg.keys[0]), key: key(sg.keys[0]), colour: term?.colour ?? (term?.tone ? tone(term.tone) : undefined), values })
    }
    f.yLabel = n.y_name || measureLabel(t, measures[0])
  } else {
    for (const m of measures) {
      f.series.push({ name: measureLabel(t, m), key: '', values: groups.map((g) => apply(t, m, g.rows)) })
    }
    f.yLabel = n.y_name || (measures.length === 1 ? measureLabel(t, measures[0]) : '')
  }
  sortFrame(f, n.sort)
  return f
}

const total = (f: Frame, i: number) => f.series.reduce((s, se) => s + (se.values[i] ?? 0), 0)

function sortFrame(f: Frame, how?: string) {
  if (!how || how === 'none' || f.isTime) return
  const perm = f.categories.map((_, i) => i)
  const cmp: Record<string, (a: number, b: number) => number> = {
    ascending: (a, b) => total(f, a) - total(f, b),
    y: (a, b) => total(f, a) - total(f, b),
    descending: (a, b) => total(f, b) - total(f, a),
    '-y': (a, b) => total(f, b) - total(f, a),
    x: (a, b) => f.categories[a].toLowerCase().localeCompare(f.categories[b].toLowerCase()),
    '-x': (a, b) => f.categories[b].toLowerCase().localeCompare(f.categories[a].toLowerCase()),
  }
  if (!cmp[how]) return
  perm.sort(cmp[how])
  f.categories = perm.map((i) => f.categories[i])
  f.keys = perm.map((i) => f.keys[i])
  for (const s of f.series) s.values = perm.map((i) => s.values[i])
}

/** Each category's values as shares of its total. */
export function percent(f: Frame): Frame {
  return {
    ...f,
    series: f.series.map((s) => ({ ...s, values: s.values.map((v, i) => (v === undefined ? v : total(f, i) ? v / total(f, i) : 0)) })),
  }
}

/**
 * Series beyond the palette fold into one "Other" series (Noodle's rule: never cycle colours).
 * Series are ranked by their total before folding.
 */
/** Keeps the max-1 largest series and adds the rest into "Other (n)", drawn in `colour` (print does the same). */
export function foldSeries(f: Frame, max: number, colour?: string): Frame {
  if (f.series.length <= max) return f
  const ranked = [...f.series].sort((a, b) => sum(b.values) - sum(a.values))
  const keep = new Set(ranked.slice(0, max - 1))
  const rest = f.series.filter((s) => !keep.has(s))
  const other: Series = {
    name: `Other (${rest.length})`,
    key: '\u0000other',
    colour,
    values: f.categories.map((_, i) => (rest.some((s) => s.values[i] !== undefined) ? rest.reduce((a, s) => a + (s.values[i] ?? 0), 0) : undefined)),
  }
  return { ...f, series: [...f.series.filter((s) => keep.has(s)), other] }
}

const sum = (xs: (number | undefined)[]) => xs.reduce<number>((a, b) => a + (b ?? 0), 0)

/**
 * The rows of a bundle data file. The SDKs (rk.save in Python and R) write it column-major,
 * {"columns": {name: [values]}}; older bundles row-major, {"columns": [names], "rows": [[...]]}.
 * Rows come out in the dataset's declared column order; a file that does not fit gives none.
 */
export function fileRows(file: unknown, declared: string[]): Rows | undefined {
  const f = file as { columns?: unknown; rows?: unknown }
  if (Array.isArray(f?.rows)) return f.rows as Rows
  if (!f || typeof f.columns !== 'object' || f.columns === null || Array.isArray(f.columns)) return undefined
  const cols = f.columns as Record<string, unknown>
  const vals = declared.map((n) => cols[n])
  if (!vals.every(Array.isArray)) return undefined
  const n = (vals[0] as unknown[] | undefined)?.length ?? 0
  if (!vals.every((v) => (v as unknown[]).length === n)) return undefined
  return Array.from({ length: n }, (_, r) => vals.map((v) => (v as Scalar[])[r]))
}

/**
 * The URL of a file inside a report bundle, or undefined when the document names a path that is
 * not plainly inside it. A document is written by an analyst, and the browser resolves "..", "." and
 * "\" before the request leaves, so a path such as "../../../auth/sign-out" would otherwise send the
 * reader's own request to another route of the product.
 */
export function bundleFile(bundleUrl: string, path: string): string | undefined {
  if (typeof path !== 'string' || path === '' || path.length > 512 || /[\\?#%\u0000-\u001f]/.test(path)) return undefined
  const segs = path.split('/')
  if (segs.some((s) => s === '' || s === '.' || s === '..' || s.includes(':'))) return undefined
  return `${bundleUrl.replace(/\/$/, '')}/${segs.map(encodeURIComponent).join('/')}`
}
