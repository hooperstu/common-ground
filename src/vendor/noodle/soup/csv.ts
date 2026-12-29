/**
 * CSV reading and schema detection for the upload flow (FB-033). Pure, with no
 * DOM and no dependencies, so the browser, a worker and tests all use it.
 *
 * `parseCsv` reads RFC 4180 text (quoted fields, doubled quotes, CRLF, line
 * breaks inside quotes), guesses the delimiter, and reports bad rows with the
 * line they start on instead of throwing. `detectSchema` reads the values and
 * proposes a type per column, with what looks wrong in the file as a whole.
 */

/* ---- Types ------------------------------------------------------------------ */

/** The delimiters `parseCsv` can detect: comma, semicolon, tab, pipe. */
export type CsvDelimiter = ',' | ';' | '\t' | '|'

/** Something wrong with one record: the line it starts on (the header is line 1) and what. */
export type CsvProblem = { line: number; message: string }

export type CsvParseResult = {
  /** The first record, as written (trimmed). */
  header: string[]
  /** Every later record, ragged ones included (they are also in `problems`). */
  rows: string[][]
  /** The line each row starts on, parallel to `rows`. */
  lines: number[]
  /** Bad rows, in file order. Never thrown. */
  problems: CsvProblem[]
  /** The delimiter used: the one given, or the one detected. */
  delimiter: CsvDelimiter
  /** True when `maxRows` stopped the read before the end of the file. */
  truncated: boolean
}

/** The column types detection can propose. Text is the fallback that always loads. */
export type ColumnType = 'integer' | 'decimal' | 'boolean' | 'date' | 'timestamp' | 'text'

/** Why a column needs a look before loading. */
export type ColumnProblem =
  | 'mixed types'
  | 'empty column'
  | 'thousands separators'
  | 'blank name'
  | 'duplicate name'

/** One detected column: what `SchemaReview` edits. */
export type DetectedColumn = {
  name: string
  type: ColumnType
  /** Some rows have no value (empty, NULL, NA, N/A or \N). */
  nullable: boolean
  /** The first value that isn't empty, as written. */
  sample: string
  problems: ColumnProblem[]
  /** How many non-empty values read as each type; more than one key means mixed. */
  counts?: Partial<Record<ColumnType, number>>
  /** How dates are written, when not ISO: `dd/mm/yyyy` (UK, day first). */
  format?: 'dd/mm/yyyy'
}

/** What is wrong with the file as a whole. */
export type FileProblem = {
  kind: 'encoding' | 'duplicate header' | 'blank header' | 'ragged rows' | 'no rows'
  message: string
  /** Data rows affected, counted from 1 (the row after the header). */
  rows?: number[]
}

export type DetectedSchema = { columns: DetectedColumn[]; problems: FileProblem[] }

/* ---- Parsing ------------------------------------------------------------------ */

const DELIMITERS: CsvDelimiter[] = [',', ';', '\t', '|']

/** Count a character outside double quotes, roughly: enough to pick a delimiter. */
function countOutside(line: string, ch: string) {
  let n = 0
  let q = false
  for (const c of line) {
    if (c === '"') q = !q
    else if (c === ch && !q) n++
  }
  return n
}

/**
 * The delimiter that splits the header into the most fields and keeps the same
 * count on the most of the next lines. Comma when nothing splits.
 */
export function detectDelimiter(text: string): CsvDelimiter {
  const lines = text.split(/\r\n|\n|\r/).filter((l) => l.trim() !== '').slice(0, 20)
  if (!lines.length) return ','
  let best: CsvDelimiter = ','
  let bestScore = 0
  for (const d of DELIMITERS) {
    const counts = lines.map((l) => countOutside(l, d))
    const head = counts[0]
    if (!head) continue
    const score = counts.filter((c) => c === head).length * 1000 + head
    if (score > bestScore) { bestScore = score; best = d }
  }
  return best
}

