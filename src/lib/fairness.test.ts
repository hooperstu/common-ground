// @ts-nocheck: loose fixtures, carried over unchanged from the first version.
import assert from 'node:assert'
import { test } from 'vitest'
import * as F from './fairness'

test('weights, scoring, zone and grid', () => {

// Weights: left = travel less (counts more), right = travel more.
assert.strictEqual(F.weightMultiplier(0), 1);
assert.strictEqual(F.weightMultiplier(-100), 4);
assert.strictEqual(F.weightMultiplier(100), 0.25);

// Two people, a line of candidates between them; effort = distance along the line.
const people = [{ id: 1, w: 0 }, { id: 2, w: 0 }];
const cands = Array.from({ length: 11 }, (_, i) => ({ key: 'k' + i, lat: 52, lng: -2 + i * 0.1, spacing: 5 }));
const time = (pid, key) => { const i = Number(key.slice(1)); return (pid === 1 ? i : 10 - i) * 600; };
let best = F.scoreCandidates(people, cands, time)[0];
assert.strictEqual(best.cand.key, 'k5', 'equal weights meet in the middle');

// Person 1 should travel less: the point moves towards them.
people[0].w = -100;
best = F.scoreCandidates(people, cands, time)[0];
assert.strictEqual(best.cand.key, 'k2', 'travel-less person gets a shorter drive (4x weight -> 2 vs 8)');

// Missing data excludes a candidate.
const partial = F.scoreCandidates(people, cands, (p, k) => (k === 'k2' ? null : time(p, k)));
assert.ok(!partial.some((s) => s.cand.key === 'k2'));

// Zone is an ellipse polygon around the best point.
const z = F.fairZone(F.scoreCandidates([{ id: 1, w: 0 }, { id: 2, w: 0 }], cands, time));
assert.ok(z.polygon.length === 72 && z.rx >= z.ry && z.rx > 0);

// Coarse grid stays bounded.
const g = F.coarseGrid([{ lat: 50.1, lng: -5.5 }, { lat: 58.6, lng: -3.0 }, { lat: 52.6, lng: 1.7 }]);
assert.ok(g.points.length <= 260 && g.points.length > 50, `grid size ${g.points.length}`);
assert.strictEqual(F.formatDuration(3660), '1 h 1 min');
})

test('effort balances time and distance', () => {
  assert.strictEqual(F.effort(3600, 80000), 3600);
  assert.strictEqual(F.effort(3600, 160000), 5400);
  assert.strictEqual(F.effort(3600, 160000, 'time'), 3600);
  assert.strictEqual(F.effort(3600, 160000, 'distance'), 7200);
})

test('nobody is sent further just to match the longest journey', () => {
  // One person has five hours to travel wherever they go, a few minutes less at `far`. The others live near `near`.
  const people = [1, 2, 3, 4].map((id) => ({ id, w: 0 }));
  const effort = (id, key) => (id === 1 ? (key === 'far' ? 5 : 5.1) : key === 'far' ? 3 : 1) * 3600;
  assert.strictEqual(F.scoreCandidates(people, [{ key: 'far' }, { key: 'near' }], effort)[0].cand.key, 'near');
})

// A straight road: every place is a number of minutes along it. Side roads add `off` minutes to reach.
function road(people, spots) {
  const pos = new Map();
  for (const p of people) { p.lat = 50 + p.at / 100; p.lng = p.id / 1000; pos.set(p.id, p); pos.set(F.homeKey(p), p); }
  for (const s of spots) { s.lat = 50 + s.at / 100; s.lng = 1; pos.set(s.key, s); pos.set(`x:${s.key}`, s); }
  const t = (o, k) => { const a = pos.get(o), b = pos.get(k); return a === b ? 0 : (Math.abs(a.at - b.at) + (a.off || 0) + (b.off || 0)) * 60; };
  return t;
}
const spotsEvery = (step, to) => Array.from({ length: to / step + 1 }, (_, i) => ({ key: `s${i * step}`, at: i * step }));
const stopsOf = (plan) => plan.stops.map((s) => [s.node.key, s.riders]);

