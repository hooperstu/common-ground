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
import { DOOR_SECONDS, shareCars } from './lib/auto'
import { burdenOf, choose, crossingCarbon, crossingCost, driveCarbon, fuelCost, GOALS, groupBurden, PRICES, type Choice, type Goal, type Shared, type Stage, type Toll, type Ways } from './lib/options'
import { airport, airportId, airportsWithin, distanceKm, flightBetween, mayFly, nearbyAirports, type Airport } from './lib/flights'
import { fromHash, readSaved, readStore, writeStore, GOAL_CODE, OWN_WAY, TRAVEL_CODE, type Saved } from './lib/saved'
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
  /** Whose car they ride in: a driver's id, null to share with nobody, or worked out. */
  ride: number | null | 'auto'
  /** How they join the car they ride in. */
  carMode: F.CarMode | 'auto'
  /** 'any' is worked out from the goal; 'drive' never flies; 'fly' and 'transit' (public transport) are used even when driving is quicker. */
  travel: TravelChoice
}

/** A person as one plan has them: every choice left on automatic is settled. `ride` is null when they aren't collected. */
export type Planned = Omit<Person, 'ride' | 'carMode'> & { ride: number | null; carMode: F.CarMode }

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
  person: Planned
  /** How they travel. */
  mode: TravelMode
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
  /** Estimated cost in pounds. */
  cost: number
  /** Estimated kilograms of CO2e. */
  carbon: number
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
  /** The longest distance anyone travels. */
  furthest: number
  /** Everyone's cost and emissions together. */
  cost: number
  carbon: number
  /** Cars driven all the way there. */
  cars: number
  people: PersonResult[]
  legs: Leg[]
  /** Every stop somebody drives to. One car can have several: `stop` counts all its stops from 1. `people` join there. */
  meetPoints: (F.LatLng & { id: string; driver: Planned; people: Planned[]; stop: number; stops: number })[]
}

export type Status = { kind: 'idle' } | { kind: 'working' } | { kind: 'error'; message: string }

export type Snapshot = {
  people: Person[]
  goal: Goal
  selected: number | null
  status: Status
  /** A complete plan for each goal. */
  plans: Record<Goal, Result | null>
  /** The plan for the goal picked. */
  result: Result | null
}

/** `venue` is false for an airport that is only there to be flown from. */
type Cand = F.Candidate & { fine: boolean; venue?: false; valid?: boolean; snapped?: [number, number] | null; /** Close to a car's stop: never a venue. */ stopOnly?: boolean; /** Somebody's home: neither. */ home?: boolean }
/** One person's journey to a spot, and their share of the driving in it. */
type Trip = Shared & { choice?: Choice; leftCar?: boolean }
/** One shared car's trip, there or to an airport. */
type Ride = {
  /** Null when its people fly and nobody joins the driver for the way to the airport. */
  plan: F.CarPlan | null
  journeys: Map<number, F.Journey<Planned>>
  /** Where the car goes, when that isn't the meeting point. */
  airport: Cand | null
  flies: boolean
  /** Everyone who lands at the same airport and drives on in one hire car. */
  hire: number[]
  trips: Map<number, Trip>
  /** What it asks of everyone in it. */
  burden: number
}
type Arranged = { venue: Cand; people: Planned[]; cars: F.Car<Planned>[]; /** By driver. */ rides: Map<number, Ride>; trips: Map<number, Trip> }
/** The plan for one goal. */
type Calc = Arranged & { scored: F.Scored<Cand>[]; best: Cand; zone: F.Zone | null }
type LegPlan = Omit<Leg, 'coords' | 'exact' | 'colours'> & { points: F.LatLng[]; main: boolean }

/** Spots sharpen until they are this close together. */
const SHARP_KM = 4
/** Up to this many people on automatic get public transport times to every town. In bigger groups only the best few spots do. */
const MOST_OPEN = 12
const SHORTLIST = 3
const MOST_TOWNS = 120

/** Figures from an origin to a spot. Read hundreds of thousands of times while planning, so it avoids building keys. */
class Grid {
  private rows = new Map<F.OriginId, Map<string, number | null>>()
  get(origin: F.OriginId, spot: string) { return this.rows.get(origin)?.get(spot) }
  has(origin: F.OriginId, spot: string) { return this.rows.get(origin)?.has(spot) ?? false }
  set(origin: F.OriginId, spot: string, value: number | null) {
    const row = this.rows.get(origin)
    if (row) row.set(spot, value)
    else this.rows.set(origin, new Map([[spot, value]]))
  }
  forget(origin: F.OriginId) { this.rows.delete(origin) }
  clear() { this.rows.clear() }
}

const tkey = (origin: F.OriginId, cand: string) => `${origin}|${cand}`
const isVenue = (c: Cand) => !!c.valid && !c.home && !c.stopOnly && c.venue !== false
const flightOf = (trip?: Trip | null) => trip?.choice?.parts.find((p) => p.mode === 'fly')
const driveOf = (parts: JourneyPart[] = []): Stage =>
  parts.filter((p) => p.mode === 'drive').reduce((n, p) => ({ seconds: n.seconds + p.seconds, metres: n.metres + p.metres }), { seconds: 0, metres: 0 })
const totalOf = (parts: JourneyPart[]): Toll => parts.reduce(
  (n, p) => ({ seconds: n.seconds + p.seconds, metres: n.metres + p.metres, cost: n.cost + (p.cost ?? 0), carbon: n.carbon + (p.carbon ?? 0) }),
  { seconds: 0, metres: 0, cost: 0, carbon: 0 })
const noPlans = (): Snapshot['plans'] => ({ time: null, distance: null, economy: null, environment: null })
const legKey = (points: F.LatLng[]) => points.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join(';')

export class Engine {
  private people: Person[] = []
  private goal: Goal = 'time'
  private selected: number | null = null
  private status: Status = { kind: 'idle' }
  private nextId = 1

