import type { CarMode } from './fairness'

/** One person in a saved list or share link: name, label, lat, lng, slider, driver's index or -1 for automatic or OWN_WAY, 'a' (automatic), 'm' or 'h', then 'a' (automatic), 'd' (drive), 't' (public transport) or 'f' (fly). */
type Row = [name: string, label: string, lat: number, lng: number, w: number, ride: number, mode: 'a' | 'm' | 'h', travel?: 'a' | 'd' | 't' | 'f']
/** The format first shared as #d= links. Links people already have must keep opening, so only ever add to it. */
export type Saved = {
  /** From 2, the 'm' or 'h' in a row is how that person joins their driver. Before, it was how a driver collected everyone. From 3, a row can leave both to the plan. */
  v: 3
  /** The group's fairness slider, in links from before it was removed. */
  a?: number
  /** 'f' and 'c' were the goals fastest and cheapest. 'e' was the best balance of time and cost, now gone. */
  g?: 'f' | 'd' | 'b' | 'c' | 'e' | 'n'
  p: Row[]
}
export type SavedPerson = { name: string; label: string; lat: number; lng: number; w: number; carMode: CarMode | 'auto'; travel: 'any' | 'drive' | 'transit' | 'fly'; ride: number | null | 'auto' }

export const GOAL_CODE = { time: 'f', distance: 'd', balance: 'b', economy: 'c', environment: 'n' } as const
/** In place of a driver's index: this person shares with nobody. */
export const OWN_WAY = -2
export const TRAVEL_CODE = { any: 'a', drive: 'd', transit: 't', fly: 'f' } as const

const STORE_KEY = 'common-ground:v1'

/** `ride` is the driver's index in the list. Bad rows are dropped, and a passenger can't also be a driver. */
export function readSaved(data: any, max: number): { goal: 'time' | 'distance' | 'balance' | 'economy' | 'environment'; people: SavedPerson[] } | null {
  if (!data || !Array.isArray(data.p)) return null
  const rows: any[] = data.p.slice(0, max).map((r: unknown) => (Array.isArray(r) ? r : []))
  const ok = rows.map((r) => Number.isFinite(r[2]) && Number.isFinite(r[3]))
  const place = new Map<number, number>()
  rows.forEach((_, i) => { if (ok[i]) place.set(i, place.size) })
  const people = rows.filter((_, i) => ok[i]).map(([name, label, lat, lng, w, ride, mode, travel]): SavedPerson => ({
    name: String(name || 'Person'), label: String(label || ''), lat, lng,
    w: Math.max(-100, Math.min(100, Number(w) || 0)),
    carMode: mode === 'm' ? 'meet' : mode === 'h' ? 'home' : 'auto',
    travel: travel === 'd' ? 'drive' : travel === 't' ? 'transit' : travel === 'f' ? 'fly' : 'any',
    ride: ride === OWN_WAY ? null : place.get(ride) ?? 'auto',
  }))
  // Older lists kept the choice on the driver: hand it to each of their passengers.
  if (!(Number(data.v) >= 2)) {
    const modes = people.map((p) => p.carMode)
    for (const p of people) if (typeof p.ride === 'number') p.carMode = modes[p.ride]
  }
  // Before the plans chose for people, everyone had a setting for being collected, used or not.
  if (!(Number(data.v) >= 3)) for (const p of people) if (typeof p.ride !== 'number') p.carMode = 'auto'
  const asked = people.map((p) => p.ride)
  people.forEach((p, i) => { if (typeof p.ride === 'number' && (p.ride === i || (typeof asked[p.ride] === 'number' && asked[p.ride] !== p.ride))) p.ride = 'auto' })
  return { goal: data.g === 'd' ? 'distance' : data.g === 'b' ? 'balance' : data.g === 'c' || data.g === 'e' ? 'economy' : data.g === 'n' ? 'environment' : 'time', people }
}

export const encode = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const decode = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))

export const shareUrl = (saved: Saved) => `${location.origin}${location.pathname}#d=${encode(JSON.stringify(saved))}`

export function fromHash(hash: string): unknown {
  const m = hash.match(/#d=([\w-]+)/)
  if (!m) return null
  try { return JSON.parse(decode(m[1])) } catch { return null }
}

export function readStore(): unknown {
  try { return JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') } catch { return null }
}

export function writeStore(saved: Saved) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(saved)) } catch { /* private mode: not remembered */ }
}
