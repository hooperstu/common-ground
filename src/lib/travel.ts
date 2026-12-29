import { CONFIG } from '../config'
import type { LatLng } from './fairness'
import { fetchJson, makeQueue } from './net'

export type TravelMode = 'drive' | 'transit' | 'fly'
/** One stage of a person's journey, for the breakdown in their result. */
export type JourneyPart = { mode: TravelMode; seconds: number; metres: number; from?: string; to?: string; label?: string; /** Estimated cost in pounds. */ cost?: number; /** A drive in a hire car. */ hire?: boolean }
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
