/**
 * A small JQL-style query language for filtering records, with no React in it.
 *
 *   project = ING AND status != Done AND labels = freshness ORDER BY priority DESC
 *
 * The app declares its fields (`QueryField[]`), then:
 *
 *   parseQuery(text, fields)          → { ast, orderBy, errors }
 *   matchQuery(ast, get, ctx)         → does this record match?
 *   completeQuery(text, caret, fields) → suggestions for the word at the caret
 *
 * Grammar (keywords are case-insensitive):
 *
 *   query   := expr? (ORDER BY field (ASC | DESC)?)?
 *   expr    := and (OR and)*
 *   and     := unary ((AND)? unary)*          two terms side by side are ANDed
 *   unary   := NOT unary | "(" expr ")" | clause | word
 *   clause  := field op value
 *            | field (NOT)? IN "(" value ("," value)* ")"
 *            | field IS (NOT)? EMPTY
 *   op      := = | != | ~ | !~ | > | >= | < | <=
 *   value   := word | "quoted words" | function()
 *
 * A word with no operator after it is a free-text term: it matches when the
 * record's searchable text, `get('*')`, contains it.
 *
 * Functions: currentUser() (person fields; `ctx.currentUser`), now(),
 * startOfDay(), startOfWeek() (date fields). Relative dates: -7d, -2w, -12h,
 * +3d, counted from `ctx.now`. A plain date (2026-12-01) is midnight at the
 * start of that day, local time.
 */

/* ---- Types --------------------------------------------------------------- */

/** What kind of value a field holds; it decides the operators and values allowed. */
export type QueryFieldKind = 'option' | 'text' | 'number' | 'date' | 'labels' | 'person'

/** A field people can query. Matched case-insensitively by key, label or alias. */
export type QueryField = {
  /** What `get` is called with, and what ORDER BY returns: "status". */
  key: string
  /** Shown in suggestions and errors: "Status". */
  label: string
  /** Other names that work: ["state"]. */
  aliases?: string[]
  kind: QueryFieldKind
  /** The allowed values of an option field, or the known people of a person field (suggested; others still allowed). */
  values?: { value: string; label: string }[]
}

export type QueryOperator = '=' | '!=' | '~' | '!~' | '>' | '>=' | '<' | '<=' | 'in' | 'not in' | 'is empty' | 'is not empty'

/** A value in a clause: a literal (an option's canonical value when the field has options) or a function call. */
export type QueryValue =
  | { kind: 'literal'; value: string; from: number; to: number }
  | { kind: 'function'; name: 'currentUser' | 'now' | 'startOfDay' | 'startOfWeek'; from: number; to: number }

/** The parsed query. `from`/`to` are offsets into the text. */
export type QueryNode =
  | { type: 'and' | 'or'; children: QueryNode[] }
  | { type: 'not'; child: QueryNode }
  | { type: 'clause'; field: string; kind: QueryFieldKind; op: QueryOperator; values: QueryValue[]; from: number; to: number }
  | { type: 'text'; text: string; from: number; to: number }

/** A problem with the query, with the span of text it is about. */
export type QueryError = { message: string; from: number; to: number }

export type QueryOrder = { field: string; direction: 'asc' | 'desc' }

export type ParsedQuery = {
  /** null for an empty query (matches everything). Clauses with errors are left out. */
  ast: QueryNode | null
  orderBy?: QueryOrder
  errors: QueryError[]
}

/** What the evaluator needs from the app. */
export type QueryContext = {
  /** The value currentUser() stands for (compared with the record's person value). */
  currentUser?: string
  /** "Now" for relative dates and now(). Default: the time of the call. */
  now?: Date
  /** First day of the week for startOfWeek(): 0 Sunday, 1 Monday (default). */
  weekStartsOn?: 0 | 1
}

/** One suggestion: show `label`, replace the completed span with `insert`. */
export type QueryCompletionItem = { label: string; insert: string; detail?: string }

export type QueryCompletion = { from: number; to: number; items: QueryCompletionItem[] }

