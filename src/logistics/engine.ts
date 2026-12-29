/**
 * Logistics mode's state and calculation, with no page code in it: finds the pasted addresses, fetches the
 * drive times between them all, has the planner share them between vehicles, then fetches each road route.
 * The screens read `getSnapshot()` through useSyncExternalStore and call the methods to change things.
 */
import { CONFIG } from '../config'
import PALETTE from '../lib/data/person-colours.json'
import type { LatLng } from '../lib/fairness'
import type { Place } from '../lib/geocode'
import { debounce } from '../lib/net'
import { driveRoute, driveTable } from '../lib/travel'
import { findAll, type Found } from './find'
import { commaParts, parseAddresses, sameKey } from './parse'
import type { PlanInput, PlanOutput } from './planner'
import { DEFAULTS, readSaved, readStore, writeStore, type SavedEntry, type Settings } from './saved'

export const MAX_STOPS = CONFIG.maxPeople
export const MAX_BASES = 10
export const MAX_VEHICLES = 30

export type Kind = 'bases' | 'stops'
export type Entry = {
  id: number
  /** As it was pasted. */
  text: string
  found: Found | { state: 'finding' }
  /** For a base: how many vehicles start there. */
  vehicles: number
}
export type Placed = Entry & { place: Place }

export type Route = {
  id: string
  number: number
  color: string
  base: Placed
  stops: { entry: Placed; /** Seconds after leaving base. */ arrives: number }[]
  driveSeconds: number
  /** Driving and stopping. */
  totalSeconds: number
  metres: number | null
  /** [lng, lat]: straight lines until `exact`. */
  coords: [number, number][]
  exact: boolean
}
export type Plan = {
  routes: Route[]
  vehicles: number
  unserved: { entry: Placed; reason: PlanOutput['unserved'][number]['reason'] }[]
  returnToBase: boolean
}
export type Status = { kind: 'idle' } | { kind: 'working' } | { kind: 'error'; message: string }
export type Snapshot = { bases: Entry[]; stops: Entry[]; settings: Settings; plan: Plan | null; status: Status; selected: string | null }

