/**
 * Column profiles (FB-030 item 3): per column, the share of nulls, distinct
 * values, min and max, the top values with a mini bar, and a histogram for
 * numbers and dates. `profileColumn` is the pure function behind it, so a
 * server can profile the whole table and send the same shape; on the page,
 * `ColumnProfiles` profiles the rows it is given (a preview) when no
 * profiles are passed.
 *
 * Bars are decoration: every count and percentage is text.
 */
import { Truncated } from '../Tooltip'
import type { ReactNode } from 'react'
import { Lock } from 'lucide-react'
import clsx from 'clsx'
import { MarkingTag } from '../MarkingBanner'
import { formatUtc } from '../time'
import type { MarkingValue, SchemaColumn } from '../record/types'

/** What kind of values a column holds, for how it is profiled. */
export type ColumnValueKind = 'number' | 'date' | 'text' | 'boolean' | 'other'

/** One column's profile. Numbers and dates carry min, max and a histogram. */
export type ColumnStats = {
  kind: ColumnValueKind
  /** Values looked at, nulls included. */
  count: number
  nulls: number
  /** Nulls as a share of count, 0–100. */
  nullPct: number
  distinct: number
  /** Smallest and largest: numbers, Dates, or text (by sort order). */
  min?: number | Date | string
  max?: number | Date | string
  mean?: number
  /** The most common values, most first: value as text, count, and share of non-null values (0–100). */
  top: { value: string; count: number; pct: number }[]
  /** Numbers and dates: counts in equal-width bins from min to max. */
  histogram?: number[]
}

const isNull = (v: unknown) => v === null || v === undefined
const asDate = (v: unknown): Date | null => {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) {
    const d = new Date(v)
    return Number.isNaN(d.getTime()) ? null : d
  }
  return null
}

/** The kind a column type name implies ("bigint" → number, "timestamp" → date). */
export function kindOfType(type: string | undefined): ColumnValueKind | undefined {
  if (!type) return undefined
  const t = type.toLowerCase()
  if (/^(tiny|small|big)?int|integer|decimal|numeric|float|double|real|number|long|short/.test(t)) return 'number'
  if (/date|time/.test(t)) return 'date'
  if (/bool/.test(t)) return 'boolean'
  if (/char|text|string|uuid|varchar|enum/.test(t)) return 'text'
  return 'other'
}