/* ---- Operators per kind -------------------------------------------------- */

const OPS_BY_KIND: Record<QueryFieldKind, QueryOperator[]> = {
  option: ['=', '!=', 'in', 'not in', 'is empty', 'is not empty'],
  person: ['=', '!=', 'in', 'not in', 'is empty', 'is not empty'],
  labels: ['=', '!=', '~', '!~', 'in', 'not in', 'is empty', 'is not empty'],
  text: ['=', '!=', '~', '!~', 'is empty', 'is not empty'],
  number: ['=', '!=', '>', '>=', '<', '<=', 'in', 'not in', 'is empty', 'is not empty'],
  date: ['=', '!=', '>', '>=', '<', '<=', 'is empty', 'is not empty'],
}

const OP_TEXT: Record<QueryOperator, string> = {
  '=': '=', '!=': '!=', '~': '~', '!~': '!~', '>': '>', '>=': '>=', '<': '<', '<=': '<=',
  in: 'IN', 'not in': 'NOT IN', 'is empty': 'IS EMPTY', 'is not empty': 'IS NOT EMPTY',
}

const OP_DETAIL: Record<QueryOperator, string> = {
  '=': 'is', '!=': 'is not', '~': 'contains', '!~': 'does not contain', '>': 'after / more than', '>=': 'on or after / at least',
  '<': 'before / less than', '<=': 'on or before / at most', in: 'is one of', 'not in': 'is none of', 'is empty': 'has no value', 'is not empty': 'has a value',
}

const FUNCTIONS = { currentuser: 'currentUser', now: 'now', startofday: 'startOfDay', startofweek: 'startOfWeek' } as const

const KEYWORDS = new Set(['AND', 'OR', 'NOT', 'IN', 'IS', 'EMPTY', 'NULL', 'ORDER', 'BY', 'ASC', 'DESC'])

/* ---- Tokenizer ----------------------------------------------------------- */

type Tok = {
  t: 'word' | 'string' | 'func' | 'op' | '(' | ')' | ',' | 'bad'
  v: string
  from: number
  to: number
  /** Strings: false when the closing quote is missing. */
  closed?: boolean
}

const WORD = /[^\s()=!~<>,"';]/

function tokenize(text: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < text.length) {
    const c = text[i]
    if (/\s/.test(c)) { i++; continue }
    if (c === '(' || c === ')' || c === ',') { out.push({ t: c, v: c, from: i, to: i + 1 }); i++; continue }
    const two = text.slice(i, i + 2)
    if (two === '!=' || two === '!~' || two === '>=' || two === '<=') { out.push({ t: 'op', v: two, from: i, to: i + 2 }); i += 2; continue }
    if (c === '=' || c === '~' || c === '>' || c === '<') { out.push({ t: 'op', v: c, from: i, to: i + 1 }); i++; continue }
    if (c === '"' || c === "'") {
      let j = i + 1
      let v = ''
      while (j < text.length && text[j] !== c) {
        if (text[j] === '\\' && j + 1 < text.length) j++
        v += text[j]
        j++
      }
      const closed = j < text.length
      out.push({ t: 'string', v, from: i, to: closed ? j + 1 : j, closed })
      i = closed ? j + 1 : j
      continue
    }
    if (WORD.test(c)) {
      let j = i
      while (j < text.length && WORD.test(text[j])) j++
      const v = text.slice(i, j)
      const call = /^\(\s*\)/.exec(text.slice(j))
      if (call && /^[A-Za-z_]\w*$/.test(v)) {
        out.push({ t: 'func', v, from: i, to: j + call[0].length })
        i = j + call[0].length
      } else {
        out.push({ t: 'word', v, from: i, to: j })
        i = j
      }
      continue
    }
    out.push({ t: 'bad', v: c, from: i, to: i + 1 })
    i++
  }
  return out
}

const kw = (tok: Tok | undefined, word?: string) =>
  !!tok && tok.t === 'word' && KEYWORDS.has(tok.v.toUpperCase()) && (word === undefined || tok.v.toUpperCase() === word)

