// Builds src/lib/data/flights.json: European airports with scheduled flights, and the routes between them.
//
//   node scripts/build-flights.mjs <airport-data-js package folder> [folder of Eurostat avia_par_*.tsv files]
//
// Airports: airport-data-js (CC BY 4.0), which is built from OurAirports (public domain).
// Routes: Eurostat's air passenger tables where they cover a pair of countries, otherwise estimated from
// airport size (see `estimated` below).
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [pkg, eurostat] = process.argv.slice(2);
if (!pkg) throw new Error('Pass the unpacked airport-data-js package folder.');
const lib = createRequire(join(resolve(pkg), 'package.json'))('./lib/index.js');

const COUNTRIES = ('AL AD AT AX BE BA BG BY HR CY CZ DK EE FO FI FR DE GI GR GG HU IS IE IM IT JE XK LV LI LT LU MT MD MC ME NL ' +
  'MK NO PL PT RO RU SM RS SK SI ES SJ SE CH TR UA GB VA').split(' ');
// The airports where most connections are made.
const HUBS = new Set(('LHR LGW MAN EDI DUB CDG ORY AMS BRU FRA MUC DUS BER ZRH GVA VIE CPH OSL ARN HEL WAW PRG BUD OTP ATH FCO MXP ' +
  'MAD BCN LIS OPO IST SAW KEF RIX BEG SOF ZAG LUX').split(' '));
// Ukraine's airspace is shut. Russia and Belarus only have flights to each other, Turkey and Serbia.
const CLOSED = new Set(['UA']);
const LIMITED = new Set(['RU', 'BY']);
const LIMITED_TO = new Set(['RU', 'BY', 'TR', 'RS']);
const allowed = (a, b) => !CLOSED.has(a.country_code) && !CLOSED.has(b.country_code) &&
  (!LIMITED.has(a.country_code) || LIMITED_TO.has(b.country_code)) &&
  (!LIMITED.has(b.country_code) || LIMITED_TO.has(a.country_code));

const all = [];
for (const c of COUNTRIES) {
  try { all.push(...await lib.getAirportByCountryCode(c)); } catch { /* no airports there */ }
}
const airports = all.filter((a) => a.iata && a.scheduled_service === 'TRUE' && /large|medium/.test(a.type) &&
  a.longitude < 60 && a.longitude > -32 && a.latitude > 27);
const shortName = (a) => a.airport.replace(/,? ?\b(International|Airport)\b/g, '').replace(/\s+/g, ' ').replace(/^[\s-]+|[\s-]+$/g, '');
const isLarge = (a) => a.type === 'large_airport';
const km = (a, b) => {
  const r = Math.PI / 180;
  return 12742 * Math.asin(Math.sqrt(Math.sin(((b.latitude - a.latitude) * r) / 2) ** 2 +
    Math.cos(a.latitude * r) * Math.cos(b.latitude * r) * Math.sin(((b.longitude - a.longitude) * r) / 2) ** 2));
};

// Eurostat: passengers a year between two airports, keyed by the pair's IATA codes.
const byIcao = new Map(airports.map((a) => [a.icao, a]));
const passengers = new Map();
const covered = new Set(); // country pairs with at least one reported route
const pairKey = (a, b) => [a, b].sort().join('-');
/** Passengers in the latest year reported from `since` on, skipping country pairs that `skip` already covers. */
function readRoutes(since, skip) {
  const added = new Set();
  for (const f of readdirSync(eurostat).filter((x) => x.endsWith('.tsv'))) {
    const [head, ...rows] = readFileSync(join(eurostat, f), 'utf8').trim().split('\n');
    const years = head.split('\t').slice(1).map((y) => y.trim());
    const wanted = years.map((y, i) => [y, i]).filter(([y]) => /^\d{4}$/.test(y) && Number(y) >= since).map(([, i]) => i);
    for (const row of rows) {
      if (!row.startsWith('A,PAS,PAS_CRD,')) continue;
      const [dims, ...cells] = row.split('\t');
      const [, from, , to] = dims.split(',')[3].trim().split('_');
      const a = byIcao.get(from), b = byIcao.get(to);
      if (!a || !b) continue;
      const countries = pairKey(a.country_code, b.country_code);
      const latest = wanted.map((i) => Number.parseInt(cells[i], 10)).filter(Number.isFinite).pop();
      if (skip.has(countries) || latest === undefined) continue;
      added.add(countries);
      const k = pairKey(a.iata, b.iata);
      passengers.set(k, Math.max(passengers.get(k) ?? 0, latest));
    }
  }
  added.forEach((c) => covered.add(c));
}
if (eurostat) {
  readRoutes(2023, covered);
  // The UK stopped reporting after 2019, so flights within the UK, and to countries that don't report, come from then.
  readRoutes(2019, new Set(covered));
}

// Where nothing is reported: big airports reach every hub, small ones only the hubs in their own country and the closest hub.
const nearestHub = new Map(airports.map((a) => [a.iata, airports.filter((h) => h !== a && HUBS.has(h.iata) && allowed(a, h))
  .sort((x, y) => km(a, x) - km(a, y))[0]?.iata]));
function estimated(a, b) {
  const [hub, other] = HUBS.has(a.iata) ? [a, b] : [b, a];
  if (!HUBS.has(hub.iata)) return false;
  return isLarge(other) || other.country_code === hub.country_code || nearestHub.get(other.iata) === hub.iata;
}

const MIN_PASSENGERS = 10000; // a year, about one busy flight a week
const routes = {};
let reported = 0, guessed = 0;
airports.sort((a, b) => a.iata.localeCompare(b.iata));
airports.forEach((a, i) => airports.slice(i + 1).forEach((b) => {
  if (!allowed(a, b) || km(a, b) < 80) return;
  const known = covered.has(pairKey(a.country_code, b.country_code));
  const yes = known ? (passengers.get(pairKey(a.iata, b.iata)) ?? 0) >= MIN_PASSENGERS : estimated(a, b);
  if (!yes) return;
  if (known) reported++; else guessed++;
  (routes[a.iata] ??= []).push(b.iata);
}));

const out = {
  airports: airports.map((a) => [a.iata, shortName(a), a.country_code, +a.latitude.toFixed(4), +a.longitude.toFixed(4), isLarge(a) ? 1 : 0]),
  routes: Object.fromEntries(Object.entries(routes).map(([k, v]) => [k, v.join(' ')])),
};
writeFileSync(new URL('../src/lib/data/flights.json', import.meta.url), `${JSON.stringify(out)}\n`);
console.log(`${airports.length} airports, ${reported} reported routes, ${guessed} estimated routes`);
