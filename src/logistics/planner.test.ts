import { describe, expect, it } from 'vitest'
import { plan, type PlanInput, type PlanOutput } from './planner'

let seed = 7
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647

function scatter(bases: number, stops: number, vehicles: number[], more: Partial<PlanInput> = {}): PlanInput {
  const at = Array.from({ length: bases + stops }, () => [random() * 100, random() * 100])
  // One way is a little slower than the other, as on real roads.
  const seconds = at.map((a, i) => at.map((b, j) => Math.hypot(a[0] - b[0], a[1] - b[1]) * 70 * (i < j ? 1.1 : 1)))
  return { seconds, bases, vehicles, serviceSeconds: 300, maxSeconds: 1e6, returnToBase: true, goal: 'least', ...more }
}
const seconds = (i: PlanInput, a: number, b: number) => i.seconds[a][b]!
const drive = (o: PlanOutput) => o.legs.flat().reduce((a, b) => a + b, 0)
const times = (i: PlanInput, o: PlanOutput) => o.routes.map((r, v) => o.legs[v].reduce((a, b) => a + b, 0) + r.length * i.serviceSeconds)

/** Every way of sharing and ordering the stops. */
function bruteForce(input: PlanInput, measure: (loads: { drive: number; stops: number }[]) => number): number {
  const stops = input.seconds.length - input.bases, sets = 1 << stops
  // shortest[base][set]: the best round trip over that set (Held and Karp).
  const tour = Array.from({ length: input.bases }, (_, base) => {
    const f = Array.from({ length: sets }, () => new Array<number>(stops).fill(Infinity))
    for (let s = 0; s < stops; s++) f[1 << s][s] = seconds(input, base, input.bases + s)
    for (let set = 1; set < sets; set++) for (let s = 0; s < stops; s++) if (f[set][s] < Infinity) for (let t = 0; t < stops; t++) if (!(set & (1 << t))) {
      const c = f[set][s] + seconds(input, input.bases + s, input.bases + t)
      if (c < f[set | (1 << t)][t]) f[set | (1 << t)][t] = c
    }
    return f.map((row, set) => (set ? Math.min(...row.map((c, s) => c + (input.returnToBase ? seconds(input, input.bases + s, base) : 0))) : 0))
  })
  const bits = (x: number) => x.toString(2).replace(/0/g, '').length
  let best = Infinity
  const share = (v: number, left: number, loads: { drive: number; stops: number }[]) => {
    if (v === input.vehicles.length) { if (!left) best = Math.min(best, measure(loads)); return }
    for (let set = left; ; set = (set - 1) & left) {
      const load = { drive: tour[input.vehicles[v]][set], stops: bits(set) }
      if (load.drive + load.stops * input.serviceSeconds <= input.maxSeconds) share(v + 1, left & ~set, [...loads, load])
      if (!set) break
    }
  }
  share(0, sets - 1, [])
  return best
}
const least = (l: { drive: number }[]) => l.reduce((a, b) => a + b.drive, 0)

describe('compared with every possible plan', () => {
  it('drives the least from two bases', () => {
    for (let k = 0; k < 5; k++) {
      const input = scatter(2, 8, [0, 0, 1])
      expect(drive(plan(input))).toBeCloseTo(bruteForce(input, least), 3)
    }
  })
  it('drives the least when a day is too short for one vehicle', () => {
    for (let k = 0; k < 5; k++) {
      const input = scatter(1, 8, [0, 0, 0], { maxSeconds: 5 * 3600 })
      const best = bruteForce(input, least), out = plan(input)
      if (best === Infinity) { expect(out.unserved.length).toBeGreaterThan(0); continue }
      expect(out.unserved).toEqual([])
      expect(Math.max(...times(input, out))).toBeLessThanOrEqual(input.maxSeconds)
      expect(drive(out)).toBeCloseTo(best, 3)
    }
  })
  it('drives the least when vehicles end at their last stop', () => {
    const input = scatter(2, 8, [0, 1], { returnToBase: false })
    expect(drive(plan(input))).toBeCloseTo(bruteForce(input, least), 3)
  })
  it('finishes soonest', () => {
    for (let k = 0; k < 5; k++) {
      const input = scatter(1, 8, [0, 0, 0], { goal: 'soonest' })
      const best = bruteForce(input, (l) => Math.max(...l.map((x) => x.drive + x.stops * input.serviceSeconds)))
      expect(Math.max(...times(input, plan(input)))).toBeLessThanOrEqual(best * 1.0001)
    }
  })
})

it('visits every stop once, within the day, on a full list', () => {
  const input = scatter(3, 30, [0, 0, 0, 1, 1, 1, 2, 2, 2], { maxSeconds: 6 * 3600 })
  const out = plan(input)
  expect(out.unserved).toEqual([])
  expect(out.routes.flat().sort((a, b) => a - b)).toEqual(Array.from({ length: 30 }, (_, i) => i + 3))
  expect(Math.max(...times(input, out))).toBeLessThanOrEqual(input.maxSeconds)
})

describe('stops that can’t be served', () => {
  const base = { bases: 1, vehicles: [0], serviceSeconds: 0, returnToBase: true, goal: 'least' as const }
  it('says there is no road', () => {
    const out = plan({ ...base, seconds: [[0, 60, null], [60, 0, null], [null, null, 0]], maxSeconds: 3600 })
    expect(out.routes).toEqual([[1]])
    expect(out.unserved).toEqual([{ place: 2, reason: 'road' }])
  })
  it('says it is too far, or that the vehicles are full', () => {
    const out = plan({ ...base, seconds: [[0, 10, 10, 90], [10, 0, 1, 90], [10, 1, 0, 90], [90, 90, 90, 0]], serviceSeconds: 50, maxSeconds: 100 })
    expect(out.routes[0]).toHaveLength(1)
    expect(out.unserved.map((u) => u.reason)).toEqual(['far', 'full'])
  })
})
