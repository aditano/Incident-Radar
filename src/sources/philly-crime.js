import { bboxFromCenter, distanceMiles, roundCoord } from "../geo.js";
import { normalizeIncident, toIsoTime } from "../schema.js";
import { newestIncidentTime } from "../status.js";
import { fetchJson } from "./http.js";

const CARTO_SQL = "https://phl.carto.com/api/v2/sql";

/**
 * @param {Record<string, unknown>} row
 * @param {string} sourceName
 */
export function mapPhillyRow(row, sourceName) {
  const lat = row.point_y ?? row.lat;
  const lon = row.point_x ?? row.lon;
  return normalizeIncident({
    id: `philly:${row.dc_key || row.cartodb_id || row.objectid}`,
    category: "police",
    type: row.text_general_code || "Crime incident",
    time: row.dispatch_date_time,
    lat,
    lon,
    address: row.location_block || null,
    source: sourceName,
    url: row.dc_key
      ? `https://phl.carto.com/api/v2/sql?q=${encodeURIComponent(`SELECT * FROM incidents_part1_part2 WHERE dc_key = ${Number(row.dc_key)}`)}`
      : "https://opendataphilly.org/datasets/crime-incidents/",
    status: null,
  });
}

/** @type {import('../types.js').SourceAdapter} */
export const phillyCrime = {
  meta: {
    id: "philly-crime",
    name: "Philadelphia Part I/II Crime Incidents",
    agency: "City of Philadelphia via OpenDataPhilly / phl.carto.com",
    coverageLabel: "Philadelphia, PA",
    center: { lat: 39.9526, lon: -75.1652 },
    coverageRadiusMiles: 25,
    jurisdictionRadiusMiles: 12,
    typicalDelay: "Often several hours (not live CAD)",
    termsUrl: "https://opendataphilly.org/datasets/crime-incidents/",
    licenseNote: "City of Philadelphia open data via OpenDataPhilly / Carto SQL API; see portal terms",
    categories: ["police"],
  },

  async fetchIncidents({ lat, lon, radiusMiles, sinceIso, signal }) {
    const activeForLocation =
      distanceMiles(lat, lon, this.meta.center.lat, this.meta.center.lon) <= this.meta.coverageRadiusMiles;
    if (!activeForLocation) {
      return {
        incidents: [],
        fetchedAt: new Date().toISOString(),
        error: null,
        activeForLocation: false,
        newestRecordAt: null,
      };
    }

    const rLat = roundCoord(lat);
    const rLon = roundCoord(lon);
    const bbox = bboxFromCenter(rLat, rLon, Math.min(radiusMiles, 25));
    const since = (toIsoTime(sinceIso) || sinceIso).replace(/\.\d{3}Z$/, "Z");
    const sql = `
      SELECT cartodb_id, objectid, dc_key, dispatch_date_time, text_general_code, location_block, point_x, point_y
      FROM incidents_part1_part2
      WHERE point_x IS NOT NULL AND point_y IS NOT NULL
        AND point_y BETWEEN ${bbox.minLat} AND ${bbox.maxLat}
        AND point_x BETWEEN ${bbox.minLon} AND ${bbox.maxLon}
        AND dispatch_date_time >= '${since}'
      ORDER BY dispatch_date_time DESC
      LIMIT 500
    `.replace(/\s+/g, " ").trim();

    try {
      const url = new URL(CARTO_SQL);
      url.searchParams.set("q", sql);
      const data = await fetchJson(url.toString(), { signal });
      const rows = Array.isArray(data?.rows) ? data.rows : [];
      const incidents = [];
      for (const row of rows) {
        const incident = mapPhillyRow(row, this.meta.name);
        if (incident && distanceMiles(lat, lon, incident.lat, incident.lon) <= radiusMiles) {
          incidents.push(incident);
        }
      }

      let newestRecordAt = newestIncidentTime(incidents);
      if (!newestRecordAt) {
        newestRecordAt = await probePhillyNewest(signal);
      }

      return {
        incidents,
        fetchedAt: new Date().toISOString(),
        error: null,
        activeForLocation: true,
        newestRecordAt,
      };
    } catch (err) {
      return {
        incidents: [],
        fetchedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : String(err),
        activeForLocation: true,
        newestRecordAt: null,
      };
    }
  },
};

/**
 * @param {AbortSignal} [signal]
 */
async function probePhillyNewest(signal) {
  const url = new URL(CARTO_SQL);
  url.searchParams.set(
    "q",
    "SELECT dispatch_date_time FROM incidents_part1_part2 WHERE dispatch_date_time IS NOT NULL ORDER BY dispatch_date_time DESC LIMIT 1",
  );
  const data = await fetchJson(url.toString(), { signal });
  const value = data?.rows?.[0]?.dispatch_date_time;
  return value ? toIsoTime(value) || String(value) : null;
}
