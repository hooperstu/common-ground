// Pure maths for Common Ground: weights, candidate grids, scoring and the "fair zone" ellipse.
// No DOM or network code lives here, so it can be tested on its own (see fairness.test.ts).
export type LatLng = { lat: number; lng: number }
export type Candidate = LatLng & { key: string; spacing: number }
export type Scored<C = Candidate> = { cand: C; efforts: number[]; score: number }
export type Weighted = { id: number; w: number }
/** How a passenger joins their driver: collected from home, or at a stop on the car's way. */
export type CarMode = 'home' | 'meet'
/** What lift sharing needs to know about a person. */
export type Rider = { id: number; ride: number | null; carMode: CarMode }
export type Car<P extends Rider = Rider> = { driver: P; passengers: P[] }
export type OriginId = number | string
export type Seconds = number | null | undefined
/** Seconds or metres from an origin to a place. */
export type Lookup = (origin: OriginId, key: string) => Seconds
/** A place a car goes: `oid` finds the drives from it, `key` the drives to it. */
export type Node = LatLng & { oid: OriginId; key: string }
export type Spot = LatLng & { key: string; snapped?: [number, number] | null }
/** Where passengers join a car. Fixed stops are somebody's home. */
export type Stop = { node: Node; fixed: boolean; riders: number[] }
/** A car's stops, in driving order. `direct`: passengers whose best stop is the venue itself, so they drive straight there. */
export type CarPlan = { stops: Stop[]; direct: number[] }
export type Journey<P extends Rider = Rider> = {
  t: (key: string) => Seconds
  d: (key: string) => Seconds
  car: Car<P> | null
  plan?: CarPlan
  /** Which stop they join at; -1 for the driver; undefined when driving straight to the venue. */
  stop?: number
  /** Seconds they drive themselves to that stop. */
  own?: Seconds
}
export type Zone = { center: LatLng; rx: number; ry: number; angle: number; polygon: [number, number][]; tolSeconds: number; count: number }
type Box = { s: number; n: number; w: number; e: number }

export const KM_PER_DEG_LAT = 110.57;
export const kmPerDegLng = (lat: number) => 111.32 * Math.cos((lat * Math.PI) / 180);
// The lattice uses one fixed longitude scale everywhere so grid keys stay stable.
const LATTICE_LAT = 54;
const SPACINGS_KM = [1, 2, 3, 5, 8, 12, 20, 30, 45, 60, 80, 100, 140, 200, 280, 400];
const MAX_COARSE = 260;

// Slider value -100..100. Left (negative) = travel less, so their minutes count for more.
export function weightMultiplier(v: number | undefined): number {
  return Math.pow(2, -(Number(v) || 0) / 50);
}

export function weightLabel(v: number): string {
  if (v <= -80) return 'Much less';
  if (v <= -15) return 'Less';
  if (v < 15) return 'Equal';
  if (v < 80) return 'More';
  return 'Much more';
}

export function bbox(points: LatLng[]): Box {
  let s = 90, n = -90, w = 180, e = -180;
  for (const p of points) {
    s = Math.min(s, p.lat); n = Math.max(n, p.lat);
    w = Math.min(w, p.lng); e = Math.max(e, p.lng);
  }
  return { s, n, w, e };
}

// Pad the people's bounding box and choose a grid spacing that keeps the grid to about MAX_COARSE points.
export function coarseGrid(people: LatLng[]) {
  const b = bbox(people);
  const midLat = (b.s + b.n) / 2;
  const wKm = (b.e - b.w) * kmPerDegLng(midLat);
  const hKm = (b.n - b.s) * KM_PER_DEG_LAT;
  const padKm = Math.max(10, 0.12 * Math.max(wKm, hKm));
  const W = wKm + 2 * padKm, H = hKm + 2 * padKm;
  let spacing = SPACINGS_KM[SPACINGS_KM.length - 1];
  for (const s of SPACINGS_KM) {
    if ((W / s + 2) * (H / s + 2) <= MAX_COARSE) { spacing = s; break; }
  }
  const padLat = padKm / KM_PER_DEG_LAT, padLng = padKm / kmPerDegLng(midLat);
  return latticePoints({ s: b.s - padLat, n: b.n + padLat, w: b.w - padLng, e: b.e + padLng }, spacing, 'c');
}

function latticeStep(spacingKm: number) {
  return { dLat: spacingKm / KM_PER_DEG_LAT, dLng: spacingKm / kmPerDegLng(LATTICE_LAT) };
}