test('one driver can have many passengers, each joining at their own stop on the way', () => {
  const people = [
    { id: 1, w: 0, ride: null, carMode: 'home', at: 0 },
    { id: 2, w: 0, ride: 1, carMode: 'meet', at: 90, off: 10 }, // near the venue: must not be sent back south
    { id: 3, w: 0, ride: 1, carMode: 'meet', at: 30, off: 10 },
  ];
  const spots = spotsEvery(5, 120);
  const t = road(people, spots);
  const cars = F.buildCars(people);
  const venue = F.spotNode(spots.find((s) => s.at === 120));
  const plan = F.planCar(cars[0], spots, venue, t);
  assert.deepStrictEqual(stopsOf(plan), [['s30', [3]], ['s90', [2]]]);
  const j = F.journeys(people, cars, { t, d: t, plans: new Map([[1, plan]]) });
  assert.strictEqual(j.get(1).t('s120'), 120 * 60, 'the driver never leaves their way');
  assert.strictEqual(j.get(3).t('s120'), (10 + 90) * 60);
  assert.strictEqual(j.get(2).t('s120'), (10 + 30) * 60, 'no backtracking');
  assert.deepStrictEqual([j.get(1).stop, j.get(3).stop, j.get(2).stop], [-1, 0, 1]);
})

test('the choice is on the person collected: one from home, one at a stop, in the same car', () => {
  const people = [
    { id: 1, w: 0, ride: null, carMode: 'meet', at: 0 },
    { id: 2, w: 0, ride: 1, carMode: 'home', at: 60, off: 8 },
    { id: 3, w: 0, ride: 1, carMode: 'meet', at: 25, off: 8 },
    { id: 4, w: 0, ride: null, carMode: 'home', at: 50 },
  ];
  const spots = spotsEvery(5, 120);
  const t = road(people, spots);
  const cars = F.buildCars(people);
  const plan = F.planCar(cars[0], spots, F.spotNode(spots[24]), t);
  assert.deepStrictEqual(stopsOf(plan), [['s25', [3]], [F.homeKey(people[1]), [2]]]);
  const j = F.journeys(people, cars, { t, d: t, plans: new Map([[1, plan]]) });
  assert.strictEqual(j.get(2).own, 0);
  assert.strictEqual(j.get(1).t('s120'), (120 + 16) * 60, 'the driver goes to the door and back');
  assert.strictEqual(j.get(4).t('s120'), 70 * 60, 'someone alone is unchanged');
  // A passenger cannot also be a driver.
  assert.strictEqual(F.buildCars([{ id: 1, ride: 2 }, { id: 2, ride: 3 }, { id: 3, ride: null }]).length, 1);
})

test('stops very close together become one; stops further apart stay separate', () => {
  const spots = spotsEvery(2, 120);
  const plan = (a, b, modeB = 'meet') => {
    const people = [
      { id: 1, w: 0, ride: null, carMode: 'home', at: 0 },
      { id: 2, w: 0, ride: 1, carMode: 'meet', at: a, off: 6 },
      { id: 3, w: 0, ride: 1, carMode: modeB, at: b, off: 6 },
    ];
    return { people, plan: F.planCar(F.buildCars(people)[0], spots, F.spotNode(spots[60]), road(people, spots)) };
  };
  const near = plan(40, 46).plan;
  assert.strictEqual(near.stops.length, 1);
  assert.deepStrictEqual([...near.stops[0].riders].sort(), [2, 3]);
  assert.strictEqual(plan(40, 70).plan.stops.length, 2);
  // Someone is being collected from home right there: the other joins at that door.
  const door = plan(40, 42, 'home');
  assert.deepStrictEqual(door.plan.stops.map((s) => s.node.key), [F.homeKey(door.people[2])]);
  // A stop beside the driver's own home is simply the driver's home.
  const start = plan(2, 70);
  assert.strictEqual(start.plan.stops[0].node.key, F.homeKey(start.people[0]));
  assert.strictEqual(start.plan.stops.length, 2);
})

