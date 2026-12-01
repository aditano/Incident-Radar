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
 * Build a disambiguated place label (include county/admin2 when present).
 * @param {{ name?: string, admin1?: string, admin2?: string, country_code?: string, country?: string }} r
 */
export function formatGeocodeLabel(r) {
  return [r.name, r.admin2, r.admin1, r.country_code || r.country].filter(Boolean).join(", ");
}

/**
 * Geocode via Open-Meteo (keyless, CORS-friendly).
 * Requests enough results so same-named places (e.g. Bryn Mawr, PA) can be distinguished.
 * @param {string} query
 * @param {AbortSignal} [signal]
 * @param {{ count?: number }} [opts]
 */
export async function geocodeOpenMeteo(query, signal, opts = {}) {
  const q = query.trim();
  if (!q) return [];
  const count = Math.min(Math.max(opts.count ?? 10, 1), 20);
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.searchParams.set("name", q);
  url.searchParams.set("count", String(count));
  url.searchParams.set("language", "en");
  url.searchParams.set("format", "json");
  const res = await fetch(url.toString(), { signal, headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Geocoding failed (${res.status})`);
  const data = await res.json();
  const results = Array.isArray(data?.results) ? data.results : [];
  return results.map((r) => ({
    id: String(r.id),
    name: formatGeocodeLabel(r),
    admin1: r.admin1 || null,
    admin2: r.admin2 || null,
    lat: Number(r.latitude),
    lon: Number(r.longitude),
  }));
}
