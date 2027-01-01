import { expect, test } from 'vitest'
import { burdenOf, choose, crossingCost, driveCarbon, fuelCost, GOALS, groupBurden, HIRE_COLLECTION_SECONDS, PRICES, type Choice, type Flight, type Goal, type Ways } from './options'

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
  expect(shape(far, 'time')).toEqual(['drive', 'fly', 'hire'])
  expect(shape(far, 'economy')).toEqual(['transit', 'fly', 'transit'])
  // Twenty hours by train saves a flight's emissions, but not when it takes two days.
  expect(shape(far, 'environment')).toEqual(['transit'])
  expect(shape({ ...far, transit: stage(90, 2200) }, 'environment')).toEqual(['transit', 'fly', 'transit'])
})

test('a hire car adds its hire, fuel and collection time', () => {
  const last = choose(far, 'time', 'any')!.parts[2]
  expect(last).toMatchObject({ mode: 'drive', hire: true, seconds: HOUR + HIRE_COLLECTION_SECONDS })
  expect(last.cost).toBeCloseTo(PRICES.hireEachWay + fuelCost(80_000))
})

test('a hire car is skipped when public transport is quicker than collecting one', () => {
  const near = { ...flight, fromAirport: { drive: stage(0.4, 20), transit: stage(0.7, 20) } }
  expect(shape({ ...nowhere, flights: [near] }, 'time')).toEqual(['drive', 'fly', 'transit'])
})

test('each goal wins on its own measure, and the parts add up', () => {
  const all = GOALS.map((goal) => ({ goal, ...choose(far, goal, 'any')! }))
  const figure = { time: (c: Choice) => c.seconds, distance: (c: Choice) => c.metres, balance: (c: Choice) => c.seconds / 2 + c.metres * 3600 / 80_000 / 2, economy: (c: Choice) => c.cost, environment: (c: Choice) => c.carbon }
  for (const mine of all) {
    const f = figure[mine.goal]
    for (const other of all) expect(f(mine), `${mine.goal} against ${other.goal}`).toBeLessThanOrEqual(f(other))
    for (const k of ['seconds', 'metres', 'cost', 'carbon'] as const) expect(mine.parts.reduce((n, p) => n + p[k]!, 0)).toBeCloseTo(mine[k])
  }
})

test('for the environment, trains and full cars come well before driving alone or flying', () => {
  const trip = { drive: stage(2, 200), transit: stage(3.5, 200), flights: [] }
  expect(choose(trip, 'environment', 'any')!.mode).toBe('transit')
  expect(choose(trip, 'time', 'any')!.mode).toBe('drive')
  const alone = driveCarbon(200_000)
  expect(choose(trip, 'environment', 'any')!.carbon).toBeLessThan(alone / 4)
  expect(driveCarbon(200_000, 4)).toBeCloseTo(alone / 4)
  const fly = choose({ ...nowhere, flights: [{ ...flight, fly: stage(4, 500) }] }, 'environment', 'any')!
  expect(fly.carbon).toBeGreaterThan(100)
})

test('balance counts an hour and 80 km the same', () => {
  const toll = (seconds: number, metres: number) => burdenOf('balance', { seconds, metres, cost: 50, carbon: 50 })
  expect(toll(2 * HOUR, 0)).toBeCloseTo(toll(0, 160_000))
  expect(toll(HOUR, 80_000)).toBeCloseTo(HOUR)
})

test('a shared car asks less of the group, whatever the goal', () => {
  const toll = { seconds: 2 * HOUR, metres: 160_000, cost: fuelCost(160_000), carbon: driveCarbon(160_000) }
  const half = { ...toll, cost: toll.cost / 2, carbon: toll.carbon / 2 }
  for (const goal of GOALS) {
    const apart = 2 * groupBurden(goal, { ...toll, driven: stage(2, 160) })
    expect(2 * groupBurden(goal, { ...half, driven: stage(1, 80) }), goal).toBeLessThan(apart)
  }
})

test("a person's own choice beats the goal", () => {
  expect(choose(far, 'time', 'drive')!.parts.map((p) => p.mode)).toEqual(['drive'])
  expect(choose(far, 'time', 'transit')!.mode).toBe('transit')
  expect(choose({ drive: stage(1, 60), transit: null, flights: [flight] }, 'economy', 'fly')!.mode).toBe('fly')
  expect(choose({ drive: stage(1, 60), transit: null, flights: [] }, 'time', 'fly')).toBeNull()
})

test('the cheaper of two flights can be the slower one', () => {
  const viaMunich = { ...flight, changes: 1 }
  const direct = { ...flight, from: 'LHR', label: 'London to Rome', toAirport: { drive: stage(4, 320), transit: null } }
  const ways = { ...nowhere, flights: [viaMunich, direct] }
  expect(choose(ways, 'time', 'any')!.parts[1].from).toBe('MAN')
  expect(choose({ ...nowhere, flights: [{ ...viaMunich, changes: 3 }, direct] }, 'economy', 'any')!.parts[1].from).toBe('LHR')
})

test('nobody spends hours to save pennies', () => {
  const ways = { drive: stage(2, 200), transit: null, flights: [] }
  const slow = { ...ways, transit: stage(12, 100) } // £18, against £19.40 to drive
  expect(choose(slow, 'economy', 'any')!.mode).toBe('drive')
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
  expect(choose({ drive: stage(5, 460), transit: null, flights: [] }, 'economy', 'any', PRICES.carFerry)!.cost).toBeCloseTo(PRICES.carFerry + fuelCost(460_000))
})
