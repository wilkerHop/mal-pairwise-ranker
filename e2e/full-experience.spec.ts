import { expect, test } from "@playwright/test";

test("complete user experience: Endless Mode, Server-Side Top 5/Bottom 5 (+20) Pagination, Optimistic Flip + Floating Undo, Constellation, Profile, Core Tier guard, and Settings", async ({
  page,
}) => {
  const seedRes = await page.request.post("/api/test/seed", {
    data: {
      malUserId: 999004,
      malUsername: "e2e_journey",
      includeExtended: true,
      createBasicCollections: true,
      extraBulkRated8Count: 28,
    },
  });
  test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
  expect(seedRes.ok()).toBe(true);

  // 1. Endless Mode on "/": CTA prompt visible, pick a couple matchups, test Undo + sync
  await page.goto("/");
  await expect(page.getByTestId("endless-arena")).toBeVisible();
  await expect(page.getByTestId("arena-cta-prompt")).toBeVisible();
  await expect(page.getByTestId("card-left")).toBeVisible();
  await expect(page.getByTestId("card-right")).toBeVisible();

  await page.getByTestId("card-left").click();
  await expect(page.getByTestId("endless-undo-button")).toBeEnabled();
  await page.getByTestId("endless-undo-button").click();

  await page.getByTestId("card-left").click();
  await page.getByTestId("card-right").click();
  await expect(page.getByTestId("sync-status")).toHaveAttribute("data-sync-state", "saved");

  // 2. Global Rankings: verify % unique entries compared, Inspect entry, Optimistic Flip + Floating Undo Flip!
  await page.goto("/rankings");
  await expect(page.getByTestId("tier-8-coverage")).toBeVisible();

  const inspectBtn = page.locator('[data-testid^="inspect-entry-"]').first();
  await expect(inspectBtn).toBeVisible();
  await inspectBtn.click();

  const flipBtn = page.locator('[data-testid^="flip-tier-"]').first();
  await expect(flipBtn).toBeVisible();
  await flipBtn.click();

  // Floating Undo Flip toast appears instantaneously without scrolling
  await expect(page.getByTestId("undo-flip-banner")).toBeVisible();
  await page.getByTestId("undo-flip-button").click();
  await expect(page.getByTestId("undo-flip-banner")).toBeHidden();

  // 3. Collection Ranking Page (/collections/[id]): Server-side Top 5 + Bottom 5 + Load Next 20 Pagination!
  const listRes = await page.request.get("/api/collections");
  expect(listRes.ok()).toBe(true);
  const collections = (await listRes.json()) as {
    collections: Array<{ id: string; name: string; isBasicRating: boolean }>;
  };
  const rated8 = collections.collections.find((c) => c.name === "Rated 8");
  expect(rated8).toBeTruthy();

  // Built-in "Rated N" collection cannot be deleted (HTTP 403)
  const delRes = await page.request.delete(`/api/collections/${rated8!.id}`);
  expect(delRes.status()).toBe(403);

  await page.goto(`/collections/${rated8!.id}`);
  await expect(page.getByTestId("collection-pagination-bar")).toBeVisible();
  await expect(page.getByTestId("collection-pagination-bar")).toContainText(
    "22 middle entries collapsed (Top 5 • Bottom 5)"
  );
  // Initial SSR only renders Top 5 + Bottom 5 = 10 items (out of 32!)
  const initialRenderedCount = await page.locator('[data-testid^="ranked-item-"]').count();
  expect(initialRenderedCount).toBe(10);

  // First click on Show Next 20 -> fetches first 20 middle items from server (10 + 20 = 30 rendered, 2 left)
  await expect(page.getByTestId("collection-load-more-20")).toContainText("Show Next 20 (22 left)");
  await page.getByTestId("collection-load-more-20").click();
  await expect(page.locator('[data-testid^="ranked-item-"]')).toHaveCount(30);
  await expect(page.getByTestId("collection-load-more-20")).toContainText("Show Next 2 (2 left)");

  // Second click -> fetches remaining 2 middle items from server (32 total rendered)
  await page.getByTestId("collection-load-more-20").click();
  await expect(page.locator('[data-testid^="ranked-item-"]')).toHaveCount(32);
  await expect(page.getByTestId("collection-load-more-20")).toBeHidden();
  await expect(page.getByTestId("collection-pagination-bar")).toContainText("All 32 entries loaded");

  // Collapse back to Top 5 + Bottom 5
  await page.getByTestId("collection-collapse-middle").click();
  await expect(page.locator('[data-testid^="ranked-item-"]')).toHaveCount(10);

  // 4. Single-Collection Sort Page: Endless Mode button navigates back to "/"
  await page.goto(`/collections/${rated8!.id}/sort`);
  await expect(page.getByTestId("arena-cta-prompt")).toBeVisible();
  await expect(page.getByTestId("go-endless-button")).toBeVisible();
  await page.getByTestId("go-endless-button").click();
  await expect(page).toHaveURL("/");

  // 5. Constellation Graph: inspect star, optimistic flip, then Floating Undo Flip!
  await page.goto(`/collections/${rated8!.id}/constellation`);
  await expect(page.getByTestId("constellation-svg")).toBeVisible();
  const starNodes = page.locator('[data-testid^="constellation-node-"]');
  await starNodes.first().click();
  await expect(page.getByTestId("constellation-inspector")).toBeVisible();

  const constellationFlip = page.locator('[data-testid^="flip-constellation-"]').first();
  if ((await constellationFlip.count()) > 0) {
    await constellationFlip.click();
    await expect(page.getByTestId("undo-flip-button")).toBeVisible();
    await page.getByTestId("undo-flip-button").click();
    await expect(page.getByTestId("undo-flip-banner")).toBeHidden();
  }

  // 6. Profile Stats & Persona page (default Content Filter ON shows Hentai & Erotica Filtered badge)
  await page.goto("/profile");
  await expect(page.getByTestId("profile-page")).toBeVisible();
  await expect(page.getByTestId("profile-persona")).toBeVisible();
  await expect(page.getByText("Hentai & Erotica Filtered")).toBeVisible();

  // 7. Settings: Content Filter starts ON (excluding Hentai Rx & Erotica), toggles OFF to restore, and ON to re-exclude
  const getRated7Count = async () => {
    const res = await page.request.get("/api/collections");
    expect(res.ok()).toBe(true);
    const data = (await res.json()) as {
      collections: Array<{ name: string; itemCount: number }>;
    };
    return data.collections.find((c) => c.name === "Rated 7")?.itemCount;
  };

  expect(await getRated7Count()).toBe(3);

  await page.goto("/settings");
  const hentaiToggle = page.getByTestId("settings-exclude-hentai-toggle");
  await expect(hentaiToggle).toHaveAttribute("aria-checked", "true");

  const disableFilterResponse = page.waitForResponse(
    (res) => res.url().includes("/api/user/preferences") && res.request().method() === "POST"
  );
  await hentaiToggle.click();
  await expect(hentaiToggle).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("settings-exclude-hentai-status")).toContainText(/restored/i);
  expect((await disableFilterResponse).ok()).toBe(true);
  expect(await getRated7Count()).toBe(5);

  const enableFilterResponse = page.waitForResponse(
    (res) => res.url().includes("/api/user/preferences") && res.request().method() === "POST"
  );
  await hentaiToggle.click();
  await expect(hentaiToggle).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("settings-exclude-hentai-status")).toContainText(/excluded/i);
  expect((await enableFilterResponse).ok()).toBe(true);
  expect(await getRated7Count()).toBe(3);

  await page.getByTestId("settings-jp-romaji").click();
  await page.getByTestId("settings-clear-data-button").click();
  await page.getByTestId("settings-confirm-clear-data").click();
  await expect(page.getByTestId("settings-clear-status")).toContainText(/Cleared all rankings/i);
});
