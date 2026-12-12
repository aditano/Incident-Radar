import { distanceMiles } from "../geo.js";
import { austinFire } from "./austin-fire.js";
import { chicagoCrimes } from "./chicago-crimes.js";
import { cincinnatiPolice } from "./cincinnati-police.js";
import { dcMpdCrime } from "./dc-mpd-crime.js";
import { montgomeryMdCad } from "./montgomery-md.js";
import { nolaCfs } from "./nola-cfs.js";
import { nwsAlerts } from "./nws-alerts.js";
import { phillyCrime } from "./philly-crime.js";
import { pittsburgh311 } from "./pittsburgh-311.js";
import { seattleFire } from "./seattle-fire.js";
import { usgsQuakes } from "./usgs-quakes.js";

/** @type {import('../types.js').SourceAdapter[]} */
export const adapters = [
  seattleFire,
  montgomeryMdCad,
  phillyCrime,
  dcMpdCrime,
  nolaCfs,
  austinFire,
  chicagoCrimes,
  cincinnatiPolice,
  pittsburgh311,
  nwsAlerts,
  usgsQuakes,
];

/**
 * One-click city shortcuts for first load without geolocation.
 * Coordinates match adapter meta centers verified in this repo.
 */
export const CITY_SHORTCUTS = Object.freeze([
  {
    id: "seattle",
    label: "Seattle",
    lat: seattleFire.meta.center.lat,
    lon: seattleFire.meta.center.lon,
    kind: "Fire / EMS",
  },
  {
    id: "austin",
    label: "Austin",
    lat: austinFire.meta.center.lat,
    lon: austinFire.meta.center.lon,
    kind: "Fire / EMS",
  },
  {
    id: "philadelphia",
    label: "Philadelphia",
    lat: phillyCrime.meta.center.lat,
    lon: phillyCrime.meta.center.lon,
    kind: "Crime / police",
  },
  {
    id: "dc",
    label: "Washington, DC",
    lat: dcMpdCrime.meta.center.lat,
    lon: dcMpdCrime.meta.center.lon,
    kind: "Crime / police",
  },
  {
    id: "pittsburgh",
    label: "Pittsburgh",
    lat: pittsburgh311.meta.center.lat,
    lon: pittsburgh311.meta.center.lon,
    kind: "311 / civic",
  },
]);

/**
 * Local / metro sources used for "nearest covered area" suggestions.
 * Nationwide feeds are excluded so we do not claim the whole country is covered.
 */
export const metroAdapters = adapters.filter(
  (a) => a.meta.id !== "nws-alerts" && a.meta.id !== "usgs-quakes",
);

/**
 * @param {number} lat
 * @param {number} lon
 */
export function findNearestMetro(lat, lon) {
  let best = null;
  let bestDist = Infinity;
  for (const adapter of metroAdapters) {
    const d = distanceMiles(lat, lon, adapter.meta.center.lat, adapter.meta.center.lon);
    if (d < bestDist) {
      bestDist = d;
      best = { adapter, distanceMiles: d };
    }
  }
  return best;
}

/**
 * @param {number} lat
 * @param {number} lon
 */
export function activeMetroAdapters(lat, lon) {
  return metroAdapters.filter(
    (a) => distanceMiles(lat, lon, a.meta.center.lat, a.meta.center.lon) <= a.meta.coverageRadiusMiles,
  );
}