function latticePoints(box: Box, spacingKm: number, prefix: string): { spacing: number; points: Candidate[] } {
  const { dLat, dLng } = latticeStep(spacingKm);
  const out: Candidate[] = [];
  const i0 = Math.floor(box.s / dLat), i1 = Math.ceil(box.n / dLat);
  const j0 = Math.floor(box.w / dLng), j1 = Math.ceil(box.e / dLng);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      out.push({ key: `${prefix}${spacingKm}:${i}:${j}`, lat: i * dLat, lng: j * dLng, spacing: spacingKm });
    }
  }
  return { spacing: spacingKm, points: out };
}

// A finer grid around a point, used to sharpen the answer once things settle.
export function fineGrid(center: LatLng, coarseSpacing: number) {
  const spacing = Math.max(0.5, coarseSpacing / 3);
  const span = coarseSpacing * 1.05;
  const box = {
    s: center.lat - span / KM_PER_DEG_LAT, n: center.lat + span / KM_PER_DEG_LAT,
    w: center.lng - span / kmPerDegLng(center.lat), e: center.lng + span / kmPerDegLng(center.lat),
  };
  return latticePoints(box, spacing, 'f');
}

/** Turns distance into time, so the two can be added up. A mile counts the same by air as by road. */
export const PACE_KMH = 80;

/** What is evened out between people. 'balance' is half time, half distance. */
export type Measure = 'time' | 'distance' | 'balance';

/** What a journey asks of someone, always in seconds: distance is turned into time at an ordinary pace. */
export function effort(seconds: number, metres: number, measure: Measure = 'balance'): number {
  const paced = (metres / PACE_KMH) * 3.6;
  return measure === 'time' ? seconds : measure === 'distance' ? paced : (seconds + paced) / 2;
}

/** How much the hardest journey counts, against the average one. The rest stops people going far out of their way for a small gain. */
const EVENNESS = 0.75;

// people: [{id, w}], candidates: [{key, ...}], getEffort(personId, key) -> seconds of effort or null/undefined.
// The lowest score wins, and mostly follows the hardest journey, so everyone travels about equally.
export function scoreCandidates<C extends { key: string }>(people: Weighted[], candidates: C[], getEffort: (id: number, key: string) => Seconds): Scored<C>[] {
  const mult = people.map((p) => weightMultiplier(p.w));
  const scored: Scored<C>[] = [];
  for (const c of candidates) {
    let max = 0, sum = 0, ok = true;
    const efforts = new Array<number>(people.length);
    for (let i = 0; i < people.length; i++) {
      const e = getEffort(people[i].id, c.key);
      if (e == null || !isFinite(e)) { ok = false; break; }
      efforts[i] = e;
      const cost = e * mult[i];
      max = Math.max(max, cost);
      sum += cost;
    }
    if (ok) scored.push({ cand: c, efforts, score: EVENNESS * max + (1 - EVENNESS) * (sum / people.length) });
  }
  scored.sort((a, b) => a.score - b.score);
  return scored;
}

