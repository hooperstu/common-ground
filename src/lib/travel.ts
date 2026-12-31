import { CONFIG } from '../config'
import type { LatLng } from './fairness'
import { fetchJson, makeQueue } from './net'

export type TravelMode = 'drive' | 'transit' | 'fly'
/** One stage of a person's journey, for the breakdown in their result. */
export type JourneyPart = { mode: TravelMode; seconds: number; metres: number; from?: string; to?: string; label?: string; /** Estimated cost in pounds. */ cost?: number; /** Kilograms of CO2e. */ carbon?: number; /** A drive in a hire car. */ hire?: boolean }
/** `table[i][j]` is origin i to destination j. Null when there is no way there. */
export type Table = (number | null)[][]
export type Snap = { lat: number; lng: number; metres: number } | null

const osrmQueue = makeQueue(CONFIG.osrmGapMs)
const coord = (p: LatLng) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`

/** Drive times from every origin to every destination, and the road nearest each destination. */
export async function driveTable(origins: LatLng[], destinations: LatLng[]): Promise<{ seconds: Table; metres: Table | null; snaps: Snap[] }> {
  const src = origins.map((_, k) => k).join(';')
  const dst = destinations.map((_, k) => k + origins.length).join(';')
  const url = `${CONFIG.osrmUrl}/table/v1/driving/${[...origins, ...destinations].map(coord).join(';')}?sources=${src}&destinations=${dst}&annotations=duration,distance`
  const data = await osrmQueue(() => fetchJson(url))
  if (data?.code !== 'Ok') throw new Error(data?.message || 'Routing service error')
  return {
    seconds: data.durations,
    metres: data.distances ?? null,
    snaps: data.destinations.map((d: any) => (d ? { lat: d.location[1], lng: d.location[0], metres: d.distance } : null)),
  }
}

/** The road route through some points. Null when `wanted` says it is no longer needed, or there is none. */
export async function driveRoute(points: LatLng[], wanted: () => boolean): Promise<{ coords: [number, number][]; via: string; metres: number } | null> {
  const url = `${CONFIG.osrmUrl}/route/v1/driving/${points.map(coord).join(';')}?overview=full&geometries=geojson&steps=false`
  const data = await osrmQueue(() => (wanted() ? fetchJson(url) : null))
  const route = data?.code === 'Ok' ? data.routes?.[0] : null
  if (!route) return null
  const roads = new Set<string>()
  for (const leg of route.legs ?? []) for (const n of String(leg.summary || '').split(', ')) if (n) roads.add(n)
  return { coords: route.geometry.coordinates, via: [...roads].slice(0, 3).join(', '), metres: route.distance }
}

const transitQueue = makeQueue(CONFIG.transitousGapMs)
/** The most places Transitous accepts in one request. */
export const TRANSIT_BATCH = 128
// Everything except planes, which are worked out separately.
const GROUND = ['RAIL', 'SUBURBAN', 'SUBWAY', 'TRAM', 'BUS', 'COACH', 'FERRY', 'FUNICULAR', 'AERIAL_LIFT']

/** The Wednesday at least a week ahead, so times are an ordinary weekday's and timetables are published. */
export function sampleDay(now = new Date()): string {
  const d = new Date(now.getTime() + 7 * 86400_000)
  d.setUTCDate(d.getUTCDate() + ((3 - d.getUTCDay() + 7) % 7))
  return d.toISOString().slice(0, 10)
}

/**
 * Quickest public transport time, in seconds, between one place and many, with up to half an hour's walk at each end.
 * 'from' leaves `one` at 9am; 'to' arrives there by 2pm (both UTC). Null when there is no way within a day.
 */
export async function transitTimes(one: LatLng, many: LatLng[], direction: 'from' | 'to'): Promise<(number | null)[]> {
  const at = (p: LatLng) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`
  const body = {
    one: at(one), many: many.map(at), arriveBy: direction === 'to', time: `${sampleDay()}T${direction === 'to' ? '14' : '09'}:00:00Z`,
    transitModes: GROUND, maxTravelTime: 1440, maxPreTransitTime: 1800, maxPostTransitTime: 1800, maxMatchingDistance: 1000,
  }
  const data = await transitQueue(() => fetchJson(`${CONFIG.transitousUrl}/api/experimental/one-to-many-intermodal`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }))
  return many.map((_, i) => {
    const all = [data?.street_durations?.[i], ...(data?.transit_durations?.[i] ?? [])].flatMap((x) => x?.duration ?? [])
    return all.length ? Math.min(...all) : null
  })
}
