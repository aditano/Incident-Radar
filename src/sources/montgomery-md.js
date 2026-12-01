import { bboxFromCenter, distanceMiles, roundCoord } from "../geo.js";
import { normalizeIncident } from "../schema.js";
import { fetchJson, socrataWhere } from "./http.js";

/** @type {import('../types.js').SourceAdapter} */
export const montgomeryMdCad = {
  meta: {
    id: "montgomery-md-cad",
    name: "Montgomery County Police Dispatched Incidents",
    agency: "Montgomery County MD via data.montgomerycountymd.gov",
    coverageLabel: "Montgomery County, MD (DC suburbs)",
    center: { lat: 39.15, lon: -77.2 },
    coverageRadiusMiles: 30,
    // Tighter than activation radius so downtown DC is not treated as "covered" by this county feed.
    jurisdictionRadiusMiles: 16,
    typicalDelay: "Updated about 4 times daily",
    termsUrl: "https://data.montgomerycountymd.gov/Public-Safety/Police-Dispatched-Incidents/98cc-bc7d",
    licenseNote: "Public Domain (Montgomery County open data portal)",
    categories: ["police"],
  },

  async fetchIncidents({ lat, lon, radiusMiles, sinceIso, signal }) {
    // Dataset 98cc-bc7d is Police Dispatched Calls for Service / CAD-like incidents.
    const activeForLocation =
      distanceMiles(lat, lon, this.meta.center.lat, this.meta.center.lon) <= this.meta.coverageRadiusMiles;
    if (!activeForLocation) {
      return { incidents: [], fetchedAt: new Date().toISOString(), error: null, activeForLocation: false };
    }

    const rLat = roundCoord(lat);
    const rLon = roundCoord(lon);
    const bbox = bboxFromCenter(rLat, rLon, Math.min(radiusMiles, 30));
    const where = socrataWhere({
      timeField: "start_time",
      sinceIso,
      latField: "latitude",
      lonField: "longitude",
      bbox,
    });
    const url = new URL("https://data.montgomerycountymd.gov/resource/98cc-bc7d.json");
    url.searchParams.set("$where", where);
    url.searchParams.set("$order", "start_time DESC");
    url.searchParams.set("$limit", "500");

    try {
      const rows = await fetchJson(url.toString(), { signal });
      const incidents = [];
      for (const row of rows) {
        const type = row.close_type || row.initial_type || "Police call";
        const incident = normalizeIncident({
          id: `montgomery-md:${row.incident_id}`,
          category: "police",
          type,
          time: row.start_time,
          lat: row.latitude,
          lon: row.longitude,
          address: [row.address, row.city, row.state].filter(Boolean).join(", ") || null,
          source: this.meta.name,
          url: `https://data.montgomerycountymd.gov/resource/98cc-bc7d.json?incident_id=${encodeURIComponent(row.incident_id || "")}`,
          status: row.disposition_desc || null,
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
