import { CONFIG } from '../config'
import { fetchJson, makeQueue } from './net'

export type Place = { label: string; lat: number; lng: number; country?: string }

const nominatimQueue = makeQueue(CONFIG.nominatimGapMs)
const POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i
const OUTCODE = /^[A-Z]{1,2}\d[A-Z\d]?$/i

const joined = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(', ')
const fromPostcode = (r: any): Place => ({ label: joined(r.postcode, r.admin_district || r.region), lat: r.latitude, lng: r.longitude })

/** Places matching a postcode or address, best first. */
export async function lookup(query: string): Promise<Place[]> {
  const q = query.trim()
  if (POSTCODE.test(q)) {
    try {
      const d = await fetchJson(`${CONFIG.postcodesUrl}/postcodes/${encodeURIComponent(q.replace(/\s+/g, ''))}`)
      return [fromPostcode(d.result)]
    } catch { /* fall through to address search */ }
  } else if (OUTCODE.test(q)) {
    try {
      const { result: r } = await fetchJson(`${CONFIG.postcodesUrl}/outcodes/${encodeURIComponent(q)}`)
      return [{ label: joined(`${r.outcode} area`, r.admin_district?.[0]), lat: r.latitude, lng: r.longitude }]
    } catch { /* fall through to address search */ }
  }
  const url = `${CONFIG.nominatimUrl}/search?format=jsonv2&countrycodes=gb&limit=5&q=${encodeURIComponent(q)}`
  const res = await nominatimQueue(() => fetchJson(url))
  return (res || []).map((r: any) => ({ label: r.display_name.replace(/, United Kingdom$/, ''), lat: Number(r.lat), lng: Number(r.lon) }))
}

export type ListRow = { name: string; query: string; line: string }

/** "Name, postcode" lines, one per person. The name is optional. */
export function parseList(text: string): ListRow[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
    const i = line.indexOf(',')
    return i > 0 ? { name: line.slice(0, i).trim(), query: line.slice(i + 1).trim(), line } : { name: '', query: line, line }
  })
}

/** Looks up a pasted list, calling `found` for each row in order. Postcodes go in one request. */
export async function lookupMany(rows: ListRow[], found: (row: ListRow, place: Place | null) => void) {
  const postcodes = rows.filter((r) => POSTCODE.test(r.query))
  const known = new Map<string, Place>()
  if (postcodes.length) {
    try {
      const d = await fetchJson(`${CONFIG.postcodesUrl}/postcodes`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postcodes: postcodes.map((r) => r.query) }),
      })
      for (const x of d.result) if (x.result) known.set(x.query, fromPostcode(x.result))
    } catch { /* looked up one by one below */ }
  }
  for (const row of rows) {
    let place = known.get(row.query) ?? null
    if (!place) {
      try { place = (await lookup(row.query))[0] ?? null } catch { /* reported as not found */ }
    }
    found(row, place)
  }
}

/** The town and area at a point, for naming the meeting point. */
export async function placeName(lat: number, lng: number): Promise<{ town: string; area: string }> {
  try {
    const d = await nominatimQueue(() => fetchJson(`${CONFIG.nominatimUrl}/reverse?format=jsonv2&zoom=14&lat=${lat}&lon=${lng}`))
    const a = d?.address ?? {}
    const town = a.village || a.town || a.city || a.hamlet || a.suburb || a.municipality || d?.name || ''
    const area = a.county || a.state_district || a.city || a.state || ''
    return { town, area: area === town ? '' : area }
  } catch {
    return { town: '', area: '' }
  }
}
