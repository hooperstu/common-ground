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
/** A lift must be worth at least this to the group, in seconds: £1, or 12 minutes of driving saved. */
const LEAST_GAIN = 180;

export type Sharing<P extends Rider> = {
  /** People who may ride with others, or give lifts, unless they are in `fixed`. */
  mayRide: (p: P) => boolean;
  mayDrive: (p: P) => boolean;
  /** Seconds of driving two people have in common on the way there: 0 when none. */
  shared: (a: P, b: P) => number;
  /** How a passenger could join this car, first choice first. */
  joins: (car: Car<P>, q: P) => CarMode[];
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
  type Move = { into: Group; from: Group[]; made: Group; gain: number };
  /** What everyone from some other cars moving into this one gains. Each person joins the first way that pays off. */
  const join = (into: Group, from: Group[]): Move | null => {
    let { car, burden } = into;
    const before = [into, ...from].reduce((n, g) => n + g.burden, 0);
    for (const q of from.flatMap((g) => [g.car.driver, ...g.car.passengers])) {
      let next: { car: Car<P>; burden: number } | null = null;
      for (const carMode of how.joins(car, q)) {
        const tried: Car<P> = { driver: car.driver, passengers: [...car.passengers, { ...q, ride: car.driver.id, carMode }] };
        const cost = how.burden(tried);
        // Meeting on the way has to be clearly better than being collected, as it means taking a second car.
        if (cost < Infinity && (!next || cost < next.burden - LEAST_SHARED / 2)) next = { car: tried, burden: cost };
      }
      if (!next) return null;
      ({ car, burden } = next);
    }
    const gain = before === Infinity ? Number.MAX_VALUE : before - burden;
    return gain > LEAST_GAIN ? { into, from, made: { car, burden, free: into.free, takes: true }, gain } : null;
  };
  const fits = (into: Group, from: Group) =>
    into !== from && into.takes && from.free && size(into) + size(from) <= SEATS &&
    [...from.car.passengers, from.car.driver].some((q) => partners.get(q.id)!.has(into.car.driver.id));
  const tried = new Map<Group, Map<Group, Move | null>>();
  const better = (a: Move | null, b: Move | null) => (b && (!a || b.gain > a.gain) ? b : a);
  for (;;) {
    let best: Move | null = null;
    for (const into of groups) for (const from of groups) {
      if (!fits(into, from)) continue;
      const mine = tried.get(into) ?? new Map<Group, Move | null>();
      tried.set(into, mine);
      if (!mine.has(from)) mine.set(from, join(into, [from]));
      best = better(best, mine.get(from)!);
    }
    // Sometimes a car only pays off with three or more in it, as when each would take the train alone.
    if (!best) for (const into of groups) {
      const others = groups.filter((g) => fits(into, g) && !g.car.passengers.length)
        .sort((a, b) => how.shared(b.car.driver, into.car.driver) - how.shared(a.car.driver, into.car.driver));
      for (let n = 2; n <= others.length && size(into) + n <= SEATS; n++) best = better(best, join(into, others.slice(0, n)));
    }
    if (!best) break;
    const { into, from, made } = best;
    groups = [...groups.filter((g) => g !== into && !from.includes(g)), made];
  }
  return groups.map((g) => g.car).filter((c) => c.passengers.length);
}
