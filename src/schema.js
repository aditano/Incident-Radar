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
 * Parse a naive datetime string into year/month/day/hour/minute/second parts.
 * @param {string} trimmed
 * @returns {{ y: number, mo: number, d: number, h: number, mi: number, s: number } | null}
 */
function parseNaiveParts(trimmed) {
  const normalized = trimmed.replace(" ", "T");
  const m = normalized.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/,
  );
  if (!m) return null;
  return {
    y: Number(m[1]),
    mo: Number(m[2]),
    d: Number(m[3]),
    h: Number(m[4]),
    mi: Number(m[5]),
    s: Number(m[6] || "0"),
  };
}

/**
 * Convert naive wall-clock time in a named IANA zone to a UTC ISO string.
 * Needed for Socrata calendar_date fields that omit offsets (e.g. Seattle Fire).
 * @param {string} trimmed
 * @param {string} timeZone
 * @returns {string | null}
 */
export function naiveTimeInZoneToIso(trimmed, timeZone) {
  const parts = parseNaiveParts(trimmed);
  if (!parts) return null;
  const wantedAsUtcMs = Date.UTC(parts.y, parts.mo - 1, parts.d, parts.h, parts.mi, parts.s);
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  const wallAsUtcMs = (ms) => {
    const bag = Object.fromEntries(
      dtf
        .formatToParts(new Date(ms))
        .filter((p) => p.type !== "literal")
        .map((p) => [p.type, p.value]),
    );
    return Date.UTC(
      Number(bag.year),
      Number(bag.month) - 1,
      Number(bag.day),
      Number(bag.hour),
      Number(bag.minute),
      Number(bag.second),
    );
  };

  let utcMs = wantedAsUtcMs;
  for (let i = 0; i < 3; i += 1) {
    const offset = wallAsUtcMs(utcMs) - utcMs;
    utcMs = wantedAsUtcMs - offset;
  }
  const out = new Date(utcMs);
  return Number.isNaN(out.getTime()) ? null : out.toISOString();
}

/**
 * @param {unknown} value
 * @param {{ assumeTimeZone?: string }} [opts]
 * @returns {string | null}
 */
export function toIsoTime(value, opts = {}) {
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
    if (/Z$|[+-]\d{2}:?\d{2}$/.test(trimmed)) {
      const d = new Date(trimmed);
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    }
    if (opts.assumeTimeZone) {
      const zoned = naiveTimeInZoneToIso(trimmed, opts.assumeTimeZone);
      if (zoned) return zoned;
    }
    // Default for other naive Socrata timestamps: treat as UTC.
    const normalized = `${trimmed.replace(" ", "T")}Z`;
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
export function normalizeIncident(raw, opts = {}) {
  if (!raw || typeof raw !== "object") return null;

  const id = isNonEmptyString(raw.id) ? raw.id.trim() : null;
  const category = isNonEmptyString(raw.category) ? raw.category.trim().toLowerCase() : null;
  const type = isNonEmptyString(raw.type) ? raw.type.trim() : null;
  const time = toIsoTime(raw.time, opts);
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