// Fit an ellipse round every candidate that scores almost as well as the best one.
// Returns {center:{lat,lng}, rx, ry (km), angle (radians), polygon:[[lat,lng]...], tolSeconds}.
export function fairZone(scored: Scored[], opts: { minTolSeconds?: number; tolFraction?: number; maxKm?: number } = {}): Zone | null {
  if (!scored.length) return null;
  const best = scored[0];
  const tol = Math.max(opts.minTolSeconds || 180, best.score * (opts.tolFraction || 0.04));
  const lat0 = best.cand.lat, lng0 = best.cand.lng;
  const kx = kmPerDegLng(lat0), ky = KM_PER_DEG_LAT;
  // With flights, near-equal spots can be countries apart. One ellipse round them all would mean nothing.
  const near = (c: LatLng) => Math.hypot((c.lng - lng0) * kx, (c.lat - lat0) * ky) <= (opts.maxKm ?? Infinity);
  const good = scored.filter((s) => s.score <= best.score + tol && near(s.cand));
  let sw = 0, mx = 0, my = 0;
  const pts = good.map((s) => {
    const w = 1 - (s.score - best.score) / tol * 0.7;
    const x = (s.cand.lng - lng0) * kx, y = (s.cand.lat - lat0) * ky;
    sw += w; mx += w * x; my += w * y;
    return { x, y, w };
  });
  mx /= sw; my /= sw;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of pts) {
    const dx = p.x - mx, dy = p.y - my;
    sxx += p.w * dx * dx; syy += p.w * dy * dy; sxy += p.w * dx * dy;
  }
  sxx /= sw; syy /= sw; sxy /= sw;
  // Eigen-decomposition of the 2x2 covariance matrix.
  const tr = sxx + syy, det = sxx * syy - sxy * sxy;
  const disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
  const l1 = tr / 2 + disc, l2 = Math.max(0, tr / 2 - disc);
  const angle = Math.abs(sxy) < 1e-12 ? (sxx >= syy ? 0 : Math.PI / 2) : Math.atan2(l1 - sxx, sxy);
  const spacing = best.cand.spacing || 2;
  const minR = Math.max(0.8, spacing * 0.6);
  const rx = Math.max(minR, 2 * Math.sqrt(l1) + spacing * 0.4);
  const ry = Math.max(minR, 2 * Math.sqrt(l2) + spacing * 0.4);
  const center = { lat: lat0 + my / ky, lng: lng0 + mx / kx };
  const polygon: [number, number][] = [];
  const ca = Math.cos(angle), sa = Math.sin(angle);
  for (let k = 0; k < 72; k++) {
    const t = (k / 72) * 2 * Math.PI;
    const ex = rx * Math.cos(t), ey = ry * Math.sin(t);
    const x = ex * ca - ey * sa, y = ex * sa + ey * ca;
    polygon.push([center.lat + y / ky, center.lng + x / kmPerDegLng(center.lat)]);
  }
  return { center, rx, ry, angle, polygon, tolSeconds: tol, count: good.length };
}

