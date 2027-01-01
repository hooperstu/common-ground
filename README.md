# Common Ground

Find where a group of up to 30 people anywhere in Europe should meet, and how everyone gets there.

Add people by postcode or address. Common Ground works out five complete plans, for **time**, **distance**, **time and distance**
balanced, **economy** (the lowest cost) and the **environment**. Each has its own meeting point, who shares a car, who is collected from home or
on the way, and how each person travels. Pick one to see every route on the map. Switch on **Advanced** to set
any of those choices for one person, and the plans work round it.

It is a static site with no running costs, hosted on GitHub Pages and built with React and the
[Noodle](https://github.com/hooperstu/Noodle) design system.

## How it works

1. **Lookups.** Full postcodes and outcodes go to [postcodes.io](https://postcodes.io); anything
   else goes to OpenStreetMap's [Nominatim](https://nominatim.org) search, limited to European countries.
2. **Drive-time grid.** The app lays a grid of candidate spots over everyone's area and fetches the
   drive time from every person to every spot from the public [OSRM](https://project-osrm.org)
   server, in a handful of table requests. Spots far from any road (sea, moorland) are dropped.
3. **Five plans (run in the browser).** For each goal, everyone gets their best journey to every spot, and the best few
   spots are planned in full, lifts included. See The five plans. Because this uses cached times, moving any slider
   updates the result with no network calls.
4. **Sharpening.** Once things settle, a finer grid is fetched around each winner.
5. **Zone.** Every spot scoring within about 4% (or 3 minutes) of the best is fitted with an
   ellipse, drawn as a circle or oval depending on how the good spots spread.
6. **Routes.** Real road routes to the meeting point are fetched in the background, cached, and drawn
   in each person's colour. Until a route arrives a dotted line is shown.

## The five plans

| Plan | What a journey is measured by | Which spot wins |
|---|---|---|
| Time | Its time | The most even: three quarters the hardest journey, one quarter the average |
| Distance | Its miles, by air and road alike | The most even, in the same way |
| Time and distance | Half its time and half its miles, counting 80 km as an hour | The most even, in the same way |
| Economy | Its cost, shared between everyone in a car | The lowest total for the group |
| Environment | Its CO₂, shared between everyone in a car | The lowest total for the group |

In the distance, economy and environment plans, an hour still counts for a little, so nobody spends hours to save pennies (`TIME_SHARE` in
`src/lib/options.ts`). Each person's *travel* slider makes their journey count up to 4× as much (*much less*) or down to ¼
(*much more*). Every goal checks the plans made for the others too, so none is beaten on its own measure.

Prices are in `PRICES` and emissions in `CARBON`, both in `src/lib/options.ts`. Emissions use the UK government's 2025
conversion factors: about 0.16 kg of CO₂e per km for a car, however full, 0.035 for each person on public transport, and
for flights a fit to its averages of 0.229 (domestic) and 0.126 (short-haul) with their effect high in the air.

## Driving, public transport and flying

Each plan picks a way of travelling for everyone, unless it is set in the advanced view. People sharing a car drive, or
fly when the meeting point is so far that it suits the car's people better: see Lift sharing.

- **Flights** are considered when any two people are 300 km or more apart. Routes come from Eurostat's yearly
  passenger counts, so two airports are joined only if at least 10,000 people a year fly between them. About 240 of the
  5,900 routes are between countries that report nothing, and are estimated from airport size. Flight times are worked
  out from distance, not a timetable, and allow 2 hours before departure, 45 minutes after landing and 90 minutes for
  each change (`FLIGHT_RULES` in `src/lib/flights.ts`). There are no flights to Ukraine, whose airspace is closed.
- **Public transport** times come from real timetables through [Transitous](https://transitous.org), for a Wednesday a
  week or two ahead, setting off at 9am UTC, with up to 30 minutes' walk at each end. Distances are estimates. Coverage
  depends on which operators publish timetables.
- **Meeting spots** for spread-out groups include towns of 50,000 people or more and major airports, which an even grid
  would miss.

To refresh the airports and routes, run `scripts/build-flights.mjs`; for towns, `scripts/build-towns.mjs`. Each says
what it needs at the top.

## Logistics

The **Logistics** tab plans a fleet's routes round up to 30 addresses, from up to 10 bases.

1. **Paste.** Addresses are separated by commas, and can contain commas themselves: one ends at its postcode, or where
   the next house number starts. New lines, semicolons and "quoted, addresses" work too.
2. **Find.** An address with a UK postcode is placed at the postcode. The rest go to Nominatim, one a second. Any
   that can't be found are listed first, in red, to correct in place. Names that match several places ask which.
3. **Plan.** One OSRM table gives the drive times between every pair. The planner (`src/logistics/planner.ts`, in a
   web worker) shares the stops between vehicles and orders them, for the least driving or the earliest finish, within
   the longest day. Its tests compare it with every possible plan on small lists. On long lists, no quick method can
   prove a plan is the very best.
4. **Not served.** An address with no road, too far for a day, or that no vehicle has time for is listed with the reason.

Vehicles of one base are alike: there are no loads, time windows or traffic.

## Lift sharing

Plans arrange lifts by themselves (`src/lib/auto.ts`). Starting with everyone on their own, the two cars that gain most from
joining up are joined, until no lift is worth it to the group. A car holds up to five people, and everyone is taken to have
one of their own. Passengers join in one of two ways:

- **From home:** the driver collects them from their door, when that adds no more than ten minutes to the trip. The limit
  grows for someone set to travel less.
- **On the way:** they drive to a stop the app picks on the car's way, then ride from there.

In the advanced view, either can be set for one person, along with whose car they ride in. The choice is made on the person
being collected, so one driver can have any number of passengers.

A car can make several stops. Each one is placed where it adds least to the passenger's own drive and to
the car's trip, and never far back along a passenger's own way to the venue. Stops within ten minutes'
drive of each other become one. If the only sensible stop is at or beside the venue, that passenger
drives straight there.

When the group flies, whoever suits the driver's airport shares the drive there and the flight, and everyone from the car
who lands at the same airport shares a hire car. Anyone better off leaving from another airport makes their own way
there, unless they are collected from home. A driver set to drive before others joined keeps the car on the road.

Shared journeys count in full for everyone in the car, so the plans account for
detours and stops.

The list is saved in your browser, and **Share link** copies a URL containing the whole list.

## Run locally

Needs Node 22.6 or later.

```sh
npm install
npm run dev      # serve with live reload
npm run check    # Noodle copy unchanged, Noodle lint, types, tests
npm run build    # check, then write the site to dist/
```

## Where things live

| Path | What |
|---|---|
| `src/engine.ts` | Holds the list, runs the calculation and publishes a snapshot for the screens |
| `src/lib/` | Plain functions: scoring, who shares a car, address lookup, travel times, saved lists and share links |
| `src/logistics/` | Logistics mode: reading addresses, planning, its state and screens |
| `src/components/`, `src/modes/`, `src/App.tsx` | The screens and the map, made from Noodle components |
| `src/config.ts` | The free services used, and their limits |
| `src/vendor/noodle/` | Noodle, copied from its `releases/` folder. Don't edit it: to upgrade, replace the folder |

## Publish

The live site is the `gh-pages` branch, which holds the contents of `dist/`.

## Free services and fair use

The public OSRM, Nominatim and OpenStreetMap tile servers are free community services with usage
policies. The app spaces out its requests and caches results. If you expect heavy use, point
`src/config.ts` at your own OSRM server.

Transitous is for open-source, non-commercial apps, and asks to be contacted above about 720 requests a day. A new list
takes roughly one to three requests per person.

Map data © OpenStreetMap contributors. Public transport data: [Transitous sources](https://transitous.org/sources/).
Airports: [airport-data-js](https://github.com/aashishvanand/airport-data-js), CC BY 4.0, shortened to European airports
with scheduled flights. Routes: Eurostat, `avia_par_*`. Towns: [GeoNames](https://www.geonames.org), CC BY 4.0.
