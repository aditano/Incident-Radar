/**
 * Shared incident schema helpers.
 * Incident shape:
 * {
 *   id: string,
 *   category: 'police' | 'fire' | 'ems' | 'other',
 *   type: string,
 *   time: string (ISO 8601),
 *   lat: number,
 *   lon: number,
 *   address: string | null,
 *   source: string,
 *   url: string | null,
 *   status: string | null,
 *   includeOnMap?: boolean (default true)
 * }
 */

export const CATEGORIES = Object.freeze(["police", "fire", "ems", "other"]);

/**
 * @param {unknown} value
 * @returns {value is string}
 */
export function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
export function toFiniteNumber(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * @param {unknown} value
 * @returns {string | null}
 */
export function toIsoTime(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    // Socrata often omits timezone; treat naive timestamps as UTC for consistency.
    const normalized = /Z$|[+-]\d{2}:?\d{2}$/.test(trimmed)
      ? trimmed
      : `${trimmed.replace(" ", "T")}Z`;
    const d = new Date(normalized);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
    const fallback = new Date(trimmed);
    return Number.isNaN(fallback.getTime()) ? null : fallback.toISOString();
  }
  return null;
}

/**
 * Normalize a partial record into the shared incident schema, or return null if invalid.
 * @param {Record<string, unknown>} raw
 * @returns {import('./types.js').Incident | null}
 */
export function normalizeIncident(raw) {
  if (!raw || typeof raw !== "object") return null;

  const id = isNonEmptyString(raw.id) ? raw.id.trim() : null;
  const category = isNonEmptyString(raw.category) ? raw.category.trim().toLowerCase() : null;
  const type = isNonEmptyString(raw.type) ? raw.type.trim() : null;
  const time = toIsoTime(raw.time);
  const lat = toFiniteNumber(raw.lat);
  const lon = toFiniteNumber(raw.lon);
  const source = isNonEmptyString(raw.source) ? raw.source.trim() : null;

  if (!id || !category || !CATEGORIES.includes(category) || !type || !time || lat == null || lon == null || !source) {
    return null;
  }
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;

  return {
    id,
    category,
    type,
    time,
    lat,
    lon,
    address: isNonEmptyString(raw.address) ? String(raw.address).trim() : null,
    source,
    url: isNonEmptyString(raw.url) ? String(raw.url).trim() : null,
    status: isNonEmptyString(raw.status) ? String(raw.status).trim() : null,
    includeOnMap: raw.includeOnMap === false ? false : true,
  };
}

/**
 * @param {unknown[]} rows
 * @returns {import('./types.js').Incident[]}
 */
export function normalizeMany(rows) {
  if (!Array.isArray(rows)) return [];
  const out = [];
  for (const row of rows) {
    const incident = normalizeIncident(/** @type {Record<string, unknown>} */ (row));
    if (incident) out.push(incident);
  }
  return out;
}
