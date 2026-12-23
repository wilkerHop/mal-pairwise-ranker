import { expect, test } from "@playwright/test";

test("user creates multiple dynamic filtered collections and sees live previews", async ({
  page,
}) => {
  const seedRes = await page.request.post("/api/test/seed", {
    data: { malUserId: 999002, malUsername: "e2e_collections" },
  });
  test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
  expect(seedRes.ok()).toBe(true);

  await page.goto("/dashboard");
  await expect(page.getByTestId("collection-builder")).toBeVisible();

  // Collection 1: All score 8 entries with Sci-Fi genre (3 entries -> 3 pairs)
  await page.getByTestId("filter-score-8").click();
  await page.getByRole("button", { name: "Sci-Fi", exact: true }).click();

  await expect(page.getByTestId("generated-collection-name")).toHaveText("Rated 8 Sci-Fi");
  await expect(page.getByTestId("preview-count")).toContainText("3 matching anime");
  await expect(page.getByTestId("preview-pairs")).toContainText("3 pairwise matchups");

  await page.getByRole("button", { name: /Create Collection/i }).click();
  await expect(page.getByText("Rated 8 Sci-Fi")).toBeVisible();
  await expect(page.getByText("0 / 3 pairs")).toBeVisible();

  // Collection 2: All score 7 entries from Madhouse (3 entries -> 3 pairs)
  await page.getByRole("button", { name: /New Collection/i }).click();
  await page.getByTestId("filter-score-7").click();
  await page.getByRole("button", { name: "Madhouse", exact: true }).click();

  await expect(page.getByTestId("generated-collection-name")).toHaveText("Rated 7 Madhouse");
  await expect(page.getByTestId("preview-count")).toContainText("3 matching anime");
  await page.getByRole("button", { name: /Create Collection/i }).click();

  await expect(page.getByText("Rated 7 Madhouse")).toBeVisible();
  await expect(page.getByTestId("collection-count")).toHaveText("2");

  // Delete one collection and confirm the other remains intact
  await page.getByRole("button", { name: "Delete Rated 7 Madhouse" }).click();
  await expect(page.getByText("Rated 7 Madhouse")).toBeHidden();
  await expect(page.getByText("Rated 8 Sci-Fi")).toBeVisible();
});
