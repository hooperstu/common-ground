import type { Place } from '../lib/geocode'
import type { Goal } from './planner'

export type Settings = { goal: Goal; minutesPerStop: number; hoursPerDay: number; returnToBase: boolean }
export const DEFAULTS: Settings = { goal: 'least', minutesPerStop: 10, hoursPerDay: 8, returnToBase: true }
export type SavedEntry = { text: string; place: Place | null; vehicles: number }
export type Saved = { bases: SavedEntry[]; stops: SavedEntry[]; settings: Settings }

const STORE_KEY = 'common-ground:logistics:v1'

const within = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Number(value)
  return value != null && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

function readEntry(e: any): SavedEntry | null {
  if (typeof e?.text !== 'string' || !e.text.trim()) return null
  const p = e.place
  const place = p && Number.isFinite(p.lat) && Number.isFinite(p.lng) ? { label: String(p.label || e.text), lat: p.lat, lng: p.lng } : null
  return { text: e.text, place, vehicles: Math.round(within(e.vehicles, 1, 30, 1)) }
}

/** What was saved, with anything unreadable left out. */
export function readSaved(data: any, maxBases: number, maxStops: number): Saved {
  const list = (x: unknown, max: number) => (Array.isArray(x) ? x : []).map(readEntry).filter((e) => e !== null).slice(0, max)
  const s = data?.settings ?? {}
  return {
    bases: list(data?.bases, maxBases),
    stops: list(data?.stops, maxStops),
    settings: {
      goal: s.goal === 'soonest' ? 'soonest' : 'least',
      minutesPerStop: within(s.minutesPerStop, 0, 480, DEFAULTS.minutesPerStop),
      hoursPerDay: within(s.hoursPerDay, 1, 24, DEFAULTS.hoursPerDay),
      returnToBase: s.returnToBase !== false,
    },
  }
}

export function readStore(): unknown {
  try { return JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') } catch { return null }
}
export function writeStore(saved: Saved) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(saved)) } catch { /* private mode: not remembered */ }
}
