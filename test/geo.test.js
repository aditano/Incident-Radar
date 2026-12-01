import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatGeocodeLabel } from "../src/geo.js";

describe("formatGeocodeLabel", () => {
  it("includes admin2/county and admin1 so identical place names disambiguate", () => {
    const allegheny = formatGeocodeLabel({
      name: "Bryn Mawr",
      admin1: "Pennsylvania",
      admin2: "Allegheny County",
      country_code: "US",
    });
    const montgomery = formatGeocodeLabel({
      name: "Bryn Mawr",
      admin1: "Pennsylvania",
      admin2: "Montgomery County",
      country_code: "US",
    });
    assert.equal(allegheny, "Bryn Mawr, Allegheny County, Pennsylvania, US");
    assert.equal(montgomery, "Bryn Mawr, Montgomery County, Pennsylvania, US");
    assert.notEqual(allegheny, montgomery);
  });

  it("omits missing admin fields without leaving empty segments", () => {
    assert.equal(
      formatGeocodeLabel({ name: "Seattle", admin1: "Washington", country_code: "US" }),
      "Seattle, Washington, US",
    );
  });
});
