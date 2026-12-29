import { lookup, lookupMany, type Place } from '../lib/geocode'
import { kmBetween } from './km'
import { postcodeIn } from './parse'

export type Found =
  | { state: 'found'; place: Place }
  /** Places far apart share the name: the likeliest is used until someone chooses. */
  | { state: 'unsure'; place: Place; options: Place[] }
  | { state: 'missing'; why: string }

const FAR_APART_KM = 10

async function findOne(address: string): Promise<Found> {
  try {
    const places = await lookup(address)
    if (!places.length) return { state: 'missing', why: 'Not found' }
    const [place, ...others] = places
    const options = [place, ...others.filter((o) => kmBetween(place, o) > FAR_APART_KM)]
    return options.length > 1 ? { state: 'unsure', place, options } : { state: 'found', place }
  } catch {
    return { state: 'missing', why: 'Lookup failed' }
  }
}

/**
 * Finds every address, and reports each as it is known. One with a UK postcode is placed at the postcode,
 * which is a street or less and takes one request for them all. The rest are searched for one at a time.
 */
export async function findAll(entries: { id: number; text: string }[], report: (id: number, found: Found) => void): Promise<void> {
  const coded = entries.flatMap((e) => { const postcode = postcodeIn(e.text); return postcode ? [{ ...e, postcode }] : [] })
  if (coded.length) {
    const places = await lookupMany(coded.map((e) => e.postcode)).catch(() => null)
    coded.forEach((e, i) => {
      const place = places?.[i]
      // An unknown postcode can still match something else by name: that isn't the place that was meant.
      const real = place?.label.toUpperCase().startsWith(e.postcode)
      report(e.id, real ? { state: 'found', place: place! } : { state: 'missing', why: places ? `No postcode ${e.postcode}` : 'Lookup failed' })
    })
  }
  for (const e of entries) if (!postcodeIn(e.text)) report(e.id, await findOne(e.text))
}
