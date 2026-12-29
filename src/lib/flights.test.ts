import { expect, test } from 'vitest'
import { airport, AIRPORTS, airportId, FLIGHT_RULES, flightBetween, hasDirect, mayFly, nearbyAirports } from './flights'
import { waysTo, type Times } from './ways'

const LONDON = { id: 1, lat: 51.5074, lng: -0.1278 }, ATHENS = { lat: 37.98, lng: 23.73 }

test('the network covers Europe and joins places people really fly between', () => {
  expect(new Set(AIRPORTS.map((a) => a.country)).size).toBeGreaterThan(40)
  expect(hasDirect('LHR', 'EDI')).toBe(true)
  expect(hasDirect('EDI', 'LHR')).toBe(true)
  expect(flightBetween('LHR', 'EDI')!.seconds / 3600).toBeCloseTo(1.3, 0)
  // Shetland to Athens needs changes, and each one takes time.
  const far = flightBetween('LSI', 'ATH')!
  expect(far.stops.length).toBeGreaterThan(2)
  expect(far.seconds).toBeGreaterThan((far.stops.length - 2) * FLIGHT_RULES.changeSeconds)
})

test('nobody flies to Ukraine, or straight from the EU to Russia', () => {
  expect(flightBetween('LHR', 'KBP')).toBeNull()
  expect(hasDirect('FRA', 'SVO')).toBe(false)
})

test('nearby airports, and when a group is wide enough to fly', () => {
  expect(nearbyAirports(LONDON).map((a) => a.code)).toContain('LHR')
  expect(mayFly([LONDON, { lat: 51.45, lng: -2.59 }])).toBe(false)
  expect(mayFly([LONDON, ATHENS])).toBe(true)
})

test('a way by air has a stage at each end, and leaves out airports nobody can reach', () => {
  const leave = [airport('LHR')!, airport('LGW')!], arrive = [airport('ATH')!]
  const times: Times = {
    drive: (o, spot) => (spot === airportId('LGW') ? null : { seconds: o === 1 && spot === 'spot' ? 100_000 : 2400, metres: 40_000 }),
    transit: (o, spot) => (o === 1 && spot === airportId('LHR') ? 3000 : null),
  }
  const ways = waysTo(LONDON, { key: 'spot', ...ATHENS }, leave, arrive, times)
  expect(ways.flights.map((f) => [f.from, f.to])).toEqual([['LHR', 'ATH']])
  const [f] = ways.flights
  expect(f.fly.seconds).toBe(FLIGHT_RULES.beforeSeconds + flightBetween('LHR', 'ATH')!.seconds + FLIGHT_RULES.afterSeconds)
  expect(f.toAirport).toMatchObject({ drive: { seconds: 2400 }, transit: { seconds: 3000 } })
  expect(f.fromAirport.transit).toBeNull()
  // Meeting at the airport itself: nothing left to travel.
  expect(waysTo(LONDON, { key: airportId('ATH'), ...ATHENS }, leave, arrive, times).flights[0].fromAirport.drive!.seconds).toBe(0)
})
