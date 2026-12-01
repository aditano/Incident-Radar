import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeIncident } from "../src/schema.js";
import { mapDcMpdFeature, dcMpdCrime } from "../src/sources/dc-mpd-crime.js";
import { mapPhillyRow, phillyCrime } from "../src/sources/philly-crime.js";
import { activeMetroAdapters, metroAdapters } from "../src/sources/registry.js";

describe("Philadelphia crime adapter mapping", () => {
  it("maps Carto SQL rows to police incidents with coordinates", () => {
    const incident = mapPhillyRow(
      {
        dc_key: "202614095746",
        dispatch_date_time: "2026-12-01T04:34:00Z",
        text_general_code: "Thefts",
        location_block: "2300 BLOCK DELANCEY PL",
        point_x: -75.1799837,
        point_y: 39.94812228,
      },
      phillyCrime.meta.name,
    );
    assert.ok(incident);
    assert.equal(incident.category, "police");
    assert.equal(incident.type, "Thefts");
    assert.equal(incident.lat, 39.94812228);
    assert.equal(incident.lon, -75.1799837);
    assert.equal(incident.source, phillyCrime.meta.name);
  });

  it("drops rows without coordinates", () => {
    assert.equal(
      mapPhillyRow(
        {
          dc_key: "1",
          dispatch_date_time: "2026-12-01T04:34:00Z",
          text_general_code: "Thefts",
        },
        phillyCrime.meta.name,
      ),
      null,
    );
  });
});

describe("DC MPD crime adapter mapping", () => {
  it("maps ArcGIS features to police incidents using lat/lon and report time", () => {
    const incident = mapDcMpdFeature(
      {
        attributes: {
          CCN: "26171763",
          REPORT_DAT: 1796098443000,
          OFFENSE: "THEFT/OTHER",
          METHOD: "OTHERS",
          BLOCK: "1800 - 2299 BLOCK OF NEW YORK AVENUE NE",
          LATITUDE: 38.9172864211,
          LONGITUDE: -76.9751125549,
          OBJECTID: 1066952025,
        },
      },
      dcMpdCrime.meta.name,
    );
    assert.ok(incident);
    assert.equal(incident.category, "police");
    assert.equal(incident.type, "THEFT/OTHER");
    assert.equal(incident.id, "dc-mpd:26171763");
    assert.ok(incident.time.startsWith("2026-12-01"));
  });

  it("normalizeIncident accepts the mapped shape", () => {
    const incident = mapDcMpdFeature(
      {
        attributes: {
          CCN: "26171841",
          REPORT_DAT: 1796093785000,
          OFFENSE: "THEFT/OTHER",
          BLOCK: "1100 - 1199 BLOCK OF NEW YORK AVENUE NW",
          LATITUDE: 38.9009229772,
          LONGITUDE: -77.0275514697,
        },
      },
      dcMpdCrime.meta.name,
    );
    assert.ok(normalizeIncident(incident));
  });
});

describe("registry coverage for PHL and DC", () => {
  it("registers Philadelphia and DC metro adapters", () => {
    const ids = metroAdapters.map((a) => a.meta.id);
    assert.ok(ids.includes("philly-crime"));
    assert.ok(ids.includes("dc-mpd-crime"));
  });

  it("activates PHL near Center City and DC MPD downtown", () => {
    const phl = activeMetroAdapters(39.9526, -75.1652);
    assert.ok(phl.some((a) => a.meta.id === "philly-crime"));
    const dc = activeMetroAdapters(38.9072, -77.0369);
    assert.ok(dc.some((a) => a.meta.id === "dc-mpd-crime"));
  });
});
