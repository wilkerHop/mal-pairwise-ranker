import { expect, test } from "@playwright/test";

test("health endpoint responds with ok", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.ok()).toBe(true);
  const body: unknown = await response.json();
  expect(body).toEqual({
    status: "ok",
    service: "mal-pairwise-ranker",
  });
});

test("landing page displays title and Connect to MAL CTA", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /MAL Pairwise Ranker/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /Connect to MAL/i })).toBeVisible();
  await expect(page.getByText(/zero-cost/i)).toHaveCount(0);
});
