/**
 * RAG composites (reportkit/1 rag_rule, design/analyst-reports/19 section 3): red, amber and green
 * statuses composed into one under a rule, with the reason in words. Go has the same logic in
 * kit/rag (the PDF); both are held to contracts/schemas/reportkit-1/rag-vectors.json.
 */

export type RagStatus = 'red' | 'amber' | 'green' | 'blue' | 'grey'

export type RagCondition = { status: string; at_least?: number; share_at_least?: number; then: string }

export type RagRule = {
  method?: 'worst' | 'best' | 'majority' | 'threshold' | 'weighted'
  tie?: 'worst' | 'best'
  when?: RagCondition[]
  otherwise?: string
  scores?: Record<string, number>
  green_from?: number
  amber_from?: number
  ignore?: string[]
  blue_as?: 'green' | 'ignore'
  empty?: string
  values?: Record<string, string>
}

export type RagItem = { value: unknown; weight?: number | null }

export type RagResult = {
  status: RagStatus
  counts: Record<RagStatus, number>
  unrecognised: number
  counted: number
  total: number
  reason: string
}

const WORDS: Record<string, RagStatus> = {
  red: 'red', r: 'red',
  amber: 'amber', a: 'amber', yellow: 'amber', y: 'amber', orange: 'amber', o: 'amber',
  green: 'green', g: 'green',
  blue: 'blue', b: 'blue', complete: 'blue', completed: 'blue', done: 'blue',
  grey: 'grey', gray: 'grey', n: 'grey', na: 'grey', 'n/a': 'grey', none: 'grey', '': 'grey',
}

const ORDER: RagStatus[] = ['red', 'amber', 'green', 'blue', 'grey']

/** A value read as a status; ok false for a value that is no status word (it reads grey). */
export function normalise(v: unknown, extra?: Record<string, string>): { status: RagStatus; ok: boolean } {
  if (v === null || v === undefined) return { status: 'grey', ok: true }
  const k = String(v).trim().toLowerCase()
  for (const [w, st] of Object.entries(extra ?? {})) {
    if (w.trim().toLowerCase() === k) {
      const c = WORDS[st.toLowerCase()]
      if (c) return { status: c, ok: true }
    }
  }
  const s = WORDS[k]
  return s ? { status: s, ok: true } : { status: 'grey', ok: false }
}

const canon = (s: string | undefined, def: RagStatus): RagStatus => (s ? WORDS[s.trim().toLowerCase()] ?? def : def)

export const ragLabel = (s: string): string => ({ red: 'Red', amber: 'Amber', green: 'Green', blue: 'Blue' } as Record<string, string>)[s] ?? 'Grey'

/** The report kit tone of a status. */
export const ragTone = (s: string): string => ({ red: 'red', amber: 'yellow', green: 'green', blue: 'blue' } as Record<string, string>)[s] ?? 'grey'

/** A tone (kpi tile or tag) read back as a status. */
export function toneStatus(tone: unknown): RagStatus {
  switch (String(tone ?? '')) {
    case 'red': case 'r': return 'red'
    case 'orange': case 'o': case 'yellow': case 'a': return 'amber'
    case 'green': case 'g': return 'green'
    case 'blue': case 'b': return 'blue'
    default: return 'grey'
  }
}

const fmtNum = (v: number) => String(v)
const num2 = (v: number) => String(Math.round(v * 100) / 100)
const pct = (v: number) => `${Math.round(v * 1000) / 10}%`

function describe(c: Record<RagStatus, number>): string {
  const parts = ORDER.filter((s) => c[s] > 0).map((s) => `${c[s]} ${ragLabel(s).toLowerCase()}`)
  return parts.length ? parts.join(', ') : 'none'
}

function joinLabels(ss: RagStatus[]): string {
  const ls = ss.map((s) => ragLabel(s).toLowerCase())
  return ls.length === 2 ? `${ls[0]} and ${ls[1]}` : `${ls.slice(0, -1).join(', ')} and ${ls[ls.length - 1]}`
}

