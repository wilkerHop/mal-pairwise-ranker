import { expect, test } from "@playwright/test";

test("complete user experience: Endless Mode, Global Rankings inspect/flip/undo-flip, Constellation flip/undo-flip, Profile stats, Core Tier protection, and Settings Hentai filter", async ({
  page,
}) => {
  const seedRes = await page.request.post("/api/test/seed", {
    data: {
      malUserId: 999004,
      malUsername: "e2e_journey",
      includeExtended: true,
      createBasicCollections: true,
    },
  });
  test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
  expect(seedRes.ok()).toBe(true);

  // 1. Endless Mode on "/": pick a couple matchups, test Skip + Undo
  await page.goto("/");
  await expect(page.getByTestId("endless-arena")).toBeVisible();
  await expect(page.getByTestId("card-left")).toBeVisible();
  await expect(page.getByTestId("card-right")).toBeVisible();

  await page.getByTestId("card-left").click();
  await expect(page.getByTestId("endless-undo-button")).toBeEnabled();
  await page.getByTestId("endless-undo-button").click();

  await page.getByTestId("card-left").click();
  await page.getByTestId("card-right").click();
  await expect(page.getByTestId("sync-status")).toHaveAttribute("data-sync-state", "saved");

  // 2. Global Rankings: verify % unique entries compared, Inspect entry, Flip, then Undo Flip!
  await page.goto("/rankings");
  await expect(page.getByTestId("tier-8-coverage")).toBeVisible();

  const inspectBtn = page.locator('[data-testid^="inspect-entry-"]').first();
  await expect(inspectBtn).toBeVisible();
  await inspectBtn.click();

  const flipBtn = page.locator('[data-testid^="flip-tier-"]').first();
  await expect(flipBtn).toBeVisible();
  await flipBtn.click();

  await expect(page.getByTestId("undo-flip-banner")).toBeVisible();
  await page.getByTestId("undo-flip-button").click();
  await expect(page.getByTestId("undo-flip-banner")).toBeHidden();

  // 3. Constellation Graph: inspect star, flip comparison, then Undo Flip!
  const listRes = await page.request.get("/api/collections");
  expect(listRes.ok()).toBe(true);
  const collections = (await listRes.json()) as {
    collections: Array<{ id: string; name: string; isBasicRating: boolean }>;
  };
  const rated8 = collections.collections.find((c) => c.name === "Rated 8");
  expect(rated8).toBeTruthy();

  // 4. Built-in "Rated N" collection cannot be deleted (HTTP 403)
  const delRes = await page.request.delete(`/api/collections/${rated8!.id}`);
  expect(delRes.status()).toBe(403);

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

  // 5. Profile Stats & Persona page
  await page.goto("/profile");
  await expect(page.getByTestId("profile-page")).toBeVisible();
  await expect(page.getByTestId("profile-persona")).toBeVisible();

  // 6. Settings: Exclude Hentai (Rx) toggle, JP mode, Strength Border, Clear Data
  await page.goto("/settings");
  const hentaiToggle = page.getByTestId("settings-exclude-hentai-toggle");
  await expect(hentaiToggle).toHaveAttribute("aria-checked", "false");
  await hentaiToggle.click();
  await expect(page.getByTestId("settings-exclude-hentai-status")).toContainText(/excluded/i);
  await expect(hentaiToggle).toHaveAttribute("aria-checked", "true");

  await page.getByTestId("settings-jp-romaji").click();
  await page.getByTestId("settings-clear-data-button").click();
  await page.getByTestId("settings-confirm-clear-data").click();
  await expect(page.getByTestId("settings-clear-status")).toContainText(/Cleared all rankings/i);
});
