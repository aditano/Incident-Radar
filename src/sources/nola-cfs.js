import { bboxFromCenter, distanceMiles, roundCoord } from "../geo.js";
import { normalizeIncident } from "../schema.js";
import { fetchJson } from "./http.js";

/** @type {import('../types.js').SourceAdapter} */
export const nolaCfs = {
  meta: {
    id: "nola-cfs",
    name: "NOPD Calls for Service 2026",
    agency: "New Orleans Police Department via data.nola.gov",
    coverageLabel: "New Orleans, LA",
    center: { lat: 29.95, lon: -90.07 },
    coverageRadiusMiles: 25,
    typicalDelay: "Often about 1 day behind (open-data CAD export)",
    termsUrl: "https://data.nola.gov/Public-Safety-and-Preparedness/Calls-for-Service-2026/es9j-6y5d",
    licenseNote: "City of New Orleans open data; see data.nola.gov terms",
    categories: ["police"],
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
    // Floating timestamps on this dataset; compare as strings after normalizing.
    const since = sinceIso.replace(/\.\d{3}Z$/, "").replace("Z", "");
    const where = [
      `timecreate >= '${since}'`,
      `within_box(location, ${bbox.maxLat}, ${bbox.minLon}, ${bbox.minLat}, ${bbox.maxLon})`,
    ].join(" AND ");

    const url = new URL("https://data.nola.gov/resource/es9j-6y5d.json");
    url.searchParams.set("$where", where);
    url.searchParams.set("$order", "timecreate DESC");
    url.searchParams.set("$limit", "500");

    try {
      const rows = await fetchJson(url.toString(), { signal });
      const incidents = [];
      for (const row of rows) {
        const coords = row.location?.coordinates;
        const lonVal = Array.isArray(coords) ? coords[0] : null;
        const latVal = Array.isArray(coords) ? coords[1] : null;
        const type = row.initialtypetext || row.typetext || "Police call";
        const incident = normalizeIncident({
          id: `nola-cfs:${row.nopd_item}`,
          category: "police",
          type,
          time: row.timecreate,
          lat: latVal,
          lon: lonVal,
          address: row.block_address || null,
          source: this.meta.name,
          url: `https://data.nola.gov/resource/es9j-6y5d.json?nopd_item=${encodeURIComponent(row.nopd_item || "")}`,
          status: row.dispositiontext || null,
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