  private candidates = new Map<string, Cand>()
  private times = new Grid()
  private dists = new Grid()
  /** Seconds by public transport. */
  private transit = new Map<string, number | null>()
  /** The public transport service failed, so journeys fall back to other ways. */
  private transitDown = false
  /** Airports near each spot and person, worked out once. */
  private nearby = new Map<string, Airport[]>()
  private waysCache = new Map<string, Ways>()
  /** The journeys chosen from those ways, so that moving a slider doesn't choose them all again. */
  private soloCache = new WeakMap<Ways, Map<string, Trip | null>>()
  /** The group is spread out enough that some might fly. */
  private wide = false
  /** Flying times can be worked out: every airport's drives are in. */
  private airportsReady = false
  private coarseSpacing: number | null = null
  private fineGroups: { key: string; points: string[] }[] = []
  private calcs = new Map<Goal, Calc>()
  private routes = new Map<string, { coords: [number, number][]; via: string }>()
  private places = new Map<string, { town: string; area: string }>()
  /** Drive times and distances, estimated until the real ones arrive. */
  private look: { t: F.Lookup; d: F.Lookup } = { t: () => null, d: () => null }
  private stopSpots: (car: F.Car<Planned>, to: F.Node, onWay: boolean) => Cand[] = () => []
  /** Stops and venues whose onward drive times are needed. */
  private hubs = new Map<F.OriginId, F.Node>()
  /** The sync in progress, or 0. */
  private syncing = 0
  private syncGen = 0
  /** When the plans were last worked out, and how long it took. */
  private ran = { at: 0, took: 0 }
  private later: ReturnType<typeof setTimeout> | undefined
  private routeGen = 0

  private listeners = new Set<() => void>()
  private snapshot: Snapshot = { people: [], goal: 'time', selected: null, status: { kind: 'idle' }, plans: noPlans(), result: null }

