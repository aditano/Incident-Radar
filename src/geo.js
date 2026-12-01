const EARTH_RADIUS_MILES = 3958.7613;

/**
 * Round coordinates before sending to remote APIs (privacy).
 * ~0.01 deg is roughly 0.7 miles.
 * @param {number} value
 * @param {number} [digits=2]
 */
export function roundCoord(value, digits = 2) {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

/**
 * Haversine distance in miles.
 * @param {number} lat1
 * @param {number} lon1
 * @param {number} lat2
 * @param {number} lon2
 */
export function distanceMiles(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_MILES * c;
}

/**
 * @param {number} lat
 * @param {number} lon
 * @param {number} radiusMiles
 */
export function bboxFromCenter(lat, lon, radiusMiles) {
  const latDelta = radiusMiles / 69.0;
  const lonDelta = radiusMiles / (Math.cos((lat * Math.PI) / 180) * 69.0);
  return {
    minLat: lat - latDelta,
    maxLat: lat + latDelta,
    minLon: lon - lonDelta,
    maxLon: lon + lonDelta,
  };
}

/**
 * Geocode via Open-Meteo (keyless, CORS-friendly).
 * @param {string} query
 * @param {AbortSignal} [signal]
 */
export async function geocodeOpenMeteo(query, signal) {
  const q = query.trim();
  if (!q) return [];
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.searchParams.set("name", q);
  url.searchParams.set("count", "5");
  url.searchParams.set("language", "en");
  url.searchParams.set("format", "json");
  const res = await fetch(url.toString(), { signal, headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Geocoding failed (${res.status})`);
  const data = await res.json();
  const results = Array.isArray(data?.results) ? data.results : [];
  return results.map((r) => ({
    id: String(r.id),
    name: [r.name, r.admin1, r.country_code].filter(Boolean).join(", "),
    lat: Number(r.latitude),
    lon: Number(r.longitude),
  }));
}
