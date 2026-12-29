// Builds src/lib/data/towns.json: European towns of 50,000 people or more, as [lat, lng], biggest first.
// They are offered as meeting spots for groups too spread out for an even grid to land on useful places.
//
//   node scripts/build-towns.mjs <folder with geodata-kit-cities and its two dependencies installed>
//
// Data: GeoNames, through geodata-kit-cities (CC BY 4.0).
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(process.argv[2]);
const { listCities } = await import(pathToFileURL(join(root, 'node_modules/geodata-kit-cities/dist/index.js')));
const COUNTRIES = ('AL AD AT AX BE BA BG BY HR CY CZ DK EE FO FI FR DE GI GR GG HU IS IE IM IT JE XK LV LI LT LU MT MD MC ME NL ' +
  'MK NO PL PT RO RU SM RS SK SI ES SJ SE CH TR UA GB VA').split(' ');
const towns = [];
for (const country of COUNTRIES) {
  for (const c of await listCities({ country, minPopulation: 50000, tier: 15000 })) {
    // PPLX is a district of a bigger city.
    if (c.featureCode !== 'PPLX' && c.lng > -32 && c.lng < 60 && c.lat > 27) towns.push(c);
  }
}
towns.sort((a, b) => b.population - a.population);
writeFileSync(new URL('../src/lib/data/towns.json', import.meta.url), `${JSON.stringify(towns.map((c) => [+c.lat.toFixed(3), +c.lng.toFixed(3)]))}\n`);
console.log(`${towns.length} towns, from ${towns[0].name} to ${towns.at(-1).name}`);