/* ---- Field lookup and suggestions ---------------------------------------- */

const names = (f: QueryField) => [f.key, f.label, ...(f.aliases ?? [])]

/** The field called `name` (key, label or alias, any case). */
function findField(fields: QueryField[], name: string) {
  const n = name.toLowerCase()
  return fields.find((f) => names(f).some((x) => x.toLowerCase() === n))
}

function distance(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      // A swap of two neighbours ("stauts") costs one edit.
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[a.length][b.length]
}

/** The nearest of `candidates` to `word`, if it is close enough to be a typo. */
function nearest(word: string, candidates: string[]) {
  const w = word.toLowerCase()
  const limit = w.length <= 3 ? 1 : 2
  let best: string | undefined
  let bestD = Infinity
  for (const c of candidates) {
    const d = distance(w, c.toLowerCase())
    if (d < bestD) { bestD = d; best = c }
  }
  return bestD <= limit ? best : undefined
}

const listOf = (xs: string[], max = 8) => (xs.length > max ? `${xs.slice(0, max).join(', ')}, …` : xs.join(', '))

/** Quote a value when it isn't a single bare word. */
const quote = (v: string) => (v !== '' && [...v].every((c) => WORD.test(c)) && !KEYWORDS.has(v.toUpperCase()) ? v : `"${v.replace(/(["\\])/g, '\\$1')}"`)

/* ---- Parser -------------------------------------------------------------- */

/**
 * Parse `text` against the declared fields. Never throws: problems come back
 * in `errors` with the span they're about, worded for the person typing.
 */
