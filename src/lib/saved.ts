import type { CarMode } from './fairness'

/** One person in a saved list or share link: name, label, lat, lng, slider, driver's index or -1, 'm' or 'h', then 'a' (automatic), 'd' (drive), 't' (public transport) or 'f' (fly). */
type Row = [name: string, label: string, lat: number, lng: number, w: number, ride: number, mode: 'm' | 'h', travel?: 'a' | 'd' | 't' | 'f']
/** The format first shared as #d= links. Links people already have must keep opening, so only ever add to it. */
export type Saved = {
  /** From 2, the 'm' or 'h' in a row is how that person joins their driver. Before, it was how a driver collected everyone. */
  v: 2
  a: number
  g?: 'f' | 'c' | 'e'
  p: Row[]
}
export type SavedPerson = { name: string; label: string; lat: number; lng: number; w: number; carMode: CarMode; travel: 'any' | 'drive' | 'transit' | 'fly'; ride: number | null }

export const GOAL_CODE = { fastest: 'f', cheapest: 'c', economic: 'e' } as const
export const TRAVEL_CODE = { any: 'a', drive: 'd', transit: 't', fly: 'f' } as const

const STORE_KEY = 'common-ground:v1'

/** `ride` is the driver's index in the list. Bad rows are dropped, and a passenger can't also be a driver. */
export function readSaved(data: any, max: number): { alpha: number; goal: 'fastest' | 'cheapest' | 'economic'; people: SavedPerson[] } | null {
  if (!data || !Array.isArray(data.p)) return null
  const a = data.a == null || !Number.isFinite(Number(data.a)) ? 75 : Number(data.a)
  const rows: any[] = data.p.slice(0, max).map((r: unknown) => (Array.isArray(r) ? r : []))
  const ok = rows.map((r) => Number.isFinite(r[2]) && Number.isFinite(r[3]))
  const place = new Map<number, number>()
  rows.forEach((_, i) => { if (ok[i]) place.set(i, place.size) })
  const people = rows.filter((_, i) => ok[i]).map(([name, label, lat, lng, w, ride, mode, travel]): SavedPerson => ({
    name: String(name || 'Person'), label: String(label || ''), lat, lng,
    w: Math.max(-100, Math.min(100, Number(w) || 0)),
    carMode: mode === 'm' ? 'meet' : 'home',
    travel: travel === 'd' ? 'drive' : travel === 't' ? 'transit' : travel === 'f' ? 'fly' : 'any',
    ride: place.get(ride) ?? null,
  }))
  // Older lists kept the choice on the driver: hand it to each of their passengers.
  if (!(Number(data.v) >= 2)) {
    const modes = people.map((p) => p.carMode)
    for (const p of people) p.carMode = p.ride == null ? 'home' : modes[p.ride]
  }
  const asked = people.map((p) => p.ride)
  people.forEach((p, i) => { if (p.ride === i || (p.ride != null && asked[p.ride] != null && asked[p.ride] !== p.ride)) p.ride = null })
  return { alpha: Math.min(1, Math.max(0, a / 100)), goal: data.g === 'c' ? 'cheapest' : data.g === 'e' ? 'economic' : 'fastest', people }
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
