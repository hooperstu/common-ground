// Every way a person travelling alone could reach a spot: driving, public transport, or flying with a journey
// at each end. Pure maths over the travel times the engine has fetched.
import { airport, airportId, distanceKm, flightBetween, FLIGHT_RULES, type Airport } from './flights';
import type { LatLng, OriginId, Seconds } from './fairness';
import type { Flight, Ground, Stage, Ways } from './options';

export type Times = {
  drive(origin: OriginId, spot: string): Stage | null;
  /** Seconds by public transport. */
  transit(origin: OriginId, spot: string): Seconds;
};
export type Spot = LatLng & { key: string };

/** Public transport gives no distance, so it is taken to be the road's or, with no road known, the straight line and a fifth. */
const roughMetres = (a: LatLng, b: LatLng) => distanceKm(a, b) * 1200;
const HERE: Stage = { seconds: 0, metres: 0 };
/** Enough for the quickest and the cheapest to differ. */
const MOST_FLIGHTS = 6;

export function waysTo(person: LatLng & { id: number }, spot: Spot, leave: Airport[], arrive: Airport[], times: Times): Ways {
  const transit = (origin: OriginId, key: string, a: LatLng, b: LatLng): Stage | null => {
    const seconds = times.transit(origin, key);
    return seconds == null ? null : { seconds, metres: times.drive(origin, key)?.metres || roughMetres(a, b) };
  };
  const flights: (Flight & { total: number })[] = [];
  const quickest = (a: Ground) => Math.min(a.drive?.seconds ?? Infinity, a.transit?.seconds ?? Infinity);
  const landings = arrive.map((b) => {
    const id = airportId(b.code);
    const fromAirport: Ground = id === spot.key ? { drive: HERE, transit: HERE } : { drive: times.drive(id, spot.key), transit: transit(id, spot.key, b, spot) };
    return { b, fromAirport, last: quickest(fromAirport) };
  }).filter((x) => x.last < Infinity);
  if (landings.length) for (const a of leave) {
    const id = airportId(a.code);
    const toAirport: Ground = { drive: times.drive(person.id, id), transit: transit(person.id, id, person, a) };
    const first = quickest(toAirport);
    if (first === Infinity) continue;
    for (const { b, fromAirport, last } of landings) {
      const flight = a === b ? null : flightBetween(a.code, b.code);
      if (!flight) continue;
      const seconds = FLIGHT_RULES.beforeSeconds + flight.seconds + FLIGHT_RULES.afterSeconds;
      const via = flight.stops.slice(1, -1).map((c) => airport(c)!.name);
      flights.push({
        from: a.code, to: b.code, changes: via.length,
        label: `Fly ${a.name} (${a.code}) to ${b.name} (${b.code})${via.length ? ` via ${via.join(' and ')}` : ''}`,
        fly: { seconds, metres: flight.metres }, toAirport, fromAirport, total: first + seconds + last,
      });
    }
  }
  flights.sort((x, y) => x.total - y.total);
  return {
    drive: times.drive(person.id, spot.key),
    transit: transit(person.id, spot.key, person, spot),
    flights: flights.slice(0, MOST_FLIGHTS).map(({ total: _total, ...f }) => f),
  };
}