/**
 * Reads CSV text (RFC 4180). Quoted fields may hold the delimiter, doubled
 * quotes ("") and line breaks; CRLF, LF and CR all end a record; a byte order
 * mark is dropped; blank lines are skipped. The delimiter is detected among
 * `,` `;` tab and `|` unless given.
 *
 * Bad records are reported in `problems` with the line they start on, never
 * thrown: a quote that is never closed (the record is then read with that
 * quote as plain text), a stray quote inside an unquoted field, text after a
 * closing quote, and rows with more or fewer fields than the header.
 */
export function parseCsv(text: string, opts: { delimiter?: CsvDelimiter; maxRows?: number } = {}): CsvParseResult {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const d = opts.delimiter ?? detectDelimiter(src)
  const max = opts.maxRows ?? Infinity
  const records: { fields: string[]; line: number }[] = []
  const problems: CsvProblem[] = []
  const n = src.length

  let i = 0
  let line = 1
  let recStart = 0
  let recLine = 1
  let fields: string[] = []
  let field = ''
  let inQ = false
  let afterQuote = false
  let recNoted = false
  let truncated = false
  let stopped = false

  const note = (message: string) => {
    if (recNoted) return
    recNoted = true
    problems.push({ line: recLine, message })
  }
  const endField = () => { fields.push(field); field = ''; afterQuote = false }
  const endRecord = () => {
    endField()
    const blank = fields.length === 1 && fields[0] === ''
    if (!blank) records.push({ fields, line: recLine })
    fields = []
    recNoted = false
  }

  while (i < n) {
    // Header, max rows, and one more to know there was more.
    if (records.length > max + 1) { stopped = true; break }
    const c = src[i]
    if (inQ) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 2; continue }
        inQ = false
        afterQuote = true
        i++
        continue
      }
      if (c === '\r' || c === '\n') {
        field += '\n'
        line++
        i += c === '\r' && src[i + 1] === '\n' ? 2 : 1
        continue
      }
      field += c
      i++
      continue
    }
    if (c === d) { endField(); i++; continue }
    if (c === '\r' || c === '\n') {
      endRecord()
      i += c === '\r' && src[i + 1] === '\n' ? 2 : 1
      line++
      recStart = i
      recLine = line
      continue
    }
    if (c === '"') {
      if (field === '' && !afterQuote) { inQ = true; i++; continue }
      note(afterQuote ? 'Text after a closing quote' : 'A quote inside a field that does not start with one')
      field += c
      i++
      continue
    }
    if (afterQuote) note('Text after a closing quote')
    field += c
    i++
  }
  if (stopped) {
    // Stopped early: what was read is enough.
  } else if (inQ) {
    // An unclosed quote swallowed the rest of the file: report it, then re-read
    // from the record's start with that line's quotes as plain text.
    problems.push({ line: recLine, message: 'A quote is opened and never closed' })
    const again = reparseLiteral(src.slice(recStart), d)
    for (const r of again.records) records.push({ fields: r.fields, line: r.line + recLine - 1 })
    for (const p of again.problems) problems.push({ line: p.line + recLine - 1, message: p.message })
  } else if (field !== '' || fields.length || afterQuote) {
    endRecord()
  }

  const [head, ...body] = records
  let kept = body
  if (body.length > max) { kept = body.slice(0, max); truncated = true }
  const header = (head?.fields ?? []).map((h) => h.trim())
  for (const r of kept) {
    if (r.fields.length !== header.length) {
      problems.push({ line: r.line, message: `Expected ${header.length} ${header.length === 1 ? 'field' : 'fields'}, found ${r.fields.length}` })
    }
  }
  // Problems from records past maxRows don't belong to what was read.
  const lastLine = kept.length ? kept[kept.length - 1].line : head?.line ?? 0
  const shown = truncated ? problems.filter((p) => p.line <= lastLine) : problems
  // A record can be noted twice (a bad quote and ragged): keep both, ordered by line.
  shown.sort((a, b) => a.line - b.line)
  return { header, rows: kept.map((r) => r.fields), lines: kept.map((r) => r.line), problems: shown, delimiter: d, truncated }
}

/**
 * Reads text whose first line opens a quote that never closes: that line is
 * read with quotes as plain characters, and the rest normally.
 */