export const placeOf = (e: Entry): Place | null => ('place' in e.found ? e.found.place : null)
const placed = (list: Entry[]): Placed[] => list.map((e) => ({ ...e, place: placeOf(e) }) as Placed).filter((e) => e.place)
const at = (p: LatLng) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`

/** Runs the planner off the page's thread, so the page never freezes. */
function runPlanner(input: PlanInput): { done: Promise<PlanOutput>; stop: () => void } {
  const worker = new Worker(new URL('./planner.worker.ts', import.meta.url), { type: 'module' })
  const done = new Promise<PlanOutput>((resolve, reject) => {
    worker.onmessage = (e: MessageEvent<PlanOutput>) => { resolve(e.data); worker.terminate() }
    worker.onerror = (e) => { reject(new Error(e.message || 'The planner stopped')); worker.terminate() }
  })
  worker.postMessage(input)
  return { done, stop: () => worker.terminate() }
}

class LogisticsEngine {
  private state: Snapshot = { bases: [], stops: [], settings: DEFAULTS, plan: null, status: { kind: 'idle' }, selected: null }
  private listeners = new Set<() => void>()
  private nextId = 1
  /** Goes up whenever the plan on its way is out of date. */
  private gen = 0
  private stopPlanner = () => {}
  private times = new Map<string, number | null>()
  private roads = new Map<string, { coords: [number, number][]; metres: number }>()

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }
  getSnapshot = () => this.state

  constructor() {
    const saved = readSaved(readStore(), MAX_BASES, MAX_STOPS)
    const entry = (e: SavedEntry): Entry => ({ id: this.nextId++, text: e.text, vehicles: e.vehicles, found: e.place ? { state: 'found', place: e.place } : { state: 'finding' } })
    this.state = { ...this.state, bases: saved.bases.map(entry), stops: saved.stops.map(entry), settings: saved.settings }
    void this.find([...this.state.bases, ...this.state.stops].filter((e) => e.found.state === 'finding'))
  }

  private set(change: Partial<Snapshot>) {
    this.state = { ...this.state, ...change }
    this.listeners.forEach((fn) => fn())
  }
  private save() {
    const entry = (e: Entry): SavedEntry => ({ text: e.text, place: placeOf(e), vehicles: e.vehicles })
    writeStore({ bases: this.state.bases.map(entry), stops: this.state.stops.map(entry), settings: this.state.settings })
  }
  /** Something the plan depends on has changed. */
  private changed(change: Partial<Snapshot>) {
    this.gen++
    this.stopPlanner()
    this.set(change)
    this.save()
    this.replanSoon()
  }

  /* ---- Changes ------------------------------------------------------- */

  /** Adds the addresses in some pasted text. Says which were already listed, and gives back what there was no room for. */
  add(kind: Kind, text: string): { added: number; repeated: string[]; left: string[] } {
    const known = new Set(this.state[kind].map((e) => sameKey(e.text)))
    const room = (kind === 'bases' ? MAX_BASES : MAX_STOPS) - this.state[kind].length
    const fresh: Entry[] = [], repeated: string[] = [], left: string[] = []
    for (const address of parseAddresses(text)) {
      const key = sameKey(address)
      if (known.has(key)) repeated.push(address)
      else if (fresh.length >= room) left.push(address)
      else {
        known.add(key)
        fresh.push({ id: this.nextId++, text: address, found: { state: 'finding' }, vehicles: 1 })
      }
    }
    if (fresh.length) {
      this.changed({ [kind]: [...this.state[kind], ...fresh] })
      void this.find(fresh)
    }
    return { added: fresh.length, repeated, left }
  }
  private async find(entries: Entry[]) {
    if (!entries.length) return
    const asked = new Map(entries.map((e) => [e.id, e.text]))
    await findAll(entries, (id, found) => this.update(id, (e) => (e.text === asked.get(id) ? { ...e, found } : e)))
  }
  private update(id: number, change: (e: Entry) => Entry) {
    const list = (all: Entry[]) => all.map((e) => (e.id === id ? change(e) : e))
    this.changed({ bases: list(this.state.bases), stops: list(this.state.stops) })
  }
  /** Corrects an address and looks for it again. */
  correct(id: number, text: string) {
    const address = text.replace(/\s+/g, ' ').trim()
    if (!address) return
    let entry: Entry | undefined
    this.update(id, (e) => (entry = { ...e, text: address, found: { state: 'finding' } }))
    if (entry) void this.find([entry])
  }
  /** Makes each part between commas an address of its own, in the same place in the list. */
  split(kind: Kind, id: number) {
    const list = this.state[kind]
    const entry = list.find((e) => e.id === id)
    if (!entry) return
    const known = new Set(list.filter((e) => e.id !== id).map((e) => sameKey(e.text)))
    const parts = commaParts(entry.text).filter((t) => !known.has(sameKey(t)) && known.add(sameKey(t)))
    if (!parts.length) return this.remove(id)
    if (list.length - 1 + parts.length > (kind === 'bases' ? MAX_BASES : MAX_STOPS)) return
    const fresh = parts.map((text): Entry => ({ id: this.nextId++, text, found: { state: 'finding' }, vehicles: entry.vehicles }))
    this.changed({ [kind]: list.flatMap((e) => (e.id === id ? fresh : [e])) })
    void this.find(fresh)
  }
  choose(id: number, place: Place) {
    this.update(id, (e) => ({ ...e, found: { state: 'found', place } }))
  }
  remove(id: number) {
    const list = (all: Entry[]) => all.filter((e) => e.id !== id)
    this.changed({ bases: list(this.state.bases), stops: list(this.state.stops) })
  }
  clearStops() {
    this.changed({ stops: [] })
  }
  setVehicles(id: number, vehicles: number) {
    this.update(id, (e) => ({ ...e, vehicles: Math.min(MAX_VEHICLES, Math.max(1, Math.round(vehicles))) }))
  }
  setSettings(change: Partial<Settings>) {
    this.changed({ settings: { ...this.state.settings, ...change } })
  }
  select(route: string | null) {
    this.set({ selected: route })
  }
  retry() {
    this.changed({})
  }

  /* ---- Planning ------------------------------------------------------ */

  private replanSoon = debounce(() => void this.replan(), 300)

  private async replan() {
    const { settings } = this.state
    const all = [...this.state.bases, ...this.state.stops]
    // Wait for every address, so the plan isn't redone as each one arrives.
    if (all.some((e) => e.found.state === 'finding')) return
    const gen = ++this.gen
    const current = () => gen === this.gen
    const bases = placed(this.state.bases), stops = placed(this.state.stops)
    if (!bases.length || !stops.length) return this.set({ plan: null, status: { kind: 'idle' }, selected: null })
    this.set({ status: { kind: 'working' } })
    try {
      const places = [...bases, ...stops]
      await this.fetchTimes(places.map((e) => e.place))
      if (!current()) return
      const seconds = places.map((a) => places.map((b) => (at(a.place) === at(b.place) ? 0 : this.times.get(`${at(a.place)}|${at(b.place)}`) ?? null)))
      const vehicles = bases.flatMap((b, i) => Array<number>(b.vehicles).fill(i))
      const { done, stop } = runPlanner({
        seconds, bases: bases.length, vehicles, goal: settings.goal, returnToBase: settings.returnToBase,
        serviceSeconds: settings.minutesPerStop * 60, maxSeconds: settings.hoursPerDay * 3600,
      })
      this.stopPlanner = stop
      const out = await done
      if (!current()) return
      this.showPlan(places, vehicles, out, settings)
      await this.fetchRoads(current)
      if (current()) this.set({ status: { kind: 'idle' } })
    } catch {
      if (current()) this.set({ plan: null, selected: null, status: { kind: 'error', message: "Couldn't get the drive times." } })
    }
  }

  private async fetchTimes(points: LatLng[]) {
    const unique = [...new Map(points.map((p) => [at(p), p])).values()]
    if (unique.every((a) => unique.every((b) => at(a) === at(b) || this.times.has(`${at(a)}|${at(b)}`)))) return
    const { seconds } = await driveTable(unique, unique)
    unique.forEach((a, i) => unique.forEach((b, j) => this.times.set(`${at(a)}|${at(b)}`, seconds[i][j])))
  }

  private showPlan(places: Placed[], vehicles: number[], out: PlanOutput, settings: Settings) {
    const service = settings.minutesPerStop * 60
    const routes: Route[] = []
    out.routes.forEach((route, v) => {
      if (!route.length) return
      const base = places[vehicles[v]]
      const legs = out.legs[v]
      let clock = 0
      const stops = route.map((s, i) => {
        clock += legs[i] + (i ? service : 0)
        return { entry: places[s], arrives: clock }
      })
      const driveSeconds = legs.reduce((a, b) => a + b, 0)
      const points = [base, ...stops.map((s) => s.entry), ...(settings.returnToBase ? [base] : [])].map((e) => e.place)
      const road = this.roads.get(points.map(at).join(';'))
      const number = routes.length + 1
      routes.push({
        id: `vehicle ${number}`, number, color: PALETTE[(number - 1) % PALETTE.length], base, stops, driveSeconds,
        totalSeconds: driveSeconds + service * route.length, metres: road?.metres ?? null,
        coords: road?.coords ?? points.map((p) => [p.lng, p.lat]), exact: !!road,
      })
    })
    const plan = { routes, vehicles: vehicles.length, unserved: out.unserved.map((u) => ({ entry: places[u.place], reason: u.reason })), returnToBase: settings.returnToBase }
    const selected = routes.some((r) => r.id === this.state.selected) ? this.state.selected : null
    this.set({ plan, selected })
  }

  /** The plan stands without these: a route that can't be fetched stays as straight lines. */
  private async fetchRoads(current: () => boolean) {
    const { plan } = this.state
    if (!plan) return
    for (const route of plan.routes) {
      if (route.exact) continue
      const points = [route.base, ...route.stops.map((s) => s.entry), ...(plan.returnToBase ? [route.base] : [])].map((e) => e.place)
      const road = await driveRoute(points, current).catch(() => null)
      if (!current()) return
      if (!road) continue
      const { metres } = road
      this.roads.set(points.map(at).join(';'), { coords: road.coords, metres })
      const now = this.state.plan!
      this.set({ plan: { ...now, routes: now.routes.map((r) => (r.id === route.id ? { ...r, coords: road.coords, metres, exact: true } : r)) } })
    }
  }
}

export const logistics = new LogisticsEngine()