  /* ---- For the screens ---------------------------------------------- */

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }
  getSnapshot = () => this.snapshot

  private publish() {
    const plans = noPlans()
    for (const goal of GOALS) plans[goal] = this.result(goal) ?? this.lastResult(goal)
    this.snapshot = { people: this.people, goal: this.goal, selected: this.selected, status: this.status, plans, result: plans[this.goal] }
    this.listeners.forEach((fn) => fn())
  }

  /** While times for a new person or place are on their way, the last answer stays up, so the screen doesn't jump. */
  private lastResult(goal: Goal): Result | null {
    const last = this.snapshot.plans[goal]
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
        this.people = [...this.people, { ...p, id: this.nextId++, ride: typeof p.ride === 'number' ? first + p.ride : p.ride, color: nextColour(this.people.map((q) => q.color)) }]
      }
    }
    this.peopleChanged()
  }

  saved(): Saved {
    const index = new Map(this.people.map((p, i) => [p.id, i]))
    return {
      v: 3,
      g: GOAL_CODE[this.goal],
      p: this.people.map((p) => [p.name, p.label, +p.lat.toFixed(5), +p.lng.toFixed(5), p.w, p.ride === 'auto' ? -1 : p.ride == null ? OWN_WAY : index.get(p.ride) ?? -1, p.carMode === 'auto' ? 'a' : p.carMode === 'meet' ? 'm' : 'h', TRAVEL_CODE[p.travel]]),
    }
  }

  get full() { return this.people.length >= CONFIG.maxPeople }

  /** False when the list is full. */
  addPerson(name: string, place: Place): boolean {
    if (this.full) return false
    const id = this.nextId++
    this.people = [...this.people, {
      id, name: name.trim() || `Person ${this.people.length + 1}`, label: place.label, lat: place.lat, lng: place.lng,
      w: 0, ride: 'auto', carMode: 'auto', travel: 'any', color: nextColour(this.people.map((p) => p.color)),
    }]
    this.peopleChanged()
    return true
  }

  removePerson(id: number) {
    this.people = this.people.filter((p) => p.id !== id).map((p) => (p.ride === id ? { ...p, ride: 'auto' as const } : p))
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

  /** Live, while the slider moves: only works with what is already here. */
  setWeight(id: number, w: number) {
    this.edit(id, { w })
    this.publish()
    this.keepUp()
  }
  /** Shows another goal's plan: all of them are worked out already. */
  setGoal(goal: Goal) {
    this.goal = goal
    this.save()
    this.publish()
    this.scheduleRoutes()
  }
  /** The slider was let go. */
  settle() {
    this.save()
    this.scheduleRefine()
  }

  setRide(id: number, ride: Person['ride']) {
    if (typeof ride === 'number') {
      const driver = this.people.find((p) => p.id === ride)
      if (!driver || typeof driver.ride === 'number' || driver.id === id) ride = 'auto'
    }
    this.edit(id, { ride })
    this.peopleChanged()
  }
  setCarMode(id: number, carMode: Person['carMode']) {
    this.edit(id, { carMode })
    this.peopleChanged()
  }

  setTravel(id: number, travel: TravelChoice) {
    this.edit(id, { travel })
    this.peopleChanged()
  }

  /** Someone's settings were changed by hand. */
  get changed() { return this.people.some((p) => p.w !== 0 || p.ride !== 'auto' || p.carMode !== 'auto' || p.travel !== 'any') }

  /** Hands every choice back to the plans. */
  reset() {
    this.people = this.people.map((p) => ({ ...p, w: 0, ride: 'auto', carMode: 'auto', travel: 'any' }))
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
    this.hubs.clear()
    this.calcs.clear()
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
    this.times.forget(id); this.dists.forget(id)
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
    return [...this.candidates.values()].some((c) => c.valid !== false && origins.some((o) => !this.times.has(o.id, c.key)))
  }

  /** Recomputes now if that has been quick, and otherwise soon, so that a long list never freezes the page. */
  private keepUp() {
    clearTimeout(this.later)
    const rest = this.ran.at + 2 * this.ran.took - performance.now()
    if (this.ran.took < 40 || rest <= 0) this.recompute()
    else this.later = setTimeout(() => this.recompute(), rest)
  }

  /** Works out which times are missing and fetches them in as few calls as possible. */
  private async fillMissing(cands: Cand[], gen: number) {
    const all = this.origins()
    const lacks = (o: { id: F.OriginId }, c: Cand) => !this.times.has(o.id, c.key)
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
          this.times.set(o.id, c.key, table.seconds[k][j])
          this.dists.set(o.id, c.key, table.metres?.[k][j] ?? null)
        })
      })
      this.outdated(chunk)
      this.keepUp()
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
    return this.people.filter((p) => this.driverOf(p) == null && !this.hasPassengers(p))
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
      .map((c) => ({ c, from: this.near(c.key, c).filter((a) => airportId(a.code) !== c.key && !this.times.has(airportId(a.code), c.key)) }))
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
        this.times.set(airportId(a.code), c.key, table.seconds[i][j])
        this.dists.set(airportId(a.code), c.key, table.metres?.[i][j] ?? null)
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

  /** Each goal's best spots so far, spread out so they are real alternatives. */
  private shortlist(): Cand[] {
    const out: Cand[] = []
    for (const { scored } of this.calcs.values()) {
      const mine: Cand[] = []
      for (const { cand } of scored) {
        if (mine.length >= SHORTLIST) break
        if (mine.every((c) => distanceKm(c, cand) > 40)) mine.push(cand)
      }
      out.push(...mine)
    }
    return [...new Set(out)]
  }

  /** Anyone's home is a place a car may need to drive to. */
  private addHomes() {
    const homes = new Map(this.people.map((p) => [F.homeKey(p), p]))
    for (const [k, c] of this.candidates) if (c.home && !homes.has(k)) this.candidates.delete(k)
    for (const [key, p] of homes) if (!this.candidates.has(key)) this.candidates.set(key, { key, lat: p.lat, lng: p.lng, spacing: 1, fine: true, home: true, valid: true })
  }

  /** Finer spots around everyone who drives to a stop, and around each planned stop, closer in on the second pass. */
  private addStopSpots(pass: number) {
    if (this.coarseSpacing == null) return
    const near = new Map<string, F.Candidate>()
    const around = (at: F.LatLng, km: number) => { for (const g of F.fineGrid(at, km).points) near.set(g.key, g) }
    const step = Math.min(this.coarseSpacing, ...this.clusters().map((c) => c.spacing))
    for (const c of this.calcs.values()) for (const [, { plan }] of c.rides) for (const stop of plan?.stops ?? []) {
      if (stop.fixed) continue
      around(stop.node, pass ? Math.max(3, step / 3) : step)
      if (!pass) for (const q of c.people) if (stop.riders.includes(q.id)) around(q, 9)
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
      this.clearTimes(); this.hubs.clear()
      this.fineGroups = []
      this.coarseSpacing = grid.spacing
    }
    const wide = mayFly(this.people)
    if (wide !== this.wide) this.waysCache.clear()
    this.wide = wide
    const extra = [...this.landmarks(grid.points), ...this.clusters().flatMap((c) => c.points)]
    // Keep fine points and coarse points still inside the area; add any new coarse points.
    const keep = new Set([...grid.points, ...extra].map((g) => g.key))
    for (const [k, c] of this.candidates) if (!c.fine && !keep.has(k)) this.candidates.delete(k)
    this.addCandidates(grid.points, false)
    for (const c of extra) if (!c.stopOnly || !this.candidates.has(c.key)) this.candidates.set(c.key, { ...this.candidates.get(c.key), ...c })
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
        if (this.pairsMissing().length) {
          await this.fillPairs(gen)
          if (gen !== this.syncGen) return
          this.recompute()
        }
        if (pass < 2) this.addStopSpots(pass)
        if (!this.timesMissing() && !this.pairsMissing().length) break
      }
      if (this.transitDown && this.soloists().some((p) => p.travel === 'transit')) this.setStatus({ kind: 'error', message: 'Public transport times are unavailable, so other ways are shown.' })
      else if (this.calcs.size) this.setStatus({ kind: 'idle' })
      else if (!this.timesMissing()) this.setStatus({ kind: 'error', message: 'No route found for everyone.' })
    } catch {
      if (gen === this.syncGen) this.setStatus({ kind: 'error', message: 'Routing service busy.' })
    } finally {
      if (this.syncing === gen) {
        this.syncing = 0
        this.scheduleRoutes()
      }
    }
  }

  /** Places to stop for people who live near each other in a group so spread out that its own grid is too coarse for that. */
  private clusters(): { spacing: number; points: Cand[] }[] {
    if (!this.wide) return []
    const left = new Set(this.people), out: Person[][] = []
    for (const p of left) {
      const near = [p]
      left.delete(p)
      for (const at of near) for (const q of left) if (distanceKm(at, q) < 200) { near.push(q); left.delete(q) }
      if (near.length > 1) out.push(near)
    }
    return out.sort((a, b) => b.length - a.length).slice(0, 2).map((near) => {
      const { spacing, points } = F.coarseGrid(near)
      return spacing < (this.coarseSpacing ?? 0) ? { spacing, points: points.map((g) => ({ ...g, fine: false, stopOnly: true })) } : { spacing, points: [] }
    })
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

  /** Adds finer and finer grids around each goal's best spot, so the answer is sharp, not just grid-sized. */
  private async refine(gen: number) {
    if (this.coarseSpacing == null) return
    if (this.wide && this.manyOpen()) for (const c of this.shortlist()) await this.fillSpotTransit(c, gen)
    for (let from = this.coarseSpacing; ; from /= 3) {
      if (!this.calcs.size || gen !== this.syncGen) return
      const points = new Map<string, Cand>()
      for (const { best } of this.calcs.values()) {
        const grid = F.fineGrid(best, from)
        const key = `${best.key}/${from}`
        if (!this.fineGroups.some((g) => g.key === key)) {
          this.fineGroups.push({ key, points: grid.points.map((g) => g.key) })
          this.addCandidates(grid.points, true)
          // Cap memory: drop the oldest fine grids.
          while (this.fineGroups.length > 24) {
            const old = this.fineGroups.shift()!
            const kept = new Set([...[...this.calcs.values()].map((c) => c.best.key), ...this.fineGroups.flatMap((g) => g.points)])
            for (const k of old.points) if (!kept.has(k)) this.candidates.delete(k)
          }
        }
        for (const g of grid.points) { const c = this.candidates.get(g.key); if (c) points.set(g.key, c) }
      }
      const list = [...points.values()]
      await this.fillMissing(list, gen)
      await this.fillAirports(list, gen)
      await this.fillTransit(list, gen)
      if (gen !== this.syncGen) return
      this.recompute()
      if (from / 3 <= SHARP_KM || from <= 30) break
    }
    // Public transport can only improve a spot, so once a winner has its times it stays the winner.
    for (const best of new Set([...this.calcs.values()].map((c) => c.best))) await this.fillSpotTransit(best, gen)
  }

  private scheduleRefine = debounce(() => {
    if (this.syncing) return // the run in progress finishes by sharpening
    const gen = this.syncing = this.syncGen
    this.refine(gen).catch(() => { /* sharpening is optional */ }).finally(() => {
      if (this.syncing !== gen) return
      this.syncing = 0
      this.scheduleRoutes()
      // A stop that moved meanwhile still needs its times.
      if (this.timesMissing() || this.pairsMissing().length) this.scheduleSync()
    })
  }, 700)

  /* ---- Working out the plans (local, instant) --------------------------- */

  /** One complete plan for each goal: where to meet, who shares a car, how each person joins and how everyone travels. */
  private recompute() {
    clearTimeout(this.later)
    const from = performance.now()
    this.workOut()
    const at = performance.now()
    this.ran = { at, took: at - from }
  }

  private workOut() {
    if (this.people.length < 2) {
      this.calcs.clear()
      this.publish()
      return
    }
    const all = [...this.candidates.values()]
    // While spots are loading, the last answer stays up.
    if (!all.length || !all.every((c) => c.valid !== undefined)) { this.publish(); return }
    const spots = all.filter((c) => c.valid && !c.home && c.venue !== false)
    const cands = spots.filter((c) => !c.stopOnly)
    const t = (o: F.OriginId, k: string) => this.times.get(o, k)
    this.look = { t: this.orEstimate(t, F.roughSeconds), d: this.orEstimate((o, k) => this.dists.get(o, k), (a, b) => F.roughSeconds(a, b) / 3600 * 75000) }
    this.stopSpots = this.spotFinder(spots)
    const hubs = new Map<F.OriginId, F.Node>()

    // Cars people chose, with stops on the way to roughly where everyone is heading, are enough to rank the places by.
    const chosen: Planned[] = this.people.map((p) => ({ ...p, ride: this.driverOf(p), carMode: p.carMode === 'auto' ? 'meet' : p.carMode }))
    const fixed = F.buildCars(chosen)
    const rough = new Map<number, F.CarPlan>()
    if (fixed.length) {
      const solo = this.solo('time')
      const anchor = F.scoreCandidates(chosen, cands, (id, k) => solo(id, k)?.seconds)[0]?.cand
      for (const car of anchor ? fixed : []) {
        const plan = F.planCar(car, spots, F.spotNode(anchor), t)
        if (!plan) continue
        rough.set(car.driver.id, plan)
        for (const s of plan.stops) if (!s.fixed) hubs.set(s.node.oid, s.node)
      }
    }
    const journeys = F.journeys(chosen, fixed, { ...this.look, plans: rough })
    const before = new Map([...this.calcs].map(([goal, c]) => [goal, `${c.best.key}${this.stopsKey(c)}`]))
    // Time and distance are evened out between people. Cost and emissions are the group's, so the lowest total wins.
    const rate = (goal: Goal, places: Cand[], trip: (id: number, key: string) => Trip | null | undefined) =>
      F.scoreCandidates(this.people, places, (id, k) => { const x = trip(id, k); return x && burdenOf(goal, x) }, goal === 'time' || goal === 'distance' ? undefined : 0)
    const ranked = new Map(GOALS.map((goal) => {
      const solo = this.solo(goal)
      return [goal, { solo, scored: rate(goal, cands, this.trips(journeys, solo, goal)) }]
    }))
    const plans: Arranged[] = []
    for (const [goal, { solo, scored }] of ranked) {
      const tried = new Set<Cand>()
      const attempt = (cand: Cand) => {
        if (tried.has(cand)) return null
        tried.add(cand)
        const plan = this.arrange(goal, cand, chosen, fixed, solo, t)
        plans.push(plan)
        return { plan, score: rate(goal, [cand], (id) => plan.trips.get(id))[0]?.score ?? Infinity }
      }
      let best: { plan: Arranged; score: number } | null = null
      const places = this.alternatives(scored)
      if (goal === 'economy' || goal === 'environment') places.push(...this.nearHomes(scored))
      for (const { cand } of places) { const next = attempt(cand); if (next && (!best || next.score < best.score)) best = next }
      // Sharing changes which place is best, so look once more with those cars.
      if (best?.plan.cars.length) {
        const { people, cars, rides } = best.plan
        const stops = new Map([...rides].flatMap(([id, r]): [number, F.CarPlan][] => (r.plan && !r.airport ? [[id, r.plan]] : [])))
        if (stops.size === cars.length) {
          const [top] = rate(goal, cands, this.trips(F.journeys(people, cars, { ...this.look, plans: stops }), solo, goal))
          if (top) attempt(top.cand)
        }
      }
    }
    for (const [goal, { scored }] of ranked) {
      // Every goal looks at every plan, so none is beaten on its own measure by a plan made for another.
      let best: { venue: F.Scored<Cand>; plan: Arranged; score: number } | null = null
      for (const plan of plans) {
        const score = rate(goal, [plan.venue], (id) => plan.trips.get(id))[0]?.score
        const venue: F.Scored<Cand> | false | undefined = score != null && (!best || score < best.score) && scored.find((s) => s.cand === plan.venue)
        if (venue) best = { venue, plan, score }
      }
      if (!best) {
        // Times for someone new are on their way, or nowhere suits everyone.
        if (!this.timesMissing()) this.calcs.delete(goal)
        continue
      }
      const { venue, plan } = best
      const zone = F.fairZone([venue, ...scored.filter((s) => s !== venue)], this.wide ? { maxKm: 60 } : {})
      this.calcs.set(goal, { ...plan, scored, best: venue.cand, zone })
      for (const [, ride] of plan.rides) {
        // Drives from the venue tell how far each stop is from it, before the stop's own drives are known.
        if (ride.plan?.stops.some((s) => !s.fixed)) { const end = F.spotNode(ride.airport ?? venue.cand); hubs.set(end.oid, end) }
      }
    }
    const news = [...hubs.keys()].some((k) => !this.hubs.has(k)) || this.pairsMissing().length > 0
    this.hubs = hubs
    this.publish()
    if (news && !this.syncing) this.scheduleSync()
    if (!this.calcs.size) return
    this.scheduleRoutes()
    if ([...this.calcs].some(([goal, c]) => before.get(goal) !== `${c.best.key}${this.stopsKey(c)}`)) {
      this.scheduleRefine()
      this.schedulePlace()
    }
  }

  /** The best few places that are truly different, since who can share a car changes with the place. */
  private alternatives(scored: F.Scored<Cand>[]): F.Scored<Cand>[] {
    const out: F.Scored<Cand>[] = []
    const most = this.people.length > MOST_OPEN ? 1 : 3
    for (const s of scored) {
      if (out.length >= most || s.score > scored[0].score * 1.12) break
      if (out.every((o) => distanceKm(o.cand, s.cand) > (this.coarseSpacing ?? 10))) out.push(s)
    }
    return out
  }

  /**
   * Places by people's homes. When a full car costs little more than one person driving, the lowest total can be at the
   * far end of everyone's trip, which ranking places by separate journeys never shows.
   */
  private nearHomes(scored: F.Scored<Cand>[]): F.Scored<Cand>[] {
    const out: F.Scored<Cand>[] = []
    if (this.people.length > MOST_OPEN) return out
    for (const p of this.people) {
      if (out.length >= 5) break
      if (out.some((o) => distanceKm(o.cand, p) < 3 * (this.coarseSpacing ?? 10))) continue
      const near = scored.reduce<{ s: F.Scored<Cand>; km: number } | null>((best, s) => { const km = distanceKm(s.cand, p); return !best || km < best.km ? { s, km } : best }, null)
      if (near) out.push(near.s)
    }
    return out
  }

  /** The driver this person was put with by hand. */
  private driverOf(p: Person): number | null {
    return typeof p.ride === 'number' ? p.ride : null
  }
  private hasPassengers(p: Person) { return this.people.some((q) => q.ride === p.id) }

  /** Everyone's best journey on their own. People put in a car by hand have no way of travelling of their own to keep to. */
  private solo(goal: Goal) {
    const byId = new Map(this.people.map((p) => [p.id, p]))
    const travels = new Map(this.people.map((p) => {
      const sharing = this.driverOf(p) != null || (this.hasPassengers(p) && p.travel !== 'drive')
      return [p.id, { travel: sharing ? 'any' as const : p.travel, stuck: !sharing && this.stuck(p) }]
    }))
    const known = new Map<string, Trip | null>()
    return (id: number, key: string): Trip | null => {
      const k = tkey(id, key)
      let trip = known.get(k)
      if (trip === undefined) {
        const person = byId.get(id), cand = this.candidates.get(key)
        if (!person || !cand) return null
        const ways = this.ways(id, key), { travel, stuck } = travels.get(id)!, sort = `${goal}${travel}${stuck}`
        const chosen = this.soloCache.get(ways) ?? new Map<string, Trip | null>()
        this.soloCache.set(ways, chosen)
        trip = chosen.get(sort)
        if (trip !== undefined) { known.set(k, trip); return trip }
        const crossing = crossingCost(person, cand)
        // Where their own choice can't take them anywhere, the goal decides.
        const choice = choose(ways, goal, travel, crossing) ?? (stuck ? choose(ways, goal, 'any', crossing) : null)
        const driven = driveOf(choice?.parts)
        trip = choice && { seconds: choice.seconds, metres: choice.metres, cost: choice.cost, carbon: choice.carbon, driven, choice }
        chosen.set(sort, trip)
        known.set(k, trip)
      }
      return trip
    }
  }

  /** Someone's journey in a car that drives all the way. */
  private together(person: Planned, j: F.Journey<Planned>, venue: Cand): Trip | null {
    const seconds = j.t(venue.key), metres = j.d(venue.key)
    return seconds == null || metres == null ? null : { seconds, metres, ...this.share(person, j, venue) }
  }

  /** Everyone's journey to any place, for ranking places: a car people chose flies when its driver would and that asks less of the car as a whole. */
  private trips(journeys: Map<number, F.Journey<Planned>>, solo: (id: number, key: string) => Trip | null, goal: Goal) {
    const flown = new Map<string, boolean>()
    const byId = new Map(this.people.map((p) => [p.id, p]))
    const flies = (car: F.Car<Planned>, cand: Cand) => {
      const k = tkey(car.driver.id, cand.key)
      let yes = flown.get(k)
      if (yes === undefined) {
        yes = !this.staysInCar(byId.get(car.driver.id)!) && solo(car.driver.id, cand.key)?.choice?.mode === 'fly'
        if (yes) {
          const members = [car.driver, ...car.passengers]
          const total = (list: (Trip | null)[]) => list.reduce((sum, x) => sum + (x ? groupBurden(goal, x) : Infinity), 0)
          yes = total(members.map((m) => solo(m.id, cand.key))) < total(members.map((m) => this.together(m, journeys.get(m.id)!, cand)))
        }
        flown.set(k, yes)
      }
      return yes
    }
    return (id: number, key: string): Trip | null => {
      const j = journeys.get(id), cand = this.candidates.get(key)
      if (!j || !cand) return null
      if (!j.car || flies(j.car, cand)) return solo(id, key)
      return this.together([j.car.driver, ...j.car.passengers].find((m) => m.id === id)!, j, cand)
    }
  }

  /** Decides who shares a car to one place, and how each passenger joins, keeping to whatever people chose. */
  private arrange(goal: Goal, venue: Cand, chosen: Planned[], fixed: F.Car<Planned>[], solo: (id: number, key: string) => Trip | null, t: F.Lookup): Arranged {
    const own = new Map(this.people.map((p) => [p.id, p]))
    const alone = new Map(chosen.map((p) => [p.id, solo(p.id, venue.key)]))
    const airportOf = (id: number) => { const code = flightOf(alone.get(id))?.from; return code ? this.candidates.get(airportId(code)) ?? null : null }
    const end = F.spotNode(venue)
    const est = (a: F.Node, b: F.Node) => (a.key === b.key ? 0 : this.look.t(a.oid, b.key) ?? Infinity)
    const ends = (id: number) => { const a = airportOf(id); return a ? [end, F.spotNode(a)] : [end] }

    /** How much longer the driver's trip gets by calling at someone's door. */
    const detour = (car: F.Car<Planned>, q: Planned) => Math.min(...ends(car.driver.id).map((to) => {
      const path = [F.homeNode(car.driver), to]
      const slot = (n: F.Node) => path.slice(1).reduce((best, _, i) => {
        const add = est(path[i], n) + est(n, path[i + 1]) - est(path[i], path[i + 1])
        return add < best.add ? { i: i + 1, add } : best
      }, { i: 1, add: Infinity })
      for (const other of car.passengers) if (other.carMode === 'home') path.splice(slot(F.homeNode(other)).i, 0, F.homeNode(other))
      return slot(F.homeNode(q)).add
    }))
    const joins = (car: F.Car<Planned>, q: Planned): F.CarMode[] => {
      const mode = own.get(q.id)!.carMode
      if (mode !== 'auto') return [mode]
      // The less someone should travel, the further their driver goes to collect them.
      return detour(car, q) <= DOOR_SECONDS * F.weightMultiplier(q.w) / F.weightMultiplier(car.driver.w) ? ['home', 'meet'] : ['meet']
    }

    const priced = new Map<string, Ride | null>()
    const price = (car: F.Car<Planned>): Ride | null => {
      const k = [car.driver.id, ...car.passengers.map((q) => `${q.id}${q.carMode}`)].join()
      let ride = priced.get(k)
      if (ride === undefined) priced.set(k, ride = this.priceCar(goal, venue, car, alone, t))
      return ride
    }
    const settled = fixed.map((car) => {
      const out: F.Car<Planned> = { driver: car.driver, passengers: car.passengers.filter((q) => own.get(q.id)!.carMode !== 'auto') }
      for (const q of car.passengers) if (own.get(q.id)!.carMode === 'auto') out.passengers.push({ ...q, carMode: joins(out, q)[0] })
      return out
    })
    const cars = shareCars(chosen, settled, {
      mayRide: (p) => own.get(p.id)!.ride === 'auto' && p.travel === 'any',
      mayDrive: (p) => (own.get(p.id)!.ride === 'auto' || this.hasPassengers(own.get(p.id)!)) && (p.travel === 'any' || p.travel === 'drive'),
      shared: (a, b) => {
        const fromA = airportOf(a.id), both = fromA && fromA === airportOf(b.id) ? [end, F.spotNode(fromA)] : [end]
        const between = Math.min(est(F.homeNode(a), F.homeNode(b)), est(F.homeNode(b), F.homeNode(a)))
        const common = both.map((to) => (est(F.homeNode(a), to) + est(F.homeNode(b), to) - between) / 2)
        return Math.max(0, ...common.filter(Number.isFinite))
      },
      joins,
      burden: (car) => {
        if (car.passengers.length) return price(car)?.burden ?? Infinity
        const trip = alone.get(car.driver.id)
        return trip ? groupBurden(goal, trip, F.weightMultiplier(car.driver.w)) : Infinity
      },
    })
    const rides = new Map<number, Ride>()
    const trips = new Map<number, Trip>()
    const riding = new Map<number, Planned>()
    for (const [id, trip] of alone) if (trip) trips.set(id, trip)
    for (const car of cars) {
      const ride = price(car)
      for (const m of [car.driver, ...car.passengers]) trips.delete(m.id)
      for (const q of car.passengers) riding.set(q.id, q)
      if (!ride) continue
      rides.set(car.driver.id, ride)
      for (const [id, trip] of ride.trips) trips.set(id, trip)
    }
    return { people: chosen.map((p) => riding.get(p.id) ?? { ...p, ride: null }), venue, cars, rides, trips }
  }

  /** The better of driving all the way and driving to an airport together. Null when the car can't get everyone there. */
  private priceCar(goal: Goal, venue: Cand, car: F.Car<Planned>, alone: Map<number, Trip | null>, t: F.Lookup): Ride | null {
    const members = [car.driver, ...car.passengers]
    // A car nobody asked for has to carry everyone in it for some of the way.
    const mustRide = car.passengers.filter((q) => this.people.find((p) => p.id === q.id)!.ride === 'auto').map((q) => q.id)
    const finish = (ride: Omit<Ride, 'burden'>): Ride | null => {
      const burden = members.reduce((n, m) => { const x = ride.trips.get(m.id); return n + (x ? groupBurden(goal, x, F.weightMultiplier(m.w)) : Infinity) }, 0)
      return burden < Infinity ? { ...ride, burden } : null
    }
    const drive = (shared: F.Car<Planned>, to: Cand) => {
      const node = F.spotNode(to)
      const plan = F.planCar(shared, this.stopSpots(shared, node, mustRide.length === car.passengers.length), node, t)
      if (!plan || plan.direct.some((id) => mustRide.includes(id))) return null
      return { plan, journeys: F.journeys([shared.driver, ...shared.passengers], [shared], { ...this.look, plans: new Map([[shared.driver.id, plan]]) }) }
    }
    const road = drive(car, venue)
    const byRoad = road && finish({
      ...road, airport: null, flies: false, hire: [],
      trips: new Map(members.flatMap((m): [number, Trip][] => { const x = this.together(m, road.journeys.get(m.id)!, venue); return x ? [[m.id, x]] : [] })),
    })
    const byAir = this.airCar(car, alone, mustRide, drive, finish)
    return !byAir ? byRoad : !byRoad || byAir.burden < byRoad.burden ? byAir : byRoad
  }

  /**
   * How a car's people share the way when they fly: whoever suits the driver's airport rides there with them and takes
   * the same flight, and everyone landing at one airport shares a hire car. Null when the driver wouldn't fly.
   */
  private airCar(
    car: F.Car<Planned>, alone: Map<number, Trip | null>, mustRide: number[],
    drive: (car: F.Car<Planned>, to: Cand) => Pick<Ride, 'journeys'> & { plan: F.CarPlan } | null, finish: (ride: Omit<Ride, 'burden'>) => Ride | null,
  ): Ride | null {
    const members = [car.driver, ...car.passengers]
    const lead = alone.get(car.driver.id), flight = flightOf(lead)
    if (!lead?.choice || !flight || this.staysInCar(this.people.find((p) => p.id === car.driver.id)!)) return null
    const trips = new Map(members.flatMap((m): [number, Trip][] => { const x = alone.get(m.id); return x ? [[m.id, { ...x, leftCar: true }]] : [] }))
    const from = this.candidates.get(airportId(flight.from!))
    // Someone collected from home may have no car of their own, so they always go with the driver.
    const joining = car.passengers.filter((q) => q.carMode === 'home' || flightOf(alone.get(q.id))?.from === flight.from)
    if (mustRide.some((id) => !joining.some((q) => q.id === id))) return null
    let run: ReturnType<typeof drive> = null
    if (from && joining.length) {
      run = drive({ driver: car.driver, passengers: joining }, from)
      if (!run) return null
      const onward = lead.choice.parts.slice(lead.choice.parts.indexOf(flight)), after = driveOf(onward)
      const everyone = [car.driver, ...joining]
      const aboard = everyone.length - run.plan.direct.length
      for (const m of everyone) {
        const x = this.together(m, run.journeys.get(m.id)!, from)
        if (!x) return null
        const separate = run.plan.direct.includes(m.id)
        const parts: JourneyPart[] = [{
          mode: 'drive', seconds: x.seconds, metres: x.metres, carbon: x.carbon, cost: x.cost + PRICES.airportParkingEachWay / (separate ? 1 : aboard),
          label: separate || aboard < 2 ? undefined : `Shared car to ${airport(flight.from!)!.name} (${flight.from})`,
        }, ...onward]
        const total = totalOf(parts)
        trips.set(m.id, {
          ...total, driven: { seconds: x.driven.seconds + after.seconds, metres: x.driven.metres + after.metres },
          choice: { ...lead.choice, ...total, parts },
        })
      }
    }
    const hire = members.filter((m) => {
      const trip = trips.get(m.id)
      return trip?.choice?.parts.at(-1)?.hire && flightOf(trip)?.to === flight.to
    }).map((m) => m.id)
    if (hire.length > 1) for (const id of hire) {
      const trip = trips.get(id)!, parts = [...trip.choice!.parts], last = parts.pop()!, n = hire.length
      parts.push({ ...last, cost: (last.cost ?? 0) / n, carbon: (last.carbon ?? 0) / n, label: `Hire car shared by ${n}` })
      const total = totalOf(parts), saved = 1 - 1 / n
      trips.set(id, {
        ...trip, ...total, driven: { seconds: trip.driven.seconds - last.seconds * saved, metres: trip.driven.metres - last.metres * saved },
        choice: { ...trip.choice!, ...total, parts },
      })
    }
    return finish({ plan: run?.plan ?? null, journeys: run?.journeys ?? new Map(), airport: run ? from! : null, flies: true, hire, trips })
  }

  /** Someone who chose to drive before others joined their car. */
  private staysInCar(p: Person) { return p.travel === 'drive' }

  /** Finds the spots worth stopping at on a car's way. A car people chose may stop anywhere. */
  private spotFinder(spots: Cand[]) {
    const known = new Map<string, Cand[]>()
    return (car: F.Car<Planned>, to: F.Node, onWay: boolean): Cand[] => {
      if (!onWay) return spots
      const k = tkey(car.driver.id, to.key)
      let list = known.get(k)
      if (!list) {
        const { t } = this.look, most = (t(car.driver.id, to.key) ?? Infinity) * 1.3 + 900
        known.set(k, list = spots.filter((s) => {
          const there = t(car.driver.id, s.key)
          return there != null && there < most && there + (s.key === to.key ? 0 : t(`x:${s.key}`, to.key) ?? Infinity) <= most
        }))
      }
      return list
    }
  }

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
        const seconds = this.times.get(o, c)
        return seconds == null ? null : { seconds, metres: this.dists.get(o, c) ?? 0 }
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
  private share(person: Planned, { car, plan, stop }: F.Journey<Planned>, venue: Cand): Pick<Trip, 'cost' | 'carbon' | 'driven'> {
    const out = { cost: 0, carbon: 0, driven: { seconds: 0, metres: 0 } }
    const drive = (a: F.Node, b: F.Node, sharers = 1) => {
      if (a.key === b.key) return
      const metres = this.look.d(a.oid, b.key) ?? 0, seconds = this.look.t(a.oid, b.key) ?? 0, fare = crossingCost(a, b)
      out.cost += fuelCost(metres, sharers) + fare / sharers
      out.carbon += driveCarbon(metres, sharers) + crossingCarbon(fare) / sharers
      out.driven.seconds += seconds / sharers
      out.driven.metres += metres / sharers
    }
    const home = F.homeNode(person), end = F.spotNode(venue)
    if (!car || !plan || stop === undefined) { drive(home, end); return out }
    let from = F.homeNode(car.driver), aboard = 1
    if (stop >= 0) drive(home, plan.stops[stop].node)
    plan.stops.forEach(({ node, fixed, riders }, i) => {
      if (i > stop || (fixed && i === stop)) drive(from, node, fixed ? aboard + riders.length : aboard)
      aboard += riders.length
      from = node
    })
    drive(from, end, aboard)
    return out
  }

  private stopsKey(c: Calc) {
    return JSON.stringify([...c.rides].map(([id, { plan }]) => [id, plan?.direct, plan?.stops.map((s) => [s.node.key, s.riders])]))
  }

  /** Stretches of the planned car trips whose real drive times haven't been fetched. */
  private pairsMissing(): { from: F.Node; to: F.Node }[] {
    const out = new Map<string, { from: F.Node; to: F.Node }>()
    for (const c of this.calcs.values()) for (const car of c.cars) {
      const ride = c.rides.get(car.driver.id)
      if (!ride?.plan) continue
      const path = [F.homeNode(car.driver), ...ride.plan.stops.map((s) => s.node), F.spotNode(ride.airport ?? c.best)]
      path.slice(1).forEach((to, i) => {
        const from = path[i], k = tkey(from.oid, to.key)
        if (from.key !== to.key && !this.times.has(from.oid, to.key)) out.set(k, { from, to })
      })
    }
    return [...out.values()]
  }

  private async fillPairs(gen: number) {
    for (let todo = this.pairsMissing(); todo.length; ) {
      const batch = todo.splice(0, 45)
      const from = [...new Map(batch.map((p) => [p.from.oid, p.from])).values()], to = [...new Map(batch.map((p) => [p.to.key, p.to])).values()]
      const table = await driveTable(from, to)
      if (gen !== this.syncGen) return
      from.forEach((a, i) => to.forEach((b, j) => {
        this.times.set(a.oid, b.key, table.seconds[i][j])
        this.dists.set(a.oid, b.key, table.metres?.[i][j] ?? null)
      }))
    }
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
      const from = person ?? this.candidates.get(spot) ?? this.hubs.get(oid), to = this.candidates.get(key)
      return from && to ? rough(from, to) : null
    }
  }

  /* ---- Routes and the place name ---------------------------------------- */

  private legs(calc: Calc): LegPlan[] {
    const venue = this.spotPoint(calc.best)
    const out: LegPlan[] = []
    const inCar = new Set<number>()
    for (const car of calc.cars) {
      const ride = calc.rides.get(car.driver.id), plan = ride?.plan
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
      drive(ride?.airport ? this.spotPoint(ride.airport) : venue, plan.stops.length)
      for (const id of aboard) inCar.add(id)
    }
    const shared = new Map<string, LegPlan>()
    for (const p of calc.people) {
      const ride = calc.rides.get(p.ride ?? p.id), air = ride?.flies ? ride : null
      if (inCar.has(p.id) && !air) continue
      const choice = calc.trips.get(p.id)?.choice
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

  /** Real roads, once the plans have settled: until then they would only be thrown away and hold up the rest. */
  private async fetchRoutes() {
    if (this.syncing) return
    const gen = ++this.routeGen
    const calc = this.calcs.get(this.goal)
    for (const leg of calc ? this.legs(calc) : []) {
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
    for (const goal of [this.goal, ...GOALS]) {
      const calc = this.calcs.get(goal)
      if (!calc || this.places.has(this.placeKey(calc))) continue
      const { lat, lng } = this.spotPoint(calc.best), k = this.placeKey(calc)
      this.places.set(k, await placeName(lat, lng))
      this.publish()
    }
  }
  private placeKey(calc: Calc) {
    const { lat, lng } = this.spotPoint(calc.best)
    return `${lat.toFixed(3)},${lng.toFixed(3)}`
  }

  /* ---- What the screens see ---------------------------------------------- */

  private result(goal: Goal): Result | null {
    const calc = this.calcs.get(goal)
    if (!calc || calc.people.length !== this.people.length) return null
    const plan = this.legs(calc)
    const byId = new Map(calc.people.map((p) => [p.id, p]))
    const people: PersonResult[] = []
    for (const now of this.people) {
      const settled = byId.get(now.id), trip = calc.trips.get(now.id)
      // Someone's times are still on their way: no result to show yet.
      if (!settled || !trip) return null
      const person: Planned = { ...settled, name: now.name }
      const j = calc.rides.get(person.ride ?? person.id)?.journeys.get(person.id)
      const routes = plan.filter((l) => l.mode === 'drive' && l.people.includes(person.id) && !l.toMeetPoint).map((l) => this.routes.get(legKey(l.points)))
      const exact = routes.every(Boolean)
      const roads = [...new Set(routes.flatMap((route) => route?.via.split(', ').filter(Boolean) ?? []))]
      const mode = trip.choice?.mode ?? 'drive'
      people.push({
        person, mode, seconds: trip.seconds, metres: trip.metres, cost: trip.cost, carbon: trip.carbon,
        unmet: trip.choice && !j?.car && person.travel !== 'any' && mode !== person.travel ? person.travel : undefined,
        parts: mode !== 'drive' ? trip.choice!.parts : undefined, via: exact ? roads.slice(0, 3).join(', ') : '', exact,
        leftCar: !!trip.leftCar,
        car: j?.car && !trip.leftCar ? {
          driving: j.car.driver.id === person.id,
          with: [j.car.driver, ...j.car.passengers].filter((m) => m.id !== person.id && !j.plan?.direct.includes(m.id)).map((m) => this.people.find((p) => p.id === m.id)?.name ?? m.name),
          meetPoint: (j.own ?? 0) > 0, stops: j.plan?.stops.length ?? 0,
          stop: j.stop == null || j.stop < 0 ? null : j.stop + 1, ownSeconds: j.own ?? 0,
          direct: j.plan?.direct.includes(person.id) ?? false,
        } : null,
      })
    }
    const times = people.map((p) => p.seconds)
    const place = this.places.get(this.placeKey(calc))
    const sum = (f: (p: PersonResult) => number) => people.reduce((n, p) => n + f(p), 0)
    return {
      point: this.spotPoint(calc.best), town: place?.town ?? '', area: place?.area ?? '', zone: calc.zone,
      average: sum((p) => p.seconds) / people.length, longest: Math.max(...times), shortest: Math.min(...times),
      furthest: Math.max(...people.map((p) => p.metres ?? 0)), cost: sum((p) => p.cost), carbon: sum((p) => p.carbon),
      cars: people.filter((p) => p.mode === 'drive' && (!p.car || p.car.driving || p.car.direct)).length,
      people: people.sort((a, b) => b.seconds - a.seconds),
      legs: plan.map(({ points, main: _main, ...leg }) => {
        const route = leg.mode === 'drive' ? this.routes.get(legKey(points)) : undefined
        return { ...leg, colours: leg.people.flatMap((id) => byId.get(id)?.color ?? []), coords: route?.coords ?? points.map((p) => [p.lng, p.lat]), exact: !!route || leg.mode !== 'drive' }
      }),
      meetPoints: [...calc.rides].flatMap(([id, { plan }]) => (plan?.stops ?? []).flatMap((stop, i, stops) => {
        const driver = byId.get(id)
        const joining = calc.people.filter((p) => stop.riders.includes(p.id))
        // A stop at the only joiner's own home needs no mark of its own.
        if (!driver || joining.every((p) => F.homeKey(p) === stop.node.key)) return []
        return [{ id: `${id}:${stop.node.key}`, lat: stop.node.lat, lng: stop.node.lng, driver, people: joining, stop: i + 1, stops: stops.length }]
      })),
    }
  }
}

export const engine = new Engine()