function reparseLiteral(text: string, d: CsvDelimiter) {
  const m = /\r\n|\n|\r/.exec(text)
  const first = m ? text.slice(0, m.index) : text
  const rest = m ? text.slice(m.index + m[0].length) : ''
  const records: { fields: string[]; line: number }[] = [{ fields: first.split(d), line: 1 }]
  const problems: CsvProblem[] = []
  if (rest) {
    // Parse the rest with a synthetic header so its records come back as rows.
    const parsed = parseCsv(`x\n${rest}`, { delimiter: d })
    parsed.rows.forEach((fields, k) => records.push({ fields, line: parsed.lines[k] }))
    for (const p of parsed.problems) if (!p.message.startsWith('Expected ')) problems.push({ line: p.line, message: p.message })
  }
  return { records, problems }
}

/* ---- Values ------------------------------------------------------------------- */

const NULLS = new Set(['', 'null', 'na', 'n/a', '\\n', 'nan', 'none'])

/** Empty, NULL, NA, N/A, NaN, None or \N (any case, trimmed). */
export const isNullish = (v: string | undefined) => v === undefined || NULLS.has(v.trim().toLowerCase())

const INT = /^[-+]?\d+$/
const INT_SEP = /^[-+]?\d{1,3}(,\d{3})+$/
const DEC = /^[-+]?(\d+\.\d*|\.\d+|\d+)([eE][-+]?\d+)?$/
const DEC_SEP = /^[-+]?\d{1,3}(,\d{3})+\.\d+$/
const BOOL = /^(true|false|yes|no)$/i
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const ISO_TS = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(:(\d{2})(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/
const UK_DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/
const UK_TS = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})(:(\d{2}))?$/

const realDate = (y: number, m: number, d: number) => {
  if (m < 1 || m > 12 || d < 1) return false
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return d <= days
}
const realTime = (h: number, min: number, s = 0) => h < 24 && min < 60 && s < 60

type Kind = { type: ColumnType; sep?: boolean; uk?: boolean }

/** What one value reads as. Callers skip nullish values first. */
export function classifyValue(raw: string): Kind {
  const v = raw.trim()
  if (INT.test(v)) return { type: 'integer' }
  if (INT_SEP.test(v)) return { type: 'integer', sep: true }
  if (DEC.test(v)) return { type: 'decimal' }
  if (DEC_SEP.test(v)) return { type: 'decimal', sep: true }
  if (BOOL.test(v)) return { type: 'boolean' }
  let m = ISO_DATE.exec(v)
  if (m) return realDate(+m[1], +m[2], +m[3]) ? { type: 'date' } : { type: 'text' }
  m = ISO_TS.exec(v)
  if (m) return realDate(+m[1], +m[2], +m[3]) && realTime(+m[4], +m[5], m[7] ? +m[7] : 0) ? { type: 'timestamp' } : { type: 'text' }
  m = UK_DATE.exec(v)
  if (m) return realDate(+m[3], +m[2], +m[1]) ? { type: 'date', uk: true } : { type: 'text' }
  m = UK_TS.exec(v)
  if (m) return realDate(+m[3], +m[2], +m[1]) && realTime(+m[4], +m[5], m[7] ? +m[7] : 0) ? { type: 'timestamp', uk: true } : { type: 'text' }
  return { type: 'text' }
}