const textOf = (v: unknown): string => {
  if (v instanceof Date) return v.toISOString()
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

/**
 * Pure: profile one column's values. `type` is the schema type ("bigint",
 * "timestamp"); without it the kind is read from the values. `bins` sets the
 * histogram's width (default 12); `topN` how many top values (default 5).
 */
export function profileColumn(values: unknown[], type?: string, opts: { bins?: number; topN?: number } = {}): ColumnStats {
  const { bins = 12, topN = 5 } = opts
  const present = values.filter((v) => !isNull(v))
  const nulls = values.length - present.length
  let kind = kindOfType(type)
  if (!kind || kind === 'other') {
    if (present.length && present.every((v) => typeof v === 'number' && Number.isFinite(v))) kind = 'number'
    else if (present.length && present.every((v) => asDate(v))) kind = 'date'
    else if (present.length && present.every((v) => typeof v === 'boolean')) kind = 'boolean'
    else if (present.every((v) => typeof v === 'string')) kind = 'text'
    else kind = 'other'
  }

  const counts = new Map<string, number>()
  for (const v of present) {
    const k = kind === 'date' ? (asDate(v)?.toISOString() ?? textOf(v)) : textOf(v)
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  const top = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, topN)
    .map(([value, count]) => ({ value, count, pct: present.length ? (count / present.length) * 100 : 0 }))

  const out: ColumnStats = {
    kind,
    count: values.length,
    nulls,
    nullPct: values.length ? (nulls / values.length) * 100 : 0,
    distinct: counts.size,
    top,
  }

  const nums: number[] =
    kind === 'number'
      ? present.map(Number).filter((x) => Number.isFinite(x))
      : kind === 'date'
        ? present.map((v) => asDate(v)?.getTime()).filter((x): x is number => x !== undefined)
        : []
  if (nums.length) {
    let lo = Infinity
    let hi = -Infinity
    let sum = 0
    for (const x of nums) { if (x < lo) lo = x; if (x > hi) hi = x; sum += x }
    out.min = kind === 'date' ? new Date(lo) : lo
    out.max = kind === 'date' ? new Date(hi) : hi
    if (kind === 'number') out.mean = sum / nums.length
    const h = new Array<number>(Math.max(1, bins)).fill(0)
    const span = hi - lo
    for (const x of nums) h[span ? Math.min(h.length - 1, Math.floor(((x - lo) / span) * h.length)) : 0]++
    out.histogram = h
  } else if (kind === 'text' && present.length) {
    const sorted = present.map(String).sort((a, b) => a.localeCompare(b))
    out.min = sorted[0]
    out.max = sorted[sorted.length - 1]
  }
  return out
}

/* ---- Component ------------------------------------------------------------ */

const fmtNum = (v: number) => (Number.isInteger(v) ? v.toLocaleString('en-GB') : v.toLocaleString('en-GB', { maximumFractionDigits: 3 }))
const fmtPct = (p: number) => (p === 0 ? '0%' : p < 0.1 ? '<0.1%' : `${p < 10 ? p.toFixed(1).replace(/\.0$/, '') : Math.round(p)}%`)
const fmtValue = (v: number | Date | string | undefined, kind: ColumnValueKind) => {
  if (v === undefined) return ''
  if (v instanceof Date) return formatUtc(v, { time: v.getUTCHours() + v.getUTCMinutes() > 0 })
  if (typeof v === 'number') return fmtNum(v)
  if (kind === 'date') { const d = asDate(v); if (d) return formatUtc(d) }
  return v
}
/** Axis ends: dates as the day only, to fit under the bars. */
const axis = (v: number | Date | string | undefined, kind: ColumnValueKind) => (v instanceof Date ? formatUtc(v) : fmtValue(v, kind))
const fmtTop = (v: string, kind: ColumnValueKind) => (kind === 'date' ? fmtValue(v, kind) : kind === 'number' ? fmtNum(Number(v)) : v)

/** Small bars, drawn with the chart colour. Named for screen readers by `label`. */
function Histogram({ data, label }: { data: number[]; label: string }) {
  const max = Math.max(...data, 1)
  const w = 120
  const h = 28
  const bw = w / data.length
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="block shrink-0">
      {data.map((c, i) => {
        const bh = c ? Math.max(1.5, (c / max) * (h - 1)) : 0
        return <rect key={i} x={i * bw + 0.5} y={h - bh} width={Math.max(1, bw - 1)} height={bh} fill="var(--chart-1)" />
      })}
      <line x1={0} x2={w} y1={h - 0.5} y2={h - 0.5} stroke="var(--line-strong)" strokeWidth={1} />
    </svg>
  )
}

export type ColumnProfilesProps = {
  /** The schema: name, type and description per column, in order. */
  columns: SchemaColumn[]
  /** Rows to profile here (a preview). Ignored for columns that have a profile in `profiles`. */
  rows?: Record<string, unknown>[]
  /** Profiles computed elsewhere (the server, over the whole table), by column name. */
  profiles?: Record<string, ColumnStats>
  /** The table's marking: shown first. */
  marking?: MarkingValue | string
  /** Columns from a stricter compartment: shown as Withheld, with no figures. */
  withheld?: { column: string; reason?: string }[]
  /** What the figures are over, shown above: "Over the 20 preview rows" or "Over all 1,284,330 rows at snapshot 4812". Default: says so for `rows`. */
  basis?: ReactNode
  /** Accessible name of the list. Default "Column profiles". */
  label?: string
  className?: string
}

