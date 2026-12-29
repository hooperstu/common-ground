/**
 * SchemaReview: the "schema detection" step of the upload flow (FB-033). It
 * shows the detected columns as an editable table (name, type, nullable), the
 * first rows in a DataGrid with each column's type in its header, what looks
 * wrong (bad rows, mixed types, encoding, names) as callouts with counts, and
 * the load mode: append, replace or a new table. Append is turned off, with
 * the reason in words, when the columns don't match the target table's.
 *
 * Controlled: the app holds `columns` (start from `detectSchema`) and `mode`.
 */
import { Truncated } from '../Tooltip'
import { useId, useMemo, type ReactNode } from 'react'
import clsx from 'clsx'
import { DataGrid, type DataGridColumn } from '../DataGrid'
import { Callout } from '../Callout'
import { TextInput } from '../Input'
import { Select } from '../Overlays'
import { Checkbox, Radio, RadioGroup } from '../Toggles'
import { TriangleAlert } from 'lucide-react'
import { Tag } from '../Tag'
import { MarkingTag } from '../MarkingBanner'
import type { MarkingValue, SchemaColumn } from '../record/types'
import type { ColumnType, CsvProblem, DetectedColumn, FileProblem } from './csv'

/* ---- Types and pure helpers ------------------------------------------------------ */

/** How the file's rows go into the table. */
export type LoadMode = 'append' | 'replace' | 'new'

/** How the file's columns differ from a table's. Names compare without case. */
export type SchemaDiff = {
  /** Columns the table has, can't be empty, and the file lacks. */
  missing: string[]
  /** Nullable table columns the file lacks: they load empty, so they don't block appending. */
  unfilled: string[]
  /** Columns in the file the table doesn't have. */
  extra: string[]
  /** Same name, types that don't fit: `file` is the file's type, `table` the table's as written. */
  changed: { name: string; file: ColumnType; table: string }[]
  /** Nothing blocks appending. */
  ok: boolean
}

export const COLUMN_TYPES: { value: ColumnType; label: string }[] = [
  { value: 'integer', label: 'Integer' },
  { value: 'decimal', label: 'Decimal' },
  { value: 'boolean', label: 'Boolean' },
  { value: 'date', label: 'Date' },
  { value: 'timestamp', label: 'Timestamp' },
  { value: 'text', label: 'Text' },
]

const ALIASES: [RegExp, ColumnType][] = [
  [/^(int|integer|bigint|smallint|tinyint|int[0-9]+|long|serial|bigserial)$/, 'integer'],
  [/^(decimal|numeric|number|double|double precision|float|float[0-9]+|real)(\(.*\))?$/, 'decimal'],
  [/^(bool|boolean)$/, 'boolean'],
  [/^date$/, 'date'],
  [/^(timestamp|timestamptz|datetime|datetime2|timestamp with(out)? time zone)(\(.*\))?$/, 'timestamp'],
  [/^(text|string|varchar|char|character varying|nvarchar|utf8|str)(\(.*\))?$/, 'text'],
]

/** An engine's type name ("bigint", "varchar(32)", "timestamptz") as a detected type, or null when unknown. */
export function normaliseType(type: string): ColumnType | null {
  const t = type.trim().toLowerCase()
  for (const [re, out] of ALIASES) if (re.test(t)) return out
  return null
}

/** File type fits table type: the same, or a widening (integer into decimal, date into timestamp). */
const fits = (file: ColumnType, table: ColumnType | null) =>
  table === file || (file === 'integer' && table === 'decimal') || (file === 'date' && table === 'timestamp')

/** How the file's columns differ from a target table's. */
export function compareSchema(columns: Pick<DetectedColumn, 'name' | 'type'>[], target: SchemaColumn[]): SchemaDiff {
  const key = (s: string) => s.trim().toLowerCase()
  const file = new Map(columns.map((c) => [key(c.name), c]))
  const table = new Map(target.map((c) => [key(c.name), c]))
  const missing: string[] = []
  const unfilled: string[] = []
  const changed: SchemaDiff['changed'] = []
  for (const t of target) {
    const f = file.get(key(t.name))
    if (!f) (t.nullable ? unfilled : missing).push(t.name)
    else if (!fits(f.type, normaliseType(t.type))) changed.push({ name: t.name, file: f.type, table: t.type })
  }
  const extra = columns.filter((c) => !table.has(key(c.name))).map((c) => c.name || '(no name)')
  return { missing, unfilled, extra, changed, ok: !missing.length && !extra.length && !changed.length }
}

