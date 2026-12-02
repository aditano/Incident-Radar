import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { naiveTimeInZoneToIso, normalizeIncident, normalizeMany, toIsoTime } from "../src/schema.js";

describe("normalizeIncident", () => {
  it("accepts a valid incident", () => {
    const incident = normalizeIncident({
      id: "x1",
      category: "fire",
      type: "Alarm",
      time: "2026-12-01T12:00:00.000Z",
      lat: 47.6,
      lon: -122.3,
      address: "1 Main",
      source: "Test",
      url: "https://example.com",
      status: "Active",
    });
    assert.equal(incident.id, "x1");
    assert.equal(incident.category, "fire");
    assert.equal(incident.lat, 47.6);
  });

  it("rejects missing coordinates and bad categories", () => {
    assert.equal(
      normalizeIncident({
        id: "x",
        category: "police",
        type: "Call",
        time: "2026-12-01T12:00:00Z",
        source: "Test",
      }),
      null,
    );
    assert.equal(
      normalizeIncident({
        id: "x",
        category: "traffic",
        type: "Call",
        time: "2026-12-01T12:00:00Z",
        lat: 1,
        lon: 2,
        source: "Test",
      }),
      null,
    );
  });

  it("normalizes numeric strings and naive timestamps", () => {
    const incident = normalizeIncident({
      id: "nola:1",
      category: "EMS",
      type: "Aid",
      time: "2026-12-01T08:15:00.000",
      lat: "29.95",
      lon: "-90.07",
      source: "NOPD",
    });
    assert.equal(incident.category, "ems");
    assert.equal(incident.lat, 29.95);
    assert.ok(incident.time.endsWith("Z"));
  });

  it("normalizeMany filters invalid rows", () => {
    const rows = normalizeMany([
      {
        id: "1",
        category: "police",
        type: "A",
        time: "2026-12-01T00:00:00Z",
        lat: 1,
        lon: 2,
        source: "S",
      },
      { id: "bad" },
    ]);
    assert.equal(rows.length, 1);
  });
});

describe("toIsoTime", () => {
  it("handles epoch milliseconds", () => {
    const iso = toIsoTime(1_700_000_000_000);
    assert.equal(iso, new Date(1_700_000_000_000).toISOString());
  });

  it("keeps explicit Z timestamps unchanged in absolute time", () => {
    assert.equal(toIsoTime("2026-12-02T20:16:52.000Z"), "2026-12-02T20:16:52.000Z");
  });

  it("interprets Seattle naive Socrata times as America/Los_Angeles", () => {
    const iso = toIsoTime("2026-12-02T12:28:00.000", { assumeTimeZone: "America/Los_Angeles" });
    assert.equal(iso, "2026-12-02T20:28:00.000Z");
    const wrongUtc = toIsoTime("2026-12-02T12:28:00.000");
    assert.equal(wrongUtc, "2026-12-02T12:28:00.000Z");
  });
});

describe("naiveTimeInZoneToIso", () => {
  it("converts Pacific standard wall time to UTC", () => {
    assert.equal(naiveTimeInZoneToIso("2026-12-02T12:28:00.000", "America/Los_Angeles"), "2026-12-02T20:28:00.000Z");
  });
});
