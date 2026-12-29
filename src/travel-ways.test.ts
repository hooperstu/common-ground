import { expect, test, vi } from 'vitest'
import { distanceKm } from './lib/flights'
import type { LatLng } from './lib/fairness'

// Roads are straight-line guesses at 80 km/h and trains run at 130, so nothing here touches the network.
const trains = vi.hoisted(() => ({ down: false, calls: 0 }))
vi.mock('./lib/travel', () => ({
  TRANSIT_BATCH: 128,
  driveRoute: async () => null,
  driveTable: async (from: LatLng[], to: LatLng[]) => {
    expect(from.length + to.length).toBeLessThanOrEqual(100)
    const metres = from.map((a) => to.map((b) => distanceKm(a, b) * 1200))
    return { metres, seconds: metres.map((r) => r.map((m) => m / 22)), snaps: to.map((p) => ({ lat: p.lat, lng: p.lng, metres: 0 })) }
  },
  transitTimes: async (one: LatLng, many: LatLng[]) => {
    trains.calls++
    if (trains.down) throw new Error('HTTP 503')
    expect(many.length).toBeLessThanOrEqual(128)
    return many.map((p) => 1200 + distanceKm(one, p) * 27)
  },
}))
vi.mock('./lib/geocode', () => ({ placeName: async () => ({ town: 'Somewhere', area: '' }) }))
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
const { Engine } = await import('./engine')
type Travel = 'any' | 'drive' | 'transit' | 'fly'

async function meet(people: [string, number, number, Travel?][]) {
  const engine = new Engine()
  for (const [name, lat, lng, travel] of people) {
    engine.addPerson(name, { label: name, lat, lng })
    if (travel) engine.setTravel(engine.getSnapshot().people.at(-1)!.id, travel)
  }
  await new Promise((r) => setTimeout(r, 700))
  await vi.waitFor(() => { expect(engine.getSnapshot().status.kind).not.toBe('working'); expect(engine.getSnapshot().result).not.toBeNull() }, { timeout: 8000 })
  const { result, status } = engine.getSnapshot()
  return { engine, status, point: result!.point, legs: result!.legs, of: (name: string) => result!.people.find((p) => p.person.name === name)! }
}
const modes = (r: { parts?: { mode: string }[] }) => (r.parts ?? []).map((p) => p.mode)

test('people spread across Europe fly, and the map gets a line for each stage', async () => {
  const { of, legs } = await meet([['Ann', 51.5, -0.13], ['Bo', 37.98, 23.73], ['Cy', 40.42, -3.7]])
  expect(modes(of('Bo'))).toContain('fly')
  expect(of('Bo').seconds).toBeLessThan(10 * 3600)
  const bo = legs.filter((l) => l.people.includes(of('Bo').person.id))
  expect(bo.map((l) => l.mode)).toContain('fly')
  bo.slice(1).forEach((l, i) => expect(distanceKm({ lat: l.coords[0][1], lng: l.coords[0][0] }, { lat: bo[i].coords.at(-1)![1], lng: bo[i].coords.at(-1)![0] })).toBeLessThan(1))
}, 15000)

test('each person travels the way they chose', async () => {
  const { of } = await meet([['Ann', 51.5, -0.13, 'transit'], ['Bo', 59.91, 10.75, 'fly'], ['Cy', 53.8, -1.55, 'drive']])
  expect(modes(of('Ann'))).toEqual(['transit'])
  expect(modes(of('Bo'))).toContain('fly')
  expect(modes(of('Cy'))).toEqual([])
}, 15000)

test('a group close together never flies, and says when that was asked for', async () => {
  const { of } = await meet([['Ann', 51.45, -2.59, 'fly'], ['Bo', 51.5, -0.13]])
  expect(modes(of('Ann'))).not.toContain('fly')
  expect(of('Ann').unmet).toBe('fly')
}, 15000)

/** Several people with one car between them, the first driving, and one person far away. */
async function carAnd(far: [string, number, number], w: number, setUp?: (engine: InstanceType<typeof Engine>, ids: number[]) => void) {
  const engine = new Engine()
  const car: [string, number, number][] = [['Dee', 51.05, -3.83], ['Ed', 51.02, -3.1], ['Flo', 50.92, -1.39]]
  for (const [name, lat, lng] of [...car, far]) engine.addPerson(name, { label: name, lat, lng })
  const ids = engine.getSnapshot().people.map((p) => p.id)
  for (const id of ids.slice(1, 3)) { engine.setRide(id, ids[0]); engine.setCarMode(id, 'meet') }
  engine.setWeight(ids[3], w)
  setUp?.(engine, ids)
  await new Promise((r) => setTimeout(r, 1500))
  await vi.waitFor(() => { expect(engine.getSnapshot().status.kind).toBe('idle'); expect(engine.getSnapshot().result).not.toBeNull() }, { timeout: 20000 })
  const result = engine.getSnapshot().result!
  return { result, ids, of: (name: string) => result.people.find((p) => p.person.name === name)! }
}
const palma: [string, number, number] = ['Pat', 39.57, 2.65]

