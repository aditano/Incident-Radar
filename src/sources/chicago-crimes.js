import { bboxFromCenter, distanceMiles, roundCoord } from "../geo.js";
import { normalizeIncident, toIsoTime } from "../schema.js";
import { newestIncidentTime } from "../status.js";
import { fetchJson, socrataNewestIso, socrataWhere } from "./http.js";

/** @type {import('../types.js').SourceAdapter} */
export const chicagoCrimes = {
  meta: {
    id: "chicago-crimes",
    name: "Chicago Crimes (current)",
    agency: "Chicago Police Department via data.cityofchicago.org",
    coverageLabel: "Chicago, IL",
    center: { lat: 41.88, lon: -87.63 },
    coverageRadiusMiles: 30,
    typicalDelay: "Often several days (not live CAD)",
    termsUrl: "https://data.cityofchicago.org/Public-Safety/Crimes-2001-to-Present/ijzp-q8t2",
    licenseNote: "City of Chicago open data; see data.cityofchicago.org terms",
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
    const bbox = bboxFromCenter(rLat, rLon, Math.min(radiusMiles, 30));
    const where = `${socrataWhere({
      timeField: "date",
      sinceIso,
      latField: "latitude",
      lonField: "longitude",
      bbox,
    })} AND latitude IS NOT NULL`;
    const resourceUrl = "https://data.cityofchicago.org/resource/ijzp-q8t2.json";
    const url = new URL(resourceUrl);
    url.searchParams.set("$where", where);
    url.searchParams.set("$order", "date DESC");
    url.searchParams.set("$limit", "500");

    try {
      const rows = await fetchJson(url.toString(), { signal });
      const incidents = [];
      for (const row of rows) {
        const type = [row.primary_type, row.description].filter(Boolean).join(": ") || "Crime report";
        const incident = normalizeIncident({
          id: `chicago:${row.id || row.case_number}`,
          category: "police",
          type,
          time: row.date,
          lat: row.latitude,
          lon: row.longitude,
          address: row.block || null,
          source: this.meta.name,
          url: `https://data.cityofchicago.org/resource/ijzp-q8t2.json?id=${encodeURIComponent(row.id || "")}`,
          status: row.arrest === true || row.arrest === "true" ? "Arrest noted" : null,
        });
        if (incident && distanceMiles(lat, lon, incident.lat, incident.lon) <= radiusMiles) {
          incidents.push(incident);
        }
      }
      let newestRecordAt = newestIncidentTime(incidents);
      if (!newestRecordAt) {
        const raw = await socrataNewestIso(resourceUrl, "date", {
          signal,
          where: "latitude IS NOT NULL",
        });
        newestRecordAt = raw ? toIsoTime(raw) || raw : null;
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
