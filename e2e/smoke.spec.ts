import { expect, test } from "@playwright/test";
import { APP_VERSION_TAG } from "../src/lib/versioning";

test("health endpoint responds with ok", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.ok()).toBe(true);
  const body: unknown = await response.json();
  expect(body).toEqual({
    status: "ok",
    service: "mal-pairwise-ranker",
  });
});

test("landing page displays title, discreet version badge, and Connect to MAL CTA", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /MAL Pairwise Ranker/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /Connect to MAL/i })).toBeVisible();
  const versionBadge = page.getByTestId("navbar-app-version");
  await expect(versionBadge).toBeVisible();
  await expect(versionBadge).toHaveText(APP_VERSION_TAG);
  await expect(page.getByText(/zero-cost/i)).toHaveCount(0);
});

test("signed-out /about navbar shows version badge next to brand name without overflow on mobile & desktop", async ({
  page,
}) => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
    { width: 360, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/about");
    await page.evaluate(() => document.fonts.ready);

    const brandLink = page.locator("header").getByRole("link", { name: /MAL Ranker/i });
    const versionBadge = page.getByTestId("navbar-app-version");
    await expect(brandLink).toBeVisible();
    await expect(versionBadge).toBeVisible();
    await expect(versionBadge).toHaveText(APP_VERSION_TAG);

    const brandBox = (await brandLink.boundingBox())!;
    const versionBox = (await versionBadge.boundingBox())!;
    expect(versionBox.x).toBeGreaterThanOrEqual(brandBox.x + brandBox.width - 1);
    expect(versionBox.height).toBeLessThanOrEqual(24);
    expect(versionBox.x + versionBox.width).toBeLessThanOrEqual(viewport.width);

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(viewport.width + 1);
  }
});
