# Bundled basemap data

`world-110m.json` is what `style="outline"` (and `basemapStyle`, `worldCountries` in
`src/ds/mapStyle.ts`) draws.

| | |
|---|---|
| Source | Natural Earth, 1:110m Cultural Vectors, Admin 0 – Countries (`ne_110m_admin_0_countries`) |
| Version | 5.1.2 |
| Where from | naturalearthdata.com; the copy converted was the one Analysis Stack already vendors (`analysis-stack/basemap/naturalearth/`, listed in its LICENSES.md as Natural Earth 5.1.2) |
| Licence | Public domain: Natural Earth's terms of use place all its vector and raster data in the public domain, with no permission needed. Credit is asked for, not required; the style's source attribution shows "Natural Earth". |
| Made by | `node scripts/make-basemap.ts <ne_110m_admin_0_countries.geojson> 5.1.2` |
| What was kept | 177 countries; properties `id` (ADM0_A3) and `name` (NAME); coordinates rounded to 0.01° and repeated points dropped |
| Size | 168 KB, 56 KB gzipped. It loads only when a Map with `style="outline"` (or `worldCountries()`) is used, in a chunk of its own. |

Natural Earth draws boundaries as they are in practice (de facto), not as any party claims them.
Showing them is not a statement about any dispute.

To update: download the newer Natural Earth file, run the script above with its version, update this
table and the size in `mapStyle.ts` and the Map docs, and log it in CHANGELOG.md.
