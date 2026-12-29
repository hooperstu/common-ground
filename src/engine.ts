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
import { burdenOf, choose, crossingCost, fuelCost, PRICES, type Choice, type Goal, type Ways } from './lib/options'
import { airport, airportId, airportsWithin, distanceKm, flightBetween, mayFly, nearbyAirports, type Airport } from './lib/flights'
import { fromHash, readSaved, readStore, writeStore, GOAL_CODE, TRAVEL_CODE, type Saved } from './lib/saved'
import { driveRoute, driveTable, transitTimes, TRANSIT_BATCH, type JourneyPart, type TravelMode } from './lib/travel'
import { waysTo } from './lib/ways'
import towns from './lib/data/towns.json'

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
  /** They share a car, but the meeting point is so far that flying suits the people in it better. */
  leftCar: boolean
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
  goal: Goal
  selected: number | null
  status: Status
  result: Result | null
}

/** `venue` is false for an airport that is only there to be flown from. */
type Cand = F.Candidate & { fine: boolean; venue?: false; valid?: boolean; snapped?: [number, number] | null; /** Close to a car's stop: never a venue. */ stopOnly?: boolean; /** Somebody's home: neither. */ home?: boolean }
type CarPlan = F.CarPlan & { sig: string }
/** One person's journey to any spot, priced. */
type Trip = { seconds: number; metres: number | null; cost: number; effort: number; choice?: Choice; leftCar?: boolean }
/** A car whose people fly. `run` is the shared drive to the airport, when anybody joins the driver for it. */
type AirCar = {
  run: { airport: Cand; journeys: Map<number, F.Journey<Person>>; plan: F.CarPlan } | null
  /** Everyone who lands at the same airport and drives on in one hire car. */
  hire: number[]
  trips: Map<number, Trip>
}
type LegPlan = Omit<Leg, 'coords' | 'exact' | 'colours'> & { points: F.LatLng[]; main: boolean }

/** Spots sharpen until they are this close together. */
const SHARP_KM = 4
/** Up to this many people on automatic get public transport times to every town. In bigger groups only the best few spots do. */
const MOST_OPEN = 12
const SHORTLIST = 6
const MOST_TOWNS = 120

const tkey = (origin: F.OriginId, cand: string) => `${origin}|${cand}`
const isVenue = (c: Cand) => !!c.valid && !c.home && !c.stopOnly && c.venue !== false
const legKey = (points: F.LatLng[]) => points.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join(';')

export class Engine {
  private people: Person[] = []
  private goal: Goal = 'fastest'
  private selected: number | null = null
  private status: Status = { kind: 'idle' }
  private nextId = 1

  private candidates = new Map<string, Cand>()
  private times = new Map<string, number | null>()
  private dists = new Map<string, number | null>()
  /** Seconds by public transport. */
  private transit = new Map<string, number | null>()
  /** The public transport service failed, so journeys fall back to other ways. */
  private transitDown = false
  /** Airports near each spot and person, worked out once. */
  private nearby = new Map<string, Airport[]>()
  private waysCache = new Map<string, Ways>()
  /** The group is spread out enough that some might fly. */
  private wide = false
  /** Flying times can be worked out: every airport's drives are in. */
  private airportsReady = false
  private coarseSpacing: number | null = null
  private fineGroups: { key: string; points: string[] }[] = []
  private scored: F.Scored<Cand>[] = []
  private best: F.Scored<Cand> | null = null
  private zone: F.Zone | null = null
  private routes = new Map<string, { coords: [number, number][]; via: string }>()
  private places = new Map<string, { town: string; area: string }>()
  private cars: F.Car<Person>[] = []
  /** Each car's stops as shown on the map, by driver. */
  private plans = new Map<number, CarPlan>()
  /** Cars whose people fly to the meeting point, by driver: how far they share the way. */
  private airCars = new Map<number, AirCar>()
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
  private snapshot: Snapshot = { people: [], goal: 'fastest', selected: null, status: { kind: 'idle' }, result: null }

