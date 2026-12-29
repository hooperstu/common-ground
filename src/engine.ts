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
  /** How this person joins the car they ride in. */
  carMode: F.CarMode
  /** 'any' is worked out from the goal; 'drive' never flies; 'fly' and 'transit' (public transport) are used even when driving is quicker. */
  travel: TravelChoice
}

export type TravelChoice = 'any' | 'drive' | 'transit' | 'fly'

/** One line on the map: a solo journey, a stretch of a shared car's trip, a drive to a stop, or a flight. Coordinates are [lng, lat]. */
export type Leg = {
  id: string
  mode: TravelMode
  people: number[]
  /** One colour per person on board, driver first. */
  colours: string[]
  coords: [number, number][]
  /** False until the real route has arrived: `coords` is then a straight line. */
  exact: boolean
  /** Someone's own drive to the stop where they join a car. */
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
  car: {
    driving: boolean
    with: string[]
    /** They drive themselves to a stop. */
    meetPoint: boolean
    /** How many stops the car makes. */
    stops: number
    /** Which stop they join at, from 1; null for the driver. */
    stop: number | null
    /** Seconds they drive to reach that stop. */
    ownSeconds: number
    /** They go straight to the meeting point in their own car: joining on the way would only take them back on themselves. */
    direct: boolean
  } | null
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
  /** Every stop somebody drives to. One car can have several: `stop` counts all its stops from 1. `people` join there. */
  meetPoints: (F.LatLng & { id: string; driver: Person; people: Person[]; stop: number; stops: number })[]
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

/** One person's journey to any spot, priced. */
type Trip = { seconds: number; metres: number | null; cost: number; choice?: Choice }
type Cand = F.Candidate & { fine: boolean; valid?: boolean; snapped?: [number, number] | null; /** Close to a car's stop: never a venue. */ stopOnly?: boolean; /** Somebody's home: neither. */ home?: boolean }
type CarPlan = F.CarPlan & { sig: string }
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
  private cars: F.Car<Person>[] = []
  /** Each car's stops as shown on the map, by driver. */
  private plans = new Map<number, CarPlan>()
  /** Neutral stops used to choose the venue. */
  private venuePlans = new Map<number, CarPlan>()
  /** Stops and venues whose onward drive times are needed. */
  private hubs = new Map<F.OriginId, F.Node>()
  /** The sync in progress, or 0. */
  private syncing = 0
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
      v: 2,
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
    this.times.clear(); this.dists.clear(); this.candidates.clear()
    this.plans.clear(); this.venuePlans.clear(); this.hubs.clear()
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

  /** People, plus any lift-share stops and the venues they lead to. */
  private origins(): (F.LatLng & { id: F.OriginId })[] {
    return [...this.people, ...[...this.hubs.values()].map((n) => ({ id: n.oid, lat: n.lat, lng: n.lng }))]
  }

  private timesMissing() {
    const origins = this.origins()
    return [...this.candidates.values()].some((c) => c.valid !== false && origins.some((o) => !this.times.has(tkey(o.id, c.key))))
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

  /** Homes of everyone in a shared car are places a car may need to drive to. */
  private addHomes() {
    const homes = new Map(F.buildCars(this.people).flatMap((car) => [car.driver, ...car.passengers]).map((p) => [F.homeKey(p), p]))
    for (const [k, c] of this.candidates) if (c.home && !homes.has(k)) this.candidates.delete(k)
    for (const [key, p] of homes) if (!this.candidates.has(key)) this.candidates.set(key, { key, lat: p.lat, lng: p.lng, spacing: 1, fine: true, home: true, valid: true })
  }

  /** Finer spots around everyone who drives to a stop, and around each planned stop, closer in on the second pass. */
  private addStopSpots(pass: number) {
    if (this.coarseSpacing == null) return
    const near = new Map<string, F.Candidate>()
    const around = (at: F.LatLng, km: number) => { for (const g of F.fineGrid(at, km).points) near.set(g.key, g) }
    for (const car of F.buildCars(this.people)) for (const q of car.passengers) if (q.carMode === 'meet') around(q, 9)
    for (const plan of [...this.plans.values(), ...this.venuePlans.values()]) for (const stop of plan.stops) {
      if (!stop.fixed) around(stop.node, pass ? Math.max(3, this.coarseSpacing / 3) : this.coarseSpacing)
    }
    // Cap memory: forget spots around stops that have since moved away.
    if ([...this.candidates.values()].filter((c) => c.stopOnly).length > 500) {
      for (const [k, c] of this.candidates) if (c.stopOnly && !near.has(k)) this.candidates.delete(k)
    }
    for (const [k, g] of near) if (!this.candidates.has(k)) this.candidates.set(k, { ...g, fine: true, stopOnly: true })
  }

  private scheduleSync = debounce(() => void this.sync(), 500)

  private async sync() {
    if (this.people.length < 2) return
    const gen = ++this.syncGen
    const grid = F.coarseGrid(this.people)
    if (grid.spacing !== this.coarseSpacing) {
      // The area changed a lot: start a fresh grid.
      this.candidates.clear(); this.times.clear(); this.dists.clear(); this.plans.clear(); this.venuePlans.clear(); this.hubs.clear()
      this.fineGroups = []
      this.coarseSpacing = grid.spacing
    }
    // Keep fine points and coarse points still inside the area; add any new coarse points.
    const keep = new Set(grid.points.map((g) => g.key))
    for (const [k, c] of this.candidates) if (!c.fine && !keep.has(k)) this.candidates.delete(k)
    this.addCandidates(grid.points, false)
    this.addHomes()
    this.syncing = gen
    try {
      this.setStatus({ kind: 'working' })
      // Each pass can move the venue or a stop, which may need a few more travel times.
      for (let pass = 0; pass < 6; pass++) {
        await this.fillMissing([...this.candidates.values()], gen)
        if (gen !== this.syncGen) return
        this.recompute()
        await this.refine(gen)
        if (gen !== this.syncGen) return
        if (pass < 2) this.addStopSpots(pass)
        if (!this.timesMissing()) break
      }
      if (this.best) this.setStatus({ kind: 'idle' })
    } catch {
      if (gen === this.syncGen) this.setStatus({ kind: 'error', message: 'Routing service busy.' })
    } finally {
      if (this.syncing === gen) this.syncing = 0
    }
  }

  private addCandidates(points: F.Candidate[], fine: boolean) {
    for (const g of points) {
      const known = this.candidates.get(g.key)
      if (known) known.stopOnly = false
      else this.candidates.set(g.key, { ...g, fine })
    }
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
    const spots = all.filter((c) => c.valid && !c.home)
    const cands = spots.filter((c) => !c.stopOnly)
    const t = (o: F.OriginId, k: string) => this.times.get(tkey(o, k))
    const d = (o: F.OriginId, k: string) => this.dists.get(tkey(o, k))
    this.cars = F.buildCars(this.people)
    const gridReady = all.every((c) => c.valid !== undefined)
    const hubs = new Map<F.OriginId, F.Node>()
    // Plans every car's stops on the way to a venue. While spots are still loading, keeps plans that still apply.
    const planCars = (old: Map<number, CarPlan>, venue: F.Node | null, weighted: boolean) => {
      const out = new Map<number, CarPlan>()
      const plain = (m: Person) => (weighted ? m : { ...m, w: 0 })
      for (const car of this.cars) {
        const sig = [car.driver, ...car.passengers].map((m) => `${m.id}${m.carMode}${F.homeKey(m)}`).join('|')
        const before = old.get(car.driver.id)
        const plan = gridReady && venue
          ? F.planCar({ driver: plain(car.driver), passengers: car.passengers.map(plain) }, spots, venue, t)
          : before?.sig === sig ? before : null
        if (!plan) continue
        out.set(car.driver.id, { ...plan, sig })
        for (const s of plan.stops) if (!s.fixed) hubs.set(s.node.oid, s.node)
        if (venue && car.passengers.some((q) => q.carMode === 'meet')) hubs.set(venue.oid, venue)
      }
      return out
    }
    // The venue is chosen using neutral stops (no sliders), so a passenger's slider never moves the
    // venue; the stops actually shown lead to that venue and follow each member's own slider.
    const anchor = this.cars.length ? F.scoreCandidates(this.people.map((p) => ({ id: p.id, w: 0 })), cands, t, 0.75)[0]?.cand : null
    this.venuePlans = planCars(this.venuePlans, anchor ? F.spotNode(anchor) : null, false)
    // The meeting point is always the fairest on time. The goal changes how people get there, not where they
    // meet, so the cheapest journeys can never cost more than the fastest ones.
    const venueTrip = this.trips(F.journeys(this.people, this.cars, { t, d, plans: this.venuePlans }), 'fastest')
    const scored = F.scoreCandidates(F.venueWeights(this.people, this.cars), cands, (id, key) => venueTrip(id, key)?.seconds, this.alpha)
    // A stop that has just moved needs new times before venues can be compared: until then keep the last one,
    // as long as everyone's own times to it are known.
    const last = this.best?.cand
    const waiting = !scored.length && !!last && this.candidates.has(last.key) && this.cars.length > 0 && this.people.every((p) => t(p.id, last.key) != null)
    const target = scored[0]?.cand ?? (waiting ? last : null)
    const stopsBefore = this.stopsKey()
    this.plans = planCars(this.plans, target ? F.spotNode(target) : null, true)
    const stopsChanged = stopsBefore !== this.stopsKey()
    this.journeys = F.journeys(this.people, this.cars, { t: this.orEstimate(t, F.roughSeconds), d: this.metres(), plans: this.plans })
    this.trip = this.trips(this.journeys, this.goal)
    const hubsChanged = [...hubs.keys()].some((k) => !this.hubs.has(k))
    this.hubs = hubs
    if (hubsChanged && !this.syncing && this.timesMissing()) this.scheduleSync()
    if (waiting && this.timesMissing()) {
      this.publish()
      return
    }
    if (!scored.length) {
      if (all.length && gridReady && !this.timesMissing()) this.status = { kind: 'error', message: 'No route found for everyone.' }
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
    if (previous !== this.best.cand.key || stopsChanged) {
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
        const seconds = j.t(key)
        return seconds == null ? null : { seconds, metres: j.d(key) ?? null, cost: this.carCost(person, j, cand) }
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

  /**
   * One person's share of a car trip: their own drive to the stop, then each stretch split between everyone in the car.
   * The drive to someone's door is made for them, so they share that stretch too.
   */
  private carCost(person: Person, { car, plan, stop }: F.Journey<Person>, venue: Cand): number {
    const metres = this.metres()
    const drive = (a: F.Node, b: F.Node, sharers = 1) =>
      (a.key === b.key ? 0 : fuelCost(metres(a.oid, b.key) ?? 0, sharers)) + crossingCost(a, b) / sharers
    const home = F.homeNode(person), end = F.spotNode(venue)
    if (!car || !plan || stop === undefined) return drive(home, end)
    let from = F.homeNode(car.driver), aboard = 1
    let cost = stop < 0 ? 0 : drive(home, plan.stops[stop].node)
    plan.stops.forEach(({ node, fixed, riders }, i) => {
      if (i > stop || (fixed && i === stop)) cost += drive(from, node, fixed ? aboard + riders.length : aboard)
      aboard += riders.length
      from = node
    })
    return cost + drive(from, end, aboard)
  }

  /** Metres between two places, estimated until the real figure arrives. */
  private metres(): F.Lookup {
    return this.orEstimate((o, k) => this.dists.get(tkey(o, k)), (a, b) => F.roughSeconds(a, b) / 3600 * 75000)
  }

  private stopsKey() {
    return JSON.stringify([...this.plans].map(([id, plan]) => [id, plan.direct, plan.stops.map((s) => [s.node.key, s.riders])]))
  }

  /** Until a new stop's real figures arrive: the same road the other way, or a rough estimate. */
  private orEstimate(real: F.Lookup, rough: (a: F.LatLng, b: F.LatLng) => number): F.Lookup {
    const people = new Map<F.OriginId, Person>(this.people.map((p) => [p.id, p]))
    return (oid, key) => {
      const found = real(oid, key)
      if (found !== undefined) return found
      const person = people.get(oid)
      const spot = String(oid).slice(2)
      const back = real(`x:${key}`, person ? F.homeKey(person) : spot)
      if (back != null) return back
      const from = person ?? this.hubs.get(oid) ?? this.candidates.get(spot), to = this.candidates.get(key)
      return from && to ? rough(from, to) : null
    }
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
      const plan = this.plans.get(car.driver.id)
      if (!plan) continue
      const aboard = [car.driver.id]
      let from: F.LatLng = car.driver
      // One line per stretch between stops, coloured by who is on board for it.
      const drive = (to: F.LatLng, stretch: number) => {
        if (from.lat !== to.lat || from.lng !== to.lng) {
          out.push({ id: `car${car.driver.id}:${stretch}`, mode: 'drive', people: [...aboard], points: [from, to], main: true, toMeetPoint: false })
        }
        from = to
      }
      plan.stops.forEach((stop, i) => {
        drive(stop.node, i)
        for (const q of car.passengers) {
          if (!stop.riders.includes(q.id)) continue
          if (F.homeKey(q) !== stop.node.key) out.push({ id: `to${q.id}`, mode: 'drive', people: [q.id], points: [q, stop.node], main: false, toMeetPoint: true })
          aboard.push(q.id)
        }
      })
      drive(venue, plan.stops.length)
      for (const m of [car.driver, ...car.passengers]) if (!plan.direct.includes(m.id)) inCar.add(m.id)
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
      const routes = plan.filter((l) => l.main && l.people.includes(person.id)).map((l) => this.routes.get(legKey(l.points)))
      const exact = routes.length > 0 && routes.every(Boolean)
      const roads = [...new Set(routes.flatMap((route) => route?.via.split(', ').filter(Boolean) ?? []))]
      people.push({
        person, seconds: trip.seconds, metres: trip.metres, cost: trip.cost,
        unmet: trip.choice && person.travel !== 'any' && trip.choice.mode !== person.travel ? person.travel : undefined,
        parts: trip.choice && trip.choice.mode !== 'drive' ? trip.choice.parts : undefined, via: exact ? roads.slice(0, 3).join(', ') : '', exact,
        car: j.car && {
          driving: j.car.driver.id === person.id,
          with: [j.car.driver, ...j.car.passengers].filter((m) => m.id !== person.id && !j.plan?.direct.includes(m.id)).map((m) => m.name),
          meetPoint: (j.own ?? 0) > 0, stops: j.plan?.stops.length ?? 0,
          stop: j.stop == null || j.stop < 0 ? null : j.stop + 1, ownSeconds: j.own ?? 0,
          direct: j.plan?.direct.includes(person.id) ?? false,
        },
      })
    }
    const times = people.map((p) => p.seconds)
    const place = this.places.get(this.placeKey())
    return {
      point: this.point(), town: place?.town ?? '', area: place?.area ?? '', zone: this.zone,
      average: times.reduce((a, b) => a + b, 0) / times.length, longest: Math.max(...times), shortest: Math.min(...times),
      cars: this.cars.length ? this.people.length - this.cars.reduce((n, c) => n + c.passengers.length - (this.plans.get(c.driver.id)?.direct.length ?? 0), 0) : null,
      people: people.sort((a, b) => b.seconds - a.seconds),
      legs: plan.map(({ points, main: _main, ...leg }) => {
        const route = this.routes.get(legKey(points))
        return { ...leg, colours: leg.people.flatMap((id) => byId.get(id)?.color ?? []), coords: route?.coords ?? points.map((p) => [p.lng, p.lat]), exact: !!route }
      }),
      meetPoints: [...this.plans].flatMap(([id, { stops }]) => stops.flatMap((stop, i) => {
        const driver = byId.get(id)
        const joining = this.people.filter((p) => stop.riders.includes(p.id))
        // A stop at the only joiner's own home needs no mark of its own.
        if (!driver || joining.every((p) => F.homeKey(p) === stop.node.key)) return []
        return [{ id: `${id}:${stop.node.key}`, lat: stop.node.lat, lng: stop.node.lng, driver, people: joining, stop: i + 1, stops: stops.length }]
      })),
    }
  }
}

export const engine = new Engine()
