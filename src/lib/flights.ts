// Flights between European airports. Pure maths only: nothing here touches the network or the page.
//
// Flight times are estimates from distance, not a timetable. See scripts/build-flights.mjs for
// where the airports and routes come from.
import data from './data/flights.json';
import type { LatLng } from './fairness';

export interface Airport extends LatLng { code: string; name: string; country: string; major: boolean }

export interface Flight {
  seconds: number;
  metres: number;
  /** Airport codes in order, including any changes. */
  stops: string[];
}

/** Assumptions behind every flying time, in one place so they are easy to change. */
export const FLIGHT_RULES = {
  /** Reaching the airport ahead of departure. */
  beforeSeconds: 2 * 3600,
  /** Leaving the plane, border, bags and getting on the road. */
  afterSeconds: 45 * 60,
  /** Each change of plane. */
  changeSeconds: 90 * 60,
  /** Taxi, climb and descent on every flight. */
  fixedSeconds: 40 * 60,
  cruiseKmh: 800,
  maxFlights: 3,
  /** Groups closer together than this never fly. */
  minGroupKm: 300,
  /** How far someone will drive to an airport. */
  maxAirportKm: 250,
};

type Row = [code: string, name: string, country: string, lat: number, lng: number, major: number];

export const AIRPORTS: Airport[] = (data.airports as unknown as Row[]).map(([code, name, country, lat, lng, major]) => (
  { code, name, country, lat, lng, major: !!major }));
const byCode = new Map(AIRPORTS.map((a) => [a.code, a]));
export const airport = (code: string) => byCode.get(code);

export function distanceKm(a: LatLng, b: LatLng): number {
  const r = Math.PI / 180;
  const x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(x)));
}

const links = new Map<string, string[]>(AIRPORTS.map((a) => [a.code, []]));
for (const [a, list] of Object.entries(data.routes as Record<string, string>)) {
  for (const b of list.split(' ')) {
    links.get(a)?.push(b);
    links.get(b)?.push(a);
  }
}
export const hasDirect = (a: string, b: string) => links.get(a)?.includes(b) ?? false;

const inAirSeconds = (km: number) => FLIGHT_RULES.fixedSeconds + (km / FLIGHT_RULES.cruiseKmh) * 3600;

// Quickest way from one airport to all others with up to maxFlights flights, worked out once each.
const fromCache = new Map<string, Map<string, Flight>>();
function flightsFrom(code: string): Map<string, Flight> {
  const cached = fromCache.get(code);
  if (cached) return cached;
  const best = new Map<string, Flight>([[code, { seconds: 0, metres: 0, stops: [code] }]]);
  let edge = [code];
  for (let n = 0; n < FLIGHT_RULES.maxFlights && edge.length; n++) {
    const next = new Map<string, Flight>();
    for (const at of edge) {
      const so = best.get(at)!;
      for (const to of links.get(at) ?? []) {
        const km = distanceKm(byCode.get(at)!, byCode.get(to)!);
        const seconds = so.seconds + (n ? FLIGHT_RULES.changeSeconds : 0) + inAirSeconds(km);
        const known = next.get(to) ?? best.get(to);
        if (!known || seconds < known.seconds) next.set(to, { seconds, metres: so.metres + km * 1000, stops: [...so.stops, to] });
      }
    }
    for (const [k, v] of next) best.set(k, v);
    edge = [...next.keys()];
  }
  best.delete(code);
  fromCache.set(code, best);
  return best;
}

/** Quickest flight between two airports, changing planes if needed. Null when there is none. */
export const flightBetween = (a: string, b: string): Flight | null => flightsFrom(a).get(b) ?? null;

/** Airports worth considering for a place: the closest few, plus the closest major ones. */
export function nearbyAirports(p: LatLng): Airport[] {
  const near = AIRPORTS
    .filter((a) => links.get(a.code)!.length)
    .map((a) => ({ a, km: distanceKm(p, a) }))
    .filter((x) => x.km <= FLIGHT_RULES.maxAirportKm)
    .sort((x, y) => x.km - y.km)
    .map((x) => x.a);
  return [...new Set([...near.slice(0, 2), ...near.filter((a) => a.major).slice(0, 3)])];
}

/** Whether a group is spread widely enough for flying to be worth working out. */
export function mayFly(people: LatLng[]): boolean {
  return people.some((a, i) => people.some((b, j) => j > i && distanceKm(a, b) >= FLIGHT_RULES.minGroupKm));
}

/** Major airports inside a box, offered as extra meeting spots because flyers land there. */
export function airportsWithin(box: { s: number; n: number; w: number; e: number }): Airport[] {
  return AIRPORTS.filter((a) => a.major && links.get(a.code)!.length &&
    a.lat >= box.s && a.lat <= box.n && a.lng >= box.w && a.lng <= box.e);
}

/** How an airport is named as a start point or a spot in the travel-time tables. */
export const airportId = (code: string) => `a:${code}`;