export function ColumnProfiles({ columns, rows, profiles, marking, withheld = [], basis, label = 'Column profiles', className }: ColumnProfilesProps) {
  const hidden = new Map(withheld.map((w) => [w.column, w]))
  const all: SchemaColumn[] = [...columns, ...withheld.filter((w) => !columns.some((c) => c.name === w.column)).map((w) => ({ name: w.column, type: '' }))]
  const basisText = basis ?? (rows && !profiles ? `Over the ${rows.length.toLocaleString('en-GB')} preview ${rows.length === 1 ? 'row' : 'rows'}, not the whole table.` : undefined)
  return (
    <div className={clsx('flex min-w-0 flex-col gap-2', className)}>
      {(marking || basisText) && (
        <div className="flex flex-wrap items-center gap-2 text-2xs text-fg-muted">
          {marking && (typeof marking === 'string' ? <MarkingTag marking={marking} /> : <MarkingTag marking={marking.marking} caveats={marking.caveats} />)}
          {basisText && <span>{basisText}</span>}
        </div>
      )}
      <ul aria-label={label} className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-2">
        {all.map((c) => {
          const w = hidden.get(c.name)
          const p = w ? undefined : (profiles?.[c.name] ?? (rows ? profileColumn(rows.map((r) => r[c.name]), c.type) : undefined))
          return (
            <li key={c.name} className="flex min-w-0 flex-col gap-1.5 rounded-sm border border-line bg-surface-1 p-2">
              <div className="flex min-w-0 items-baseline gap-2">
                <Truncated><span className="truncate font-mono text-xs font-semibold text-fg">{c.name}</span></Truncated>
                {c.type && <span className="font-mono text-2xs text-fg-muted">{c.type}</span>}
              </div>
              {c.description && <p className="text-2xs text-fg-muted">{c.description}</p>}
              {w ? (
                <p className="inline-flex items-center gap-1 text-2xs text-fg-muted">
                  <Lock size={11} aria-hidden className="shrink-0" />
                  Withheld{w.reason ? `: ${w.reason}` : ''}
                </p>
              ) : !p ? (
                <p className="text-2xs text-fg-muted">No profile yet.</p>
              ) : (
                <ProfileBody p={p} name={c.name} />
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function ProfileBody({ p, name }: { p: ColumnStats; name: string }) {
  const range = p.min !== undefined && p.max !== undefined
  return (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-2xs" data-numeric>
        <dt className="text-fg-muted">Nulls</dt>
        <dd className="text-fg">{fmtPct(p.nullPct)} <span className="text-fg-muted">({fmtNum(p.nulls)} of {fmtNum(p.count)})</span></dd>
        <dt className="text-fg-muted">Distinct</dt>
        <dd className="text-fg">{fmtNum(p.distinct)}</dd>
        {range && (
          <>
            <dt className="text-fg-muted">Min</dt>
            <Truncated><dd className="truncate text-fg">{fmtValue(p.min, p.kind)}</dd></Truncated>
            <dt className="text-fg-muted">Max</dt>
            <Truncated><dd className="truncate text-fg">{fmtValue(p.max, p.kind)}</dd></Truncated>
          </>
        )}
        {p.mean !== undefined && (
          <>
            <dt className="text-fg-muted">Mean</dt>
            <dd className="text-fg">{fmtNum(Math.round(p.mean * 1000) / 1000)}</dd>
          </>
        )}
      </dl>
      {p.histogram && p.histogram.length > 1 && range && (
        <div className="flex flex-col gap-0.5">
          <Histogram data={p.histogram} label={`Histogram of ${name}: ${p.histogram.length} equal bins from ${fmtValue(p.min, p.kind)} to ${fmtValue(p.max, p.kind)}, counts ${p.histogram.join(', ')}`} />
          <div className="flex justify-between gap-2 text-2xs text-fg-muted" aria-hidden data-numeric>
            <Truncated><span className="truncate">{axis(p.min, p.kind)}</span></Truncated>
            <Truncated><span className="truncate">{axis(p.max, p.kind)}</span></Truncated>
          </div>
        </div>
      )}
      {p.top.length > 0 && p.kind !== 'number' && p.kind !== 'date' && (
        <div className="flex flex-col gap-0.5">
          <span className="text-2xs font-medium text-fg-muted">Top values</span>
          <ol className="flex flex-col gap-0.5" aria-label={`Top values of ${name}`}>
            {p.top.map((t) => (
              <li key={t.value} className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-2xs" data-numeric>
                <span className="relative min-w-0">
                  <span aria-hidden className="absolute inset-y-0 left-0 rounded-sm bg-primary-soft" style={{ width: `${Math.max(2, t.pct)}%` }} />
                  <Truncated><span className="relative block truncate px-1 font-mono text-fg">{fmtTop(t.value, p.kind)}</span></Truncated>
                </span>
                <span className="text-fg-muted">{fmtNum(t.count)} ({fmtPct(t.pct)})</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </>
  )
}
