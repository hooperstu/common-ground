import { expect, test, vi } from 'vitest'
import type { Result } from './engine'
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
vi.setConfig({ testTimeout: 30_000 })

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
  await vi.waitFor(() => { expect(engine.getSnapshot().status.kind).toBe('idle'); expect(engine.getSnapshot().result).not.toBeNull() }, { timeout: 25000 })
  return engine.getSnapshot().result!
}

test('every goal gets a complete plan, and none is beaten on its own measure', async () => {
  const engine = new WithFlights()
  engine.addPerson('Ann', { label: 'Madrid', lat: 40.4, lng: -3.7 })
  engine.addPerson('Bo', { label: 'Warsaw', lat: 52.2, lng: 21 })
  engine.addPerson('Cy', { label: 'Lyon', lat: 45.8, lng: 4.8 })
  await new Promise((r) => setTimeout(r, 600))
  await settled(engine)
  const { plans, result } = engine.getSnapshot()
  expect(result).toBe(plans.time)
  const all = Object.values(plans).map((p) => p!)
  const least = (f: (r: Result) => number) => Math.min(...all.map(f))
  expect(plans.time!.longest).toBeLessThan(least((r) => r.longest) * 1.02)
  expect(plans.distance!.furthest).toBeLessThan(least((r) => r.furthest) * 1.05)
  expect(plans.economy!.cost).toBeLessThan(least((r) => r.cost) * 1.02)
  expect(plans.environment!.carbon).toBeLessThan(least((r) => r.carbon) * 1.02)
  expect(plans.time!.people.flatMap((p) => p.parts ?? []).some((p) => p.hire)).toBe(true)
  expect(plans.environment!.people.some((p) => p.mode === 'fly')).toBe(false)

  // Picking a goal shows its plan at once.
  engine.setGoal('economy')
  expect(engine.getSnapshot().result!.point).toEqual(plans.economy!.point)

  // Someone's own choice stands in every plan.
  const ann = engine.getSnapshot().people[0].id
  engine.setTravel(ann, 'transit')
  for (const p of Object.values(engine.getSnapshot().plans)) expect(p!.people.find((x) => x.person.id === ann)!.mode).toBe('transit')
})

/** Three people in the south west and three in the north. Taunton is near the way north from Exeter; Barnstaple is well off it. */
async function west(setUp?: (engine: InstanceType<typeof Engine>, id: (name: string) => number) => void) {
  const engine = new Engine()
  engine.addPerson('Exe', { label: 'Exeter', lat: 50.72, lng: -3.53 })
  engine.addPerson('Tau', { label: 'Taunton', lat: 51.02, lng: -3.45 })
  engine.addPerson('Bar', { label: 'Barnstaple', lat: 51.08, lng: -4.06 })
  engine.addPerson('Car', { label: 'Carlisle', lat: 54.89, lng: -2.93 })
  engine.addPerson('New', { label: 'Newcastle', lat: 54.97, lng: -1.61 })
  engine.addPerson('Edi', { label: 'Edinburgh', lat: 55.95, lng: -3.19 })
  setUp?.(engine, (name) => engine.getSnapshot().people.find((p) => p.name === name)!.id)
  await new Promise((r) => setTimeout(r, 600))
  await settled(engine)
  const of = (goal: keyof ReturnType<typeof engine.getSnapshot>['plans'], name: string) => engine.getSnapshot().plans[goal]!.people.find((p) => p.person.name === name)!
  return { engine, of }
}

test('lifts are arranged by themselves: from home when the car passes close by, on the way otherwise', async () => {
  const { engine, of } = await west()
  expect(engine.changed).toBe(false)
  for (const goal of ['economy', 'environment'] as const) {
    const riders = ['Exe', 'Tau', 'Bar'].map((n) => of(goal, n)), driver = riders.find((r) => r.car?.driving)!
    expect(riders.every((r) => r.car), goal).toBe(true)
    for (const r of riders) if (r !== driver) expect(r.person.ride).toBe(driver.person.id)
  }
  const exe = of('economy', 'Exe'), tau = of('economy', 'Tau'), bar = of('economy', 'Bar')
  expect([exe, tau].filter((r) => !r.car!.driving).map((r) => r.person.carMode)).toEqual(expect.arrayContaining(['home']))
  if (!bar.car!.driving) expect(bar.person.carMode).toBe('meet')
})

test('choices made by hand hold in every plan, and can be handed back', async () => {
  const { engine, of } = await west((e, id) => { e.setRide(id('Tau'), null); e.setRide(id('Exe'), id('Bar')); e.setCarMode(id('Exe'), 'home') })
  for (const goal of ['time', 'distance', 'economy', 'environment'] as const) {
    expect(of(goal, 'Tau').car).toBeNull()
    expect(of(goal, 'Bar').car!.driving).toBe(true)
    expect(of(goal, 'Exe').person.carMode).toBe('home')
  }
  engine.reset()
  expect(engine.changed).toBe(false)
})

test('someone set to travel much less has a shorter journey in every plan, even as a passenger', async () => {
  const { of } = await west()
  const less = await west((e, id) => e.setWeight(id('Bar'), -100))
  for (const goal of ['time', 'distance', 'economy', 'environment'] as const) {
    expect(less.of(goal, 'Bar').seconds, goal).toBeLessThan(of(goal, 'Bar').seconds)
  }
})

test('a full list is planned in a moment, with nobody in an overfull car', async () => {
  const engine = new Engine()
  for (let i = 0; i < 30; i++) engine.addPerson(`P${i}`, { label: '', lat: 50.5 + ((i * 7) % 30) / 8, lng: -3.5 + ((i * 11) % 30) / 9 })
  await new Promise((r) => setTimeout(r, 600))
  await vi.waitFor(() => expect(engine.getSnapshot().status.kind).toBe('idle'), { timeout: 50000 })
  const from = performance.now()
  ;(engine as unknown as { recompute(): void }).recompute()
  const ms = performance.now() - from
  console.log(`30 people, four plans: ${Math.round(ms)} ms`)
  // About half a second on a laptop; build machines are slower.
  expect(ms).toBeLessThan(3000)
  for (const p of Object.values(engine.getSnapshot().plans)) for (const r of p!.people) expect(r.car?.with.length ?? 0).toBeLessThan(5)
  engine.clear()
}, 60000)

test('a shared car splits its fuel', async () => {
  const engine = new Engine()
  engine.addPerson('Ann', { label: 'London', lat: 51.5, lng: -0.1 })
  engine.addPerson('Bo', { label: 'Leeds', lat: 53.8, lng: -1.5 })
  engine.addPerson('Cy', { label: 'Croydon', lat: 51.4, lng: -0.1 })
  const [ann, , cy] = engine.getSnapshot().people
  engine.setRide(cy.id, ann.id)
  engine.setCarMode(cy.id, 'home')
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
