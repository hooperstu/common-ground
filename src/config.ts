// Free public services used by Common Ground. Swap these for your own servers if you outgrow them.
export const CONFIG = {
  // OSRM routing. The public demo server is free for light use; please be kind to it.
  osrmUrl: 'https://router.project-osrm.org',
  // UK postcode lookups (free, no key).
  postcodesUrl: 'https://api.postcodes.io',
  // OpenStreetMap address search (free, max 1 request per second).
  nominatimUrl: 'https://nominatim.openstreetmap.org',
  // Public transport times from real timetables (free for open-source, non-commercial apps; about 720 requests a day).
  transitousUrl: 'https://api.transitous.org',
  // Map tiles.
  tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  tileAttribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors | <a href="https://transitous.org/sources/">Transitous</a>',
  maxPeople: 30,
  // Minimum gap between requests to each shared free service (ms).
  osrmGapMs: 350,
  nominatimGapMs: 1100,
  transitousGapMs: 500,
};
