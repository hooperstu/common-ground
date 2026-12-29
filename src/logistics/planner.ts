/**
 * Shares stops between vehicles and orders them, with no page code in it.
 *
 * It starts by putting each stop where it costs least, then improves the plan by ruin and recreate: take
 * short runs of stops out of routes that pass near each other, put each back where it now costs least, and
 * keep the change if it helps. Early on it also keeps some changes for the worse, to escape dead ends.
 */
export type PlanInput = {
  /** Seconds from every place to every other. Bases come first, then stops. Null where there is no road. */
  seconds: (number | null)[][]
  bases: number
  /** The base each vehicle starts from. */
  vehicles: number[]
  serviceSeconds: number
  /** The longest a vehicle may be out, driving and stopping. */
  maxSeconds: number
  returnToBase: boolean
  /** Least driving in all, or the last vehicle done as early as possible. */
  goal: Goal
}
export type Goal = 'least' | 'soonest'
export type PlanOutput = {
  /** Places in visiting order, per vehicle. Empty for a vehicle that isn't needed. */
  routes: number[][]
  /** Seconds of driving to each stop, then back to base if it returns. */
  legs: number[][]
  /** 'road': no road there. 'far': too far for one vehicle's day. 'full': every vehicle's day is full. */
  unserved: { place: number; reason: 'road' | 'far' | 'full' }[]
}

/** The same numbers every time, so the same list always gives the same plan. */
function randomFrom(seed: number) {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const NO_ROAD = 1e9
const LEFT_OUT = 1e7

export function plan({ seconds, bases, vehicles, serviceSeconds, maxSeconds, returnToBase, goal }: PlanInput, steps = 15000): PlanOutput {
  const dist = (a: number, b: number) => seconds[a][b] ?? NO_ROAD
  const home = (a: number, r: number) => (returnToBase ? dist(a, vehicles[r]) : 0)
  const random = randomFrom(1)
  const below = (n: number) => Math.floor(random() * n)

  const unserved: PlanOutput['unserved'] = []
  const stops: number[] = []
  for (let s = bases; s < seconds.length; s++) {
    const least = Math.min(...vehicles.map((base, r) => dist(base, s) + home(s, r)))
    if (least >= NO_ROAD) unserved.push({ place: s, reason: 'road' })
    else if (least + serviceSeconds > maxSeconds) unserved.push({ place: s, reason: 'far' })
    else stops.push(s)
  }

  let routes: number[][] = vehicles.map(() => [])
  const drive = (r: number, route: number[]) => {
    let t = 0, at = vehicles[r]
    for (const s of route) { t += dist(at, s); at = s }
    return route.length ? t + home(at, r) : 0
  }
  const time = (r: number, route: number[]) => drive(r, route) + route.length * serviceSeconds
  const score = (all: number[][]) => {
    let total = 0, longest = 0, served = 0
    all.forEach((route, r) => {
      const t = drive(r, route)
      total += t
      served += route.length
      longest = Math.max(longest, t + route.length * serviceSeconds)
    })
    return (stops.length - served) * LEFT_OUT + (goal === 'least' ? total : longest * vehicles.length + total * 0.001)
  }
  /** Evening out: adding to a long route costs far more than adding to a short one. */
  const weigh = (t: number) => (t / 3600) ** 4 * 3600

  /** Puts a stop where it costs least, now and then skipping a place at random. Says whether it fitted. */
  const place = (all: number[][], s: number, blink: number, even = goal === 'soonest'): boolean => {
    let least = Infinity, into = -1, index = 0
    const tried = new Set<number>()
    all.forEach((route, r) => {
      // One base's unused vehicles are all alike.
      if (!route.length) { if (tried.has(vehicles[r])) return; tried.add(vehicles[r]) }
      const now = time(r, route)
      for (let i = 0; i <= route.length; i++) {
        if (blink && route.length && random() < blink) continue
        const a = i ? route[i - 1] : vehicles[r]
        const old = !route.length ? 0 : i < route.length ? dist(a, route[i]) : home(a, r)
        const more = dist(a, s) + (i < route.length ? dist(s, route[i]) : home(s, r)) - old
        if (now + more + serviceSeconds > maxSeconds || more >= NO_ROAD / 2) continue
        const cost = even ? weigh(now + more + serviceSeconds) - weigh(now) + more * 0.01 : more
        if (cost < least) { least = cost; into = r; index = i }
      }
    })
    if (into < 0) return false
    all[into].splice(index, 0, s)
    return true
  }

  const far = new Map(stops.map((s) => [s, Math.min(...vehicles.map((base) => dist(base, s)))]))
  for (const s of [...stops].sort((a, b) => far.get(b)! - far.get(a)!)) place(routes, s, 0)

  const near = new Map(stops.map((s) => [s, stops.filter((t) => t !== s).sort((a, b) => dist(s, a) + dist(a, s) - dist(s, b) - dist(b, s))]))
  let now = score(routes), best = routes, bestScore = now
  const hot = Math.max(1, (now % LEFT_OUT) / Math.max(1, stops.length)) * 0.3
  for (let step = 0; step < steps && stops.length > 1; step++) {
    const all = routes.map((r) => [...r])
    const seed = stops[below(stops.length)]
    const back: number[] = []
    const ruined = new Set<number>()
    const wanted = 1 + below(3)
    for (const s of [seed, ...near.get(seed)!]) {
      if (ruined.size >= wanted) break
      const r = all.findIndex((route) => route.includes(s))
      if (r < 0 || ruined.has(r)) continue
      ruined.add(r)
      const length = 1 + below(Math.min(10, all[r].length))
      const start = Math.max(0, Math.min(all[r].indexOf(s) - below(length), all[r].length - length))
      back.push(...all[r].splice(start, length))
    }
    const present = new Set([...all.flat(), ...back])
    back.push(...stops.filter((s) => !present.has(s)))
    for (let i = back.length - 1; i > 0; i--) { const j = below(i + 1); [back[i], back[j]] = [back[j], back[i]] }
    if (random() < 0.4) back.sort((a, b) => far.get(b)! - far.get(a)!)
    // Always evening out would never try the shorter drive that a fuller vehicle offers.
    const even = goal === 'soonest' && random() < 0.5
    // Mostly the cheapest place; sometimes a wilder try, which is what frees a plan that is stuck.
    const blink = random() < 0.7 ? 0.01 : 0.3
    for (const s of back) place(all, s, blink, even)

    const then = score(all)
    const heat = hot * 0.001 ** (step / steps)
    if (then < now - heat * Math.log(random() || 1e-9)) {
      routes = all
      now = then
      if (then < bestScore - 1e-6) { best = all; bestScore = then }
    }
  }

  const served = new Set(best.flat())
  for (const s of stops) if (!served.has(s)) unserved.push({ place: s, reason: 'full' })
  return {
    routes: best,
    legs: best.map((route, r) => {
      const legs = route.map((s, i) => dist(i ? route[i - 1] : vehicles[r], s))
      if (route.length && returnToBase) legs.push(home(route[route.length - 1], r))
      return legs
    }),
    unserved,
  }
}
