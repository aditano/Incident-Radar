import { bboxFromCenter, distanceMiles, roundCoord } from "../geo.js";
import { normalizeIncident, toIsoTime } from "../schema.js";
import { newestIncidentTime } from "../status.js";
import { fetchJson } from "./http.js";

/** Confirmed live: FEEDS/MPD FeatureServer layer 39 = Crime Incidents - Last 30 Days */
const LAYER_QUERY =
  "https://maps2.dcgis.dc.gov/dcgis/rest/services/FEEDS/MPD/FeatureServer/39/query";

/**
 * @param {{ attributes?: Record<string, unknown> }} feature
 * @param {string} sourceName
 */
export function mapDcMpdFeature(feature, sourceName) {
  const row = feature?.attributes || {};
  const type = row.OFFENSE || "Crime incident";
  const method = row.METHOD && row.METHOD !== "OTHERS" ? ` (${row.METHOD})` : "";
  return normalizeIncident({
    id: `dc-mpd:${row.CCN || row.OBJECTID}`,
    category: "police",
    type: `${type}${method}`,
    time: row.REPORT_DAT,
    lat: row.LATITUDE,
    lon: row.LONGITUDE,
    address: row.BLOCK || null,
    source: sourceName,
    url: row.CCN
      ? `${LAYER_QUERY}?where=${encodeURIComponent(`CCN='${String(row.CCN).replaceAll("'", "''")}'`)}&outFields=*&f=json`
      : "https://opendata.dc.gov/datasets/DCGIS::crime-incidents-in-the-last-30-days/about",
    status: null,
  });
}

/** @type {import('../types.js').SourceAdapter} */
export const dcMpdCrime = {
  meta: {
    id: "dc-mpd-crime",
    name: "DC MPD Crime Incidents (Last 30 Days)",
    agency: "Metropolitan Police Department via DC GIS",
    coverageLabel: "Washington, DC",
    center: { lat: 38.9072, lon: -77.0369 },
    coverageRadiusMiles: 20,
    jurisdictionRadiusMiles: 10,
    typicalDelay: "Often about half a day (report-date based, not live CAD)",
    termsUrl: "https://opendata.dc.gov/datasets/DCGIS::crime-incidents-in-the-last-30-days/about",
    licenseNote: "DC open data / DC GIS; public government data terms on opendata.dc.gov",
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
    const bbox = bboxFromCenter(rLat, rLon, Math.min(radiusMiles, 20));
    const since = toIsoTime(sinceIso) || sinceIso;
    const sinceStamp = new Date(since).toISOString().slice(0, 19).replace("T", " ");

    const url = new URL(LAYER_QUERY);
    url.searchParams.set("where", `REPORT_DAT >= TIMESTAMP '${sinceStamp}'`);
    url.searchParams.set(
      "geometry",
      `${bbox.minLon},${bbox.minLat},${bbox.maxLon},${bbox.maxLat}`,
    );
    url.searchParams.set("geometryType", "esriGeometryEnvelope");
    url.searchParams.set("inSR", "4326");
    url.searchParams.set("spatialRel", "esriSpatialRelIntersects");
    url.searchParams.set(
      "outFields",
      "CCN,REPORT_DAT,OFFENSE,METHOD,BLOCK,LATITUDE,LONGITUDE,OBJECTID",
    );
    url.searchParams.set("orderByFields", "REPORT_DAT DESC");
    url.searchParams.set("resultRecordCount", "500");
    url.searchParams.set("returnGeometry", "false");
    url.searchParams.set("outSR", "4326");
    url.searchParams.set("f", "json");

    try {
      const data = await fetchJson(url.toString(), { signal });
      if (data?.error) {
        throw new Error(data.error.message || "DC GIS query failed");
      }
      const features = Array.isArray(data?.features) ? data.features : [];
      const incidents = [];
      for (const feature of features) {
        const incident = mapDcMpdFeature(feature, this.meta.name);
        if (incident && distanceMiles(lat, lon, incident.lat, incident.lon) <= radiusMiles) {
          incidents.push(incident);
        }
      }

      let newestRecordAt = newestIncidentTime(incidents);
      if (!newestRecordAt) {
        newestRecordAt = await probeDcNewest(signal);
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
async function probeDcNewest(signal) {
  const url = new URL(LAYER_QUERY);
  url.searchParams.set("where", "1=1");
  url.searchParams.set("outFields", "REPORT_DAT");
  url.searchParams.set("orderByFields", "REPORT_DAT DESC");
  url.searchParams.set("resultRecordCount", "1");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("f", "json");
  const data = await fetchJson(url.toString(), { signal });
  const value = data?.features?.[0]?.attributes?.REPORT_DAT;
  return value == null ? null : toIsoTime(value);
}
