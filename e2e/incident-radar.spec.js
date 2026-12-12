import { expect, test } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const shotDir = path.resolve(__dirname, "../docs/screenshots");

async function shot(page, name) {
  await page.screenshot({
    path: path.join(shotDir, name),
    fullPage: true,
    type: "jpeg",
    quality: 52,
  });
}

async function openAt(browser, { latitude, longitude }) {
  const context = await browser.newContext({
    ...iphoneContext(),
    geolocation: { latitude, longitude },
    permissions: ["geolocation"],
  });
  const page = await context.newPage();
  await page.goto("./");
  return { context, page };
}

test.describe("Incident Radar", () => {
  test("Seattle geolocation: map, markers from open data, filters", async ({ page, context }) => {
    await context.setGeolocation({ latitude: 47.61, longitude: -122.33 });
    await context.grantPermissions(["geolocation"]);

    await page.goto("./");
    await expect(page.getByRole("heading", { level: 1 }).or(page.locator(".brand"))).toContainText(
      "Incident Radar",
    );

    await expect(page.locator("#status-banner")).toContainText(/Monitoring Seattle, WA|Active kinds/i, {
      timeout: 60_000,
    });
    await expect(page.locator("#status-banner")).not.toContainText(/near Seattle/i);
    await expect(page.locator("#source-status .source-card.active").filter({ hasText: /Seattle Real Time Fire/i })).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.locator("#source-status .freshness").first()).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("#source-status .freshness").first()).toContainText(/hour|minute|less than/i);

    await expect
      .poll(
        async () =>
          (await page.locator("#incident-list .incident-item").count()) +
          (await page.locator(".ir-marker").count()) +
          (await page.locator(".marker-cluster").count()),
        { timeout: 90_000 },
      )
      .toBeGreaterThan(0);

    await shot(page, "seattle-iphone-map.jpg");

    await page.locator('[data-radius="10"]').click();
    await expect(page.locator('[data-radius="10"]')).toHaveAttribute("aria-pressed", "true");
    await page.locator('[data-category="other"]').click();
    await expect(page.locator('[data-category="other"]')).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator('[data-hours="168"]')).toBeVisible();
    await expect(page.locator('[data-hours="720"]')).toBeVisible();

    const first = page.locator("#incident-list .incident-item").first();
    if (await first.count()) {
      await first.click();
      await expect(page.locator("#detail-body")).toContainText(/Source:/i);
    }

    await shot(page, "seattle-iphone-filtered.jpg");
  });

  test("Philadelphia activates Part I/II crime source", async ({ browser }) => {
    const { context, page } = await openAt(browser, { latitude: 39.9526, longitude: -75.1652 });
    await expect(page.locator("#status-banner")).toContainText(/Philadelphia|Monitoring/i, {
      timeout: 60_000,
    });
    await expect(
      page.locator("#source-status .source-card.active").filter({ hasText: /Philadelphia Part I\/II/i }),
    ).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("#source-status .freshness").filter({ hasText: /newest record/i }).first()).toBeVisible();
    await shot(page, "philadelphia-iphone.jpg");
    await context.close();
  });

  test("Washington DC uses DC MPD feed and stays honest about Montgomery County", async ({ browser }) => {
    const { context, page } = await openAt(browser, { latitude: 38.9072, longitude: -77.0369 });
    await expect(page.locator("#status-banner")).toContainText(/Washington, DC|Monitoring/i, {
      timeout: 60_000,
    });
    await expect(
      page.locator("#source-status .source-card.active").filter({ hasText: /DC MPD Crime Incidents/i }),
    ).toBeVisible({ timeout: 60_000 });
    const banner = await page.locator("#status-banner").innerText();
    // Must not imply Montgomery County alone is "your" DC coverage without naming DC feed.
    expect(banner.toLowerCase()).toMatch(/washington, dc/);
    await shot(page, "washington-dc-iphone.jpg");
    await context.close();
  });

  test("Bryn Mawr search lists counties and can pick Main Line", async ({ browser }) => {
    const context = await browser.newContext({
      ...iphoneContext(),
      geolocation: { latitude: 39.95, longitude: -75.16 },
      permissions: [],
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      navigator.geolocation.getCurrentPosition = (_ok, err) => {
        err({ code: 1, PERMISSION_DENIED: 1, message: "denied" });
      };
    });
    await page.goto("./");
    await expect(page.locator("#search-panel")).toBeVisible({ timeout: 30_000 });
    await page.locator("#place-query").fill("Bryn Mawr, PA");
    await page.locator("#btn-search").click();
    await expect(page.locator("#search-results .search-result").first()).toBeVisible({ timeout: 30_000 });
    const labels = await page.locator("#search-results .search-result").allTextContents();
    expect(labels.some((t) => /Allegheny County/i.test(t))).toBeTruthy();
    expect(labels.some((t) => /Montgomery County/i.test(t))).toBeTruthy();
    await shot(page, "bryn-mawr-search.jpg");
    const mainLine = page.locator("#search-results .search-result").filter({ hasText: /Montgomery County/i }).first();
    await mainLine.click();
    await expect(page.locator("#status-banner")).toContainText(/Bryn Mawr|Philadelphia|Monitoring|No open-data feed/i, {
      timeout: 60_000,
    });
    await context.close();
  });

  test("Chicago shows freshness and widen option when 24h window is empty", async ({ browser }) => {
    const { context, page } = await openAt(browser, { latitude: 41.8781, longitude: -87.6298 });
    await expect(page.locator("#status-banner")).toContainText(/Chicago|Monitoring/i, { timeout: 60_000 });
    await expect(
      page.locator("#source-status .source-card.active").filter({ hasText: /Chicago Crimes/i }),
    ).toBeVisible({ timeout: 60_000 });
    await expect(
      page
        .locator("#source-status .source-card.active")
        .filter({ hasText: /Chicago Crimes/i })
        .locator(".freshness"),
    ).toContainText(/newest record/i, { timeout: 60_000 });

    // Hide nationwide "other" (NWS/USGS) so the empty local crime window is visible.
    await page.locator('[data-category="other"]').click();
    await expect(page.locator('[data-category="other"]')).toHaveAttribute("aria-pressed", "false");

    const empty = page.locator("#incident-list .empty");
    await expect(empty).toBeVisible({ timeout: 90_000 });
    await expect(empty).toContainText(/newest record|Widen to 7 days|nothing inside the selected/i);
    await shot(page, "chicago-freshness.jpg");

    const widenBtn = page.getByRole("button", { name: /Widen to (7|30) days/i });
    await expect(widenBtn).toBeVisible();
    const label = await widenBtn.innerText();
    await widenBtn.click();
    if (/30/.test(label)) {
      await expect(page.locator('[data-hours="720"]')).toHaveAttribute("aria-pressed", "true");
    } else {
      await expect(page.locator('[data-hours="168"]')).toHaveAttribute("aria-pressed", "true");
    }
    await context.close();
  });

  test("Boston and New York banners stay honest", async ({ browser }) => {
    {
      const { context, page } = await openAt(browser, { latitude: 42.3601, longitude: -71.0589 });
      await expect(page.locator("#status-banner")).toContainText(/No local open-data incident source|Nearest covered metro/i, {
        timeout: 60_000,
      });
      await shot(page, "boston-iphone.jpg");
      await context.close();
    }
    {
      const { context, page } = await openAt(browser, { latitude: 40.7128, longitude: -74.006 });
      await expect(page.locator("#status-banner")).toContainText(/No local open-data incident source/i, {
        timeout: 60_000,
      });
      await expect(page.locator("#status-banner")).toContainText(/Nearest covered metro/i);
      await shot(page, "new-york-uncovered.jpg");
      await context.close();
    }
  });

  test("permission denied shows search, city chips, and no Search place toggle", async ({ browser }) => {
    const context = await browser.newContext({
      ...iphoneContext(),
      geolocation: { latitude: 47.61, longitude: -122.33 },
      permissions: [],
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      navigator.geolocation.getCurrentPosition = (_ok, err) => {
        err({ code: 1, PERMISSION_DENIED: 1, message: "denied" });
      };
    });
    await page.goto("./");
    await expect(page.locator("#status-banner")).toContainText(/permission denied|covered city|Demo mode/i, {
      timeout: 30_000,
    });
    await expect(page.locator("#search-panel")).toBeVisible();
    await expect(page.locator("#btn-search-toggle")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Search place" })).toHaveCount(0);
    await expect(page.locator("#city-chips .city-chip")).toHaveCount(5);
    await expect(page.locator("#source-status")).toContainText(/No area selected yet|covered city/i);
    await shot(page, "permission-denied.jpg");
    await context.close();
  });

  test("city chip loads a real Seattle feed without geolocation", async ({ browser }) => {
    const context = await browser.newContext({
      ...iphoneContext(),
      permissions: [],
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      navigator.geolocation.getCurrentPosition = (_ok, err) => {
        err({ code: 1, PERMISSION_DENIED: 1, message: "denied" });
      };
    });
    await page.goto("./");
    await page.locator('#city-chips [data-city="seattle"]').click();
    await expect(page.locator("#status-banner")).toContainText(/Monitoring Seattle, WA\./i, {
      timeout: 60_000,
    });
    await expect(page.locator("#status-banner")).not.toContainText(/near Seattle/i);
    await expect(page.locator("#city-chips")).toBeVisible();
    await expect(page.locator('#city-chips [data-city="seattle"]')).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.locator("#source-status .source-card.active").filter({ hasText: /Seattle Real Time Fire/i }),
    ).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("#source-status .source-card.active").filter({ hasText: /Kinds: fire, ems/i })).toBeVisible();
    await expect(page.locator("#source-status .freshness").first()).toBeVisible();
    await expect(page.locator(".map-legend")).toContainText(/Selected location/i);
    await context.close();
  });

  test("city chip loads a real Pittsburgh 311 feed without geolocation", async ({ browser }) => {
    const context = await browser.newContext({
      ...iphoneContext(),
      permissions: [],
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      navigator.geolocation.getCurrentPosition = (_ok, err) => {
        err({ code: 1, PERMISSION_DENIED: 1, message: "denied" });
      };
    });
    await page.goto("./");
    await page.locator('#city-chips [data-city="pittsburgh"]').click();
    await expect(page.locator("#status-banner")).toContainText(/Monitoring Pittsburgh, PA\./i, {
      timeout: 60_000,
    });
    await expect(page.locator('#city-chips [data-city="pittsburgh"]')).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.locator("#source-status .source-card.active").filter({ hasText: /Pittsburgh 311/i }),
    ).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("#source-status .source-card.active").filter({ hasText: /Kinds: other, police/i })).toBeVisible();
    await expect(page.locator("#source-status .freshness").first()).toBeVisible();
    await shot(page, "pittsburgh-iphone.jpg");
    await context.close();
  });

  test("uncovered location shows nearest metro suggestion", async ({ browser }) => {
    const { context, page } = await openAt(browser, { latitude: 44.98, longitude: -93.27 });
    await expect(page.locator("#status-banner")).toContainText(/No local open-data incident source/i, {
      timeout: 60_000,
    });
    await expect(page.locator("#status-banner")).toContainText(/Nearest covered metro/i);
    await shot(page, "uncovered-minneapolis.jpg");
    await context.close();
  });
});

function iphoneContext() {
  return {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1",
  };
}
