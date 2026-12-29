import { expect, test, vi } from 'vitest'
import type { Ways } from './lib/options'

// Road times are straight-line guesses, so nothing here touches the network.
vi.mock('./lib/travel', () => ({
  driveRoute: async () => null,
  driveTable: async (from: { lat: number; lng: number }[], to: { lat: number; lng: number }[]) => {
    const metres = from.map((a) => to.map((b) => Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 75) * 1250))
    return { metres, seconds: metres.map((r) => r.map((m) => m / 22)), snaps: to.map((p) => ({ ...p, metres: 0 })) }
  },
}))
vi.mock('./lib/geocode', () => ({ placeName: async () => ({ town: 'Somewhere', area: '' }) }))
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })

const { Engine } = await import('./engine')

/** Flights and public transport between everyone and everywhere, beside the road times. */
class WithFlights extends Engine {
  ways(id: number, key: string): Ways {
    const { drive } = super.ways(id, key)
    if (!drive) return { drive, transit: null, flights: [] }
    const leg = (s: number, km: number) => ({ seconds: s * 60, metres: km * 1000 })
    return {
      drive, transit: { seconds: drive.seconds * 1.4, metres: drive.metres },
      flights: [{ from: 'AAA', to: 'BBB', label: 'A to B', changes: 0, fly: { seconds: 4 * 3600, metres: drive.metres * 0.8 }, toAirport: { drive: leg(30, 30), transit: leg(60, 30) }, fromAirport: { drive: leg(40, 50), transit: leg(130, 50) } }],
    }
  }
}

async function settled(engine: InstanceType<typeof Engine>) {
  await vi.waitFor(() => { expect(engine.getSnapshot().status.kind).toBe('idle'); expect(engine.getSnapshot().result).not.toBeNull() }, { timeout: 5000 })
  return engine.getSnapshot().result!
}
const total = (r: { people: { cost?: number }[] }) => r.people.reduce((n, p) => n + p.cost!, 0)

test('the goal changes how people travel, not where they meet', async () => {
  const engine = new WithFlights()
  engine.addPerson('Ann', { label: 'Madrid', lat: 40.4, lng: -3.7 })
  engine.addPerson('Bo', { label: 'Warsaw', lat: 52.2, lng: 21 })
  engine.addPerson('Cy', { label: 'Lyon', lat: 45.8, lng: 4.8 })
  await new Promise((r) => setTimeout(r, 600))
  const fastest = await settled(engine)
  engine.setGoal('cheapest')
  const cheapest = engine.getSnapshot().result!
  engine.setGoal('economic')
  const economic = engine.getSnapshot().result!

  expect(cheapest.point).toEqual(fastest.point)
  expect(economic.point).toEqual(fastest.point)
  expect(total(cheapest)).toBeLessThan(total(fastest))
  expect(cheapest.average).toBeGreaterThan(fastest.average)
  expect(total(economic)).toBeGreaterThanOrEqual(total(cheapest))
  expect(fastest.people.flatMap((p) => p.parts ?? []).some((p) => p.hire)).toBe(true)

  // Someone's own choice stands whatever the goal.
  const ann = engine.getSnapshot().people[0].id
  engine.setTravel(ann, 'transit')
  expect(engine.getSnapshot().result!.people.find((p) => p.person.id === ann)!.parts!.map((p) => p.mode)).toEqual(['transit'])
})

test('a shared car splits its fuel', async () => {
  const engine = new Engine()
  engine.addPerson('Ann', { label: 'London', lat: 51.5, lng: -0.1 })
  engine.addPerson('Bo', { label: 'Leeds', lat: 53.8, lng: -1.5 })
  engine.addPerson('Cy', { label: 'Croydon', lat: 51.4, lng: -0.1 })
  const [ann, , cy] = engine.getSnapshot().people
  engine.setRide(cy.id, ann.id)
  await new Promise((r) => setTimeout(r, 600))
  const { people } = await settled(engine)
  const by = (id: number) => people.find((p) => p.person.id === id)!
  expect(by(ann.id).cost).toBeCloseTo(by(cy.id).cost!)
  expect(by(ann.id).cost).toBeCloseTo(((by(ann.id).metres! / 1000) * 0.097) / 2)
})

test('a car with several stops costs the group its fuel once', async () => {
  const engine = new Engine()
  engine.addPerson('Dee', { label: 'Exeter', lat: 50.72, lng: -3.53 })
  engine.addPerson('Ed', { label: 'Taunton', lat: 51.02, lng: -3.1 })
  engine.addPerson('Flo', { label: 'Bristol', lat: 51.45, lng: -2.59 })
  engine.addPerson('Gus', { label: 'Carlisle', lat: 54.89, lng: -2.93 })
  const [dee, ed, flo, gus] = engine.getSnapshot().people
  for (const p of [ed, flo]) { engine.setRide(p.id, dee.id); engine.setCarMode(p.id, 'home') }
  await new Promise((r) => setTimeout(r, 600))
  const result = await settled(engine)
  const by = (id: number) => result.people.find((p) => p.person.id === id)!
  expect(by(dee.id).car!.stops).toBe(2)
  // The later they join, the less they pay.
  expect(by(flo.id).cost!).toBeLessThan(by(ed.id).cost!)
  const car = by(dee.id).cost! + by(ed.id).cost! + by(flo.id).cost!
  expect(car).toBeCloseTo((by(dee.id).metres! / 1000) * 0.097)
  expect(by(gus.id).car).toBeNull()
})
