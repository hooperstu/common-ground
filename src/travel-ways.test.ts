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

test('people sharing a car drive, however far apart the group is', async () => {
  const { engine } = await meet([['Ann', 51.5, -0.13], ['Bo', 51.6, -0.2], ['Cy', 40.42, -3.7]])
  const [ann, bo] = engine.getSnapshot().people
  engine.setRide(bo.id, ann.id)
  await new Promise((r) => setTimeout(r, 1500))
  await vi.waitFor(() => expect(engine.getSnapshot().status.kind).toBe('idle'), { timeout: 8000 })
  const r = engine.getSnapshot().result!
  expect(r.legs.filter((l) => l.people.includes(ann.id) || l.people.includes(bo.id)).every((l) => l.mode === 'drive')).toBe(true)
}, 20000)

test('when public transport times are down, people are told and still get a result', async () => {
  trains.down = true
  const { status, of } = await meet([['Ann', 51.5, -0.13, 'transit'], ['Bo', 53.8, -1.55]])
  trains.down = false
  expect(status).toMatchObject({ kind: 'error', message: expect.stringContaining('Public transport') })
  expect(of('Ann').unmet).toBe('transit')
}, 15000)
