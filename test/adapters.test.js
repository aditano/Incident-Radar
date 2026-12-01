import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classifyFireEms } from "../src/sources/http.js";
import { normalizeIncident } from "../src/schema.js";
import { activeMetroAdapters, findNearestMetro, metroAdapters } from "../src/sources/registry.js";
import { seattleFire } from "../src/sources/seattle-fire.js";

describe("adapter helpers", () => {
  it("classifies fire vs ems call types", () => {
    assert.equal(classifyFireEms("Aid Response"), "ems");
    assert.equal(classifyFireEms("Medic Response"), "ems");
    assert.equal(classifyFireEms("Auto Fire Alarm"), "fire");
    assert.equal(classifyFireEms("Structure Fire"), "fire");
  });

  it("exposes metro adapters with coverage centers", () => {
    assert.ok(metroAdapters.length >= 4);
    for (const a of metroAdapters) {
      assert.ok(a.meta.center.lat);
      assert.ok(a.meta.coverageRadiusMiles > 0);
    }
  });

  it("finds Seattle coverage and nearest metro from afar", () => {
    const active = activeMetroAdapters(47.61, -122.33);
    assert.ok(active.some((a) => a.meta.id === "seattle-fire"));
    const nearest = findNearestMetro(40.0, -105.0);
    assert.ok(nearest.adapter);
    assert.ok(nearest.distanceMiles > 0);
  });

  it("maps Seattle fire rows into schema", () => {
    const incident = normalizeIncident({
      id: `seattle-fire:F1`,
      category: classifyFireEms("Aid Response"),
      type: "Aid Response",
      time: "2026-12-01T01:00:00.000",
      lat: "47.73",
      lon: "-122.34",
      address: "14115 Aurora Ave N",
      source: seattleFire.meta.name,
      url: "https://data.seattle.gov/resource/kzjm-xkqj.json",
      status: null,
    });
    assert.equal(incident.category, "ems");
    assert.equal(incident.source, seattleFire.meta.name);
  });
});