export function formatDuration(sec: Seconds): string {
  if (sec == null || !isFinite(sec)) return '–';
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export function formatMiles(metres: Seconds): string {
  if (metres == null || !isFinite(metres)) return '–';
  const mi = metres / 1609.344;
  return mi < 10 ? `${mi.toFixed(1)} mi` : `${Math.round(mi)} mi`;
}


// ---------- Lift sharing ----------
// The link lives on the person being collected: ride = their driver's id, carMode = how they join
// ('home' = collected from their door, 'meet' = they drive to a stop on the car's way).
// So one driver can have any number of passengers, each joining at their own stop.

// Two stops of one car closer than this (seconds of driving) become a single stop.
export const MERGE_SECONDS = 600;

// people: [{id, ride, carMode}]. Returns cars with at least one passenger.
export function buildCars<P extends Rider>(people: P[]): Car<P>[] {
  const byId = new Map(people.map((p) => [p.id, p]));
  const cars = new Map<number, Car<P>>();
  for (const p of people) {
    const d = p.ride != null ? byId.get(p.ride) : null;
    if (!d || d === p || d.ride != null) continue;
    if (!cars.has(d.id)) cars.set(d.id, { driver: d, passengers: [] });
    cars.get(d.id)!.passengers.push(p);
  }
  return [...cars.values()];
}

// Rough drive time between two points from straight-line distance, used only until real times arrive.
export function roughSeconds(a: LatLng, b: LatLng): number {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return (2 * 6371 * Math.asin(Math.sqrt(x)) * 1.25 / 75) * 3600;
}

// Places a car can go are "nodes": {oid, key, lat, lng}. t(oid, key) is the drive time from one to another.
export const homeKey = (p: LatLng) => `h:${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
export const homeNode = (p: LatLng & { id: number }): Node => ({ oid: p.id, key: homeKey(p), lat: p.lat, lng: p.lng });
export function spotNode(c: Spot): Node {
  const ll = c.snapped ?? [c.lat, c.lng];
  return { oid: `x:${c.key}`, key: c.key, lat: ll[0], lng: ll[1] };
}

// Plan one car's stops on the way to a venue.
// car: from buildCars; spots: candidate meet points; venue: node; t(oid, key) -> seconds or null.
// Returns {stops: [{node, fixed, riders: [ids]}], direct: [ids]} with stops in driving order, or null if someone cannot be placed.
// fixed stops are somebody's home and never move.
export function planCar<P extends Rider & Weighted & LatLng>(car: Car<P>, spots: Spot[], venue: Node, t: Lookup): CarPlan | null {
  type Joiner = { q: P; home: Node; w: number; direct: number };
  const start = homeNode(car.driver);
  const alone = t(start.oid, venue.key), rough = roughSeconds(start, venue);
  const scale = alone != null && alone > 0 && rough > 0 ? Math.min(2, Math.max(0.5, alone / rough)) : 1;
  // Real drive time if known, else the same road the other way, else an estimate.
  const est = (a: Node, b: Node): number => {
    if (a.key === b.key) return 0;
    const v = t(a.oid, b.key);
    if (v != null) return v;
    const back = t(b.oid, a.key);
    return back != null ? back : roughSeconds(a, b) * scale;
  };
  const nodes = spots.map(spotNode);
  const toVenue = nodes.map((n) => est(n, venue));
  const driverWeight = weightMultiplier(car.driver.w);
  const riders = new Map(car.passengers.map((q): [number, Joiner] => [q.id, { q, home: homeNode(q), w: weightMultiplier(q.w), direct: est(homeNode(q), venue) }]));
  // A passenger's own drive to a stop.
  const drive = (r: Joiner, node: Node): Seconds => (r.home.key === node.key ? 0 : t(r.home.oid, node.key));

  // What joining at a place costs the passenger: their own drive (shaped by their slider), plus half of
  // any time their whole trip gains over going straight there, which is what stops them backtracking.
  const joinCost = (r: Joiner, node: Node, onward: number) => {
    const own = drive(r, node);
    if (own == null) return Infinity;
    return own * r.w + 0.5 * Math.max(0, own + onward - r.direct);
  };

  let stops: Stop[] = [];
  const at = (i: number) => (i < 0 ? start : i < stops.length ? stops[i].node : venue);
  const cheapestSlot = (node: Node) => {
    let best = { i: 0, add: Infinity };
    for (let i = 0; i <= stops.length; i++) {
      const add = est(at(i - 1), node) + est(node, at(i)) - est(at(i - 1), at(i));
      if (add < best.add) best = { i, add };
    }
    return best;
  };
  const place = (r: Joiner) => {
    if (r.q.carMode !== 'meet') {
      stops.splice(cheapestSlot(r.home).i, 0, { node: r.home, fixed: true, riders: [r.q.id] });
      return true;
    }
    let best: { i: number; node: Node } | null = null, bestCost = Infinity;
    for (let k = 0; k < nodes.length; k++) {
      const own = joinCost(r, nodes[k], toVenue[k]);
      if (own >= bestCost) continue;
      const slot = cheapestSlot(nodes[k]);
      const cost = own + driverWeight * slot.add;
      if (cost < bestCost) { bestCost = cost; best = { i: slot.i, node: nodes[k] }; }
    }
    if (!best) return false;
    stops.splice(best.i, 0, { node: best.node, fixed: false, riders: [r.q.id] });
    return true;
  };

  // Door pickups first, as they cannot move; then whoever is furthest from the venue.
  const queue = [...riders.values()].sort((a, b) =>
    (Number(a.q.carMode === 'meet') - Number(b.q.carMode === 'meet')) || (b.direct - a.direct));
  for (const r of queue) if (!place(r)) return null;
  // Now everyone's stop is known, let each person try again around the others.
  if (queue.length > 1) {
    for (const r of queue) {
      stops = stops.filter((s) => s.riders[0] !== r.q.id);
      place(r);
    }
  }

  // Merge neighbouring stops that are very close, starting from the driver's own door.
  const route: Stop[] = [{ node: start, fixed: true, riders: [] }, ...stops];
  for (let i = 0; i + 1 < route.length;) {
    const a = route[i], b = route[i + 1];
    const merged = mergeStops(a, b, i > 0 ? route[i - 1].node : start, i + 2 < route.length ? route[i + 2].node : venue);
    if (merged) { route.splice(i, 2, merged); i = Math.max(0, i - 1); } else i++;
  }
  // A stop at the end of the trip, or very close to it, is no lift: anyone who would drive there goes straight
  // to the venue instead, unless that is much further for them. People collected from home stay.
  const direct: number[] = [];
  for (let end = route.length - 1; end > 0 && est(route[end].node, venue) <= MERGE_SECONDS; end--) {
    const stop = route[end];
    const straight = stop.riders.filter((id) => {
      const r = riders.get(id)!;
      return r.home.key !== stop.node.key && r.direct <= (drive(r, stop.node) ?? 0) + MERGE_SECONDS;
    });
    direct.push(...straight);
    stop.riders = stop.riders.filter((id) => !straight.includes(id));
  }
  return { stops: route.filter((s) => s.riders.length), direct };

  function mergeStops(a: Stop, b: Stop, prev: Node, next: Node): Stop | null {
    const all = [...a.riders, ...b.riders];
    if (a.node.key === b.node.key) return { node: a.node, fixed: a.fixed || b.fixed, riders: all };
    if ((a.fixed && b.fixed) || est(a.node, b.node) > MERGE_SECONDS) return null;
    const movers = [a, b].filter((s) => !s.fixed).flatMap((s) => s.riders.map((id) => ({ r: riders.get(id)!, from: s.node })));
    const fixed = a.fixed ? a.node : b.fixed ? b.node : null;
    let best: Node | null = null, bestCost = Infinity;
    for (const node of fixed ? [fixed] : nodes) {
      const onward = est(node, venue);
      let cost = driverWeight * (est(prev, node) + est(node, next));
      for (const m of movers) {
        // Sharing a stop must not send anyone much further than their own stop would have.
        const own = drive(m.r, node);
        if (own == null || own > (drive(m.r, m.from) ?? 0) + MERGE_SECONDS) { cost = Infinity; break; }
        cost += joinCost(m.r, node, onward);
      }
      if (cost < bestCost) { bestCost = cost; best = node; }
    }
    return best && { node: best, fixed: !!fixed, riders: all };
  }
}

// Weights used to pick the venue: everyone in a car shares the driver's slider, so a
// passenger's own slider never moves the venue.
export function venueWeights<P extends Rider & Weighted>(people: P[], cars: Car<P>[]): Weighted[] {
  const w = new Map(people.map((p) => [p.id, p.w]));
  for (const car of cars) for (const q of car.passengers) w.set(q.id, car.driver.w);
  return people.map((p) => ({ id: p.id, w: w.get(p.id)! }));
}

// Per-person journey lookups: Map id -> {t(key), d(key), car, plan, stop (index), own (seconds driven to the stop)}.
// opts: t(oid, key), d(oid, key), plans: Map driverId -> plan from planCar; solo: another way to work out
// the journey of someone who isn't in a shared car.
export function journeys<P extends Rider & LatLng>(people: P[], cars: Car<P>[], opts: {
  t: Lookup; d: Lookup; plans: Map<number, CarPlan>
  solo?: (p: P) => Pick<Journey<P>, 't' | 'd'>
}): Map<number, Journey<P>> {
  const fn = new Map<number, Journey<P>>();
  const sum = (a: Seconds, b: Seconds): Seconds => (a == null || b == null ? null : a + b);
  const hop = (f: Lookup, a: Node, b: Node): Seconds => (a.key === b.key ? 0 : f(a.oid, b.key));
  for (const p of people) {
    fn.set(p.id, { ...(opts.solo?.(p) ?? { t: (k: string) => opts.t(p.id, k), d: (k: string) => opts.d(p.id, k) }), car: null });
  }
  for (const car of cars) {
    const plan = opts.plans.get(car.driver.id);
    const members = [car.driver, ...car.passengers];
    if (!plan) { for (const m of members) fn.set(m.id, { t: () => null, d: () => null, car }); continue; }
    const path = [homeNode(car.driver), ...plan.stops.map((s) => s.node)];
    const last = path[path.length - 1];
    // Driving left from each point of the path to the last stop.
    const restT: Seconds[] = [0], restD: Seconds[] = [0];
    for (let i = path.length - 2; i >= 0; i--) {
      restT.unshift(sum(hop(opts.t, path[i], path[i + 1]), restT[0]));
      restD.unshift(sum(hop(opts.d, path[i], path[i + 1]), restD[0]));
    }
    for (const m of members) {
      if (plan.direct.includes(m.id)) { fn.set(m.id, { t: (k) => opts.t(m.id, k), d: (k) => opts.d(m.id, k), car, plan }); continue; }
      const stop = m === car.driver ? -1 : plan.stops.findIndex((s) => s.riders.includes(m.id));
      const node = path[stop + 1], home = homeNode(m);
      const own = hop(opts.t, home, node);
      const tt = sum(own, restT[stop + 1]), dd = sum(hop(opts.d, home, node), restD[stop + 1]);
      fn.set(m.id, { t: (k) => sum(tt, opts.t(last.oid, k)), d: (k) => sum(dd, opts.d(last.oid, k)), car, plan, stop, own });
    }
  }
  return fn;
}
