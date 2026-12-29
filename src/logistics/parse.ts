/**
 * Splits pasted text into addresses. Addresses contain commas themselves, so a comma alone proves nothing:
 * an address ends at its postcode (or at the end of a "75001 Paris" part), and a new one starts at the next
 * house number. Only a single line of plain names ("Bath, Wells, Frome") is split at every comma.
 */
const UK_POSTCODE = /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i
const OUTCODE = /^[A-Z]{1,2}\d[A-Z\d]?$/
/** "75001 Paris", "1012 AB Amsterdam", "D-10115 Berlin". */
const CONTINENTAL = /^(?:[A-Z]{1,2}-)?\d{4,5}\s+\p{L}/u
const STREET = /\b(street|st|road|rd|avenue|ave|lane|ln|drive|dr|way|close|court|ct|place|pl|square|sq|terrace|crescent|gardens|grove|hill|park|row|mews|walk|yard|quay|parade|boulevard)\b\.?$/i
/** "10 High Street", "221b Baker Street", "12-14 Mill Lane". */
const NUMBERED = /^\d+\s?[a-z]?(\s?[-–/]\s?\d+\s?[a-z]?)?\s+\p{L}/iu
/** Says where the place before it is, so it is never an address by itself. */
const QUALIFIER = new Set((
  'uk,u.k.,united kingdom,gb,great britain,england,scotland,wales,cymru,northern ireland,ireland,' +
  'avon,bedfordshire,berkshire,buckinghamshire,cambridgeshire,cheshire,cornwall,cumbria,derbyshire,devon,dorset,durham,county durham,' +
  'east sussex,essex,gloucestershire,greater london,greater manchester,hampshire,herefordshire,hertfordshire,isle of wight,kent,lancashire,' +
  'leicestershire,lincolnshire,merseyside,middlesex,norfolk,north yorkshire,northamptonshire,northumberland,nottinghamshire,oxfordshire,rutland,' +
  'shropshire,somerset,south yorkshire,staffordshire,suffolk,surrey,tyne and wear,warwickshire,west midlands,west sussex,west yorkshire,wiltshire,' +
  'worcestershire,east yorkshire,' +
  'france,germany,deutschland,spain,españa,italy,italia,portugal,belgium,netherlands,the netherlands,luxembourg,switzerland,austria,denmark,' +
  'sweden,norway,finland,iceland,poland,czechia,czech republic,slovakia,hungary,slovenia,croatia,serbia,romania,bulgaria,greece,estonia,latvia,' +
  'lithuania,malta,cyprus,albania,north macedonia,montenegro,bosnia and herzegovina,kosovo,moldova,ukraine'
).split(','))

/** The parts between commas. A quoted part is one address, commas and all, as in a CSV file. */
function partsOf(line: string): { text: string; quoted: boolean }[] {
  const out: { text: string; quoted: boolean }[] = []
  for (const m of line.matchAll(/\s*(?:"((?:[^"]|"")*)"\s*(?=,|$)|([^,]*))(?:,|$)/g)) {
    const quoted = m[1] !== undefined
    const text = (quoted ? m[1].replace(/""/g, '"') : m[2] ?? '').replace(/\s+/g, ' ').trim()
    if (text) out.push({ text, quoted })
  }
  return out
}

/** `plainNames`: with nothing else to go on, every comma separates two places. */
function splitLine(line: string, plainNames: boolean): string[] {
  const out: string[] = []
  let current: string[] = []
  let numbered = false
  /** `current` has just ended; only a country or county can still join it. */
  let closed = false
  const flush = () => {
    if (current.length) out.push(current.join(', '))
    current = []
    numbered = closed = false
  }
  const parts = partsOf(line)
  /** Whether a part with a number or postcode is still to come: until the last one, plain names belong to an address. */
  const evidence = parts.map(({ text }) => /\d/.test(text))
  const last = evidence.lastIndexOf(true)
  parts.forEach(({ text, quoted }, i) => {
    if (quoted) { flush(); out.push(text); return }
    const qualifier = QUALIFIER.has(text.toLowerCase())
    if (closed && !qualifier) flush()
    const continental = CONTINENTAL.test(text) && !STREET.test(text)
    const starts = NUMBERED.test(text) && !continental
    if (starts && numbered) flush()
    else if (plainNames && i > last && !numbered && !qualifier && current.length) flush()
    current.push(text)
    numbered ||= starts
    if (UK_POSTCODE.test(text) || OUTCODE.test(text) || (continental && current.length)) closed = true
  })
  flush()
  return out
}

/** The addresses in some pasted text, in order. */
export function parseAddresses(text: string): string[] {
  // A line that ends with a comma carries on below it.
  const lines = text.replace(/,[ \t]*\r?\n\s*/g, ', ').split(/[\r\n;|\t]+/).map((l) => l.trim()).filter((l) => /[\p{L}\d]/u.test(l))
  return lines.flatMap((line) => splitLine(line, lines.length === 1))
}

/** The UK postcode in an address, spaced and in capitals. */
export function postcodeIn(address: string): string | null {
  const m = address.match(UK_POSTCODE)?.[0].replace(/\s+/g, '').toUpperCase()
  return m ? `${m.slice(0, -3)} ${m.slice(-3)}` : null
}

/** The same for two ways of writing one address. */
export const sameKey = (address: string) => address.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim()

export const commaParts = (address: string) => partsOf(address).map((p) => p.text)

/** The parts of an address that might be several addresses run together: three or more parts, none with a house number. */
export function runTogether(address: string): boolean {
  const parts = commaParts(address)
  return parts.length > 2 && !parts.some((t) => NUMBERED.test(t))
}