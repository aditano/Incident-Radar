import { bboxFromCenter, distanceMiles, roundCoord } from "../geo.js";
import { normalizeIncident } from "../schema.js";
import { fetchJson, socrataWhere } from "./http.js";

/** @type {import('../types.js').SourceAdapter} */
export const cincinnatiPolice = {
  meta: {
    id: "cincinnati-police",
    name: "Cincinnati Police Calls for Service",
    agency: "Cincinnati Police via data.cincinnati-oh.gov",
    coverageLabel: "Cincinnati, OH",
    center: { lat: 39.1, lon: -84.51 },
    coverageRadiusMiles: 25,
    typicalDelay: "Daily refresh around 08:00 local",
    termsUrl: "https://data.cincinnati-oh.gov/Safer-Streets/Cincinnati-Police-Calls-for-Service/y8vb-stgi",
    licenseNote: "Public Domain (City of Cincinnati open data)",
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
    const where = socrataWhere({
      timeField: "calldatetime",
      sinceIso,
      latField: "lat_x",
      lonField: "lon_x",
      bbox,
    });
    const url = new URL("https://data.cincinnati-oh.gov/resource/y8vb-stgi.json");
    url.searchParams.set("$where", where);
    url.searchParams.set("$order", "calldatetime DESC");
    url.searchParams.set("$limit", "500");

    try {
      const rows = await fetchJson(url.toString(), { signal });
      const incidents = [];
      for (const row of rows) {
        const type = row.problemtypedescription || row.responsetype || "Police call";
        const incident = normalizeIncident({
          id: `cincinnati:${row.cadnumber}`,
          category: "police",
          type,
          time: row.calldatetime,
          lat: row.lat_x,
          lon: row.lon_x,
          address: row.addressx || null,
          source: this.meta.name,
          url: `https://data.cincinnati-oh.gov/resource/y8vb-stgi.json?cadnumber=${encodeURIComponent(row.cadnumber || "")}`,
          status: row.responsetype || null,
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