const names = (xs: string[]) => xs.join(', ')
/** The diff in words: why Append is off. */
function diffText(d: SchemaDiff, targetName: string): string {
  const parts: string[] = []
  if (d.missing.length) parts.push(`Missing from the file: ${names(d.missing)}.`)
  if (d.extra.length) parts.push(`Not in ${targetName}: ${names(d.extra)}.`)
  for (const c of d.changed) parts.push(`${c.name} is ${c.file} in the file and ${c.table} in the table.`)
  return parts.join(' ')
}

/* ---- Component --------------------------------------------------------------------- */

export type SchemaReviewProps = {
  /** The columns as they will load: start from `detectSchema(...).columns`. */
  columns: DetectedColumn[]
  /** Called with the whole new list when a name, type or nullable changes. */
  onColumnsChange: (columns: DetectedColumn[]) => void
  /** The first rows of the file, as parsed (`parseCsv(...).rows`). Only `previewRows` are shown. */
  rows: string[][]
  /** The load mode chosen, or null for none yet. */
  mode: LoadMode | null
  onModeChange: (mode: LoadMode) => void
  /** The table being loaded into, when there is one: Append needs the columns to match it. */
  target?: SchemaColumn[]
  /** The target table's name as people know it ("maritime.ais_positions"), for the reasons. */
  targetName?: string
  /** Bad rows from `parseCsv` (with lines). When given, the file-level "ragged rows" problem is not repeated. */
  parseProblems?: CsvProblem[]
  /** Whole-file problems from `detectSchema`. Name problems are checked live from `columns` instead. */
  fileProblems?: FileProblem[]
  /** The marking the data will carry (the compartment's), shown first. */
  marking?: MarkingValue | string
  /** How many rows to show in the grid. */
  previewRows?: number
  /** Layout. */
  className?: string
}

