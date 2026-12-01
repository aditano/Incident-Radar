import { distanceMiles, roundCoord } from "../geo.js";
import { normalizeIncident } from "../schema.js";
import { fetchJson } from "./http.js";

/**
 * Pick a representative lat/lon from GeoJSON geometry, or null.
 * @param {object | null} geometry
 */
function geometryPoint(geometry) {
  if (!geometry) return null;
  if (geometry.type === "Point" && Array.isArray(geometry.coordinates)) {
    return { lon: geometry.coordinates[0], lat: geometry.coordinates[1] };
  }
  const coords = geometry.coordinates;
  if (!coords) return null;
  // Flatten one level for Polygon / MultiPolygon samples.
  let flat = coords;
  while (Array.isArray(flat[0]) && typeof flat[0][0] !== "number") flat = flat[0];
  if (Array.isArray(flat) && flat.length && typeof flat[0][0] === "number") {
    let sumLat = 0;
    let sumLon = 0;
    let n = 0;
    for (const [lon, lat] of flat) {
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        sumLat += lat;
        sumLon += lon;
        n += 1;
      }
    }
    if (n) return { lat: sumLat / n, lon: sumLon / n };
  }
  return null;
}

/** @type {import('../types.js').SourceAdapter} */
export const nwsAlerts = {
  meta: {
    id: "nws-alerts",
    name: "NWS Active Alerts",
    agency: "National Weather Service (api.weather.gov)",
    coverageLabel: "United States (nationwide)",
    center: { lat: 39.8, lon: -98.5 },
    coverageRadiusMiles: 2500,
    typicalDelay: "Near real time",
    termsUrl: "https://www.weather.gov/documentation/services-web-api",
    licenseNote: "U.S. government work; NWS API usage guidelines apply (identify app, cache politely)",
    categories: ["other"],
  },

  async fetchIncidents({ lat, lon, radiusMiles, sinceIso, signal }) {
    const rLat = roundCoord(lat, 2);
    const rLon = roundCoord(lon, 2);
    const url = new URL("https://api.weather.gov/alerts/active");
    url.searchParams.set("point", `${rLat},${rLon}`);
    url.searchParams.set("status", "actual");
    url.searchParams.set("message_type", "alert");

    try {
      const data = await fetchJson(url.toString(), {
        signal,
        headers: {
          // NWS asks for a descriptive User-Agent.
          "User-Agent": "IncidentRadar/0.1 (https://github.com/aditano/Incident-Radar)",
          Accept: "application/geo+json",
        },
      });
      const features = Array.isArray(data?.features) ? data.features : [];
      const sinceMs = Date.parse(sinceIso);
      const incidents = [];
      for (const feature of features) {
        const props = feature.properties || {};
        const point = geometryPoint(feature.geometry);
        // Zone alerts often lack geometry. Keep them in the list near the query point,
        // but do not drop dozens of identical map pins on the user location.
        const useLat = point?.lat ?? lat;
        const useLon = point?.lon ?? lon;
        const time = props.onset || props.effective || props.sent;
        if (time && !Number.isNaN(sinceMs) && Date.parse(time) < sinceMs) continue;
        if (point && distanceMiles(lat, lon, useLat, useLon) > radiusMiles) continue;
        const incident = normalizeIncident({
          id: `nws:${props.id || feature.id}`,
          category: "other",
          type: props.event || props.headline || "Weather alert",
          time: time || new Date().toISOString(),
          lat: useLat,
          lon: useLon,
          address: props.areaDesc || null,
          source: this.meta.name,
          url: props["@id"] || props.id || "https://api.weather.gov/alerts/active",
          status: props.severity || props.status || null,
          includeOnMap: Boolean(point),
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
