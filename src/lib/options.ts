/**
 * Chooses how one person travels: the fastest, cheapest or most economic mix of driving, public transport,
 * flights and hire cars. No page or network code.
 *
 * Costs are estimates in pounds for one person going one way, on a return trip with one night away.
 */
import type { LatLng } from './fairness'
import type { JourneyPart, TravelMode } from './travel'

export type Goal = 'fastest' | 'cheapest' | 'economic'
export type Stage = { seconds: number; metres: number }
/** Both ways of covering one stretch of ground. Null when there is no such way. */
export type Ground = { drive: Stage | null; transit: Stage | null }
export type Flight = {
  /** Airport codes. */
  from: string
  to: string
  label: string
  /** 0 when direct. */
  changes: number
  /** Includes the time spent in airports. */
  fly: Stage
  toAirport: Ground
  /** `drive` is the road time alone: collecting the hire car is added here. */
  fromAirport: Ground
}
/** Every way one person could reach one spot. */
export type Ways = Ground & { flights: Flight[] }
export type Choice = {
  mode: TravelMode
  seconds: number
  metres: number
  cost: number
  /** What the goal minimises, in seconds, so spots can be compared as plain travel times are. */
  burden: number
  parts: JourneyPart[]
}

/** Typical prices in pounds, checked in December 2026. */
export const PRICES = {
  // Petrol at 149.4p a litre (RAC, 14 December 2026), at 6.5 litres per 100 km.
  fuelPerKm: 0.097,
  // Average small hire car in Europe, £25 a day (Kayak), plus £2 a day for excess cover (Which?). Two days, split over there and back.
  hireEachWay: 27,
  // Assumed: £10 a day for two days, split over there and back.
  airportParkingEachWay: 10,
  // Ryanair averaged about €80 a passenger with bags and seats in April to September 2026, or £70. Longer flights cost more (assumed split).
  flightBase: 40,
  flightPerKm: 0.024,
  // Assumed.
  perFlightChange: 30,
  // Great Britain averages 18p per km. Over longer trips, fares in five countries centre on about £62 for 450 km.
  transitPerKm: 0.18,
  transitPerKmBeyond100: 0.13,
  // Dover to Calais by ferry with a car (Which?). The Irish Sea is assumed to be similar.
  carFerry: 106,
}
/** Assumed: from the arrivals door to driving away. */
export const HIRE_COLLECTION_SECONDS = 30 * 60
/** What an hour is worth when weighing time against money. The DfT's study gave £16 for trips of 20 to 100 miles in 2014, about £22 now. */
export const POUNDS_PER_HOUR = 20

/** How much time and money count towards each goal. "Most economic" is the best balance of the two. */
const WEIGHTS: Record<Goal, { time: number; money: number }> = {
  fastest: { time: 1, money: 0 },
  // A little time, so nobody spends hours to save pennies.
  cheapest: { time: 0.05, money: 1 },
  economic: { time: 1, money: 1 },
}

export const burdenOf = (goal: Goal, seconds: number, cost: number) =>
  WEIGHTS[goal].time * seconds + WEIGHTS[goal].money * cost * (3600 / POUNDS_PER_HOUR)

/** Fuel for a drive, shared between everyone in the car. */
export const fuelCost = (metres: number, aboard = 1) => ((metres / 1000) * PRICES.fuelPerKm) / aboard

export function transitCost(metres: number) {
  const km = metres / 1000
  return Math.min(km, 100) * PRICES.transitPerKm + Math.max(0, km - 100) * PRICES.transitPerKmBeyond100
}

const flightCost = (f: Flight) => PRICES.flightBase + (f.fly.metres / 1000) * PRICES.flightPerKm + f.changes * PRICES.perFlightChange

type Island = 'britain' | 'ireland' | 'mainland'

function islandOf({ lat, lng }: LatLng): Island {
  const kintyre = lat > 55.24 && lng > -5.95
  if (lng < -5.42 && lng > -11 && lat > 51.3 && lat < 55.45 && !kintyre) return 'ireland'
  const east = lat < 50.55 ? -1 : lat < 51 ? 1.1 : 1.8
  return lat > 49.85 && lat < 61 && lng > -9 && lng < east ? 'britain' : 'mainland'
}

/** The car ferry or Channel Tunnel fare for a drive between two places: 0 when they share an island. */
export function crossingCost(a: LatLng, b: LatLng): number {
  const from = islandOf(a), to = islandOf(b)
  if (from === to) return 0
  // Ireland to the mainland crosses Britain.
  return from !== 'britain' && to !== 'britain' ? 2 * PRICES.carFerry : PRICES.carFerry
}

type Priced = Stage & { cost: number; part: JourneyPart }

function priced(mode: TravelMode, stage: Stage | null, cost: number, extra: Partial<JourneyPart> = {}): Priced | null {
  return stage && { seconds: stage.seconds, metres: stage.metres, cost, part: { mode, seconds: stage.seconds, metres: stage.metres, cost, ...extra } }
}

/** The best way for one person to reach one spot. Null when their way of travelling can't get them there. `crossing` is from crossingCost. */
export function choose(ways: Ways, goal: Goal, travel: 'any' | TravelMode, crossing = 0): Choice | null {
  const burden = (p: { seconds: number; cost: number }) => burdenOf(goal, p.seconds, p.cost)
  const better = (a: Priced | null, b: Priced | null) => (a && b ? (burden(b) < burden(a) ? b : a) : a ?? b)
  const onTransit = (s: Stage | null) => s && priced('transit', s, transitCost(s.metres))

  let best: Choice | null = null
  const offer = (mode: TravelMode, stages: (Priced | null)[]) => {
    if ((travel !== 'any' && travel !== mode) || stages.some((s) => !s)) return
    const total = (stages as Priced[]).reduce((a, s) => ({ seconds: a.seconds + s.seconds, metres: a.metres + s.metres, cost: a.cost + s.cost }), { seconds: 0, metres: 0, cost: 0 })
    const b = burden(total)
    if (!best || b < best.burden) best = { mode, ...total, burden: b, parts: (stages as Priced[]).map((s) => s.part) }
  }

  offer('drive', [ways.drive && priced('drive', ways.drive, fuelCost(ways.drive.metres) + crossing)])
  offer('transit', [onTransit(ways.transit)])
  if (travel === 'any' || travel === 'fly') {
    for (const f of ways.flights) {
      const own = f.toAirport.drive
      const hired = f.fromAirport.drive && { ...f.fromAirport.drive, seconds: f.fromAirport.drive.seconds + HIRE_COLLECTION_SECONDS }
      offer('fly', [
        better(own && priced('drive', own, fuelCost(own.metres) + PRICES.airportParkingEachWay), onTransit(f.toAirport.transit)),
        priced('fly', f.fly, flightCost(f), { from: f.from, to: f.to, label: f.label }),
        better(hired && priced('drive', hired, fuelCost(hired.metres) + PRICES.hireEachWay, { hire: true }), onTransit(f.fromAirport.transit)),
      ])
    }
  }
  return best
}
