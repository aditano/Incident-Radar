import { distanceMiles } from "./geo.js";

/** Selectable time windows in hours. Default in the UI is 24. */
export const TIME_WINDOW_HOURS = Object.freeze([1, 6, 24, 168, 720]);

/**
 * @param {import('./types.js').SourceAdapter} adapter
 * @param {number} lat
 * @param {number} lon
 */
export function locationInJurisdiction(adapter, lat, lon) {
  const radius =
    adapter.meta.jurisdictionRadiusMiles != null
      ? adapter.meta.jurisdictionRadiusMiles
      : adapter.meta.coverageRadiusMiles;
  return distanceMiles(lat, lon, adapter.meta.center.lat, adapter.meta.center.lon) <= radius;
}

/**
 * @param {string | null | undefined} iso
 * @param {number} [nowMs]
 */
export function formatRecordAge(iso, nowMs = Date.now()) {
  if (!iso) return "newest record age unknown";
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "newest record age unknown";
  const hours = (nowMs - then) / 3600_000;
  if (hours < 0) return "newest record age unknown";
  if (hours < 1) return "newest record less than 1 hour ago";
  if (hours < 48) {
    const rounded = Math.round(hours * 10) / 10;
    return `newest record ${rounded} hour${rounded === 1 ? "" : "s"} ago`;
  }
  const days = Math.round((hours / 24) * 10) / 10;
  return `newest record ${days} day${days === 1 ? "" : "s"} ago`;
}

/**
 * @param {object} opts
 * @param {string | null} opts.label
 * @param {number} opts.lat
 * @param {number} opts.lon
 * @param {import('./types.js').SourceAdapter[]} opts.metros
 * @param {{ adapter: import('./types.js').SourceAdapter, distanceMiles: number } | null} [opts.nearest]
 */
export function buildCoverageBanner({ label, lat, lon, metros, nearest = null }) {
  const place = label || "your location";
  if (!metros.length) {
    const nearestText = nearest
      ? ` Nearest covered metro: ${nearest.adapter.meta.coverageLabel} (about ${Math.round(nearest.distanceMiles)} mi).`
      : "";
    return `No local open-data incident source for your area yet.${nearestText} Nationwide weather and earthquake feeds may still appear.`;
  }

  const containing = metros.filter((a) => locationInJurisdiction(a, lat, lon));
  const nearbyOnly = metros.filter((a) => !locationInJurisdiction(a, lat, lon));

  if (containing.length) {
    const labels = containing.map((m) => m.meta.coverageLabel).join(", ");
    const kinds = containing
      .map((m) => (m.meta.categories || []).join("/"))
      .filter(Boolean)
      .join(", ");
    const placeKey = String(place).toLowerCase();
    const labelsCoverPlace = containing.some((m) => {
      const coverage = String(m.meta.coverageLabel || "").toLowerCase();
      return (
        placeKey === coverage ||
        coverage.startsWith(placeKey + ",") ||
        coverage.startsWith(placeKey + " ") ||
        placeKey.startsWith(coverage.split(",")[0].trim())
      );
    });
    let text = labelsCoverPlace
      ? `Monitoring ${labels}.`
      : `Monitoring ${labels} for ${place}.`;
    if (kinds) text += ` Active kinds here: ${kinds}.`;
    if (nearbyOnly.length) {
      text += ` Also showing nearby jurisdiction data for ${nearbyOnly.map((m) => m.meta.coverageLabel).join(", ")}.`;
    }
    return text;
  }

  const nearbyLabels = nearbyOnly.map((m) => m.meta.coverageLabel).join(", ");
  return `No open-data feed for ${place} itself. Showing data for ${nearbyLabels} (that jurisdiction only, not your city). Nationwide weather and earthquake feeds may still appear.`;
}

/**
 * @param {object} opts
 * @param {number} opts.hours
 * @param {boolean} opts.demoMode
 * @param {{ name: string, activeForLocation: boolean, inWindowCount: number, newestRecordAt?: string | null }[]} opts.sourceSummaries
 * @param {number} [opts.nowMs]
 */
export function buildEmptyFeedMessage({ hours, demoMode, sourceSummaries, nowMs = Date.now() }) {
  if (demoMode) return "No demo incidents in the current filters.";

  const staleActives = sourceSummaries.filter(
    (s) => s.activeForLocation && s.inWindowCount === 0 && s.newestRecordAt,
  );
  if (!staleActives.length) {
    return "No incidents in this radius and time window from active sources.";
  }

  const details = staleActives
    .map((s) => `${s.name}: ${formatRecordAge(s.newestRecordAt, nowMs)}`)
    .join(". ");

  const widen =
    hours < 168
      ? " Try the 7 day or 30 day time window."
      : hours < 720
        ? " Try the 30 day time window."
        : "";

  return `Active sources have nothing inside the selected ${formatHoursLabel(hours)} window. ${details}.${widen}`;
}

/**
 * @param {number} hours
 */
export function formatHoursLabel(hours) {
  if (hours % 24 === 0 && hours >= 48) {
    const days = hours / 24;
    return `${days} day`;
  }
  return `${hours} hour`;
}

/**
 * Newest incident timestamp among a list, or null.
 * @param {{ time: string }[]} incidents
 */
export function newestIncidentTime(incidents) {
  let newest = null;
  for (const incident of incidents || []) {
    if (!incident?.time) continue;
    if (!newest || Date.parse(incident.time) > Date.parse(newest)) newest = incident.time;
  }
  return newest;
}
