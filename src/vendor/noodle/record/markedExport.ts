/**
 * Marked CSV export (FB-027 4): a list's export carries the protective
 * marking of what it holds. The file's first and last lines are the highest
 * marking of the exported rows (and of the list's own, when it gives one), and
 * the file name says it: `tables-OFFICIAL-SENSITIVE-12.csv`. Cells still go
 * through exportCsv (formula-like text defused); components save the file
 * through useDownload.
 */
import { exportCsv, type DataGridColumn } from '../DataGrid'
import { highestMarking } from '../MarkingBanner'
import type { ListQuery, RecordSource } from '../data/source'
import { recordMarking } from './fields'
import type { FieldDef, MarkingValue } from './types'

/** A marking as one line of text: level and caveats, uppercased, no line breaks. */
const lineOf = (m: string) => m.replace(/[\r\n]+/g, ' ').trim().toUpperCase()

/** A record's own marking: its marking field, else the `_marking` the server sent with it. */
export function recordMarkingOf<R>(fields: FieldDef<R>[], record: R): string | undefined {
  const own = recordMarking(fields, record)
  if (own) return own
  const meta = (record as { _marking?: MarkingValue | string } | null)?._marking
  if (!meta) return undefined
  if (typeof meta === 'string') return meta
  return [meta.marking, ...(meta.caveats ?? [])].join(' ')
}

/** A marking as part of a file name: "SECRET // ABC" → "SECRET-ABC". */
export const markingSlug = (marking: string) => lineOf(marking).replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '')

export type MarkedCsvFile = {
  /** `<base>-<MARKING>-<count>.csv`, or `<base>-<count>.csv` when nothing is marked. */
  name: string
  /** The CSV, between a "# MARKING" line at the top and one at the bottom when marked. */
  text: string
  /** The marking written, if any. */
  marking?: string
}

/**
 * An export of rows as a marked CSV file. `marking` is the list's own (the
 * system's, or the highest of the compartments shown); `markingOf` reads each
 * row's. The file carries the highest of them all (`highestMarking`, in the
 * marking scheme in use) as its first and last line and in its name.
 */
export function markedCsvFile<R>({ name, rows, columns, marking, markingOf }: {
  /** The file name's start ("tables"). */
  name: string
  rows: R[]
  columns: DataGridColumn<R>[]
  marking?: string
  markingOf?: (row: R) => string | undefined
}): MarkedCsvFile {
  const top = highestMarking(marking, ...(markingOf ? rows.map(markingOf) : []))
  const csv = exportCsv(rows, columns)
  if (!top) return { name: `${name}-${rows.length}.csv`, text: csv }
  const line = `# ${lineOf(top)}`
  return { name: `${name}-${markingSlug(top)}-${rows.length}.csv`, text: `${line}\r\n${csv}\r\n${line}`, marking: lineOf(top) }
}

/** Past this many rows an export stops and says so. */
export const EXPORT_LIMIT = 10_000

/**
 * Every row a query matches, read from the source a page at a time (for an
 * export of a server-driven list). Stops at `limit` rows; `truncated` says it did.
 */
export async function fetchAllRows<R>(source: RecordSource<R>, query: ListQuery, { limit = EXPORT_LIMIT, pageSize = 500, signal }: { limit?: number; pageSize?: number; signal?: AbortSignal } = {}): Promise<{ rows: R[]; total: number; truncated: boolean }> {
  const rows: R[] = []
  let total = 0
  let more = false
  for (let page = 0; ; page += 1) {
    const res = await source.list({ ...query, page, pageSize, facets: [] }, { signal })
    total = res.total
    more = !!res.more
    rows.push(...res.rows)
    if (!res.rows.length || (!more && rows.length >= total) || rows.length >= limit) break
  }
  return { rows: rows.slice(0, limit), total, truncated: total > limit || more }
}
