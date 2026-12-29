/**
 * The calculation behind Common Ground, with no page code in it.
 *
 * How it stays live: travel times from every person to a grid of candidate spots are fetched once
 * and cached. Moving a slider only re-scores that cached grid in the browser, so the meeting point,
 * zone and summary move instantly. Real road routes for the new point are then fetched in the
 * background (and cached), and a finer grid is fetched around the winner to sharpen it.
 *
 * The screens read `getSnapshot()` through useSyncExternalStore and call the methods to change things.
 */
import { CONFIG } from './config'
import * as F from './lib/fairness'
import { placeName, type Place } from './lib/geocode'
import { nextColour } from './lib/colours'
import { debounce } from './lib/net'
import { choose, crossingCost, fuelCost, type Choice, type Goal, type Ways } from './lib/options'
import { fromHash, readSaved, readStore, writeStore, GOAL_CODE, TRAVEL_CODE, type Saved } from './lib/saved'
import { driveRoute, driveTable, type JourneyPart, type TravelMode } from './lib/travel'

export type Person = F.LatLng & {
  id: number
  name: string
  label: string
  /** -100 (travel much less) to 100 (travel much more). */
  w: number
  color: string
  /** The driver's id when riding in someone else's car. */
  ride: number | null
  /** How this person collects passengers, when they have any. */
  carMode: F.CarMode
  /** 'any' is worked out from the goal; 'drive' never flies; 'fly' and 'transit' (public transport) are used even when driving is quicker. */
  travel: TravelChoice
}

export type TravelChoice = 'any' | 'drive' | 'transit' | 'fly'

/** One line on the map: a solo journey, a shared car, a drive to a meet point, or a flight. Coordinates are [lng, lat]. */
export type Leg = {
  id: string
  mode: TravelMode
  people: number[]
  /** One colour per person on board, driver first. */
  colours: string[]
  coords: [number, number][]
  /** False until the real route has arrived: `coords` is then a straight line. */
  exact: boolean
  /** A drive to a car's meet point, before the shared leg. */
  toMeetPoint: boolean
}

export type PersonResult = {
  person: Person
  seconds: number
  metres: number | null
  via: string
  /** The route on the map is the real one. */
  exact: boolean
  /** Who they share a car with. */
  car: { driving: boolean; with: string[]; meetPoint: boolean } | null
  /** Estimated cost in pounds, when known. */
  cost?: number
  /** Their own travel choice couldn't get them there, so another way is shown. */
  unmet?: TravelChoice
  /** Stages of a journey that isn't one drive. */
  parts?: JourneyPart[]
}

export type Result = {
  point: F.LatLng
  town: string
  area: string
  zone: F.Zone | null
  average: number
  longest: number
  shortest: number
  cars: number | null
  people: PersonResult[]
  legs: Leg[]
  /** Every pick-up point on the map. One car can have several. */
  meetPoints: (F.LatLng & { id: string; driver: Person; people: Person[] })[]
}

export type Status = { kind: 'idle' } | { kind: 'working' } | { kind: 'error'; message: string }

export type Snapshot = {
  people: Person[]
  /** 0 = least total travel, 1 = most even. */
  alpha: number
  goal: Goal
  selected: number | null
  status: Status
  result: Result | null
}

type Cand = F.Candidate & { fine: boolean; valid?: boolean; snapped?: [number, number] | null }
/** One person's journey to any spot, priced. */
type Trip = { seconds: number; metres: number | null; cost: number; choice?: Choice }
type LegPlan = Omit<Leg, 'coords' | 'exact' | 'colours'> & { points: F.LatLng[]; main: boolean }

const tkey = (origin: F.OriginId, cand: string) => `${origin}|${cand}`
const legKey = (points: F.LatLng[]) => points.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join(';')

export class Engine {
  private people: Person[] = []
  private alpha = 0.75
  private goal: Goal = 'fastest'
  private selected: number | null = null
  private status: Status = { kind: 'idle' }
  private nextId = 1

