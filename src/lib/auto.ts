// Decides who shares a car. Pure logic: the engine says what each car would ask of the group.
import type { Car, CarMode, Rider } from './fairness';

/** The most people in one car, driver included. */
export const SEATS = 5;
/** A driver calls at someone's door when it adds no more than this to the trip. Otherwise they meet on the way. */
export const DOOR_SECONDS = 600;
/** Each person is tried in the cars of this many others: those who share most of their way. */
const MOST_PARTNERS = 6;
/** Less shared driving than this isn't worth arranging. */
const LEAST_SHARED = 300;

export type Sharing<P extends Rider> = {
  /** People who may ride with others, or give lifts, unless they are in `fixed`. */
  mayRide: (p: P) => boolean;
  mayDrive: (p: P) => boolean;
  /** Seconds of driving two people have in common on the way there: 0 when none. */
  shared: (a: P, b: P) => number;
  /** How a passenger would join this car. */
  joins: (car: Car<P>, q: P) => CarMode;
  /** What a car asks of everyone in it together. Infinity when it can't work. One person alone is a car with no passengers. */
  burden: (car: Car<P>) => number;
};

/**
 * Starts from the cars people chose, with everyone else on their own, and keeps joining the two that gain most from
 * sharing until no pair gains. Returns the cars with passengers.
 */
export function shareCars<P extends Rider>(people: P[], fixed: Car<P>[], how: Sharing<P>): Car<P>[] {
  type Group = { car: Car<P>; burden: number; /** Everyone in it may move to another car. */ free: boolean; takes: boolean };
  const taken = new Set(fixed.flatMap((c) => [c.driver.id, ...c.passengers.map((q) => q.id)]));
  const group = (car: Car<P>, free: boolean): Group => ({ car, burden: how.burden(car), free, takes: how.mayDrive(car.driver) });
  let groups = [
    ...fixed.map((car) => group(car, false)),
    ...people.filter((p) => !taken.has(p.id)).map((p) => group({ driver: p, passengers: [] }, how.mayRide(p))),
  ];
  const partners = new Map(people.map((p) => {
    const near = people.filter((q) => q !== p).map((q) => ({ id: q.id, s: how.shared(p, q) })).filter((x) => x.s >= LEAST_SHARED);
    return [p.id, new Set(near.sort((a, b) => b.s - a.s).slice(0, MOST_PARTNERS).map((x) => x.id))];
  }));
  const size = (g: Group) => 1 + g.car.passengers.length;
  const tried = new Map<string, { into: Group; from: Group; made: Group; gain: number } | null>();
  const ids = new Map<Group, number>();
  const idOf = (g: Group) => ids.get(g) ?? (ids.set(g, ids.size), ids.size - 1);
  for (;;) {
    let best: { into: Group; from: Group; made: Group; gain: number } | null = null;
    for (const into of groups) for (const from of groups) {
      if (into === from || !into.takes || !from.free || size(into) + size(from) > SEATS) continue;
      if (![...from.car.passengers, from.car.driver].some((q) => partners.get(q.id)!.has(into.car.driver.id))) continue;
      const k = `${idOf(into)}<${idOf(from)}`;
      let option = tried.get(k);
      if (option === undefined) {
        const car: Car<P> = { driver: into.car.driver, passengers: [...into.car.passengers] };
        for (const q of [from.car.driver, ...from.car.passengers]) {
          car.passengers.push({ ...q, ride: car.driver.id, carMode: how.joins(car, q) });
        }
        const made: Group = { car, burden: how.burden(car), free: into.free, takes: true };
        const before = into.burden + from.burden;
        const gain = made.burden === Infinity ? 0 : before === Infinity ? Number.MAX_VALUE : before - made.burden;
        option = gain > 1 ? { into, from, made, gain } : null;
        tried.set(k, option);
      }
      if (option && (!best || option.gain > best.gain)) best = option;
    }
    if (!best) break;
    const { into, from, made } = best;
    groups = [...groups.filter((g) => g !== into && g !== from), made];
  }
  return groups.map((g) => g.car).filter((c) => c.passengers.length);
}
