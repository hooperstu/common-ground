import { expect, test } from 'vitest'
import { burdenOf, choose, crossingCost, fuelCost, HIRE_COLLECTION_SECONDS, PRICES, type Flight, type Goal, type Ways } from './options'

const HOUR = 3600
const stage = (hours: number, km: number) => ({ seconds: hours * HOUR, metres: km * 1000 })
const nowhere = { drive: null, transit: null }

const flight: Flight = {
  from: 'MAN', to: 'FCO', label: 'Manchester to Rome', changes: 0, fly: stage(5, 1700),
  toAirport: { drive: stage(0.5, 30), transit: stage(1, 30) },
  fromAirport: { drive: stage(1, 80), transit: stage(2.5, 80) },
}
/** Manchester to a town outside Rome. */
const far: Ways = { drive: stage(21, 2200), transit: stage(20, 2200), flights: [flight] }
const shape = (ways: Ways, goal: Goal) => choose(ways, goal, 'any')!.parts.map((p) => (p.hire ? 'hire' : p.mode))

test('one journey mixes ways of travelling, and the mix depends on the goal', () => {
  expect(shape(far, 'fastest')).toEqual(['drive', 'fly', 'hire'])
  expect(shape(far, 'cheapest')).toEqual(['transit', 'fly', 'transit'])
  // Driving to the airport is worth it; hiring a car at the other end just isn't.
  expect(shape(far, 'economic')).toEqual(['drive', 'fly', 'transit'])
})

test('a hire car adds its hire, fuel and collection time', () => {
  const last = choose(far, 'fastest', 'any')!.parts[2]
  expect(last).toMatchObject({ mode: 'drive', hire: true, seconds: HOUR + HIRE_COLLECTION_SECONDS })
  expect(last.cost).toBeCloseTo(PRICES.hireEachWay + fuelCost(80_000))
})

test('a hire car is skipped when public transport is quicker than collecting one', () => {
  const near = { ...flight, fromAirport: { drive: stage(0.4, 20), transit: stage(0.7, 20) } }
  expect(shape({ ...nowhere, flights: [near] }, 'fastest')).toEqual(['drive', 'fly', 'transit'])
})

test('each goal wins on its own measure, and the parts add up', () => {
  const by = (goal: Goal) => choose(far, goal, 'any')!
  const [fastest, cheapest, economic] = [by('fastest'), by('cheapest'), by('economic')]
  expect(fastest.seconds).toBeLessThanOrEqual(Math.min(cheapest.seconds, economic.seconds))
  expect(cheapest.cost).toBeLessThanOrEqual(Math.min(fastest.cost, economic.cost))
  for (const c of [fastest, cheapest]) expect(economic.burden).toBeLessThanOrEqual(burdenOf('economic', c.seconds, c.cost))
  for (const c of [fastest, cheapest, economic]) {
    expect(c.parts.reduce((n, p) => n + p.seconds, 0)).toBeCloseTo(c.seconds)
    expect(c.parts.reduce((n, p) => n + p.cost!, 0)).toBeCloseTo(c.cost)
  }
})

test("a person's own choice beats the goal", () => {
  expect(choose(far, 'fastest', 'drive')!.parts.map((p) => p.mode)).toEqual(['drive'])
  expect(choose(far, 'fastest', 'transit')!.mode).toBe('transit')
  expect(choose({ drive: stage(1, 60), transit: null, flights: [flight] }, 'cheapest', 'fly')!.mode).toBe('fly')
  expect(choose({ drive: stage(1, 60), transit: null, flights: [] }, 'fastest', 'fly')).toBeNull()
})

test('the cheaper of two flights can be the slower one', () => {
  const viaMunich = { ...flight, changes: 1 }
  const direct = { ...flight, from: 'LHR', label: 'London to Rome', toAirport: { drive: stage(4, 320), transit: null } }
  const ways = { ...nowhere, flights: [viaMunich, direct] }
  expect(choose(ways, 'fastest', 'any')!.parts[1].from).toBe('MAN')
  expect(choose({ ...nowhere, flights: [{ ...viaMunich, changes: 3 }, direct] }, 'cheapest', 'any')!.parts[1].from).toBe('LHR')
})

test('nobody spends hours to save pennies', () => {
  const ways = { drive: stage(2, 200), transit: null, flights: [] }
  const slow = { ...ways, transit: stage(12, 100) } // £18, against £19.40 to drive
  expect(choose(slow, 'cheapest', 'any')!.mode).toBe('drive')
})

test('driving over the sea pays for a crossing', () => {
  const at = (lat: number, lng: number) => ({ lat, lng })
  const [dover, calais, dublin, belfast, holyhead, campbeltown, penzance, dieppe, lowestoft, paris] = [
    at(51.13, 1.31), at(50.95, 1.86), at(53.35, -6.26), at(54.6, -5.93), at(53.31, -4.63), at(55.42, -5.61), at(50.12, -5.54), at(49.92, 1.08), at(52.48, 1.75), at(48.86, 2.35)]
  expect(crossingCost(dover, calais)).toBe(PRICES.carFerry)
  expect(crossingCost(holyhead, dublin)).toBe(PRICES.carFerry)
  expect(crossingCost(dublin, paris)).toBe(2 * PRICES.carFerry)
  expect(crossingCost(dublin, belfast)).toBe(0)
  for (const place of [campbeltown, penzance, lowestoft, holyhead]) expect(crossingCost(dover, place)).toBe(0)
  for (const place of [dieppe, calais]) expect(crossingCost(paris, place)).toBe(0)
  expect(choose({ drive: stage(5, 460), transit: null, flights: [] }, 'cheapest', 'any', PRICES.carFerry)!.cost).toBeCloseTo(PRICES.carFerry + fuelCost(460_000))
})