  /* ---- For the screens ---------------------------------------------- */

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }
  getSnapshot = () => this.snapshot

  private publish() {
    this.snapshot = { people: this.people, goal: this.goal, selected: this.selected, status: this.status, result: this.result() ?? this.lastResult() }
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
    this.clearTimes()
    this.plans.clear(); this.venuePlans.clear(); this.hubs.clear()
    this.coarseSpacing = null
    this.fineGroups = []
    this.peopleChanged()
  }

  retry() {
    this.transitDown = false
    this.scheduleSync()
  }

  /* ---- Changes ------------------------------------------------------- */

  private edit(id: number, change: Partial<Person>) {
    this.people = this.people.map((p) => (p.id === id ? { ...p, ...change } : p))
  }
  private save() { writeStore(this.saved()) }

  private clearTimes() {
    this.candidates.clear(); this.times.clear(); this.dists.clear(); this.transit.clear(); this.waysCache.clear(); this.nearby.clear()
    this.airportsReady = false
  }

  private forget(id: number) {
    for (const map of [this.transit, this.waysCache]) for (const k of [...map.keys()]) if (k.startsWith(`${id}|`)) map.delete(k)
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
      this.outdated(chunk)
      this.recompute()
    }
  }

  /** Drops worked-out ways that new times change. */
  private outdated(spots: Cand[]) {
    if (spots.some((c) => c.key.startsWith('a:'))) this.waysCache.clear()
    else for (const p of this.people) for (const c of spots) this.waysCache.delete(tkey(p.id, c.key))
  }

  private near(key: string, at: F.LatLng): Airport[] {
    let list = this.nearby.get(key)
    if (!list) this.nearby.set(key, list = nearbyAirports(at))
    return list
  }

  private soloists() {
    return this.people.filter((p) => p.ride == null && !this.people.some((q) => q.ride === p.id))
  }

  /** Everyone who might fly. People sharing a car might, when the meeting point is far away. */
  private flyers() {
    const alone = new Set(this.soloists())
    return this.people.filter((p) => !alone.has(p) || p.travel === 'any' || p.travel === 'fly')
  }

  /** Drives from the airports around each spot to that spot, for people who fly in. */
  private async fillAirports(cands: Cand[], gen: number) {
    if (!this.wide || !this.flyers().length) return
    const todo = cands.filter(isVenue)
      .map((c) => ({ c, from: this.near(c.key, c).filter((a) => airportId(a.code) !== c.key && !this.times.has(tkey(airportId(a.code), c.key))) }))
      .filter((x) => x.from.length)
    // Neighbouring spots share airports, so take each batch from the spots closest to its first one.
    while (todo.length) {
      if (gen !== this.syncGen) return
      const first = todo[0].c
      todo.sort((x, y) => distanceKm(first, x.c) - distanceKm(first, y.c))
      const from = new Set<Airport>()
      let n = 0
      while (n < todo.length && new Set([...from, ...todo[n].from]).size + n + 1 <= 100) todo[n++].from.forEach((a) => from.add(a))
      const batch = todo.splice(0, n).map((x) => x.c), airports = [...from]
      const table = await driveTable(airports, batch)
      if (gen !== this.syncGen) return
      airports.forEach((a, i) => batch.forEach((c, j) => {
        this.times.set(tkey(airportId(a.code), c.key), table.seconds[i][j])
        this.dists.set(tkey(airportId(a.code), c.key), table.metres?.[i][j] ?? null)
      }))
      this.outdated(batch)
    }
  }

  /** Runs a public transport lookup. When the service is down, everyone carries on by other means. */
  private async withTransit(work: () => Promise<void>) {
    if (this.transitDown) return
    try { await work() } catch { this.transitDown = true }
  }

  private spotPoint = (c: Cand): F.LatLng => (c.snapped ? { lat: c.snapped[0], lng: c.snapped[1] } : c)

  /** Times to every spot for people who chose public transport, since the meeting point depends on them. */
  private fillTransit(cands: Cand[], gen: number) {
    return this.withTransit(async () => {
      for (const p of this.soloists()) {
        if (p.travel !== 'transit') continue
        const spots = cands.filter((c) => isVenue(c) && !this.transit.has(tkey(p.id, c.key)))
        for (let i = 0; i < spots.length; i += TRANSIT_BATCH) {
          const batch = spots.slice(i, i + TRANSIT_BATCH)
          const seconds = await transitTimes(p, batch.map(this.spotPoint), 'from')
          if (gen !== this.syncGen) return
          batch.forEach((c, j) => this.transit.set(tkey(p.id, c.key), seconds[j]))
          this.outdated(batch)
        }
      }
    })
  }

  /**
   * One lookup each: public transport from home to the airports nearby and, in a small group, to the towns around.
   * Without the towns, a place that is only quick by train would never be considered.
   */
  private fillPlaces(cands: Cand[], gen: number) {
    return this.withTransit(async () => {
      if (!this.wide) return
      const towns = this.manyOpen() ? [] : cands.filter((c) => c.valid && c.key.startsWith('t:'))
      for (const p of this.soloists()) {
        if (p.travel === 'drive' || p.travel === 'transit') continue
        const airports = this.near(`p:${p.id}:${p.lat}:${p.lng}`, p).map((a) => ({ key: airportId(a.code), lat: a.lat, lng: a.lng }))
        const spots = [...airports, ...(p.travel === 'any' ? towns.map((c) => ({ key: c.key, ...this.spotPoint(c) })) : [])]
          .filter((s) => !this.transit.has(tkey(p.id, s.key))).slice(0, TRANSIT_BATCH)
        if (!spots.length) continue
        const seconds = await transitTimes(p, spots, 'from')
        if (gen !== this.syncGen) return
        spots.forEach((s, i) => this.transit.set(tkey(p.id, s.key), seconds[i]))
        this.waysCache.clear()
      }
    })
  }

  /** Too many people on automatic to look up public transport one by one. */
  private manyOpen() { return this.soloists().filter((p) => p.travel === 'any').length > MOST_OPEN }

  /** One lookup: public transport to a spot for everyone it might suit, and from the airports around it. */
  private fillSpotTransit(c: Cand, gen: number) {
    return this.withTransit(async () => {
      const from: (F.LatLng & { id: F.OriginId })[] = this.soloists().filter((p) => p.travel === 'any')
      if (this.wide) from.push(...this.near(c.key, c).filter((a) => airportId(a.code) !== c.key).map((a) => ({ id: airportId(a.code), lat: a.lat, lng: a.lng })))
      const missing = from.filter((o) => !this.transit.has(tkey(o.id, c.key)))
      if (!missing.length) return
      const seconds = await transitTimes(this.spotPoint(c), missing, 'to')
      if (gen !== this.syncGen) return
      missing.forEach((o, i) => this.transit.set(tkey(o.id, c.key), seconds[i]))
      this.outdated([c])
      this.recompute()
    })
  }

  /** The best spots so far, spread out so they are real alternatives. */
  private shortlist(): Cand[] {
    const out: Cand[] = []
    for (const { cand } of this.scored) {
      if (out.length >= SHORTLIST) break
      if (out.every((c) => distanceKm(c, cand) > 40)) out.push(cand)
    }
    return out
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
      this.clearTimes(); this.plans.clear(); this.venuePlans.clear(); this.hubs.clear()
      this.fineGroups = []
      this.coarseSpacing = grid.spacing
    }
    const wide = mayFly(this.people)
    if (wide !== this.wide) this.waysCache.clear()
    this.wide = wide
    const extra = this.landmarks(grid.points)
    // Keep fine points and coarse points still inside the area; add any new coarse points.
    const keep = new Set([...grid.points, ...extra].map((g) => g.key))
    for (const [k, c] of this.candidates) if (!c.fine && !keep.has(k)) this.candidates.delete(k)
    this.addCandidates(grid.points, false)
    for (const c of extra) this.candidates.set(c.key, { ...this.candidates.get(c.key), ...c })
    this.addHomes()
    this.syncing = gen
    try {
      this.setStatus({ kind: 'working' })
      // Each pass can move the venue or a stop, which may need a few more travel times.
      for (let pass = 0; pass < 6; pass++) {
        const spots = [...this.candidates.values()]
        await this.fillMissing(spots, gen)
        await this.fillAirports(spots, gen)
        if (gen !== this.syncGen) return
        if (!this.airportsReady) this.waysCache.clear()
        this.airportsReady = true
        await this.fillPlaces(spots, gen)
        await this.fillTransit(spots, gen)
        if (gen !== this.syncGen) return
        this.recompute()
        await this.refine(gen)
        if (gen !== this.syncGen) return
        if (pass < 2) this.addStopSpots(pass)
        if (!this.timesMissing()) break
      }
      if (this.transitDown && this.soloists().some((p) => p.travel === 'transit')) this.setStatus({ kind: 'error', message: 'Public transport times are unavailable, so other ways are shown.' })
      else if (this.best) this.setStatus({ kind: 'idle' })
      else if (!this.timesMissing()) this.setStatus({ kind: 'error', message: 'No route found for everyone.' })
    } catch {
      if (gen === this.syncGen) this.setStatus({ kind: 'error', message: 'Routing service busy.' })
    } finally {
      if (this.syncing === gen) this.syncing = 0
    }
  }

  /** Towns and airports. An even grid over a wide area can miss both, and they are where trains and planes go. */
  private landmarks(area: F.LatLng[]): Cand[] {
    const box = F.bbox(area)
    const out: Cand[] = []
    if (this.wide || this.soloists().some((p) => p.travel === 'transit')) {
      for (const [lat, lng] of towns as [number, number][]) {
        if (out.length >= MOST_TOWNS) break
        if (lat < box.s || lat > box.n || lng < box.w || lng > box.e || out.some((t) => distanceKm(t, { lat, lng }) < 15)) continue
        out.push({ key: `t:${lat}:${lng}`, lat, lng, spacing: 5, fine: false })
      }
    }
    if (this.wide) {
      const venues = new Set(airportsWithin(box))
      const access = this.flyers().flatMap((p) => this.near(`p:${p.id}:${p.lat}:${p.lng}`, p))
      for (const a of new Set([...venues, ...access])) {
        out.push({ key: airportId(a.code), lat: a.lat, lng: a.lng, spacing: 5, fine: false, venue: venues.has(a) ? undefined : false })
      }
    }
    return out
  }

  private addCandidates(points: F.Candidate[], fine: boolean) {
    for (const g of points) {
      const known = this.candidates.get(g.key)
      if (known) known.stopOnly = false
      else this.candidates.set(g.key, { ...g, fine })
    }
  }

  /** Adds finer and finer grids around the best spot, so the answer is sharp, not just grid-sized. */
  private async refine(gen: number) {
    if (this.coarseSpacing == null) return
    if (this.wide && this.manyOpen()) for (const c of this.shortlist()) await this.fillSpotTransit(c, gen)
    for (let from = this.coarseSpacing; ; from /= 3) {
      if (!this.best || gen !== this.syncGen) return
      const grid = F.fineGrid(this.best.cand, from)
      const key = `${this.best.cand.key}/${from}`
      if (!this.fineGroups.some((g) => g.key === key)) {
        this.fineGroups.push({ key, points: grid.points.map((g) => g.key) })
        this.addCandidates(grid.points, true)
        // Cap memory: drop the oldest fine grids.
        while (this.fineGroups.length > 12) {
          const old = this.fineGroups.shift()!
          const kept = new Set([this.best.cand.key, ...this.fineGroups.flatMap((g) => g.points)])
          for (const k of old.points) if (!kept.has(k)) this.candidates.delete(k)
        }
      }
      const points = grid.points.flatMap((g) => this.candidates.get(g.key) ?? [])
      await this.fillMissing(points, gen)
      await this.fillAirports(points, gen)
      await this.fillTransit(points, gen)
      if (gen !== this.syncGen) return
      this.recompute()
      if (from / 3 <= SHARP_KM || from <= 30) break
    }
    // Public transport can only improve a spot, so once the winner has its times it stays the winner.
    if (this.best) await this.fillSpotTransit(this.best.cand, gen)
  }

  private scheduleRefine = debounce(() => {
    if (this.syncing) return // the run in progress finishes by sharpening
    const gen = this.syncing = this.syncGen
    this.refine(gen).catch(() => { /* sharpening is optional */ }).finally(() => {
      if (this.syncing !== gen) return
      this.syncing = 0
      // A stop that moved meanwhile still needs its times.
      if (this.cars.length && this.timesMissing()) this.scheduleSync()
    })
  }, 700)

  /* ---- Scoring (local, instant) ---------------------------------------- */

  private recompute() {
    if (this.people.length < 2) {
      this.best = null
      this.scored = []
      this.zone = null
      this.cars = []
      this.publish()
      return
    }
    const all = [...this.candidates.values()]
    const spots = all.filter((c) => c.valid && !c.home && c.venue !== false)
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
    // The venue is chosen using neutral stops, so a passenger's slider never moves the venue; the stops actually shown lead to that venue and follow each member's own slider.
    // Until the stops are known, everyone is taken to travel alone: near enough to say which way the cars will head.
    const effort = (trip: (id: number, key: string) => Trip | null) => (id: number, key: string) => trip(id, key)?.effort
    const weights = F.venueWeights(this.people, this.cars)
    const alone = this.trips(F.journeys(this.people, [], { t, d, plans: new Map() }), 'fastest')
    const anchor = this.cars.length ? F.scoreCandidates(weights, cands, effort(alone))[0]?.cand : null
    this.venuePlans = planCars(this.venuePlans, anchor ? F.spotNode(anchor) : null, false)
    // The meeting point is always the fairest on time and distance. The goal changes how people get there, not where they
    // meet, so the cheapest journeys can never cost more than the fastest ones.
    const venueTrip = this.trips(F.journeys(this.people, this.cars, { t, d, plans: this.venuePlans }), 'fastest')
    const scored = F.scoreCandidates(weights, cands, effort(venueTrip))
    // A stop that has just moved needs new times before venues can be compared: until then keep the last one,
    // as long as everyone's own times to it are known.
    const last = this.best?.cand
    const waiting = !scored.length && !!last && this.candidates.has(last.key) && this.cars.length > 0 && this.people.every((p) => t(p.id, last.key) != null)
    const target = scored[0]?.cand ?? (waiting ? last : null)
    const stopsBefore = this.stopsKey()
    this.plans = planCars(this.plans, target ? F.spotNode(target) : null, true)
    this.journeys = F.journeys(this.people, this.cars, { t: this.orEstimate(t, F.roughSeconds), d: this.metres(), plans: this.plans })
    this.trip = this.trips(this.journeys, this.goal)
    this.airCars = new Map()
    if (target) for (const car of this.cars) {
      const air = this.airCar(car, target, spots, t, hubs)
      if (!air) continue
      this.airCars.set(car.driver.id, air)
      // The stops to show are the ones on the way to the airport.
      if (air.run) this.plans.set(car.driver.id, { ...air.run.plan, sig: '' })
      else this.plans.delete(car.driver.id)
    }
    const flying = new Map([...this.airCars.values()].flatMap((a) => [...a.trips]))
    const trip = this.trip
    this.trip = (id, key) => (key === target?.key ? flying.get(id) : undefined) ?? trip(id, key)
    const stopsChanged = stopsBefore !== this.stopsKey()
    const hubsChanged = [...hubs.keys()].some((k) => !this.hubs.has(k))
    this.hubs = hubs
    if (hubsChanged && !this.syncing && this.timesMissing()) this.scheduleSync()
    if (waiting && this.timesMissing()) {
      this.publish()
      return
    }
    if (!scored.length) {
      this.best = null
      this.scored = []
      this.zone = null
      this.publish()
      return
    }
    const previous = this.best?.cand.key
    this.scored = scored
    this.best = scored[0]
    this.zone = F.fairZone(scored, this.wide ? { maxKm: 60 } : {})
    this.publish()
    this.scheduleRoutes()
    if (previous !== this.best.cand.key || stopsChanged) {
      this.scheduleRefine()
      this.schedulePlace()
    }
  }

  /**
   * Prices everyone's journeys. People travelling alone get the best mix for the goal, unless they chose how to travel.
   * People sharing a car stay in it, unless the driver would fly and going separately suits the car as a whole better.
   */
  private trips(journeys: Map<number, F.Journey<Person>>, goal: Goal) {
    const solo = new Map<string, Trip | null>()
    const flown = new Map<string, boolean>()
    const byId = new Map(this.people.map((p) => [p.id, p]))
    const sharing = new Set(this.cars.flatMap((c) => [c.driver.id, ...c.passengers.map((q) => q.id)]))
    const alone = (person: Person, cand: Cand): Trip | null => {
      const k = tkey(person.id, cand.key)
      let trip = solo.get(k)
      if (trip === undefined) {
        const ways = this.ways(person.id, cand.key), crossing = crossingCost(person, cand)
        // The screen offers no way of travelling to people sharing a car, so only a driver set to drive is held to it.
        const travel = sharing.has(person.id) && !this.staysInCar(person) ? 'any' : person.travel
        // Where their own choice can't take them anywhere, the goal decides.
        const choice = choose(ways, goal, travel, crossing) ?? (this.stuck(person) ? choose(ways, goal, 'any', crossing) : null)
        const air = choice?.parts.reduce((m, p) => m + (p.mode === 'fly' ? p.metres : 0), 0) ?? 0
        trip = choice && { seconds: choice.seconds, metres: choice.metres, cost: choice.cost, effort: F.effort(choice.seconds, choice.metres - air, air), choice }
        solo.set(k, trip)
      }
      return trip
    }
    const together = (person: Person, j: F.Journey<Person>, cand: Cand): Trip | null => {
      const seconds = j.t(cand.key), metres = j.d(cand.key) ?? null
      return seconds == null ? null : { seconds, metres, cost: this.carCost(person, j, cand), effort: F.effort(seconds, metres ?? seconds * F.PACE_KMH.ground / 3.6) }
    }
    const carFlies = (car: F.Car<Person>, cand: Cand) => {
      const k = tkey(car.driver.id, cand.key)
      let flies = flown.get(k)
      if (flies === undefined) {
        flies = !this.staysInCar(car.driver) && alone(car.driver, cand)?.choice?.mode === 'fly'
        if (flies) {
          const members = [car.driver, ...car.passengers]
          const total = (trips: (Trip | null)[]) => trips.reduce((sum, t) => sum + (t ? burdenOf(goal, t.seconds, t.cost) : Infinity), 0)
          flies = total(members.map((m) => alone(m, cand))) < total(members.map((m) => together(m, journeys.get(m.id)!, cand)))
        }
        flown.set(k, flies)
      }
      return flies
    }
    return (id: number, key: string): Trip | null => {
      const j = journeys.get(id), person = byId.get(id), cand = this.candidates.get(key)
      if (!j || !person || !cand) return null
      if (!j.car) return alone(person, cand)
      if (!carFlies(j.car, cand)) return together(person, j, cand)
      const trip = alone(person, cand)
      return trip && { ...trip, leftCar: true }
    }
  }

  /**
   * How a car's people share the way when they fly: whoever suits the driver's airport rides there with them and takes
   * the same flight, and everyone landing at one airport shares a hire car. Null when the car drives all the way.
   */
  private airCar(car: F.Car<Person>, venue: Cand, spots: Cand[], t: F.Lookup, hubs: Map<F.OriginId, F.Node>): AirCar | null {
    const members = [car.driver, ...car.passengers]
    const trips = new Map(members.flatMap((m): [number, Trip][] => { const trip = this.trip(m.id, venue.key); return trip ? [[m.id, trip]] : [] }))
    const lead = trips.get(car.driver.id)
    if (!lead?.leftCar || !lead.choice) return null
    const flightOf = (trip?: Trip) => trip?.choice?.parts.find((p) => p.mode === 'fly')
    const flight = flightOf(lead)!
    const from = this.candidates.get(airportId(flight.from!))
    // Someone collected from home may have no car of their own, so they always go with the driver.
    const joining = car.passengers.filter((q) => q.carMode === 'home' || flightOf(trips.get(q.id))?.from === flight.from)
    let run: AirCar['run'] = null
    if (from && joining.length) {
      const shared = { driver: car.driver, passengers: joining }
      const plan = F.planCar(shared, spots, F.spotNode(from), t)
      if (plan) {
        for (const s of plan.stops) if (!s.fixed) hubs.set(s.node.oid, s.node)
        const everyone = [car.driver, ...joining]
        const journeys = F.journeys(everyone, [shared], { t: this.orEstimate(t, F.roughSeconds), d: this.metres(), plans: new Map([[car.driver.id, plan]]) })
        run = { airport: from, journeys, plan }
        const onward = lead.choice.parts.slice(lead.choice.parts.indexOf(flight))
        const aboard = everyone.length - plan.direct.length
        for (const m of everyone) {
          const j = journeys.get(m.id)!, seconds = j.t(from.key), metres = j.d(from.key)
          if (seconds == null || metres == null) return null
          const alone = plan.direct.includes(m.id)
          const cost = this.carCost(m, j, from) + PRICES.airportParkingEachWay / (alone ? 1 : aboard)
          const parts: JourneyPart[] = [{ mode: 'drive', seconds, metres, cost, label: alone || aboard < 2 ? undefined : `Shared car to ${airport(flight.from!)!.name} (${flight.from})` }, ...onward]
          const sum = (f: (p: JourneyPart) => number) => parts.reduce((n, p) => n + f(p), 0)
          const total = { seconds: sum((p) => p.seconds), metres: sum((p) => p.metres), cost: sum((p) => p.cost ?? 0) }
          trips.set(m.id, { ...total, effort: F.effort(total.seconds, total.metres - flight.metres, flight.metres), choice: { ...lead.choice, ...total, parts } })
        }
      }
    }
    const hire = members.filter((m) => {
      const parts = trips.get(m.id)?.choice?.parts
      return parts?.at(-1)?.hire && flightOf(trips.get(m.id))?.to === flight.to
    }).map((m) => m.id)
    if (hire.length > 1) for (const id of hire) {
      const trip = trips.get(id)!, parts = [...trip.choice!.parts], last = parts.pop()!
      const cost = (last.cost ?? 0) / hire.length
      parts.push({ ...last, cost, label: `Hire car shared by ${hire.length}` })
      const total = trip.cost - (last.cost ?? 0) + cost
      trips.set(id, { ...trip, cost: total, choice: { ...trip.choice!, cost: total, parts } })
    }
    return { run, hire, trips }
  }

  /** Someone who chose to drive before others joined their car. */
  private staysInCar(p: Person) { return p.travel === 'drive' && this.people.some((q) => q.ride === p.id) }

  /** The way this person chose reaches none of the spots. False while its times are still on their way. */
  private stuck(p: Person) {
    if (p.travel === 'any' || p.travel === 'drive') return false
    if (p.travel === 'transit' ? !this.transitDown && !this.airportsReady : !this.airportsReady) return false
    const spots = [...this.candidates.values()].filter((c) => isVenue(c) && !c.fine)
    if (p.travel === 'fly') return !spots.some((c) => this.ways(p.id, c.key).flights.length)
    return this.transitDown || spots.every((c) => this.transit.get(tkey(p.id, c.key)) === null)
  }

  /** Every way someone travelling alone could reach a spot. */
  ways(id: number, key: string): Ways {
    const k = tkey(id, key)
    const cached = this.waysCache.get(k)
    if (cached) return cached
    const person = this.people.find((p) => p.id === id), cand = this.candidates.get(key)
    if (!person || !cand) return { drive: null, transit: null, flights: [] }
    const flying = this.wide && this.airportsReady
    const ways = waysTo(person, { key, ...this.spotPoint(cand) }, flying ? this.near(`p:${id}:${person.lat}:${person.lng}`, person) : [], flying ? this.near(key, cand) : [], {
      drive: (o, c) => {
        const seconds = this.times.get(tkey(o, c))
        return seconds == null ? null : { seconds, metres: this.dists.get(tkey(o, c)) ?? 0 }
      },
      transit: (o, c) => this.transit.get(tkey(o, c)),
    })
    this.waysCache.set(k, ways)
    return ways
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
      const run = this.airCars.get(car.driver.id)?.run
      drive(run ? this.spotPoint(run.airport) : venue, plan.stops.length)
      for (const id of aboard) inCar.add(id)
    }
    const shared = new Map<string, LegPlan>()
    for (const p of this.people) if (!inCar.has(p.id) || this.airCars.has(p.ride ?? p.id)) {
      const air = this.airCars.get(p.ride ?? p.id)
      const choice = this.trip(p.id, this.best.cand.key)?.choice
      let at: F.LatLng = p
      const stages: Pick<JourneyPart, 'mode' | 'from' | 'to' | 'hire'>[] = choice?.parts.length ? choice.parts : [{ mode: 'drive' }]
      stages.forEach((part, i) => {
        const next = stages[i + 1]
        const flight = part.mode === 'fly' ? flightBetween(part.from!, part.to!) : null
        const points: F.LatLng[] = flight ? flight.stops.map((c) => airport(c)!)
          : [at, (next?.mode === 'fly' && airport(next.from!)) || venue]
        at = points[points.length - 1]
        // Their share of the drive to the airport is already drawn.
        if (i === 0 && inCar.has(p.id)) return
        // A flight or hire car they share with others from their car is one line for all of them.
        const k = air && (part.mode === 'fly' || (part.hire && air.hire.includes(p.id))) ? `${p.ride ?? p.id}/${part.mode}/${legKey(points)}` : ''
        const known = shared.get(k)
        if (known) { known.people.push(p.id); return }
        // Arriving at a meeting point in the airport itself leaves nothing to draw.
        if (distanceKm(points[0], at) <= 0.05) return
        const leg: LegPlan = { id: `p${p.id}${i ? `:${i}` : ''}`, mode: part.mode, people: [p.id], points, main: stages.length === 1, toMeetPoint: false }
        out.push(leg)
        if (k) shared.set(k, leg)
      })
    }
    return out
  }

  private scheduleRoutes = debounce(() => void this.fetchRoutes(), 450)

  private async fetchRoutes() {
    const gen = ++this.routeGen
    for (const leg of this.plan()) {
      if (gen !== this.routeGen) return
      const k = legKey(leg.points)
      if (leg.mode !== 'drive' || this.routes.has(k)) continue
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
      const j = this.airCars.get(person.ride ?? person.id)?.run?.journeys.get(person.id) ?? this.journeys.get(person.id)
      const trip = this.trip(person.id, key)
      // Someone's times are still on their way: no result to show yet.
      if (!j || !trip) return null
      const routes = plan.filter((l) => l.mode === 'drive' && l.people.includes(person.id) && !l.toMeetPoint).map((l) => this.routes.get(legKey(l.points)))
      const exact = routes.every(Boolean)
      const roads = [...new Set(routes.flatMap((route) => route?.via.split(', ').filter(Boolean) ?? []))]
      people.push({
        person, seconds: trip.seconds, metres: trip.metres, cost: trip.cost,
        unmet: trip.choice && !trip.leftCar && person.travel !== 'any' && trip.choice.mode !== person.travel ? person.travel : undefined,
        parts: trip.choice && trip.choice.mode !== 'drive' ? trip.choice.parts : undefined, via: exact ? roads.slice(0, 3).join(', ') : '', exact,
        leftCar: !!trip.leftCar,
        car: j.car && !trip.leftCar ? {
          driving: j.car.driver.id === person.id,
          with: [j.car.driver, ...j.car.passengers].filter((m) => m.id !== person.id && !j.plan?.direct.includes(m.id)).map((m) => m.name),
          meetPoint: (j.own ?? 0) > 0, stops: j.plan?.stops.length ?? 0,
          stop: j.stop == null || j.stop < 0 ? null : j.stop + 1, ownSeconds: j.own ?? 0,
          direct: j.plan?.direct.includes(person.id) ?? false,
        } : null,
      })
    }
    const times = people.map((p) => p.seconds)
    const place = this.places.get(this.placeKey())
    return {
      point: this.point(), town: place?.town ?? '', area: place?.area ?? '', zone: this.zone,
      average: times.reduce((a, b) => a + b, 0) / times.length, longest: Math.max(...times), shortest: Math.min(...times),
      cars: this.cars.length ? this.people.length - this.cars.reduce((n, c) => n + (this.airCars.has(c.driver.id) ? this.plans.get(c.driver.id)?.stops.reduce((k, s) => k + s.riders.length, 0) ?? 0 : c.passengers.length - (this.plans.get(c.driver.id)?.direct.length ?? 0)), 0) : null,
      people: people.sort((a, b) => b.seconds - a.seconds),
      legs: plan.map(({ points, main: _main, ...leg }) => {
        const route = leg.mode === 'drive' ? this.routes.get(legKey(points)) : undefined
        return { ...leg, colours: leg.people.flatMap((id) => byId.get(id)?.color ?? []), coords: route?.coords ?? points.map((p) => [p.lng, p.lat]), exact: !!route || leg.mode !== 'drive' }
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
