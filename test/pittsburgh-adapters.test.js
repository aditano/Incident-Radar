import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bboxFromCenter, distanceMiles } from "../src/geo.js";
import { normalizeIncident } from "../src/schema.js";
import {
  classifyPittsburgh311Subject,
  mapPittsburgh311Row,
  pittsburgh311,
} from "../src/sources/pittsburgh-311.js";
import { activeMetroAdapters, CITY_SHORTCUTS, metroAdapters } from "../src/sources/registry.js";

const PGH = { lat: 40.4406, lon: -79.9959 };

describe("Pittsburgh 311 adapter mapping", () => {
  it("maps WPRDC CKAN rows to normalized incidents with coordinates", () => {
    const incident = mapPittsburgh311Row(
      {
        unique_id: "26-00123159-26",
        case_number: "26-00123159",
        subject: "Refuse or Recycling Violations",
        status: "Open",
        created_date_utc: "2026-12-11T22:34:28",
        latitude: "40.42914",
        longitude: "-79.9819",
        neighborhood: "South Side Flats",
        street: "E CARSON ST",
      },
      pittsburgh311.meta.name,
    );
    assert.ok(incident);
    assert.equal(incident.category, "other");
    assert.equal(incident.type, "Refuse or Recycling Violations");
    assert.equal(incident.lat, 40.42914);
    assert.equal(incident.lon, -79.9819);
    assert.equal(incident.id, "pittsburgh-311:26-00123159-26");
    assert.equal(incident.source, pittsburgh311.meta.name);
    assert.ok(incident.address.includes("South Side Flats"));
    assert.ok(normalizeIncident(incident));
  });

  it("classifies Police Concerns as police and drops rows without coordinates", () => {
    assert.equal(classifyPittsburgh311Subject("Police Concerns"), "police");
    assert.equal(classifyPittsburgh311Subject("Potholes"), "other");
    assert.equal(
      mapPittsburgh311Row(
        {
          unique_id: "1",
          case_number: "1",
          subject: "Potholes",
          created_date_utc: "2026-12-11T12:00:00",
        },
        pittsburgh311.meta.name,
      ),
      null,
    );
  });
});

describe("Pittsburgh region registration and bounds", () => {
  it("registers Pittsburgh metro adapter with City of Pittsburgh center", () => {
    const ids = metroAdapters.map((a) => a.meta.id);
    assert.ok(ids.includes("pittsburgh-311"));
    assert.equal(pittsburgh311.meta.coverageLabel, "Pittsburgh, PA");
    assert.ok(
      distanceMiles(
        pittsburgh311.meta.center.lat,
        pittsburgh311.meta.center.lon,
        PGH.lat,
        PGH.lon,
      ) < 2,
    );
    assert.ok(pittsburgh311.meta.coverageRadiusMiles >= 20);
    assert.ok(pittsburgh311.meta.jurisdictionRadiusMiles <= pittsburgh311.meta.coverageRadiusMiles);
  });

  it("activates Pittsburgh near Downtown and excludes far-away metros", () => {
    const downtown = activeMetroAdapters(PGH.lat, PGH.lon);
    assert.ok(downtown.some((a) => a.meta.id === "pittsburgh-311"));
    assert.ok(!downtown.some((a) => a.meta.id === "philly-crime"));

    const outside = activeMetroAdapters(41.5, -81.7); // Cleveland-ish, outside coverage
    assert.ok(!outside.some((a) => a.meta.id === "pittsburgh-311"));
  });

  it("includes Downtown Pittsburgh points inside a user radius bbox from the center", () => {
    const radiusMiles = 5;
    const bbox = bboxFromCenter(PGH.lat, PGH.lon, radiusMiles);
    const sampleLat = 40.42914;
    const sampleLon = -79.9819;
    assert.ok(sampleLat >= bbox.minLat && sampleLat <= bbox.maxLat);
    assert.ok(sampleLon >= bbox.minLon && sampleLon <= bbox.maxLon);
    assert.ok(distanceMiles(PGH.lat, PGH.lon, sampleLat, sampleLon) <= radiusMiles);
  });

  it("exposes a Pittsburgh city shortcut wired to adapter meta", () => {
    const shortcut = CITY_SHORTCUTS.find((c) => c.id === "pittsburgh");
    assert.ok(shortcut);
    assert.equal(shortcut.lat, pittsburgh311.meta.center.lat);
    assert.equal(shortcut.lon, pittsburgh311.meta.center.lon);
  });
});
