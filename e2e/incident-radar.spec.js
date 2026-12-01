import { expect, test } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const shotDir = path.resolve(__dirname, "../artifacts/screenshots");

test.describe("Incident Radar", () => {
  test("Seattle geolocation: map, markers from live data, filters", async ({ page, context }) => {
    await context.setGeolocation({ latitude: 47.61, longitude: -122.33 });
    await context.grantPermissions(["geolocation"]);

    await page.goto("./");
    await expect(page.getByRole("heading", { level: 1 }).or(page.locator(".brand"))).toContainText(
      "Incident Radar",
    );

    // Wait for refresh against Seattle Fire open data.
    await expect(page.locator("#status-banner")).toContainText(/Seattle|Monitoring|No live/i, {
      timeout: 60_000,
    });
    await expect(page.locator("#source-status .source-card.active").filter({ hasText: /Seattle Real Time Fire/i })).toBeVisible({
      timeout: 60_000,
    });

    // Markers or list items from live fetch (24h window usually has Seattle fire/EMS).
    await expect
      .poll(
        async () =>
          (await page.locator("#incident-list .incident-item").count()) +
          (await page.locator(".ir-marker").count()) +
          (await page.locator(".marker-cluster").count()),
        { timeout: 90_000 },
      )
      .toBeGreaterThan(0);

    await page.screenshot({ path: path.join(shotDir, "seattle-iphone-map.png"), fullPage: true });

    // Radius filter still usable.
    await page.locator('[data-radius="10"]').click();
    await expect(page.locator('[data-radius="10"]')).toHaveAttribute("aria-pressed", "true");
    await page.locator('[data-category="other"]').click();
    await expect(page.locator('[data-category="other"]')).toHaveAttribute("aria-pressed", "false");

    const first = page.locator("#incident-list .incident-item").first();
    if (await first.count()) {
      await first.click();
      await expect(page.locator("#detail-body")).toContainText(/Source:/i);
    }

    await page.screenshot({ path: path.join(shotDir, "seattle-iphone-filtered.png"), fullPage: true });
  });

  test("permission denied shows search fallback", async ({ browser }) => {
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
    await expect(page.locator("#status-banner")).toContainText(/permission denied|Search for a place/i, {
      timeout: 30_000,
    });
    await expect(page.locator("#search-panel")).toBeVisible();
    await page.screenshot({ path: path.join(shotDir, "permission-denied.png"), fullPage: true });
    await context.close();
  });

  test("uncovered location shows nearest metro suggestion", async ({ browser }) => {
    const context = await browser.newContext({
      ...iphoneContext(),
      geolocation: { latitude: 44.98, longitude: -93.27 }, // Minneapolis: no metro adapter
      permissions: ["geolocation"],
    });
    const page = await context.newPage();
    await page.goto("./");
    await expect(page.locator("#status-banner")).toContainText(/No live local police\/fire\/EMS/i, {
      timeout: 60_000,
    });
    await expect(page.locator("#status-banner")).toContainText(/Nearest covered metro/i);
    await page.screenshot({ path: path.join(shotDir, "uncovered-minneapolis.png"), fullPage: true });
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