const TYPE_LABEL = Object.fromEntries(COLUMN_TYPES.map((t) => [t.value, t.label])) as Record<ColumnType, string>
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`
const MAX_LINES = 10

type Problem = { id: string; intent: 'warning' | 'danger'; title: string; body: ReactNode; count: number }

/**
 * The schema detection step. Each section has a heading; problems are listed
 * with counts so people can judge them before loading.
 */
export function SchemaReview({
  columns, onColumnsChange, rows, mode, onModeChange, target, targetName = 'the table', parseProblems, fileProblems,
  marking, previewRows = 20, className,
}: SchemaReviewProps) {
  const id = useId()
  const m = typeof marking === 'string' ? { marking } : marking
  const update = (i: number, patch: Partial<DetectedColumn>) => onColumnsChange(columns.map((c, k) => (k === i ? { ...c, ...patch } : c)))

  /* Names are checked live, so renaming fixes them. */
  const nameIssue = useMemo(() => {
    const counts = new Map<string, number>()
    columns.forEach((c) => { const k = c.name.trim().toLowerCase(); if (k) counts.set(k, (counts.get(k) ?? 0) + 1) })
    return columns.map((c) => (!c.name.trim() ? 'No name' : (counts.get(c.name.trim().toLowerCase()) ?? 0) > 1 ? 'Same name as another column' : null))
  }, [columns])

  const problems = useMemo<Problem[]>(() => {
    const out: Problem[] = []
    if (parseProblems?.length) {
      const shown = parseProblems.slice(0, MAX_LINES)
      out.push({
        id: 'rows', intent: 'warning', count: parseProblems.length, title: `${plural(parseProblems.length, 'bad row')}`,
        body: (
          <>
            <ul className="list-none">
              {shown.map((p, i) => <li key={i}><span data-numeric>Line {p.line.toLocaleString('en-GB')}</span>: {p.message}</li>)}
            </ul>
            {parseProblems.length > MAX_LINES && <p>And {plural(parseProblems.length - MAX_LINES, 'more')}.</p>}
          </>
        ),
      })
    }
    for (const p of fileProblems ?? []) {
      if (p.kind === 'blank header' || p.kind === 'duplicate header') continue
      if (p.kind === 'ragged rows' && parseProblems) continue
      const title = { encoding: 'Not UTF-8', 'ragged rows': 'Rows with the wrong number of fields', 'no rows': 'No rows' }[p.kind]
      out.push({ id: p.kind, intent: p.kind === 'encoding' ? 'danger' : 'warning', count: p.rows?.length ?? 1, title, body: p.message })
    }
    const mixed = columns.filter((c) => c.problems.includes('mixed types'))
    if (mixed.length) {
      out.push({
        id: 'mixed', intent: 'warning', count: mixed.length, title: `Mixed types in ${plural(mixed.length, 'column')}`,
        body: (
          <ul className="list-none">
            {mixed.map((c) => (
              <li key={c.name}>
                <span className="font-mono text-fg">{c.name}</span>
                {`${c.counts ? `: ${Object.entries(c.counts).map(([t, n]) => `${n!.toLocaleString('en-GB')} ${t}`).join(', ')}` : ''}. Loads as ${TYPE_LABEL[c.type].toLowerCase()} unless you change its type; values that don’t fit the type you choose are refused.`}
              </li>
            ))}
          </ul>
        ),
      })
    }
    const seps = columns.filter((c) => c.problems.includes('thousands separators'))
    if (seps.length) {
      out.push({
        id: 'seps', intent: 'warning', count: seps.length, title: `Thousands separators in ${plural(seps.length, 'column')}`,
        body: <>Commas are taken out when loading: {seps.map((c, i) => <span key={c.name}>{i > 0 && ', '}<span className="font-mono text-fg">{c.name}</span></span>)}.</>,
      })
    }
    const empty = columns.filter((c) => c.problems.includes('empty column'))
    if (empty.length) {
      out.push({
        id: 'empty', intent: 'warning', count: empty.length, title: `${plural(empty.length, 'empty column')}`,
        body: <>No values in the rows read: {empty.map((c, i) => <span key={`${c.name}-${i}`}>{i > 0 && ', '}<span className="font-mono text-fg">{c.name || '(no name)'}</span></span>)}. They load as nullable text unless you change them.</>,
      })
    }
    const named = nameIssue.filter(Boolean).length
    if (named) {
      out.push({
        id: 'names', intent: 'warning', count: named, title: `${plural(named, 'column name')} to fix`,
        body: 'Every column needs a name of its own. Change them in the columns table.',
      })
    }
    return out
  }, [parseProblems, fileProblems, columns, nameIssue])

  const diff = useMemo(() => (target ? compareSchema(columns, target) : null), [columns, target])
  const appendReason = !target ? 'Choose a target table to append to.' : diff && !diff.ok ? `The columns don’t match ${targetName}. ${diffText(diff, targetName)}` : null
  const replaceReason = !target ? 'Choose a target table to replace.' : null
  const shownMode = (mode === 'append' && appendReason) || (mode === 'replace' && replaceReason) ? null : mode

  const gridColumns: DataGridColumn<{ i: number; cells: string[] }>[] = columns.map((c, i) => ({
    key: `c${i}`,
    name: c.name || `Column ${i + 1}`,
    header: (
      <span className="flex min-w-0 flex-col leading-tight">
        <Truncated><span className="truncate">{c.name || `Column ${i + 1}`}</span></Truncated>
        <Truncated><span className="truncate font-mono text-2xs font-normal text-fg-muted">{c.type}</span></Truncated>
      </span>
    ),
    value: (r) => r.cells[i] ?? '',
    mono: true,
    align: c.type === 'integer' || c.type === 'decimal' ? 'right' : 'left',
    width: 140,
  }))
  const gridRows = rows.slice(0, previewRows).map((cells, i) => ({ i, cells }))
  const h = (s: string) => `${id}-${s}`

  return (
    <div className={clsx('flex min-w-0 flex-col gap-4 text-xs', className)}>
      {m && <div><MarkingTag marking={m.marking} caveats={m.caveats} /></div>}

      <section className="flex flex-col gap-2">
        <h3 id={h('cols')} className="text-sm font-semibold text-fg">Columns <span className="font-normal text-fg-muted">({columns.length})</span></h3>
        <div className="overflow-x-auto rounded-md border border-line">
          <table className="w-full min-w-[34rem] border-collapse">
            <caption className="sr-only">Detected columns: change a name, type or nullable before loading</caption>
            <thead className="bg-surface-2 text-left text-2xs text-fg-muted">
              <tr>
                <th scope="col" className="px-2 py-1.5 font-medium">Name</th>
                <th scope="col" className="px-2 py-1.5 font-medium">Type</th>
                <th scope="col" className="px-2 py-1.5 font-medium">Nullable</th>
                <th scope="col" className="px-2 py-1.5 font-medium">Sample</th>
                <th scope="col" className="px-2 py-1.5 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {columns.map((c, i) => {
                const label = c.name || `column ${i + 1}`
                const issue = nameIssue[i]
                return (
                  <tr key={i} className="align-top">
                    <td className="px-2 py-1.5">
                      <TextInput
                        size="sm"
                        value={c.name}
                        onChange={(e) => update(i, { name: e.target.value })}
                        aria-label={`Name of column ${i + 1}`}
                        aria-invalid={issue ? true : undefined}
                        aria-describedby={issue ? h(`issue-${i}`) : undefined}
                        className="min-w-32 font-mono"
                      />
                      {issue && <p id={h(`issue-${i}`)} className="mt-0.5 text-2xs text-danger-text">{issue}</p>}
                    </td>
                    <td className="px-2 py-1.5">
                      <Select<ColumnType> size="sm" items={COLUMN_TYPES} value={c.type} onValueChange={(type) => update(i, { type })} label={`Type of ${label}`} className="min-w-28" />
                    </td>
                    <td className="px-2 py-1.5">
                      <Checkbox checked={c.nullable} onCheckedChange={(nullable) => update(i, { nullable })}>
                        <span className="sr-only">{`${label} can be empty`}</span>
                      </Checkbox>
                    </td>
                    <Truncated><td className="max-w-40 truncate px-2 py-1.5 font-mono text-fg-muted">{c.sample || <span className="italic">none</span>}</td></Truncated>
                    <td className="px-2 py-1.5">
                      <span className="flex flex-wrap gap-1">
                        {c.format && <Tag>Day first ({c.format})</Tag>}
                        {c.problems.filter((p) => p !== 'blank name' && p !== 'duplicate name').map((p) => <Tag key={p} intent="warning" icon={TriangleAlert}>{p[0].toUpperCase() + p.slice(1)}</Tag>)}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 id={h('rows')} className="text-sm font-semibold text-fg">
          First rows <span className="font-normal text-fg-muted">({plural(gridRows.length, 'row')}{rows.length > gridRows.length ? ` of ${rows.length.toLocaleString('en-GB')} read` : ''})</span>
        </h3>
        <DataGrid label="First rows of the file" columns={gridColumns} rows={gridRows} rowKey={(r) => String(r.i)} stackBelow={0} surface={1} className="h-64" empty={<p className="p-3 text-fg-muted">No rows.</p>} />
      </section>

      <section className="flex flex-col gap-2">
        <h3 id={h('problems')} className="text-sm font-semibold text-fg">Problems <span className="font-normal text-fg-muted">({problems.length})</span></h3>
        {problems.length === 0 ? (
          <Callout intent="success" title="No problems found" />
        ) : (
          <ul className="flex flex-col gap-2">
            {problems.map((p) => (
              <li key={p.id}>
                <Callout intent={p.intent} title={p.title}>{p.body}</Callout>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h3 id={h('mode')} className="text-sm font-semibold text-fg">Load into the table</h3>
        <RadioGroup aria-labelledby={h('mode')} value={shownMode} onValueChange={(v) => onModeChange(v as LoadMode)}>
          <ModeOption value="append" title="Append" note="Add these rows after the rows already there." reason={appendReason} id={h('append')} />
          <ModeOption value="replace" title="Replace" note="Empty the table, then load these rows. The old rows stay in earlier snapshots." reason={replaceReason} id={h('replace')} />
          <ModeOption value="new" title="New table" note="Make a new table with these columns." id={h('new')} />
        </RadioGroup>
        {diff && diff.unfilled.length > 0 && mode === 'append' && !appendReason && (
          <p className="text-fg-muted">Not in the file, so loaded empty: <span className="font-mono">{names(diff.unfilled)}</span>.</p>
        )}
      </section>
    </div>
  )
}

function ModeOption({ value, title, note, reason, id }: { value: LoadMode; title: string; note: string; reason?: string | null; id: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <Radio value={value} disabled={!!reason} aria-describedby={id}>
        <span className={clsx('font-medium', reason ? 'text-fg-muted' : 'text-fg')}>{title}</span>
      </Radio>
      <p id={id} className="pl-5.5 text-2xs text-fg-muted">
        {note}
        {reason && <span className="mt-0.5 block text-warning-text">{`Not available: ${reason}`}</span>}
      </p>
    </div>
  )
}