test("a passenger's slider shapes their own stop but never moves the venue", () => {
  const people = [{ id: 1, w: 0, ride: null, carMode: 'home', at: 0 }, { id: 2, w: 100, ride: 1, carMode: 'meet', at: 60, off: 0 }, { id: 3, w: 0, ride: null, carMode: 'home', at: 9 }];
  const cars = F.buildCars(people);
  assert.deepStrictEqual(F.venueWeights(people, cars).map((x) => x.w), [0, 0, 0]);
  people[0].w = -50;
  assert.deepStrictEqual(F.venueWeights(people, cars).map((x) => x.w), [-50, -50, 0]);
  people[0].w = 0;
  // A lane off the main road: the stop is at its near end or its far end, by the passenger's door.
  const spots = [{ key: 'main', at: 60 }, { key: 'door', at: 60, off: 20 }, { key: 'venue', at: 120 }];
  people[1].off = 0;
  const base = road(people, spots);
  const t = (o, k) => {
    const own = { main: 25, door: 2, venue: 85 };
    if (o === 2) return (own[k] ?? 25) * 60;
    return base(o, k);
  };
  const stop = (w) => { people[1].w = w; return F.planCar(cars[0], spots, F.spotNode(spots[2]), t).stops[0].node.key; };
  assert.strictEqual(stop(100), 'main');
  assert.strictEqual(stop(-100), 'door');
})

test('a passenger whose only sensible stop is the venue drives straight there', () => {
  const people = [
    { id: 1, w: 0, ride: null, carMode: 'home', at: 0 },
    { id: 2, w: 0, ride: 1, carMode: 'meet', at: 150, off: 5 }, // beyond the venue
    { id: 3, w: 0, ride: 1, carMode: 'meet', at: 40, off: 5 },
  ];
  const spots = spotsEvery(5, 160);
  const t = road(people, spots);
  const cars = F.buildCars(people);
  const plan = F.planCar(cars[0], spots, F.spotNode(spots[24]), t);
  assert.deepStrictEqual(plan.direct, [2]);
  assert.deepStrictEqual(stopsOf(plan), [['s40', [3]]]);
  const j = F.journeys(people, cars, { t, d: t, plans: new Map([[1, plan]]) });
  assert.strictEqual(j.get(2).t('s120'), 35 * 60);
  assert.strictEqual(j.get(1).t('s120'), 120 * 60);
})

test('nobody is sent to a door beside the venue just to share the last few minutes', () => {
  const people = [
    { id: 1, w: 0, ride: null, carMode: 'home', at: 0 },
    { id: 2, w: 0, ride: 1, carMode: 'home', at: 115, off: 2 },
    { id: 3, w: 0, ride: 1, carMode: 'meet', at: 112, off: 30 },
  ];
  const spots = spotsEvery(4, 120);
  const plan = F.planCar(F.buildCars(people)[0], spots, F.spotNode(spots[30]), road(people, spots));
  assert.deepStrictEqual(stopsOf(plan), [[F.homeKey(people[1]), [2]]]);
  assert.deepStrictEqual(plan.direct, [3]);
})

test('a full car is planned quickly enough to follow a slider', () => {
  const people = Array.from({ length: 13 }, (_, i) => ({ id: i + 1, w: 0, ride: i ? 1 : null, carMode: 'meet', at: i * 9, off: 6 }));
  const spots = spotsEvery(0.25, 120);
  const t = road(people, spots);
  const from = performance.now();
  F.planCar(F.buildCars(people)[0], spots, F.spotNode(spots[480]), t);
  const ms = performance.now() - from;
  console.log(`full car: ${Math.round(ms)} ms`);
  assert.ok(ms < 1000);
})

test('the group meets where journeys are even, though a place near most of them would mean less travel in all', () => {
  const people = [1, 2, 3, 4].map((id) => ({ id, w: 0 }));
  const effort = (id, key) => (key === 'even' ? 5 : id === 1 ? 10 : 2) * 3600;
  assert.strictEqual(F.scoreCandidates(people, [{ key: 'near most' }, { key: 'even' }], effort)[0].cand.key, 'even');
})
