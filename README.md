# Incident Radar

Map nearby public open-data incidents in your browser. Coverage and freshness vary by source. Not every metro has police, fire, and EMS.

**Status:** in progress / early version  
**Demo URL:** https://aditano.github.io/Incident-Radar/

This is a pure static site built with Vite, vanilla JavaScript, Leaflet, and OpenStreetMap tiles. There is no React. Your location stays in the browser and is only sent (rounded) as query parameters to the public open-data APIs needed for lookup. There is no application server and no API keys in this repository.

## What it does

1. Asks for your location (Geolocation API), or lets you search for a place (Open-Meteo geocoding), or tap a covered-city shortcut.
2. Loads public incident feeds that cover that area through a pluggable adapter layer.
3. Shows incidents on a Leaflet + OpenStreetMap map and in an accessible list/feed.
4. Supports radius, time window (1h to 30d, default 24h), and category filters, with auto-refresh about every 90 seconds.
5. Shows per-source kinds and freshness. Does not claim a city is covered when only a nearby jurisdiction feed is active.

**Not for emergencies. Call 911.** Data is public, delayed, and may be incomplete. Not affiliated with any agency.

## Covered sources (verified against adapters in this repo)

| Adapter | Area | Kind (from adapter) | Freshness (adapter / observed) | Access |
| --- | --- | --- | --- | --- |
| `seattle-fire` | Seattle, WA | Fire / EMS only (no police) | About 5 minutes (near real time) | Socrata, CORS `*`, no key |
| `austin-fire` | Austin, TX | Fire / EMS only (no police) | Near real time | Socrata, CORS `*` |
| `philly-crime` | Philadelphia, PA | Crime / police only | Often several hours (delayed, not live CAD) | City of Philadelphia Carto SQL (`phl.carto.com` / OpenDataPhilly), CORS `*` |
| `dc-mpd-crime` | Washington, DC | Crime / police only | Often about half a day (delayed, not live CAD) | DC GIS ArcGIS FeatureServer layer 39 (`FEEDS/MPD`), CORS reflects Origin |
| `montgomery-md-cad` | Montgomery County, MD | Police dispatched incidents | About 4x daily (portal) | Socrata, public domain |
| `nola-cfs` | New Orleans, LA | Police calls for service | Often about 1 day behind | Socrata, CORS `*` |
| `chicago-crimes` | Chicago, IL | Crime reports | Often several days (observed about 8.5d) | Socrata, CORS `*` |
| `cincinnati-police` | Cincinnati, OH | Police CFS | Daily about 08:00 | Socrata, public domain |
| `pittsburgh-311` | Pittsburgh, PA (City of Pittsburgh / Allegheny) | 311 civic requests (some police-related subjects) | Streaming / near real time on WPRDC | WPRDC CKAN datastore (JSONP in browsers; portal omits `Access-Control-Allow-Origin`) |
| `nws-alerts` | United States (nationwide) | Weather alerts | Near real time | api.weather.gov |
| `usgs-quakes` | Worldwide (radius filtered) | Earthquakes | Minutes | USGS GeoJSON feed |

Shortcuts in the UI load Seattle, Austin, Philadelphia, DC, and Pittsburgh so a visitor without geolocation can see a real feed immediately.

If your area has no local adapter, the UI says so and suggests the nearest covered metro. Nationwide NWS / USGS feeds may still appear. When a nearby county/city feed activates outside its jurisdiction footprint, the banner states that the data is for that jurisdiction only.

### Terms and limits (summary)

- City Socrata portals: open government data. No app token required for modest public use. Be polite (we refresh every ~90s and bound queries by time + bbox).
- Philadelphia OpenDataPhilly / Carto SQL (`incidents_part1_part2`): City of Philadelphia open data. Keyless SQL API, bbox + time bounded.
- DC GIS MPD FeatureServer layer 39 (“Crime Incidents - Last 30 Days”): DC open data. Keyless ArcGIS query with envelope + timestamp filter.
- Pittsburgh 311 via WPRDC CKAN (`pittsburgh-311-data` / resource `5202679a-…`): City of Pittsburgh open data. Keyless datastore SQL, bbox + time bounded. The portal does not send CORS ACAO headers; browsers use CKAN’s supported JSONP `callback=` transport (verified live). Police blotter / fire ArcGIS mirrors on the city org were checked and are historical-only after the RMS cutover.
- NWS API: U.S. government work. Identify the application in `User-Agent` (we do).
- USGS feeds: U.S. government / public domain style terms.
- Open-Meteo geocoding: free non-commercial / open use. No key. Result labels include county/admin2 when available.
- OpenStreetMap tiles: [ODbL](https://www.openstreetmap.org/copyright). Attribution required (shown on the map and in the footer).

We do **not** use PulsePoint, Broadcastify, or other unofficial / reverse-engineered private feeds.

**Boston (not added):** CKAN datastore crime reports are PDDL and CORS-friendly, but when tested the newest rows *with coordinates* were about a month old (null-coordinate rows were newer). Skipped until geocoded freshness is clean inside a 7 to 30 day window.

## Demo mode

Opt-in only via the **Demo mode** button. Sample incidents are clearly labeled and never mixed into open-data mode.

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

![Seattle map](docs/screenshots/seattle-iphone-map.jpg)

![Philadelphia](docs/screenshots/philadelphia-iphone.jpg)

![Washington DC](docs/screenshots/washington-dc-iphone.jpg)

![Pittsburgh](docs/screenshots/pittsburgh-iphone.jpg)

![Bryn Mawr place search](docs/screenshots/bryn-mawr-search.jpg)

![Chicago stale-window honesty](docs/screenshots/chicago-freshness.jpg)

![Boston uncovered area](docs/screenshots/boston-iphone.jpg)

![New York uncovered](docs/screenshots/new-york-uncovered.jpg)

![Permission denied / search fallback](docs/screenshots/permission-denied.jpg)

![Uncovered location (Minneapolis)](docs/screenshots/uncovered-minneapolis.jpg)

## License

GPL-3.0 (see [LICENSE](./LICENSE)).