test('with everyone equal, a car group and someone far away meet part way, on even journeys', async () => {
  const { result, of } = await carAnd(palma, 0)
  for (const name of ['Dee', 'Pat']) expect(modes(of(name))).toContain('fly')
  expect(result.point.lat).toBeGreaterThan(41)
  expect(result.point.lat).toBeLessThan(50)
  expect(result.longest - result.shortest).toBeLessThan(2.5 * 3600)
}, 30000)

test('someone set to travel much more comes to the car group', async () => {
  const { of } = await carAnd(palma, 100)
  expect(modes(of('Pat'))).toContain('fly')
  for (const name of ['Dee', 'Ed', 'Flo']) {
    expect(modes(of(name))).toEqual([])
    expect(of(name).seconds).toBeLessThan(3.5 * 3600)
  }
}, 30000)

test('someone set to travel much less brings a car group abroad, sharing the way to the airport', async () => {
  const { result, ids, of } = await carAnd(palma, -100)
  expect(distanceKm(result.point, { lat: 39.57, lng: 2.65 })).toBeLessThan(250)
  for (const name of ['Dee', 'Ed', 'Flo']) expect(modes(of(name))).toContain('fly')
  // Ed is on Dee's way to the airport.
  expect(of('Dee').parts![0].label).toMatch(/^Shared car to/)
  expect(of('Dee').car!.with).toContain('Ed')
  expect(result.legs.some((l) => l.mode === 'drive' && l.people.includes(ids[0]) && l.people.includes(ids[1]))).toBe(true)
  expect(result.legs.some((l) => l.mode === 'fly' && l.people.includes(ids[0]) && l.people.includes(ids[1]))).toBe(true)
}, 30000)

test('people who fly in together split one hire car', async () => {
  // Nobody may meet at an airport itself, and trains are down: the only way on is to hire a car.
  trains.down = true
  const { of } = await carAnd(palma, -100, (engine) => {
    const inner = engine as unknown as { landmarks(area: LatLng[]): { key: string; venue?: false }[] }
    const landmarks = inner.landmarks.bind(engine)
    inner.landmarks = (area) => landmarks(area).map((c) => (c.key.startsWith('a:') ? { ...c, venue: false } : c))
  })
  trains.down = false
  const last = of('Dee').parts!.at(-1)!
  expect(last.hire).toBe(true)
  expect(last.label).toMatch(/^Hire car shared by [23]$/)
  expect(last.cost!).toBeLessThan(20)
  expect(of('Dee').cost!).toBeCloseTo(of('Dee').parts!.reduce((n, p) => n + p.cost!, 0))
  expect(of('Dee').seconds).toBeCloseTo(of('Dee').parts!.reduce((n, p) => n + p.seconds, 0))
}, 30000)

test('someone collected from home always goes with their driver', async () => {
  const { of } = await carAnd(palma, -100, (engine, ids) => engine.setCarMode(ids[2], 'home'))
  expect(of('Flo').leftCar).toBe(false)
  expect(of('Flo').parts![0].label).toMatch(/^Shared car to/)
}, 30000)

test('a driver set to drive keeps the car on the road', async () => {
  const { result } = await carAnd(palma, -100, (engine, ids) => engine.setTravel(ids[0], 'drive'))
  expect(result.people.filter((p) => p.car).length).toBe(3)
  expect(result.people.filter((p) => p.car).every((p) => !modes(p).includes('fly'))).toBe(true)
}, 30000)

test('when public transport times are down, people are told and still get a result', async () => {
  trains.down = true
  const { status, of } = await meet([['Ann', 51.5, -0.13, 'transit'], ['Bo', 53.8, -1.55]])
  trains.down = false
  expect(status).toMatchObject({ kind: 'error', message: expect.stringContaining('Public transport') })
  expect(of('Ann').unmet).toBe('transit')
}, 15000)

test('the meeting place can go by time alone or distance alone', async () => {
  const { engine } = await meet([['Ann', 51.5, -0.13], ['Bo', 39.57, 2.65]])
  const score = async (measure: 'time' | 'distance') => {
    engine.setMeasure(measure)
    await new Promise((r) => setTimeout(r, 1500))
    await vi.waitFor(() => expect(engine.getSnapshot().status.kind).toBe('idle'), { timeout: 8000 })
    const { people } = engine.getSnapshot().result!
    // Three quarters the longest, one quarter the average.
    const blend = (v: number[]) => 0.75 * Math.max(...v) + 0.25 * (v.reduce((a, b) => a + b) / v.length)
    return { seconds: blend(people.map((p) => p.seconds)), metres: blend(people.map((p) => p.metres!)) }
  }
  const time = await score('time'), distance = await score('distance')
  expect(time.seconds).toBeLessThan(distance.seconds)
  expect(distance.metres).toBeLessThan(time.metres * 0.7)
}, 30000)
