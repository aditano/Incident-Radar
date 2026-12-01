import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  dedupeById,
  filterByCategory,
  filterByRadius,
  filterByTime,
  sortByTimeDesc,
} from "../src/filters.js";
import { distanceMiles, roundCoord } from "../src/geo.js";

const base = {
  address: null,
  source: "t",
  url: null,
  status: null,
};

describe("distance and radius filtering", () => {
  it("computes haversine miles roughly", () => {
    // Downtown Seattle to roughly Ballard-ish ~4-5 miles ballpark check via known short hop
    const d = distanceMiles(47.61, -122.33, 47.62, -122.33);
    assert.ok(d > 0.6 && d < 0.8);
  });

  it("filters by radius", () => {
    const incidents = [
      { ...base, id: "near", category: "fire", type: "A", time: "2026-12-01T00:00:00Z", lat: 47.61, lon: -122.33 },
      { ...base, id: "far", category: "fire", type: "B", time: "2026-12-01T00:00:00Z", lat: 48.5, lon: -122.33 },
    ];
    const kept = filterByRadius(incidents, { lat: 47.61, lon: -122.33, radiusMiles: 5 });
    assert.deepEqual(
      kept.map((i) => i.id),
      ["near"],
    );
  });

  it("rounds coordinates for privacy", () => {
    assert.equal(roundCoord(47.60621, 2), 47.61);
  });
});

describe("time and category filtering", () => {
  it("keeps incidents inside the time window", () => {
    const now = Date.parse("2026-12-01T12:00:00Z");
    const incidents = [
      { ...base, id: "new", category: "police", type: "A", time: "2026-12-01T11:00:00Z", lat: 1, lon: 1 },
      { ...base, id: "old", category: "police", type: "B", time: "2026-11-30T01:00:00Z", lat: 1, lon: 1 },
    ];
    const kept = filterByTime(incidents, { sinceMs: now - 6 * 3600_000, untilMs: now });
    assert.deepEqual(
      kept.map((i) => i.id),
      ["new"],
    );
  });

  it("filters categories and sorts newest first", () => {
    const incidents = [
      { ...base, id: "1", category: "fire", type: "A", time: "2026-12-01T01:00:00Z", lat: 1, lon: 1 },
      { ...base, id: "2", category: "police", type: "B", time: "2026-12-01T03:00:00Z", lat: 1, lon: 1 },
      { ...base, id: "3", category: "ems", type: "C", time: "2026-12-01T02:00:00Z", lat: 1, lon: 1 },
    ];
    const filtered = filterByCategory(incidents, ["fire", "ems"]);
    assert.deepEqual(
      sortByTimeDesc(filtered).map((i) => i.id),
      ["3", "1"],
    );
  });

  it("dedupes by id", () => {
    const incidents = [
      { ...base, id: "a", category: "other", type: "A", time: "2026-12-01T01:00:00Z", lat: 1, lon: 1 },
      { ...base, id: "a", category: "other", type: "A", time: "2026-12-01T01:00:00Z", lat: 1, lon: 1 },
    ];
    assert.equal(dedupeById(incidents).length, 1);
  });
});
