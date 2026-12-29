import { afterEach, expect, test, vi } from 'vitest'
import { lookup, lookupMany } from './geocode'

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const hit = (display_name: string, lat: number, lon: number, country_code: string) => ({ display_name, lat: String(lat), lon: String(lon), address: { country_code } })
afterEach(() => { vi.unstubAllGlobals() })

test('addresses are searched across Europe, and nowhere else', async () => {
  const asked: URL[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(new URL(url))
    return reply([hit('75001, Paris, France', 48.86, 2.34, 'fr'), hit('75001, Paris, France', 48.86, 2.35, 'fr'), hit('Saint-Denis, Réunion, France', -20.9, 55.45, 'fr')])
  })
  expect(await lookup('75001')).toEqual([{ label: '75001, Paris, France', lat: 48.86, lng: 2.34, country: 'FR' }])
  const countries = asked[0].searchParams.get('countrycodes')!.split(',')
  for (const c of ['gb', 'fr', 'pl', 'is', 'ua', 'tr', 'xk']) expect(countries).toContain(c)
  expect(countries).not.toContain('us')
})

test('UK postcodes go to postcodes.io, and to the address search when they have no position', async () => {
  const hosts: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    hosts.push(new URL(url).host)
    if (url.includes('nominatim')) return reply([hit('St Helier, Jersey', 49.19, -2.11, 'je')])
    return reply({ result: url.includes('JE') ? { postcode: 'JE2 3QA', latitude: null, longitude: null } : { postcode: 'BS1 4ST', admin_district: 'Bristol', latitude: 51.45, longitude: -2.6 } })
  })
  expect((await lookup('bs1 4st'))[0].label).toBe('BS1 4ST, Bristol')
  expect((await lookup('JE2 3QA'))[0].country).toBe('JE')
  expect(hosts).toEqual(['api.postcodes.io', 'api.postcodes.io', 'nominatim.openstreetmap.org'])
}, 10000)

test('a pasted list asks for postcodes 100 at a time and keeps its order', async () => {
  const sizes: number[] = []
  vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
    const { postcodes } = JSON.parse(String(init!.body))
    sizes.push(postcodes.length)
    return reply({ result: postcodes.map((query: string) => ({ query, result: { postcode: query, admin_district: 'X', latitude: 51, longitude: 0 } })) })
  })
  const list = Array.from({ length: 150 }, (_, i) => `BS${1 + (i % 9)} ${i % 10}A${String.fromCharCode(65 + (i % 26))}`)
  const found = await lookupMany(list)
  expect(sizes).toEqual([100, 50])
  expect(found.map((p) => p!.label)).toEqual(list.map((q) => `${q}, X`))
})