export function parseQuery(text: string, fields: QueryField[]): ParsedQuery {
  const toks = tokenize(text)
  const errors: QueryError[] = []
  let p = 0
  const peek = (o = 0) => toks[p + o]
  const end = text.length
  const err = (message: string, from: number, to: number) => errors.push({ message, from, to })

  for (const t of toks) {
    if (t.t === 'string' && !t.closed) err('Missing closing quote.', t.from, t.to)
    if (t.t === 'bad') err(`"${t.v}" isn't part of the query language.`, t.from, t.to)
  }

  const startsTerm = (t: Tok | undefined) =>
    !!t && (t.t === 'string' || t.t === '(' || kw(t, 'NOT') || (t.t === 'word' && !kw(t)))

  function value(field: QueryField | undefined, op: QueryOperator, after: Tok): QueryValue | null {
    const t = peek()
    if (!t || !(t.t === 'word' || t.t === 'string' || t.t === 'func') || (t.t === 'word' && kw(t))) {
      err(`Add a value after "${OP_TEXT[op]}".`, after.from, after.to)
      return null
    }
    p++
    if (t.t === 'func') {
      const name = FUNCTIONS[t.v.toLowerCase() as keyof typeof FUNCTIONS]
      if (!name) {
        err(`Unknown function "${t.v}()". Try: currentUser(), now(), startOfDay(), startOfWeek().`, t.from, t.to)
        return null
      }
      if (field && name === 'currentUser' && field.kind !== 'person') {
        err(`currentUser() only works with person fields, not ${field.label.toLowerCase()}.`, t.from, t.to)
        return null
      }
      if (field && name !== 'currentUser' && field.kind !== 'date') {
        err(`${name}() only works with date fields, not ${field.label.toLowerCase()}.`, t.from, t.to)
        return null
      }
      return { kind: 'function', name, from: t.from, to: t.to }
    }
    const raw = t.v
    if (!field) return { kind: 'literal', value: raw, from: t.from, to: t.to }
    if (field.kind === 'option') {
      const opts = field.values ?? []
      const hit = opts.find((o) => o.value.toLowerCase() === raw.toLowerCase() || o.label.toLowerCase() === raw.toLowerCase())
      if (!hit) {
        if (opts.length) err(`"${raw}" is not a ${field.label.toLowerCase()}. Try: ${listOf(opts.map((o) => o.label))}`, t.from, t.to)
        return opts.length ? null : { kind: 'literal', value: raw, from: t.from, to: t.to }
      }
      return { kind: 'literal', value: hit.value, from: t.from, to: t.to }
    }
    if (field.kind === 'person') {
      const hit = field.values?.find((o) => o.value.toLowerCase() === raw.toLowerCase() || o.label.toLowerCase() === raw.toLowerCase())
      return { kind: 'literal', value: hit ? hit.value : raw, from: t.from, to: t.to }
    }
    if (field.kind === 'number' && (raw.trim() === '' || !Number.isFinite(Number(raw)))) {
      err(`"${raw}" is not a number.`, t.from, t.to)
      return null
    }
    if (field.kind === 'date' && !parseDateLiteral(raw)) {
      err(`"${raw}" is not a date. Use 2026-12-01, -7d or startOfWeek().`, t.from, t.to)
      return null
    }
    return { kind: 'literal', value: raw, from: t.from, to: t.to }
  }

  function clause(): QueryNode | null {
    const ft = toks[p++]
    const field = findField(fields, ft.v)
    if (!field) {
      const guess = nearest(ft.v, fields.flatMap(names))
      const g = guess ? findField(fields, guess)! : undefined
      err(`Unknown field "${ft.v}".${g ? ` Did you mean "${g.key}"?` : ` Try: ${listOf(fields.map((f) => f.key))}`}`, ft.from, ft.to)
    }
    // Values are only checked when the operator suits the field, so one mistake gives one error.
    const fits = (o: QueryOperator) => (field && OPS_BY_KIND[field.kind].includes(o) ? field : undefined)
    let op: QueryOperator
    const ot = peek()
    const values: (QueryValue | null)[] = []
    let last: Tok = ot
    if (ot.t === 'op') {
      p++
      op = ot.v as QueryOperator
      values.push(value(fits(op), op, ot))
      last = toks[p - 1]
    } else if (kw(ot, 'IS')) {
      p++
      const not = kw(peek(), 'NOT')
      if (not) p++
      const e = peek()
      if (kw(e, 'EMPTY') || kw(e, 'NULL')) {
        p++
        last = e
      } else {
        err(`Finish with ${not ? 'IS NOT EMPTY' : 'IS EMPTY or IS NOT EMPTY'}.`, ot.from, toks[p - 1].to)
        return null
      }
      op = not ? 'is not empty' : 'is empty'
    } else {
      // IN or NOT IN
      const not = kw(ot, 'NOT')
      p += not ? 2 : 1
      op = not ? 'not in' : 'in'
      const inTok = toks[p - 1]
      if (peek()?.t !== '(') {
        err(`Put the values in brackets: ${not ? 'NOT IN' : 'IN'} (a, b).`, ot.from, inTok.to)
        return null
      }
      const open = toks[p++]
      last = open
      for (;;) {
        values.push(value(fits(op), op, last))
        last = toks[p - 1]
        if (peek()?.t === ',') { last = toks[p++]; continue }
        break
      }
      if (peek()?.t === ')') last = toks[p++]
      else {
        err('Missing ")" to close the list.', open.from, last.to)
        return null
      }
    }
    if (!field) return null
    if (!OPS_BY_KIND[field.kind].includes(op)) {
      err(`"${OP_TEXT[op]}" doesn't work with ${field.label.toLowerCase()}. Try: ${OPS_BY_KIND[field.kind].map((o) => OP_TEXT[o]).join(', ')}`, ot.from, last.to)
      return null
    }
    if (values.some((v) => v === null)) return null
    return { type: 'clause', field: field.key, kind: field.kind, op, values: values as QueryValue[], from: ft.from, to: last.to }
  }

  function unary(): QueryNode | null {
    const t = peek()
    if (kw(t, 'NOT')) {
      p++
      if (!startsTerm(peek())) {
        err('Add a condition after NOT.', t.from, t.to)
        return null
      }
      const child = unary()
      return child && { type: 'not', child }
    }
    if (t.t === '(') {
      p++
      const inner = or()
      if (peek()?.t === ')') p++
      else err('Missing ")".', t.from, t.to)
      return inner
    }
    // A word or string: a clause when an operator follows, else a search term.
    const n = peek(1)
    if (n && (n.t === 'op' || kw(n, 'IN') || kw(n, 'IS') || (kw(n, 'NOT') && kw(peek(2), 'IN')))) return clause()
    p++
    return { type: 'text', text: t.v, from: t.from, to: t.to }
  }

  function join(type: 'and' | 'or', parts: (QueryNode | null)[]): QueryNode | null {
    const kids = parts.filter((x): x is QueryNode => x !== null).flatMap((x) => (x.type === type ? x.children : [x]))
    return kids.length === 0 ? null : kids.length === 1 ? kids[0] : { type, children: kids }
  }

  function and(): QueryNode | null {
    const parts = [unary()]
    for (;;) {
      const t = peek()
      if (kw(t, 'AND')) {
        p++
        if (!startsTerm(peek())) { err('Add a condition after AND.', t.from, t.to); break }
        parts.push(unary())
      } else if (startsTerm(t)) parts.push(unary())
      else break
    }
    return join('and', parts)
  }

  function or(): QueryNode | null {
    if (!startsTerm(peek())) {
      const t = peek()
      if (t && !kw(t, 'ORDER') && t.t !== ')') err(t.t === 'op' ? `Put a field before "${t.v}".` : `Start with a field or a search word, not "${t.v}".`, t.from, t.to)
      return null
    }
    const parts = [and()]
    for (;;) {
      const t = peek()
      if (!kw(t, 'OR')) break
      p++
      if (!startsTerm(peek())) { err('Add a condition after OR.', t.from, t.to); break }
      parts.push(and())
    }
    return join('or', parts)
  }

  let orderBy: QueryOrder | undefined
  const tops: (QueryNode | null)[] = []
  while (p < toks.length) {
    const t = peek()
    if (kw(t, 'ORDER')) {
      p++
      if (!kw(peek(), 'BY')) { err('Write ORDER BY and a field.', t.from, t.to); break }
      const by = toks[p++]
      const ft = peek()
      if (!ft || !(ft.t === 'word' || ft.t === 'string') || kw(ft)) { err('Add a field to order by.', t.from, by.to); break }
      p++
      const f = findField(fields, ft.v)
      if (!f) {
        const guess = nearest(ft.v, fields.flatMap(names))
        err(`Unknown field "${ft.v}".${guess ? ` Did you mean "${findField(fields, guess)!.key}"?` : ''}`, ft.from, ft.to)
      }
      let direction: 'asc' | 'desc' = 'asc'
      if (kw(peek(), 'ASC') || kw(peek(), 'DESC')) direction = toks[p++].v.toLowerCase() as 'asc' | 'desc'
      if (f) orderBy = { field: f.key, direction }
      if (p < toks.length) err('ORDER BY goes at the end of the query.', toks[p].from, end)
      break
    }
    if (t.t === 'bad') { p++; continue }
    const before = p
    tops.push(or())
    if (p < toks.length && !kw(peek(), 'ORDER')) {
      const s = peek()
      if (p === before || s.t === ')' || kw(s)) {
        if (s.t === ')') err('This ")" has no matching "(".', s.from, s.to)
        else if (p !== before || !errors.some((e) => e.from === s.from)) err(`Unexpected "${s.v}".`, s.from, s.to)
        p++
      }
    }
  }
  return { ast: join('and', tops), orderBy, errors: dedupe(errors) }
}

