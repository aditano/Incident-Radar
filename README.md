# Incident Radar

Live local police, fire and EMS activity on a map, based on your browser location.

**Status:** in progress / early version  
**Live URL:** https://aditano.github.io/Incident-Radar/

This is a pure static site. Your location stays in the browser and is only sent (rounded) as query parameters to the public open-data APIs needed for lookup. There is no application server and no API keys in this repository.

## What it does

1. Asks for your location (Geolocation API), or lets you search for a place (Open-Meteo geocoding).
2. Loads public incident feeds that cover that area through a pluggable adapter layer.
3. Shows incidents on a Leaflet + OpenStreetMap map and in an accessible list/feed.
4. Supports radius, time window (1h–30d, default 24h), and category filters, with auto-refresh about every 90 seconds.
5. Shows per-source freshness and does not claim a city is covered when only a nearby jurisdiction feed is active.

**Not for emergencies. Call 911.** Data is public, delayed, and may be incomplete. Not affiliated with any agency.

## Covered sources (verified with live fetches during development)

| Adapter | Area | Kind | Freshness (observed / published) | Access |
| --- | --- | --- | --- | --- |
| `seattle-fire` | Seattle, WA | Fire / EMS | ~5 minutes (portal) | Socrata, CORS `*`, no key |
| `montgomery-md-cad` | Montgomery County, MD | Police dispatched incidents | ~4x daily (portal) | Socrata, public domain |
| `philly-crime` | Philadelphia, PA | Part I/II crime incidents | ~hours (observed ~11h) | City of Philadelphia Carto SQL (`phl.carto.com` / OpenDataPhilly), CORS `*` |
| `dc-mpd-crime` | Washington, DC | Crime incidents (last 30 days) | ~hours (observed ~12h) | DC GIS ArcGIS FeatureServer layer 39 (`FEEDS/MPD`), CORS reflects Origin |
| `nola-cfs` | New Orleans, LA | Police calls for service | Often ~1 day behind | Socrata, CORS `*` |
| `austin-fire` | Austin, TX | Fire incidents | Near real time | Socrata, CORS `*` |
| `chicago-crimes` | Chicago, IL | Crime reports | Often several days (observed ~8.5d) | Socrata, CORS `*` |
| `cincinnati-police` | Cincinnati, OH | Police CFS | Daily ~08:00 | Socrata, public domain |
| `nws-alerts` | United States | Weather alerts | Near real time | api.weather.gov |
| `usgs-quakes` | Worldwide (radius filtered) | Earthquakes | Minutes | USGS GeoJSON feed |

If your area has no local adapter, the UI says so and suggests the nearest covered metro. Nationwide NWS / USGS feeds may still appear. When a nearby county/city feed activates outside its jurisdiction footprint, the banner states that the data is for that jurisdiction only.

### Terms and limits (summary)

- City Socrata portals: open government data; no app token required for modest public use. Be polite (we refresh every ~90s and bound queries by time + bbox).
- Philadelphia OpenDataPhilly / Carto SQL (`incidents_part1_part2`): City of Philadelphia open data; keyless SQL API, bbox + time bounded.
- DC GIS MPD FeatureServer layer 39 (“Crime Incidents - Last 30 Days”): DC open data; keyless ArcGIS query with envelope + timestamp filter.
- NWS API: U.S. government work; identify the application in `User-Agent` (we do).
- USGS feeds: U.S. government / public domain style terms.
- Open-Meteo geocoding: free non-commercial / open use; no key. Result labels include county/admin2 when available.
- OpenStreetMap tiles: [ODbL](https://www.openstreetmap.org/copyright); attribution required (shown on the map and in the footer).

We do **not** use PulsePoint, Broadcastify, or other unofficial / reverse-engineered private feeds.

**Boston (not added):** CKAN datastore crime reports are PDDL and CORS-friendly, but when tested the newest rows *with coordinates* were about a month old (null-coordinate rows were newer). Skipped until geocoded freshness is clean inside a 7–30 day window.

## Demo mode

Opt-in only via the **Demo mode** button. Sample incidents are clearly labeled and never mixed into live mode.

## Develop locally

```bash
npm ci
npm run dev
```

Open the printed local URL. For a production-like build:

```bash
npm run build
npm run preview
```

The Vite `base` path is `/Incident-Radar/` so asset URLs work on GitHub Pages.

### Tests

```bash
npm test                 # schema, distance/time filters, adapter helpers (node --test)
npm run test:e2e:install # once
npm run test:e2e         # Playwright against a local preview build
```

## Add a city adapter

1. Create `src/sources/your-city.js` exporting an object with:
   - `meta`: `id`, `name`, `agency`, `coverageLabel`, `center`, `coverageRadiusMiles`, optional `jurisdictionRadiusMiles`, `typicalDelay`, `termsUrl`, `licenseNote`, `categories`
   - `fetchIncidents({ lat, lon, radiusMiles, sinceIso, signal })` returning `{ incidents, fetchedAt, error, activeForLocation, newestRecordAt }`
2. Normalize every row with `normalizeIncident()` from `src/schema.js` into:
   `id`, `category` (`police|fire|ems|other`), `type`, `time`, `lat`, `lon`, `address`, `source`, `url`, `status`
3. Register it in `src/sources/registry.js`.
4. Add/adjust unit tests. Prefer keyless CORS-friendly official open data (Socrata / ArcGIS / CKAN / Carto). If a source blocks browsers, use a scheduled GitHub Action to commit JSON snapshots instead of scraping forbidden sites.

## GitHub Pages setup (for the maintainer)

Deploys from `.github/workflows/pages.yml` on pushes to `main` (and on manual `workflow_dispatch`). The workflow runs tests, builds the static site into `dist`, uploads that artifact with `actions/upload-pages-artifact`, and publishes it with `actions/deploy-pages`.

Enable Pages in the repository settings:

1. **Settings → Pages**
2. **Source:** GitHub Actions (not “Deploy from a branch”)
3. Ensure Actions are allowed for the repository
4. Optionally approve the first `github-pages` environment run if environment protection rules require it

No secrets are required for the current keyless sources.

## Screenshots

Playwright iPhone-sized runs (Chromium device profile) captured during verification:

- [Seattle live map](docs/screenshots/seattle-iphone-map.jpg)
- [Philadelphia](docs/screenshots/philadelphia-iphone.jpg)
- [Washington DC](docs/screenshots/washington-dc-iphone.jpg)
- [Bryn Mawr place search](docs/screenshots/bryn-mawr-search.jpg)
- [Chicago stale-window honesty](docs/screenshots/chicago-freshness.jpg)
- [Boston](docs/screenshots/boston-iphone.jpg)
- [New York uncovered](docs/screenshots/new-york-uncovered.jpg)
- [Permission denied / search fallback](docs/screenshots/permission-denied.jpg)
- [Uncovered location (Minneapolis)](docs/screenshots/uncovered-minneapolis.jpg)

## License

GPL v3 (see [LICENSE](./LICENSE)). Footer and docs say GPL v3, not MIT.