/** Applies a rule to items. */
export function compose(rule: RagRule | undefined, items: RagItem[]): RagResult {
  const r = rule ?? {}
  const counts: Record<RagStatus, number> = { red: 0, amber: 0, green: 0, blue: 0, grey: 0 }
  const res: RagResult = { status: 'grey', counts, unrecognised: 0, counted: 0, total: items.length, reason: '' }
  const ignore = new Set<string>(r.ignore ? r.ignore.map((s) => canon(s, s as RagStatus)) : ['grey'])
  const blueIgnored = r.blue_as === 'ignore' || ignore.has('blue')
  const cs: { status: RagStatus; weight: number }[] = []
  for (const it of items) {
    const { status, ok } = normalise(it.value, r.values)
    if (!ok) res.unrecognised++
    counts[status]++
    let st = status
    if (st === 'blue') {
      if (blueIgnored) continue
      st = 'green'
    }
    if (ignore.has(st)) continue
    const w = typeof it.weight === 'number' && Number.isFinite(it.weight) && it.weight >= 0 ? it.weight : 1
    cs.push({ status: st, weight: w })
  }
  res.counted = cs.length
  const n: Record<string, number> = { red: 0, amber: 0, green: 0, grey: 0 }
  for (const c of cs) n[c.status] = (n[c.status] ?? 0) + 1
  const breakdown = describe(counts)
  if (res.counted === 0) {
    res.status = canon(r.empty, 'grey')
    res.reason = `${ragLabel(res.status)}: no statuses to count (${breakdown})`
    return res
  }
  const of = `${res.counted} ${res.counted === 1 ? 'status' : 'statuses'}`
  const pick = (worst: boolean): RagStatus => {
    const order: RagStatus[] = worst ? ['red', 'amber', 'green'] : ['green', 'amber', 'red']
    return order.find((s) => n[s] > 0) ?? 'grey'
  }
  switch (r.method ?? 'worst') {
    case 'best':
      res.status = pick(false)
      res.reason = `${ragLabel(res.status)}: best of ${of} (${breakdown})`
      break
    case 'majority': {
      let top = 0
      let tied: RagStatus[] = []
      for (const s of ['red', 'amber', 'green', 'grey'] as RagStatus[]) { // grey only when the rule counts it
        if ((n[s] ?? 0) > top) { top = n[s]; tied = [s] } else if ((n[s] ?? 0) === top && top > 0) tied.push(s)
      }
      if (tied.length === 1) {
        res.status = tied[0]
        res.reason = `${ragLabel(res.status)}: most of ${of} (${breakdown})`
      } else {
        const best = r.tie === 'best'
        res.status = best ? tied[tied.length - 1] : tied[0]
        res.reason = `${ragLabel(res.status)}: tie between ${joinLabels(tied)}, ${best ? 'best' : 'worst'} taken (${breakdown})`
      }
      break
    }
    case 'threshold': {
      res.status = canon(r.otherwise, 'green')
      res.reason = `${ragLabel(res.status)}: no condition met (${breakdown})`
      for (const c of r.when ?? []) {
        const st = canon(c.status, c.status as RagStatus)
        const k = st === 'grey' ? counts.grey : n[st] ?? 0
        let why = ''
        if (c.at_least !== undefined && c.at_least !== null && k >= c.at_least) why = `${k} ${ragLabel(st).toLowerCase()}, at least ${fmtNum(c.at_least)} needed`
        else if (c.share_at_least !== undefined && c.share_at_least !== null && k / res.counted >= c.share_at_least - 1e-12)
          why = `${pct(k / res.counted)} ${ragLabel(st).toLowerCase()} of ${of}, at least ${pct(c.share_at_least)} needed`
        if (why) {
          res.status = canon(c.then, c.then as RagStatus)
          res.reason = `${ragLabel(res.status)}: ${why} (${breakdown})`
          break
        }
      }
      break
    }
    case 'weighted': {
      const scores: Record<string, number> = { red: 0, amber: 1, green: 2 }
      for (const [k, v] of Object.entries(r.scores ?? {})) scores[canon(k, k as RagStatus)] = v
      const gf = r.green_from ?? 1.5
      const af = r.amber_from ?? 0.75
      let sum = 0
      let wsum = 0
      for (const c of cs) { sum += (scores[c.status] ?? 0) * c.weight; wsum += c.weight }
      if (wsum === 0) {
        res.status = canon(r.empty, 'grey')
        res.reason = `${ragLabel(res.status)}: every weight is zero (${breakdown})`
        return res
      }
      const avg = sum / wsum
      res.status = avg >= gf - 1e-12 ? 'green' : avg >= af - 1e-12 ? 'amber' : 'red'
      res.reason = `${ragLabel(res.status)}: weighted score ${num2(avg)} (green from ${fmtNum(gf)}, amber from ${fmtNum(af)}; ${breakdown})`
      break
    }
    default:
      res.status = pick(true)
      res.reason = `${ragLabel(res.status)}: worst of ${of} (${breakdown})`
  }
  return res
}

const RANKED = new Set(['red', 'amber', 'green', 'grey', 'blue'])

/** What is wrong with a rule; empty when it is valid. Mirrors kit/rag Rule.Problems. */
export function ruleProblems(r: RagRule): string[] {
  const out: string[] = []
  const okStatus = (s: unknown) => typeof s === 'string' && s !== '' && RANKED.has(WORDS[s.trim().toLowerCase()] ?? 'x')
  switch (r.method ?? '') {
    case '': case 'worst': case 'best': case 'majority': case 'weighted':
      break
    case 'threshold':
      if (!r.when?.length) out.push('a threshold rule needs at least one condition')
      ;(r.when ?? []).forEach((c, i) => {
        const n = i + 1
        if (!okStatus(c.status) || !okStatus(c.then)) out.push(`condition ${n}: status and then must be red, amber, green, blue or grey`)
        if (c.at_least == null && c.share_at_least == null) out.push(`condition ${n}: give at_least or share_at_least`)
        if (c.share_at_least != null && (c.share_at_least < 0 || c.share_at_least > 1)) out.push(`condition ${n}: share_at_least is between 0 and 1`)
      })
      break
    default:
      out.push(`unknown method ${JSON.stringify(r.method)}`)
  }
  if (r.tie && r.tie !== 'worst' && r.tie !== 'best') out.push('tie is worst or best')
  if (r.blue_as && r.blue_as !== 'green' && r.blue_as !== 'ignore') out.push('blue_as is green or ignore')
  if (r.green_from != null && r.amber_from != null && r.amber_from > r.green_from) out.push('amber_from must not be above green_from')
  for (const k of Object.keys(r.values ?? {}).sort()) {
    if (!okStatus(r.values![k])) out.push(`values: ${JSON.stringify(k)} must map to red, amber, green, blue or grey`)
  }
  return out
}
