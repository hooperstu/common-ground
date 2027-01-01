/**
 * Chooses how one person travels: the mix of driving, public transport, flights and hire cars that is best for
 * time, distance, a balance of the two, economy (the lowest cost) or the environment. No page or network code.
 *
 * Costs are estimates in pounds for one person going one way, on a return trip with one night away. Emissions are
 * kilograms of CO2e, also one way.
 */
import type { LatLng } from './fairness'
import type { JourneyPart, TravelMode } from './travel'

export type Goal = 'time' | 'distance' | 'balance' | 'economy' | 'environment'
export const GOALS: Goal[] = ['time', 'distance', 'balance', 'economy', 'environment']
/** Judged on the group's total. The others are evened out between people. */
export const isTotal = (goal: Goal) => goal === 'economy' || goal === 'environment'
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
  carbon: number
  /** What the goal minimises, in seconds. */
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

/**
 * Kilograms of CO2e. From the UK government's 2025 conversion factors: an average petrol car, National Rail and
 * coaches (about 0.03 each), and flights with their effect high in the air. Flights are fitted to its domestic and
 * short-haul averages (0.229 and 0.126 per km), since take-off weighs heaviest on short ones.
 */
export const CARBON = { carPerKm: 0.163, transitPerKm: 0.035, flightBase: 70, flightPerKm: 0.075, carFerry: 6 }

/** What a journey takes. `metres` counts air miles in full. */
export type Toll = { seconds: number; metres: number; cost: number; carbon: number }

/** An ordinary hour on the road: 80 km, £20 or 13 kg. It turns every measure into seconds, so that all goals can use one scale. */
const HOUR_OF = { metres: 80_000, cost: 20, carbon: 13 }
/** Balance is half time and half distance. In the rest, outside the time goal, an hour still counts for a little, so nobody spends hours to save pennies or a little carbon. */
const TIME_SHARE: Record<Goal, number> = { time: 1, distance: 0.25, balance: 0.5, economy: 0.05, environment: 0.15 }

/** The goal's own measure, apart from time. */
function goalOnly(goal: Goal, t: Toll): number {
  switch (goal) {
    case 'time': return 0
    case 'distance': return 3600 * (t.metres / HOUR_OF.metres)
    case 'balance': return 0.5 * 3600 * (t.metres / HOUR_OF.metres)
    case 'economy': return 3600 * (t.cost / HOUR_OF.cost)
    case 'environment': return 3600 * (t.carbon / HOUR_OF.carbon)
  }
}

/** What a journey asks of one person, measured by the goal, in seconds. */
export const burdenOf = (goal: Goal, t: Toll) => TIME_SHARE[goal] * t.seconds + goalOnly(goal, t)

/** Driving an extra car counts for a quarter of its time or distance, so a lift is worth a few minutes even though it saves nobody any time. */
const CAR_SAVED = 0.25

/** `driven` is their share of driving the cars they ride in. */
export type Shared = Toll & { driven: Stage }

/**
 * What one person's part in a plan asks of the group. Driving counts once per car, shared between those in it, so
 * lifts pay off whatever the goal. `weight` is how much their own time counts.
 */
export function groupBurden(goal: Goal, t: Shared, weight = 1): number {
  if (goal === 'time') return weight * t.seconds + CAR_SAVED * t.driven.seconds
  if (!isTotal(goal)) return weight * burdenOf(goal, t) + CAR_SAVED * burdenOf(goal, { ...t, ...t.driven })
  return weight * TIME_SHARE[goal] * t.seconds + goalOnly(goal, t)
}

/** Fuel for a drive, shared between everyone in the car. */
export const fuelCost = (metres: number, aboard = 1) => ((metres / 1000) * PRICES.fuelPerKm) / aboard

export const driveCarbon = (metres: number, aboard = 1) => ((metres / 1000) * CARBON.carPerKm) / aboard

export function transitCost(metres: number) {
  const km = metres / 1000
  return Math.min(km, 100) * PRICES.transitPerKm + Math.max(0, km - 100) * PRICES.transitPerKmBeyond100
}

const flightCarbon = (f: Flight) => CARBON.flightBase * (f.changes + 1) + (f.fly.metres / 1000) * CARBON.flightPerKm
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

/** How many car crossings a fare from crossingCost pays for. */
const crossingCarbon = (fare: number) => (fare / PRICES.carFerry) * CARBON.carFerry
export { crossingCarbon }

type Priced = Toll & { part: JourneyPart }

function priced(mode: TravelMode, stage: Stage | null, cost: number, carbon: number, extra: Partial<JourneyPart> = {}): Priced | null {
  return stage && { seconds: stage.seconds, metres: stage.metres, cost, carbon, part: { mode, seconds: stage.seconds, metres: stage.metres, cost, carbon, ...extra } }
}

/** The best way for one person to reach one spot. Null when their way of travelling can't get them there. `crossing` is from crossingCost. */
export function choose(ways: Ways, goal: Goal, travel: 'any' | TravelMode, crossing = 0): Choice | null {
  const burden = (p: Toll) => burdenOf(goal, p)
  const better = (a: Priced | null, b: Priced | null) => (a && b ? (burden(b) < burden(a) ? b : a) : a ?? b)
  const onTransit = (s: Stage | null) => s && priced('transit', s, transitCost(s.metres), (s.metres / 1000) * CARBON.transitPerKm)

  let best: Choice | null = null
  const offer = (mode: TravelMode, stages: (Priced | null)[]) => {
    if ((travel !== 'any' && travel !== mode) || stages.some((s) => !s)) return
    const total = (stages as Priced[]).reduce((a, s) => ({ seconds: a.seconds + s.seconds, metres: a.metres + s.metres, cost: a.cost + s.cost, carbon: a.carbon + s.carbon }), { seconds: 0, metres: 0, cost: 0, carbon: 0 })
    const b = burden(total)
    if (!best || b < best.burden) best = { mode, ...total, burden: b, parts: (stages as Priced[]).filter((s) => s.seconds).map((s) => s.part) }
  }

  offer('drive', [ways.drive && priced('drive', ways.drive, fuelCost(ways.drive.metres) + crossing, driveCarbon(ways.drive.metres) + crossingCarbon(crossing))])
  offer('transit', [onTransit(ways.transit)])
  if (travel === 'any' || travel === 'fly') {
    for (const f of ways.flights) {
      const own = f.toAirport.drive
      const hired = f.fromAirport.drive && { ...f.fromAirport.drive, seconds: f.fromAirport.drive.seconds + HIRE_COLLECTION_SECONDS }
      offer('fly', [
        better(own && priced('drive', own, fuelCost(own.metres) + PRICES.airportParkingEachWay, driveCarbon(own.metres)), onTransit(f.toAirport.transit)),
        priced('fly', f.fly, flightCost(f), flightCarbon(f), { from: f.from, to: f.to, label: f.label }),
        better(hired && priced('drive', hired, fuelCost(hired.metres) + PRICES.hireEachWay, driveCarbon(hired.metres), { hire: true }), onTransit(f.fromAirport.transit)),
      ])
    }
  }
  return best
}
