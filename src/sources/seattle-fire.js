import { bboxFromCenter, distanceMiles, roundCoord } from "../geo.js";
import { normalizeIncident } from "../schema.js";
import { classifyFireEms, fetchJson, socrataWhere } from "./http.js";

/** @type {import('../types.js').SourceAdapter} */
export const seattleFire = {
  meta: {
    id: "seattle-fire",
    name: "Seattle Real Time Fire 911 Calls",
    agency: "Seattle Fire Department via data.seattle.gov",
    coverageLabel: "Seattle, WA",
    center: { lat: 47.61, lon: -122.33 },
    coverageRadiusMiles: 25,
    typicalDelay: "About 5 minutes",
    termsUrl: "https://data.seattle.gov/Public-Safety/Seattle-Real-Time-Fire-911-Calls/kzjm-xkqj",
    licenseNote: "City of Seattle open data; public domain dedication / open government data terms on data.seattle.gov",
    categories: ["fire", "ems"],
  },

  async fetchIncidents({ lat, lon, radiusMiles, sinceIso, signal }) {
    const activeForLocation =
      distanceMiles(lat, lon, this.meta.center.lat, this.meta.center.lon) <= this.meta.coverageRadiusMiles;
    if (!activeForLocation) {
      return { incidents: [], fetchedAt: new Date().toISOString(), error: null, activeForLocation: false };
    }

    const rLat = roundCoord(lat);
    const rLon = roundCoord(lon);
    const bbox = bboxFromCenter(rLat, rLon, Math.min(radiusMiles, 25));
    const where = socrataWhere({
      timeField: "datetime",
      sinceIso,
      latField: "latitude",
      lonField: "longitude",
      bbox,
    });
    const url = new URL("https://data.seattle.gov/resource/kzjm-xkqj.json");
    url.searchParams.set("$where", where);
    url.searchParams.set("$order", "datetime DESC");
    url.searchParams.set("$limit", "500");

    try {
      const rows = await fetchJson(url.toString(), { signal });
      const incidents = [];
      for (const row of rows) {
        const type = row.type || "Fire/EMS call";
        // data.seattle.gov calendar_date values are Pacific wall time without an offset.
        const incident = normalizeIncident(
          {
            id: `seattle-fire:${row.incident_number || `${row.datetime}-${row.latitude}-${row.longitude}`}`,
            category: classifyFireEms(type),
            type,
            time: row.datetime,
            lat: row.latitude,
            lon: row.longitude,
            address: row.address || null,
            source: this.meta.name,
            url: `https://data.seattle.gov/resource/kzjm-xkqj.json?incident_number=${encodeURIComponent(row.incident_number || "")}`,
            status: null,
          },
          { assumeTimeZone: "America/Los_Angeles" },
        );
        if (incident && distanceMiles(lat, lon, incident.lat, incident.lon) <= radiusMiles) {
          incidents.push(incident);
        }
      }
      return { incidents, fetchedAt: new Date().toISOString(), error: null, activeForLocation: true };
    } catch (err) {
      return {
        incidents: [],
        fetchedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : String(err),
        activeForLocation: true,
      };
    }
  },
};
