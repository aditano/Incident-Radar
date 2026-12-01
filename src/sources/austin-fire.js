import { bboxFromCenter, distanceMiles, roundCoord } from "../geo.js";
import { normalizeIncident } from "../schema.js";
import { classifyFireEms, fetchJson, socrataWhere } from "./http.js";

/** @type {import('../types.js').SourceAdapter} */
export const austinFire = {
  meta: {
    id: "austin-fire",
    name: "Austin Real-Time Fire Incidents",
    agency: "Austin Fire Department via datahub.austintexas.gov",
    coverageLabel: "Austin, TX",
    center: { lat: 30.27, lon: -97.74 },
    coverageRadiusMiles: 30,
    typicalDelay: "Near real time (status often moves to ARCHIVED quickly)",
    termsUrl: "https://datahub.austintexas.gov/Public-Safety/Real-Time-Fire-Incidents/wpu4-x69d",
    licenseNote: "City of Austin open data; see datahub.austintexas.gov terms",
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
    const bbox = bboxFromCenter(rLat, rLon, Math.min(radiusMiles, 30));
    const where = socrataWhere({
      timeField: "published_date",
      sinceIso,
      latField: "latitude",
      lonField: "longitude",
      bbox,
    });
    const url = new URL("https://datahub.austintexas.gov/resource/wpu4-x69d.json");
    url.searchParams.set("$where", where);
    url.searchParams.set("$order", "published_date DESC");
    url.searchParams.set("$limit", "500");

    try {
      const rows = await fetchJson(url.toString(), { signal });
      const incidents = [];
      for (const row of rows) {
        const type = row.issue_reported || "Fire incident";
        const incident = normalizeIncident({
          id: `austin-fire:${row.traffic_report_id}`,
          category: classifyFireEms(type),
          type,
          time: row.published_date,
          lat: row.latitude,
          lon: row.longitude,
          address: row.address || null,
          source: this.meta.name,
          url: `https://datahub.austintexas.gov/resource/wpu4-x69d.json?traffic_report_id=${encodeURIComponent(row.traffic_report_id || "")}`,
          status: row.traffic_report_status || null,
        });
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