  private candidates = new Map<string, Cand>()
  private times = new Map<string, number | null>()
  private dists = new Map<string, number | null>()
  private coarseSpacing: number | null = null
  private fineGroups: string[] = []
  private best: F.Scored<Cand> | null = null
  private zone: F.Zone | null = null
  private routes = new Map<string, { coords: [number, number][]; via: string }>()
  private places = new Map<string, { town: string; area: string }>()
  /** Home-to-home drives, `a>b`. */
  private homes = new Map<string, { t: number | null; d: number | null }>()
  private cars: F.Car<Person>[] = []
  /** Meet points shown on the map, by driver. */
  private pickups = new Map<number, F.Pickup>()
  /** Neutral meet points used to choose the venue. */
  private venuePickups = new Map<number, F.Pickup>()
  private journeys = new Map<number, F.Journey<Person>>()
  /** Each person's journey to a spot, for the goal. */
  private trip: (id: number, key: string) => Trip | null = () => null
  private syncGen = 0
  private routeGen = 0

  private listeners = new Set<() => void>()
  private snapshot: Snapshot = { people: [], alpha: 0.75, goal: 'fastest', selected: null, status: { kind: 'idle' }, result: null }

  /* ---- For the screens ---------------------------------------------- */

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }
  getSnapshot = () => this.snapshot

  private publish() {
    this.snapshot = { people: this.people, alpha: this.alpha, goal: this.goal, selected: this.selected, status: this.status, result: this.result() ?? this.lastResult() }
    this.listeners.forEach((fn) => fn())
  }

  /** While times for a new person or place are on their way, the last answer stays up, so the screen doesn't jump. */
  private lastResult(): Result | null {
    const last = this.snapshot.result
    const here = new Set(this.people.map((p) => p.id))
    return last && this.people.length > 1 && this.status.kind !== 'error' && last.people.every((r) => here.has(r.person.id)) ? last : null
  }

  /** Opens a shared link, or the list saved in this browser. */
  start() {
    const shared = fromHash(location.hash)
    if (location.hash.startsWith('#d=')) history.replaceState(null, '', location.pathname + location.search)
    const saved = readSaved(shared ?? readStore(), CONFIG.maxPeople)
    if (saved) {
      this.alpha = saved.alpha
      this.goal = saved.goal
      const first = this.nextId
      for (const p of saved.people) {
        this.people = [...this.people, { ...p, id: this.nextId++, ride: p.ride == null ? null : first + p.ride, color: nextColour(this.people.map((q) => q.color)) }]
      }
    }
    this.peopleChanged()
  }

  saved(): Saved {
    const index = new Map(this.people.map((p, i) => [p.id, i]))
    return {
      a: Math.round(this.alpha * 100),
      g: GOAL_CODE[this.goal],
      p: this.people.map((p) => [p.name, p.label, +p.lat.toFixed(5), +p.lng.toFixed(5), p.w, p.ride == null ? -1 : index.get(p.ride) ?? -1, p.carMode === 'meet' ? 'm' : 'h', TRAVEL_CODE[p.travel]]),
    }
  }

  get full() { return this.people.length >= CONFIG.maxPeople }

  /** False when the list is full. */
  addPerson(name: string, place: Place): boolean {
    if (this.full) return false
    const id = this.nextId++
    this.people = [...this.people, {
      id, name: name.trim() || `Person ${this.people.length + 1}`, label: place.label, lat: place.lat, lng: place.lng,
      w: 0, ride: null, carMode: 'home', travel: 'any', color: nextColour(this.people.map((p) => p.color)),
    }]
    this.peopleChanged()
    return true
  }

  removePerson(id: number) {
    this.people = this.people.filter((p) => p.id !== id).map((p) => (p.ride === id ? { ...p, ride: null } : p))
    if (this.selected === id) this.selected = null
    this.forget(id)
    this.peopleChanged()
  }

  movePerson(id: number, lat: number, lng: number) {
    this.edit(id, { lat, lng, label: `Pin at ${lat.toFixed(4)}, ${lng.toFixed(4)}` })
    this.forget(id)
    this.peopleChanged()
  }

  rename(id: number, name: string) {
    if (!name.trim()) return
    this.edit(id, { name: name.trim() })
    this.save()
    this.publish()
  }

  /** Live, while the slider moves: only re-scores what is already here. */
  setWeight(id: number, w: number) {
    this.edit(id, { w })
    this.recompute()
  }
  setAlpha(alpha: number) {
    this.alpha = alpha
    this.recompute()
  }
  setGoal(goal: Goal) {
    this.goal = goal
    this.peopleChanged()
  }
  /** The slider was let go. */
  settle() {
    this.save()
    this.scheduleRefine()
  }

  setRide(id: number, driverId: number | null) {
    const driver = this.people.find((p) => p.id === driverId)
    this.edit(id, { ride: driver && driver.ride == null && driver.id !== id ? driver.id : null })
    this.peopleChanged()
  }
  setCarMode(id: number, carMode: F.CarMode) {
    this.edit(id, { carMode })
    this.peopleChanged()
  }

  setTravel(id: number, travel: TravelChoice) {
    this.edit(id, { travel })
    this.peopleChanged()
  }

  select(id: number | null) {
    this.selected = id
    this.publish()
  }

  clear() {
    this.people = []
    this.selected = null
    this.times.clear(); this.dists.clear(); this.candidates.clear(); this.homes.clear()
    this.pickups.clear(); this.venuePickups.clear()
    this.coarseSpacing = null
    this.fineGroups = []
    this.peopleChanged()
  }

  retry() { this.scheduleSync() }

  /* ---- Changes ------------------------------------------------------- */

  private edit(id: number, change: Partial<Person>) {
    this.people = this.people.map((p) => (p.id === id ? { ...p, ...change } : p))
  }
  private save() { writeStore(this.saved()) }

  private forget(id: number) {
    for (const k of [...this.times.keys()]) if (k.startsWith(`${id}|`)) { this.times.delete(k); this.dists.delete(k) }
    for (const k of [...this.homes.keys()]) if (k.split('>').includes(String(id))) this.homes.delete(k)
  }

  private peopleChanged() {
    this.save()
    if (this.people.length < 2) {
      this.syncGen++
      this.status = { kind: 'idle' }
    } else this.scheduleSync()
    this.recompute()
  }

  private setStatus(status: Status) {
    this.status = status
    this.publish()
  }

  /* ---- Travel times --------------------------------------------------- */

  /** People, plus any lift-share meet points. */
  private origins(): (F.LatLng & { id: F.OriginId })[] {
    const points = new Map([...this.pickups.values(), ...this.venuePickups.values()].map((pk) => [pk.originId, pk]))
    return [...this.people, ...[...points.values()].map((pk) => ({ id: pk.originId, lat: pk.lat, lng: pk.lng }))]
  }

  /** Works out which times are missing and fetches them in as few calls as possible. */
  private async fillMissing(cands: Cand[], gen: number) {
    const all = this.origins()
    const lacks = (o: { id: F.OriginId }, c: Cand) => !this.times.has(tkey(o.id, c.key))
    const missing = cands.filter((c) => c.valid !== false && all.some((o) => lacks(o, c)))
    const origins = all.filter((o) => missing.some((c) => lacks(o, c)))
    if (!origins.length) return
    const perCall = Math.max(10, 100 - origins.length)
    for (let i = 0; i < missing.length; i += perCall) {
      if (gen !== this.syncGen) return
      const chunk = missing.slice(i, i + perCall)
      const table = await driveTable(origins, chunk)
      if (gen !== this.syncGen) return
      chunk.forEach((c, j) => {
        const snap = table.snaps[j]
        if (c.valid === undefined) {
          // Skip grid points that are far from any road (sea, mountains).
          c.valid = !!snap && snap.metres <= Math.max(2500, c.spacing * 1000 * 0.6)
          c.snapped = snap ? [snap.lat, snap.lng] : null
        }
        origins.forEach((o, k) => {
          this.times.set(tkey(o.id, c.key), table.seconds[k][j])
          this.dists.set(tkey(o.id, c.key), table.metres?.[k][j] ?? null)
        })
      })
      this.recompute()
    }
  }

  /** Home-to-home drive times, needed for lift-share home pickups. */
  private async fillHomes(gen: number) {
    const people = this.people
    const need = this.cars.some((c) => c.mode === 'home') && people.some((a) => people.some((b) => a.id !== b.id && !this.homes.has(`${a.id}>${b.id}`)))
    if (!need || gen !== this.syncGen) return
    const table = await driveTable(people, people)
    if (gen !== this.syncGen) return
    people.forEach((a, i) => people.forEach((b, j) => {
      if (i !== j) this.homes.set(`${a.id}>${b.id}`, { t: table.seconds[i][j], d: table.metres?.[i][j] ?? null })
    }))
    this.recompute()
  }

  private scheduleSync = debounce(() => void this.sync(), 500)

  private async sync() {
    if (this.people.length < 2) return
    const gen = ++this.syncGen
    const grid = F.coarseGrid(this.people)
    if (grid.spacing !== this.coarseSpacing) {
      // The area changed a lot: start a fresh grid.
      this.candidates.clear(); this.times.clear(); this.dists.clear(); this.pickups.clear(); this.venuePickups.clear()
      this.fineGroups = []
      this.coarseSpacing = grid.spacing
    }
    // Keep fine points and coarse points still inside the area; add any new coarse points.
    const keep = new Set(grid.points.map((g) => g.key))
    for (const [k, c] of this.candidates) if (!c.fine && !keep.has(k)) this.candidates.delete(k)
    this.addCandidates(grid.points, false)
    // Finer spots around each lift-share car's members, so meet points can sit close to home.
    for (const car of F.buildCars(this.people)) {
      if (car.mode !== 'meet') continue
      const ms = [car.driver, ...car.passengers]
      const mid = { lat: ms.reduce((a, m) => a + m.lat, 0) / ms.length, lng: ms.reduce((a, m) => a + m.lng, 0) / ms.length }
      this.addCandidates(F.fineGrid(mid, Math.max(grid.spacing, 6)).points, true)
    }
    try {
      this.setStatus({ kind: 'working' })
      const steps = [
        () => this.fillMissing([...this.candidates.values()], gen),
        () => this.fillHomes(gen),
        async () => this.recompute(),
        () => this.fillMissing([...this.candidates.values()], gen), // rows for any new meet points
        () => this.refine(gen),
      ]
      for (const step of steps) {
        await step()
        if (gen !== this.syncGen) return
      }
      if (this.best) this.setStatus({ kind: 'idle' })
    } catch {
      if (gen === this.syncGen) this.setStatus({ kind: 'error', message: 'Routing service busy.' })
    }
  }

  private addCandidates(points: F.Candidate[], fine: boolean) {
    for (const g of points) if (!this.candidates.has(g.key)) this.candidates.set(g.key, { ...g, fine })
  }

  /** Adds a finer grid around the best spot, so the answer is sharp, not just grid-sized. */
  private async refine(gen: number) {
    if (!this.best || this.coarseSpacing == null) return
    const best = this.best.cand
    const grid = F.fineGrid(best, this.coarseSpacing)
    if (!this.fineGroups.includes(best.key)) {
      this.fineGroups.push(best.key)
      this.addCandidates(grid.points, true)
      // Cap memory: drop the oldest fine grids.
      while (this.fineGroups.length > 8) {
        const old = this.candidates.get(this.fineGroups.shift()!)
        if (old) for (const g of F.fineGrid(old, this.coarseSpacing).points) if (this.best.cand.key !== g.key) this.candidates.delete(g.key)
      }
    }
    await this.fillMissing(grid.points.flatMap((g) => this.candidates.get(g.key) ?? []), gen)
  }

  private scheduleRefine = debounce(() => {
    this.refine(this.syncGen).catch(() => { /* sharpening is optional */ })
  }, 700)

  /* ---- Scoring (local, instant) ---------------------------------------- */

  private recompute() {
    if (this.people.length < 2) {
      this.best = null
      this.zone = null
      this.cars = []
      this.publish()
      return
    }
    const all = [...this.candidates.values()]
    const cands = all.filter((c) => c.valid)
    const t = (o: F.OriginId, k: string) => this.times.get(tkey(o, k))
    const d = (o: F.OriginId, k: string) => this.dists.get(tkey(o, k))
    this.cars = F.buildCars(this.people)
    // Meet points. The venue is chosen using neutral meet points (no sliders), so a passenger's slider
    // never moves the venue; the meet point actually shown follows each member's own slider.
    const gridReady = all.every((c) => c.valid !== undefined)
    const anchor = this.cars.some((c) => c.mode === 'meet')
      ? F.scoreCandidates(this.people.map((p) => ({ id: p.id, w: 0 })), cands, t, 0.75)[0]?.cand : null
    let needRows = false
    const pickFor = (old: Map<number, F.Pickup>, weighted: boolean) => {
      const out = new Map<number, F.Pickup>()
      for (const car of this.cars) {
        if (car.mode !== 'meet') continue
        const id = car.driver.id
        if (!gridReady) {
          const o = old.get(id)
          if (o) out.set(id, o)
          continue
        }
        const pc = F.choosePickup([car.driver, ...car.passengers].map((m) => ({ id: m.id, w: weighted ? m.w : 0 })), cands, t, anchor)
        if (!pc) continue
        const [lat, lng] = pc.snapped ?? [pc.lat, pc.lng]
        const originId = `x:${pc.key}`
        out.set(id, { key: pc.key, originId, lat, lng })
        if (cands.some((c) => !this.times.has(tkey(originId, c.key)))) needRows = true
      }
      return out
    }
    const before = JSON.stringify([[...this.pickups], [...this.venuePickups]])
    this.venuePickups = pickFor(this.venuePickups, false)
    this.pickups = pickFor(this.pickups, true)
    const pickupsChanged = before !== JSON.stringify([[...this.pickups], [...this.venuePickups]])
    if (needRows && pickupsChanged) this.scheduleSync()
    const lookups = { t, d, pp: (a: number, b: number) => this.homes.get(`${a}>${b}`)?.t, ppd: (a: number, b: number) => this.homes.get(`${a}>${b}`)?.d }
    this.journeys = F.journeys(this.people, this.cars, { ...lookups, pickups: this.pickups })
    this.trip = this.trips(this.journeys, this.goal)
    // The meeting point is always the fairest on time. The goal changes how people get there, not where they
    // meet, so the cheapest journeys can never cost more than the fastest ones.
    const venueTrip = this.trips(F.journeys(this.people, this.cars, { ...lookups, pickups: this.venuePickups }), 'fastest')
    const scored = F.scoreCandidates(F.venueWeights(this.people, this.cars), cands, (id, key) => venueTrip(id, key)?.seconds, this.alpha)
    if (!scored.length) {
      if (all.length && gridReady && !needRows && !this.waitingForHomes()) this.status = { kind: 'error', message: 'No route found for everyone.' }
      this.best = null
      this.zone = null
      this.publish()
      return
    }
    const previous = this.best?.cand.key
    this.best = scored[0]
    this.zone = F.fairZone(scored)
    this.publish()
    this.scheduleRoutes()
    if (previous !== this.best.cand.key || pickupsChanged) {
      this.scheduleRefine()
      this.schedulePlace()
    }
  }

  /** Prices everyone's journeys. People travelling alone get the best mix for the goal, unless they chose how to travel. */
  private trips(journeys: Map<number, F.Journey<Person>>, goal: Goal) {
    const solo = new Map<string, Choice | null>()
    const byId = new Map(this.people.map((p) => [p.id, p]))
    return (id: number, key: string): Trip | null => {
      const j = journeys.get(id), person = byId.get(id), cand = this.candidates.get(key)
      if (!j || !person || !cand) return null
      if (j.car) {
        const seconds = j.t(key), shared = journeys.get(j.car.driver.id)?.d(key), aboard = j.car.passengers.length + 1
        if (seconds == null) return null
        // The car's fuel is split between everyone in it; the drive to a meet point is each person's own.
        const own = j.pickup ? this.dists.get(tkey(id, j.pickup.key)) ?? 0 : 0
        const toMeet = j.pickup ? this.dists.get(tkey(j.car.driver.id, j.pickup.key)) ?? 0 : 0
        const crossing = crossingCost(j.car.driver, cand) / aboard
        return { seconds, metres: j.d(key) ?? null, cost: fuelCost(own) + fuelCost((shared ?? 0) - toMeet, aboard) + crossing }
      }
      const k = tkey(id, key)
      let choice = solo.get(k)
      if (choice === undefined) {
        const ways = this.ways(id, key), crossing = crossingCost(person, cand)
        // Where their own choice can't get them there, the goal decides.
        choice = choose(ways, goal, person.travel, crossing) ?? choose(ways, goal, 'any', crossing)
        solo.set(k, choice)
      }
      return choice && { seconds: choice.seconds, metres: choice.metres, cost: choice.cost, choice }
    }
  }

  /** Every way someone travelling alone could reach a spot. */
  ways(id: number, key: string): Ways {
    const seconds = this.times.get(tkey(id, key)), metres = this.dists.get(tkey(id, key))
    return { drive: seconds == null ? null : { seconds, metres: metres ?? 0 }, transit: null, flights: [] }
  }

  private waitingForHomes() {
    return this.cars.some((c) => c.mode === 'home' && c.passengers.some((p) => !this.homes.has(`${c.driver.id}>${p.id}`)))
  }

  private point(): F.LatLng {
    const c = this.best!.cand
    return c.snapped ? { lat: c.snapped[0], lng: c.snapped[1] } : { lat: c.lat, lng: c.lng }
  }

  /* ---- Routes and the place name ---------------------------------------- */

  private plan(): LegPlan[] {
    if (!this.best) return []
    const venue = this.point()
    const out: LegPlan[] = []
    const inCar = new Set<number>()
    for (const car of this.cars) {
      const members = [car.driver, ...car.passengers]
      const ids = members.map((m) => m.id)
      const shared = { id: `car${car.driver.id}`, mode: 'drive' as const, people: ids, main: true, toMeetPoint: false }
      if (car.mode === 'home') {
        const order = this.journeys.get(car.driver.id)?.order ?? members
        out.push({ ...shared, points: [...order, venue] })
      } else {
        const pk = this.pickups.get(car.driver.id)
        if (!pk) continue
        for (const m of members) out.push({ id: `to${m.id}`, mode: 'drive', people: [m.id], points: [m, pk], main: false, toMeetPoint: true })
        out.push({ ...shared, points: [pk, venue] })
      }
      ids.forEach((id) => inCar.add(id))
    }
    for (const p of this.people) if (!inCar.has(p.id)) out.push({ id: `p${p.id}`, mode: 'drive', people: [p.id], points: [p, venue], main: true, toMeetPoint: false })
    return out
  }

  private scheduleRoutes = debounce(() => void this.fetchRoutes(), 450)

  private async fetchRoutes() {
    const gen = ++this.routeGen
    for (const leg of this.plan()) {
      if (gen !== this.routeGen) return
      const k = legKey(leg.points)
      if (this.routes.has(k)) continue
      try {
        const route = await driveRoute(leg.points, () => gen === this.routeGen)
        if (!route) continue
        this.routes.set(k, route)
        if (this.routes.size > 600) this.routes.delete(this.routes.keys().next().value!)
        this.publish()
      } catch { /* keep the straight line */ }
    }
  }

  private schedulePlace = debounce(() => void this.fetchPlace(), 1200)

  private async fetchPlace() {
    if (!this.best) return
    const { lat, lng } = this.point()
    const k = this.placeKey()
    if (this.places.has(k)) return
    this.places.set(k, await placeName(lat, lng))
    this.publish()
  }
  private placeKey() {
    const { lat, lng } = this.point()
    return `${lat.toFixed(3)},${lng.toFixed(3)}`
  }

  /* ---- What the screens see ---------------------------------------------- */

  private result(): Result | null {
    if (!this.best) return null
    const key = this.best.cand.key
    const plan = this.plan()
    const byId = new Map(this.people.map((p) => [p.id, p]))
    const people: PersonResult[] = []
    for (const person of this.people) {
      const j = this.journeys.get(person.id)
      const trip = this.trip(person.id, key)
      // Someone's times are still on their way: no result to show yet.
      if (!j || !trip) return null
      const main = plan.find((l) => l.main && l.people.includes(person.id))
      const route = main && this.routes.get(legKey(main.points))
      people.push({
        person, seconds: trip.seconds, metres: trip.metres, cost: trip.cost,
        unmet: trip.choice && person.travel !== 'any' && trip.choice.mode !== person.travel ? person.travel : undefined,
        parts: trip.choice && trip.choice.mode !== 'drive' ? trip.choice.parts : undefined, via: route?.via ?? '', exact: !!route,
        car: j.car && {
          driving: j.car.driver.id === person.id,
          with: [j.car.driver, ...j.car.passengers].filter((m) => m.id !== person.id).map((m) => m.name),
          meetPoint: j.car.mode === 'meet',
        },
      })
    }
    const times = people.map((p) => p.seconds)
    const place = this.places.get(this.placeKey())
    return {
      point: this.point(), town: place?.town ?? '', area: place?.area ?? '', zone: this.zone,
      average: times.reduce((a, b) => a + b, 0) / times.length, longest: Math.max(...times), shortest: Math.min(...times),
      cars: this.cars.length ? this.people.length - this.cars.reduce((n, c) => n + c.passengers.length, 0) : null,
      people: people.sort((a, b) => b.seconds - a.seconds),
      legs: plan.map(({ points, main: _main, ...leg }) => {
        const route = this.routes.get(legKey(points))
        return { ...leg, colours: leg.people.flatMap((id) => byId.get(id)?.color ?? []), coords: route?.coords ?? points.map((p) => [p.lng, p.lat]), exact: !!route }
      }),
      meetPoints: [...this.pickups].flatMap(([id, pk]) => { const driver = byId.get(id); return driver ? [{ id: `${id}:${pk.key}`, lat: pk.lat, lng: pk.lng, driver, people: this.people.filter((p) => p.ride === id) }] : [] }),
    }
  }
}

export const engine = new Engine()
