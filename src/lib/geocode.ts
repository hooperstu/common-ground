import { CONFIG } from '../config'
import { fetchJson, makeQueue } from './net'

export type Place = { label: string; lat: number; lng: number; country?: string }

const nominatimQueue = makeQueue(CONFIG.nominatimGapMs)
const POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i
const OUTCODE = /^[A-Z]{1,2}\d[A-Z\d]?$/i

const joined = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(', ')
const fromPostcode = (r: any): Place => ({ label: joined(r.postcode, r.admin_district || r.region), lat: r.latitude, lng: r.longitude, country: 'GB' })
// Jersey, Guernsey and Isle of Man codes are valid but have no position, so they go to the address search.
const placed = (r: any) => r?.latitude != null && r?.longitude != null

/** Every country and territory the lookup covers, including those only partly in Europe. */
export const EUROPE = ('al ad at ax ba be bg by ch cy cz de dk ee es fi fo fr gb gg gi gr hr hu ie im is it je li lt lu lv '
  + 'mc md me mk mt nl no pl pt ro rs ru se si sj sk sm tr ua va xk').split(' ')

/** Leaves out overseas territories, such as Réunion, and Russia east of the Urals. */
export const inEurope = (p: { lat: number; lng: number }) => p.lat >= 27 && p.lat <= 82 && p.lng >= -32 && p.lng <= 60

/** Places in Europe matching a postcode or address, best first. Call it when someone submits, not as they type: Nominatim forbids that. */
export async function lookup(query: string): Promise<Place[]> {
  const q = query.trim()
  if (POSTCODE.test(q)) {
    try {
      const d = await fetchJson(`${CONFIG.postcodesUrl}/postcodes/${encodeURIComponent(q.replace(/\s+/g, ''))}`)
      if (placed(d.result)) return [fromPostcode(d.result)]
    } catch { /* fall through to address search */ }
  } else if (OUTCODE.test(q)) {
    try {
      const { result: r } = await fetchJson(`${CONFIG.postcodesUrl}/outcodes/${encodeURIComponent(q)}`)
      if (placed(r)) return [{ label: joined(`${r.outcode} area`, r.admin_district?.[0]), lat: r.latitude, lng: r.longitude, country: 'GB' }]
    } catch { /* fall through to address search */ }
  }
  const params = new URLSearchParams({ format: 'jsonv2', addressdetails: '1', limit: '10', 'accept-language': 'en-GB,en', countrycodes: EUROPE.join(','), q })
  const res = await nominatimQueue(() => fetchJson(`${CONFIG.nominatimUrl}/search?${params}`))
  const places = (res || []).map((r: any): Place => ({
    label: r.display_name.replace(/, United Kingdom$/, ''), lat: Number(r.lat), lng: Number(r.lon), country: r.address?.country_code?.toUpperCase(),
  }))
  // A place mapped twice, as a town and as its boundary, reads the same: offer it once.
  return places.filter((p: Place, i: number) => inEurope(p) && places.findIndex((q: Place) => q.label === p.label) === i).slice(0, 6)
}

/** Looks up many places at once, in order. Null where nothing was found. UK postcodes go 100 to a request, the most postcodes.io takes. */
export async function lookupMany(queries: string[]): Promise<(Place | null)[]> {
  const postcodes = queries.filter((q) => POSTCODE.test(q))
  const known = new Map<string, Place>()
  for (let i = 0; i < postcodes.length; i += 100) {
    try {
      const d = await fetchJson(`${CONFIG.postcodesUrl}/postcodes`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ postcodes: postcodes.slice(i, i + 100) }),
      })
      for (const x of d.result) if (placed(x.result)) known.set(x.query, fromPostcode(x.result))
    } catch { /* looked up one by one below */ }
  }
  const out: (Place | null)[] = []
  for (const q of queries) out.push(known.get(q) ?? (await lookup(q).catch(() => []))[0] ?? null)
  return out
}

/** The town and area at a point, for naming the meeting point. */
export async function placeName(lat: number, lng: number): Promise<{ town: string; area: string }> {
  try {
    const d = await nominatimQueue(() => fetchJson(`${CONFIG.nominatimUrl}/reverse?format=jsonv2&zoom=14&accept-language=en-GB,en&lat=${lat}&lon=${lng}`))
    const a = d?.address ?? {}
    const town = a.village || a.town || a.city || a.hamlet || a.suburb || a.municipality || d?.name || ''
    const area = a.county || a.state_district || a.city || a.state || ''
    return { town, area: area === town ? '' : area }
  } catch {
    return { town: '', area: '' }
  }
}
