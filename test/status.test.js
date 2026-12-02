import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCoverageBanner,
  buildEmptyFeedMessage,
  formatRecordAge,
  locationInJurisdiction,
  TIME_WINDOW_HOURS,
} from "../src/status.js";

const montgomery = {
  meta: {
    id: "montgomery-md-cad",
    coverageLabel: "Montgomery County, MD (DC suburbs)",
    center: { lat: 39.15, lon: -77.2 },
    coverageRadiusMiles: 30,
    jurisdictionRadiusMiles: 16,
  },
};

const chicago = {
  meta: {
    id: "chicago-crimes",
    coverageLabel: "Chicago, IL",
    center: { lat: 41.88, lon: -87.63 },
    coverageRadiusMiles: 30,
  },
};

const dcMpd = {
  meta: {
    id: "dc-mpd-crime",
    coverageLabel: "Washington, DC",
    center: { lat: 38.9072, lon: -77.0369 },
    coverageRadiusMiles: 20,
    jurisdictionRadiusMiles: 10,
    categories: ["police"],
  },
};

describe("TIME_WINDOW_HOURS", () => {
  it("offers up to 7 and 30 days while keeping a sensible default of 24h", () => {
    assert.deepEqual(TIME_WINDOW_HOURS, [1, 6, 24, 168, 720]);
    assert.equal(TIME_WINDOW_HOURS.includes(24), true);
  });
});

describe("formatRecordAge", () => {
  it("formats multi-day staleness for source freshness copy", () => {
    const now = Date.parse("2026-12-01T12:00:00Z");
    const text = formatRecordAge("2026-11-23T00:00:00Z", now);
    assert.match(text, /newest record 8\.5 days ago/i);
  });

  it("formats hour-scale freshness", () => {
    const now = Date.parse("2026-12-01T16:00:00Z");
    const text = formatRecordAge("2026-12-01T04:00:00Z", now);
    assert.match(text, /newest record 12 hours ago/i);
  });
});

describe("locationInJurisdiction", () => {
  it("treats downtown DC as outside Montgomery County jurisdiction", () => {
    assert.equal(locationInJurisdiction(montgomery, 38.9072, -77.0369), false);
  });

  it("treats downtown DC as inside the DC MPD jurisdiction", () => {
    assert.equal(locationInJurisdiction(dcMpd, 38.9072, -77.0369), true);
  });
});

describe("buildCoverageBanner", () => {
  it("does not claim the user city is covered when only a nearby jurisdiction is active", () => {
    const banner = buildCoverageBanner({
      label: "Washington, DC",
      lat: 38.9072,
      lon: -77.0369,
      metros: [montgomery],
    });
    assert.match(banner, /Montgomery County, MD/i);
    assert.match(banner, /no open-data feed for .*Washington, DC|your location itself/i);
    assert.doesNotMatch(banner, /^Monitoring Montgomery County/i);
  });

  it("says Monitoring when an active source contains the user location", () => {
    const banner = buildCoverageBanner({
      label: "Washington, DC",
      lat: 38.9072,
      lon: -77.0369,
      metros: [montgomery, dcMpd],
    });
    assert.match(banner, /Monitoring Washington, DC/i);
    assert.doesNotMatch(banner, /near Washington, DC/i);
    assert.match(banner, /Active kinds here/i);
  });

  it("does not repeat the city when the coverage label already names it", () => {
    const seattle = {
      meta: {
        id: "seattle-fire",
        coverageLabel: "Seattle, WA",
        center: { lat: 47.61, lon: -122.33 },
        coverageRadiusMiles: 25,
        categories: ["fire", "ems"],
      },
    };
    const banner = buildCoverageBanner({
      label: "Seattle",
      lat: 47.61,
      lon: -122.33,
      metros: [seattle],
    });
    assert.equal(banner.startsWith("Monitoring Seattle, WA."), true);
    assert.doesNotMatch(banner, /near Seattle/i);
  });

  it("keeps the uncovered nearest-metro suggestion when nothing is active", () => {
    const banner = buildCoverageBanner({
      label: "New York, NY",
      lat: 40.7128,
      lon: -74.006,
      metros: [],
      nearest: { adapter: chicago, distanceMiles: 710 },
    });
    assert.match(banner, /No local open-data incident source/i);
    assert.match(banner, /Chicago, IL/i);
  });
});

describe("buildEmptyFeedMessage", () => {
  it("explains stale sources and offers widening the window", () => {
    const msg = buildEmptyFeedMessage({
      hours: 24,
      demoMode: false,
      sourceSummaries: [
        {
          name: "Chicago Crimes (current)",
          activeForLocation: true,
          inWindowCount: 0,
          newestRecordAt: "2026-11-23T00:00:00Z",
        },
      ],
      nowMs: Date.parse("2026-12-01T12:00:00Z"),
    });
    assert.match(msg, /nothing inside the selected 24 hour window/i);
    assert.match(msg, /newest record 8\.5 days ago/i);
    assert.match(msg, /7 day|30 day/i);
  });
});