function dedupe(errors: QueryError[]) {
  const seen = new Set<string>()
  return errors
    .filter((e) => {
      const k = `${e.from}:${e.to}:${e.message}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .sort((a, b) => a.from - b.from)
}

/* ---- Dates --------------------------------------------------------------- */

type DateValue = { at: Date; day: boolean }

/** 2026-12-01, 2026-12-01T09:30, or relative -7d / +2w / -12h. Day-only dates are local midnight. */
function parseDateLiteral(raw: string, now = new Date()): DateValue | null {
  const rel = /^([-+])(\d+)([dwh])$/i.exec(raw)
  if (rel) {
    const n = Number(rel[2]) * (rel[1] === '-' ? -1 : 1)
    const unit = rel[3].toLowerCase()
    const ms = unit === 'h' ? 3_600_000 : unit === 'd' ? 86_400_000 : 604_800_000
    return { at: new Date(now.getTime() + n * ms), day: false }
  }
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw)
  if (day) {
    const d = new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]))
    return d.getMonth() === Number(day[2]) - 1 ? { at: d, day: true } : null
  }
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(raw)) {
    const d = new Date(raw)
    return Number.isNaN(d.getTime()) ? null : { at: d, day: false }
  }
  return null
}

function toDate(v: unknown): Date | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v
  if (typeof v === 'number') return new Date(v)
  if (typeof v === 'string' && v) return parseDateLiteral(v)?.at ?? (Number.isNaN(new Date(v).getTime()) ? null : new Date(v))
  return null
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const sameDay = (a: Date, b: Date) => startOfDay(a).getTime() === startOfDay(b).getTime()

function resolveDate(v: QueryValue, ctx: QueryContext): DateValue | null {
  const now = ctx.now ?? new Date()
  if (v.kind === 'literal') return parseDateLiteral(v.value, now)
  if (v.name === 'now') return { at: now, day: false }
  if (v.name === 'startOfDay') return { at: startOfDay(now), day: true }
  if (v.name === 'startOfWeek') {
    const s = startOfDay(now)
    const back = (s.getDay() - (ctx.weekStartsOn ?? 1) + 7) % 7
    s.setDate(s.getDate() - back)
    return { at: s, day: true }
  }
  return null
}

/* ---- Evaluator ----------------------------------------------------------- */

const asList = (v: unknown): string[] =>
  v === null || v === undefined || v === '' ? [] : Array.isArray(v) ? v.filter((x) => x !== null && x !== undefined && x !== '').map(String) : [String(v)]

const isEmpty = (v: unknown) => (v instanceof Date ? false : asList(v).length === 0)

function equals(kind: QueryFieldKind, actual: unknown, v: QueryValue, ctx: QueryContext): boolean {
  if (kind === 'date') {
    const a = toDate(actual)
    const q = resolveDate(v, ctx)
    return !!a && !!q && sameDay(a, q.at)
  }
  if (kind === 'number') {
    const a = typeof actual === 'number' ? actual : Number(actual)
    return actual !== null && actual !== undefined && actual !== '' && v.kind === 'literal' && a === Number(v.value)
  }
  const want = v.kind === 'function' ? (v.name === 'currentUser' ? ctx.currentUser : undefined) : v.value
  if (want === undefined) return false
  const w = want.toLowerCase()
  return asList(actual).some((x) => x.toLowerCase() === w)
}

function compare(kind: QueryFieldKind, actual: unknown, v: QueryValue, ctx: QueryContext): number | null {
  if (kind === 'date') {
    const a = toDate(actual)
    const q = resolveDate(v, ctx)
    return a && q ? a.getTime() - q.at.getTime() : null
  }
  if (actual === null || actual === undefined || actual === '' || v.kind !== 'literal') return null
  const a = typeof actual === 'number' ? actual : Number(actual)
  return Number.isFinite(a) ? a - Number(v.value) : null
}

/**
 * Does the record match? `get(fieldKey)` returns the record's value for a
 * field: a string, string[] (labels), number, Date or ISO date string, or
 * null. Free-text terms call `get('*')` for the record's searchable text.
 * A null `ast` (empty query) matches everything.
 */
export function matchQuery(ast: QueryNode | null, get: (fieldKey: string) => unknown, ctx: QueryContext = {}): boolean {
  if (!ast) return true
  switch (ast.type) {
    case 'and': return ast.children.every((c) => matchQuery(c, get, ctx))
    case 'or': return ast.children.some((c) => matchQuery(c, get, ctx))
    case 'not': return !matchQuery(ast.child, get, ctx)
    case 'text': {
      const t = ast.text.toLowerCase()
      return asList(get('*')).some((x) => x.toLowerCase().includes(t))
    }
    case 'clause': {
      const actual = get(ast.field)
      const [v] = ast.values
      switch (ast.op) {
        case 'is empty': return isEmpty(actual)
        case 'is not empty': return !isEmpty(actual)
        case '=': return equals(ast.kind, actual, v, ctx)
        case '!=': return !equals(ast.kind, actual, v, ctx)
        case 'in': return ast.values.some((x) => equals(ast.kind, actual, x, ctx))
        case 'not in': return !ast.values.some((x) => equals(ast.kind, actual, x, ctx))
        case '~':
        case '!~': {
          const w = v.kind === 'literal' ? v.value.toLowerCase() : ''
          const has = asList(actual).some((x) => x.toLowerCase().includes(w))
          return ast.op === '~' ? has : !has
        }
        default: {
          const d = compare(ast.kind, actual, v, ctx)
          if (d === null) return false
          return ast.op === '>' ? d > 0 : ast.op === '>=' ? d >= 0 : ast.op === '<' ? d < 0 : d <= 0
        }
      }
    }
  }
}

/* ---- Completion ---------------------------------------------------------- */

type State = 'term' | 'op' | 'value' | 'is' | 'isNot' | 'notIn' | 'listOpen' | 'list' | 'listSep' | 'after' | 'by' | 'orderField' | 'orderDir' | 'done'

/**
 * Suggestions for the word at `caret`: field names, the operators that work
 * for the field, its values (options, people, date functions), then AND, OR
 * and ORDER BY. Replace `text.slice(from, to)` with an item's `insert`.
 */
export function completeQuery(text: string, caret: number, fields: QueryField[]): QueryCompletion {
  const toks = tokenize(text)
  // The word being typed: a word or string token that touches the caret.
  const cur = toks.find((t) => t.from < caret && caret <= t.to && (t.t === 'word' || t.t === 'string' || t.t === 'func'))
  const before = toks.filter((t) => t.to <= (cur ? cur.from : caret))
  const from = cur ? cur.from : caret
  const to = cur ? cur.to : caret
  const partial = cur ? (cur.t === 'func' ? cur.v : cur.v.slice(0, caret - cur.from - (cur.t === 'string' ? 1 : 0))) : ''

  let state: State = 'term'
  let field: QueryField | undefined
  let depth = 0
  for (let i = 0; i < before.length; i++) {
    const t = before[i]
    const K = t.t === 'word' ? t.v.toUpperCase() : ''
    const isKw = kw(t)
    switch (state) {
      case 'term':
        if (K === 'NOT' || t.t === '(') { if (t.t === '(') depth++; break }
        if (K === 'ORDER') { state = 'by'; break }
        if (t.t === 'word' || t.t === 'string') { field = findField(fields, t.v); state = 'op' }
        break
      case 'op':
        if (t.t === 'op') state = 'value'
        else if (K === 'IN') state = 'listOpen'
        else if (K === 'NOT') state = 'notIn'
        else if (K === 'IS') state = 'is'
        else if (K === 'AND' || K === 'OR') state = 'term'
        else if (K === 'ORDER') state = 'by'
        else { state = 'term'; i-- } // the previous word was a search term
        break
      case 'notIn': state = K === 'IN' ? 'listOpen' : 'term'; break
      case 'is': state = K === 'NOT' ? 'isNot' : 'after'; break
      case 'isNot': state = 'after'; break
      case 'value': state = 'after'; break
      case 'listOpen': state = t.t === '(' ? 'list' : 'after'; break
      case 'list': state = 'listSep'; break
      case 'listSep': state = t.t === ',' ? 'list' : 'after'; break
      case 'after':
        if (K === 'AND' || K === 'OR') state = 'term'
        else if (t.t === ')') depth = Math.max(0, depth - 1)
        else if (K === 'ORDER') state = 'by'
        else if (!isKw) { state = 'term'; i-- }
        break
      case 'by': state = K === 'BY' ? 'orderField' : 'done'; break
      case 'orderField': state = 'orderDir'; break
      case 'orderDir': state = 'done'; break
    }
  }

  const fieldItems = (): QueryCompletionItem[] =>
    fields.map((f) => ({ label: f.label, insert: `${quote(f.key)} `, detail: f.key.toLowerCase() === f.label.toLowerCase() ? f.kind : `${f.key} · ${f.kind}` }))
  const kwItem = (label: string, detail?: string): QueryCompletionItem => ({ label, insert: `${label} `, detail })
  const valueItems = (trail: string): QueryCompletionItem[] => {
    if (!field) return []
    const items: QueryCompletionItem[] = (field.values ?? []).map((v) => ({
      label: v.label,
      insert: quote(v.label) + trail,
      detail: v.value.toLowerCase() === v.label.toLowerCase() ? undefined : v.value,
    }))
    if (field.kind === 'person') items.unshift({ label: 'currentUser()', insert: `currentUser()${trail}`, detail: 'you' })
    if (field.kind === 'date') {
      items.push(
        { label: 'startOfDay()', insert: `startOfDay()${trail}`, detail: 'today, midnight' },
        { label: 'startOfWeek()', insert: `startOfWeek()${trail}`, detail: 'this week' },
        { label: 'now()', insert: `now()${trail}`, detail: 'this moment' },
        { label: '-7d', insert: `-7d${trail}`, detail: '7 days ago' },
      )
    }
    return items
  }

  let items: QueryCompletionItem[] = []
  switch (state) {
    case 'term': items = [...fieldItems(), kwItem('NOT', 'exclude the next condition')]; break
    case 'op':
      items = field
        ? OPS_BY_KIND[field.kind].map((o) => ({ label: OP_TEXT[o], insert: o === 'in' || o === 'not in' ? `${OP_TEXT[o]} (` : `${OP_TEXT[o]} `, detail: OP_DETAIL[o] }))
        : [kwItem('AND'), kwItem('OR'), kwItem('ORDER BY', 'sort the results')]
      break
    case 'value': items = valueItems(' '); break
    case 'list': items = valueItems(''); break
    case 'notIn': items = [{ label: 'IN', insert: 'IN (' }]; break
    case 'is': items = [kwItem('EMPTY', 'has no value'), { label: 'NOT EMPTY', insert: 'NOT EMPTY ', detail: 'has a value' }]; break
    case 'isNot': items = [kwItem('EMPTY')]; break
    case 'listSep': items = [{ label: ',', insert: ', ', detail: 'another value' }, { label: ')', insert: ') ', detail: 'close the list' }]; break
    case 'after':
      items = [kwItem('AND', 'both must match'), kwItem('OR', 'either can match')]
      if (depth > 0) items.push({ label: ')', insert: ') ', detail: 'close the group' })
      else items.push(kwItem('ORDER BY', 'sort the results'))
      break
    case 'by': items = [kwItem('BY')]; break
    case 'orderField': items = fieldItems(); break
    case 'orderDir': items = [kwItem('ASC', 'lowest or oldest first'), kwItem('DESC', 'highest or newest first')]; break
    case 'done': items = []; break
  }

  const q = partial.toLowerCase()
  if (q) {
    const starts = (s: string) => s.toLowerCase().startsWith(q)
    const ranked = items.filter((it) => starts(it.label) || starts(it.insert.replace(/^"/, '')))
    // Fields also match by alias, values by their stored value; both also match inside the label.
    const loose = state === 'term' || state === 'orderField' || state === 'value' || state === 'list'
    const alias = (it: QueryCompletionItem) => fields.some((f) => f.label === it.label && (f.aliases ?? []).some(starts))
    const contains = loose ? items.filter((it) => !ranked.includes(it) && (it.label.toLowerCase().includes(q) || (it.detail !== undefined && starts(it.detail)) || alias(it))) : []
    items = [...ranked, ...contains]
  }
  return { from, to, items }
}
