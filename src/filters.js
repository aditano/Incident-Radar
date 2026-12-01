import { distanceMiles } from "./geo.js";

/**
 * @param {import('./types.js').Incident[]} incidents
 * @param {{ lat: number, lon: number, radiusMiles: number }} opts
 */
export function filterByRadius(incidents, { lat, lon, radiusMiles }) {
  return incidents.filter((inc) => distanceMiles(lat, lon, inc.lat, inc.lon) <= radiusMiles);
}

/**
 * @param {import('./types.js').Incident[]} incidents
 * @param {{ sinceMs: number, untilMs?: number }} opts
 */
export function filterByTime(incidents, { sinceMs, untilMs = Date.now() }) {
  return incidents.filter((inc) => {
    const t = Date.parse(inc.time);
    if (Number.isNaN(t)) return false;
    return t >= sinceMs && t <= untilMs;
  });
}

/**
 * @param {import('./types.js').Incident[]} incidents
 * @param {Set<string> | string[]} categories
 */
export function filterByCategory(incidents, categories) {
  const set = categories instanceof Set ? categories : new Set(categories);
  return incidents.filter((inc) => set.has(inc.category));
}

/**
 * Deduplicate by id, keeping the first occurrence.
 * @param {import('./types.js').Incident[]} incidents
 */
export function dedupeById(incidents) {
  const seen = new Set();
  const out = [];
  for (const inc of incidents) {
    if (seen.has(inc.id)) continue;
    seen.add(inc.id);
    out.push(inc);
  }
  return out;
}

/**
 * Sort newest first.
 * @param {import('./types.js').Incident[]} incidents
 */
export function sortByTimeDesc(incidents) {
  return [...incidents].sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
}
