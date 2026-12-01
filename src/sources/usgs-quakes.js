import { distanceMiles, roundCoord } from "../geo.js";
import { normalizeIncident } from "../schema.js";
import { fetchJson } from "./http.js";

/** @type {import('../types.js').SourceAdapter} */
export const usgsQuakes = {
  meta: {
    id: "usgs-quakes",
    name: "USGS Earthquakes (past day)",
    agency: "U.S. Geological Survey",
    coverageLabel: "Worldwide (filtered to your radius)",
    center: { lat: 39.8, lon: -98.5 },
    coverageRadiusMiles: 2500,
    typicalDelay: "Minutes",
    termsUrl: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php",
    licenseNote: "USGS public domain / U.S. government work",
    categories: ["other"],
  },

  async fetchIncidents({ lat, lon, radiusMiles, sinceIso, signal }) {
    const url = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson";
    try {
      const data = await fetchJson(url.toString(), { signal });
      const features = Array.isArray(data?.features) ? data.features : [];
      const sinceMs = Date.parse(sinceIso);
      const incidents = [];
      // Round only for logging privacy; filtering uses exact browser coords locally.
      roundCoord(lat);
      roundCoord(lon);
      for (const feature of features) {
        const props = feature.properties || {};
        const coords = feature.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) continue;
        const [lonVal, latVal] = coords;
        if (distanceMiles(lat, lon, latVal, lonVal) > radiusMiles) continue;
        const timeMs = props.time;
        if (Number.isFinite(sinceMs) && Number.isFinite(timeMs) && timeMs < sinceMs) continue;
        const mag = props.mag != null ? `M${props.mag}` : "Quake";
        const incident = normalizeIncident({
          id: `usgs:${props.code || feature.id}`,
          category: "other",
          type: `${mag} earthquake`,
          time: timeMs,
          lat: latVal,
          lon: lonVal,
          address: props.place || null,
          source: this.meta.name,
          url: props.url || null,
          status: props.status || null,
        });
        if (incident) incidents.push(incident);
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
