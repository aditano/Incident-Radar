import { bboxFromCenter, distanceMiles, roundCoord } from "../geo.js";
import { normalizeIncident } from "../schema.js";
import { newestIncidentTime } from "../status.js";
import { fetchCkanJson } from "./http.js";

/** City of Pittsburgh 311 datastore resource on WPRDC (CKAN). */
export const PITTSBURGH_311_RESOURCE_ID = "5202679a-d243-402e-b82a-63189995a942";
const CKAN_SQL = "https://data.wprdc.org/api/3/action/datastore_search_sql";
const DATASET_ABOUT = "https://data.wprdc.org/dataset/pittsburgh-311-data";

/**
 * @param {string} subject
 * @returns {'police' | 'other'}
 */
export function classifyPittsburgh311Subject(subject) {
  const t = (subject || "").toLowerCase();
  if (/\bpolice\b/.test(t)) return "police";
  return "other";
}

/**
 * @param {Record<string, unknown>} row
 * @param {string} sourceName
 */
export function mapPittsburgh311Row(row, sourceName) {
  const lat = row.latitude;
  const lon = row.longitude;
  const id = row.unique_id || row.case_number;
  if (id == null || lat == null || lon == null || lat === "" || lon === "") return null;

  const neighborhood = typeof row.neighborhood === "string" ? row.neighborhood.trim() : "";
  const street = typeof row.street === "string" ? row.street.trim() : "";
  const addressParts = [street, neighborhood].filter(Boolean);

  return normalizeIncident({
    id: `pittsburgh-311:${id}`,
    category: classifyPittsburgh311Subject(String(row.subject || "")),
    type: row.subject || "311 request",
    time: row.created_date_utc || row.created_date_et,
    lat,
    lon,
    address: addressParts.length ? addressParts.join(", ") : neighborhood || null,
    source: sourceName,
    url: row.case_number
      ? `${DATASET_ABOUT}?case_number=${encodeURIComponent(String(row.case_number))}`
      : DATASET_ABOUT,
    status: row.status ? String(row.status) : null,
  });
}

/**
 * @param {{ minLat: number, maxLat: number, minLon: number, maxLon: number }} bbox
 * @param {string} sinceIso
 */
function buildPittsburgh311Sql(bbox, sinceIso) {
  const since = sinceIso.replace(/\.\d{3}Z$/, "Z").replace(/Z$/, "");
  // created_date_utc is stored without an offset; treat since as UTC wall clock.
  return `
SELECT unique_id, case_number, subject, status, created_date_utc, created_date_et,
       latitude, longitude, neighborhood, street
FROM "${PITTSBURGH_311_RESOURCE_ID}"
WHERE created_date_utc >= '${since}'
  AND latitude IS NOT NULL AND longitude IS NOT NULL
  AND latitude <> '' AND longitude <> ''
  AND CAST(latitude AS float) BETWEEN ${bbox.minLat} AND ${bbox.maxLat}
  AND CAST(longitude AS float) BETWEEN ${bbox.minLon} AND ${bbox.maxLon}
ORDER BY created_date_utc DESC
LIMIT 500
`.replace(/\s+/g, " ").trim();
}

/** @type {import('../types.js').SourceAdapter} */
export const pittsburgh311 = {
  meta: {
    id: "pittsburgh-311",
    name: "Pittsburgh 311 Service Requests",
    agency: "City of Pittsburgh via Western Pennsylvania Regional Data Center (WPRDC)",
    coverageLabel: "Pittsburgh, PA",
    center: { lat: 40.4406, lon: -79.9959 },
    coverageRadiusMiles: 25,
    jurisdictionRadiusMiles: 12,
    typicalDelay: "Streaming / near real time on WPRDC (civic 311, not police CAD)",
    termsUrl: DATASET_ABOUT,
    licenseNote: "City of Pittsburgh open data via WPRDC; see dataset page for terms",
    categories: ["other", "police"],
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
    const bbox = bboxFromCenter(rLat, rLon, Math.min(radiusMiles, this.meta.coverageRadiusMiles));
    const sql = buildPittsburgh311Sql(bbox, sinceIso);
    const url = new URL(CKAN_SQL);
    url.searchParams.set("sql", sql);

    try {
      const payload = await fetchCkanJson(url.toString(), { signal });
      if (!payload?.success) {
        const message = payload?.error?.message || payload?.error || "WPRDC CKAN query failed";
        throw new Error(typeof message === "string" ? message : JSON.stringify(message));
      }
      const rows = Array.isArray(payload?.result?.records) ? payload.result.records : [];
      const incidents = [];
      for (const row of rows) {
        const incident = mapPittsburgh311Row(row, this.meta.name);
        if (incident && distanceMiles(lat, lon, incident.lat, incident.lon) <= radiusMiles) {
          incidents.push(incident);
        }
      }
      return {
        incidents,
        fetchedAt: new Date().toISOString(),
        error: null,
        activeForLocation: true,
        newestRecordAt: newestIncidentTime(incidents),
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