/** One type for a set of value types: integer widens to decimal, date to timestamp; anything else is mixed. */
function unify(types: Set<ColumnType>): { type: ColumnType; mixed: boolean } {
  if (types.size === 0) return { type: 'text', mixed: false }
  if (types.size === 1) return { type: [...types][0], mixed: false }
  const only = (...allowed: ColumnType[]) => [...types].every((t) => allowed.includes(t))
  if (only('integer', 'decimal')) return { type: 'decimal', mixed: false }
  if (only('date', 'timestamp')) return { type: 'timestamp', mixed: false }
  return { type: 'text', mixed: true }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`
const list = (items: number[], max = 10) =>
  items.length <= max ? items.join(', ') : `${items.slice(0, max).join(', ')} and ${(items.length - max).toLocaleString('en-GB')} more`

/**
 * Proposes a type for each column from its values: integer, decimal (numbers
 * with thousands separators are read as numbers and flagged), boolean
 * (true/false, yes/no), date (ISO `2026-12-06` or UK `06/12/2026`),
 * timestamp (ISO with a time, or UK with a time) or text. A column whose
 * values disagree is text with "mixed types"; one with no values is text with
 * "empty column".
 *
 * Also reports what is wrong with the whole file: a U+FFFD replacement
 * character (the file was not UTF-8), blank or duplicate header names, rows
 * with more or fewer fields than the header, and no rows at all.
 */
export function detectSchema(header: string[], rows: string[][]): DetectedSchema {
  const problems: FileProblem[] = []
  const seen = new Map<string, number>()
  header.forEach((h) => { const k = h.trim().toLowerCase(); if (k) seen.set(k, (seen.get(k) ?? 0) + 1) })

  const columns: DetectedColumn[] = header.map((rawName, c) => {
    const name = rawName.trim()
    const types = new Set<ColumnType>()
    const counts: Partial<Record<ColumnType, number>> = {}
    let nullable = false
    let sep = false
    let uk = false
    let iso = false
    let sample = ''
    for (const row of rows) {
      const v = row[c]
      if (isNullish(v)) { nullable = true; continue }
      if (!sample) sample = v!.trim()
      const k = classifyValue(v!)
      types.add(k.type)
      counts[k.type] = (counts[k.type] ?? 0) + 1
      if (k.sep) sep = true
      if (k.type === 'date' || k.type === 'timestamp') { if (k.uk) uk = true; else iso = true }
    }
    let { type, mixed } = unify(types)
    // Dates written two ways in one column are mixed too.
    if ((type === 'date' || type === 'timestamp') && uk && iso) { type = 'text'; mixed = true }
    const out: DetectedColumn = { name, type, nullable, sample, problems: [], counts }
    if (mixed) out.problems.push('mixed types')
    if (types.size === 0) out.problems.push('empty column')
    if (sep && (type === 'integer' || type === 'decimal')) out.problems.push('thousands separators')
    if (!name) out.problems.push('blank name')
    else if ((seen.get(name.toLowerCase()) ?? 0) > 1) out.problems.push('duplicate name')
    if (uk && !mixed && (type === 'date' || type === 'timestamp')) out.format = 'dd/mm/yyyy'
    return out
  })

  const bad = new Set<number>()
  header.forEach((h) => { if (h.includes('�')) bad.add(0) })
  rows.forEach((r, i) => { if (r.some((v) => v?.includes('�'))) bad.add(i + 1) })
  if (bad.size) {
    const dataRows = [...bad].filter((r) => r > 0)
    problems.push({
      kind: 'encoding',
      message: `This file is not UTF-8: ${bad.has(0) ? 'the header and ' : ''}${plural(dataRows.length, 'row')} contain characters that could not be read (shown as �). Save it as UTF-8 and upload it again.`,
      rows: dataRows,
    })
  }
  const blanks = header.map((h, i) => (h.trim() ? -1 : i + 1)).filter((i) => i > 0)
  if (blanks.length) problems.push({ kind: 'blank header', message: `${blanks.length === 1 ? 'Column' : 'Columns'} ${blanks.join(', ')} ${blanks.length === 1 ? 'has' : 'have'} no name.` })
  const dups = [...seen].filter(([, k]) => k > 1).map(([name]) => header.find((h) => h.trim().toLowerCase() === name)!.trim())
  if (dups.length) problems.push({ kind: 'duplicate header', message: `More than one column is called ${dups.map((d) => `“${d}”`).join(', ')}.` })
  const ragged = rows.map((r, i) => (r.length !== header.length ? i + 1 : 0)).filter(Boolean)
  if (ragged.length) {
    problems.push({
      kind: 'ragged rows',
      message: `${plural(ragged.length, 'row has', 'rows have')} more or fewer fields than the header (${plural(header.length, 'column')}): ${ragged.length === 1 ? 'row' : 'rows'} ${list(ragged)}.`,
      rows: ragged,
    })
  }
  if (!rows.length) problems.push({ kind: 'no rows', message: 'The file has a header and no rows.' })
  return { columns, problems }
}
