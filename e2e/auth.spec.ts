import { expect, test } from "@playwright/test";

test("initiating MAL OAuth redirects with plain PKCE and sets HttpOnly PKCE cookie", async ({
  request,
}) => {
  const response = await request.get("/api/auth/mal", { maxRedirects: 0 });
  expect(response.status()).toBe(302);

  const location = response.headers()["location"];
  expect(location).toBeTruthy();

  const authorizeUrl = new URL(location!);
  expect(authorizeUrl.origin).toBe("https://myanimelist.net");
  expect(authorizeUrl.pathname).toBe("/v1/oauth2/authorize");
  expect(authorizeUrl.searchParams.get("code_challenge_method")).toBe("plain");
  expect(authorizeUrl.searchParams.get("code_challenge")?.length).toBeGreaterThanOrEqual(43);
  expect(authorizeUrl.searchParams.get("state")?.length).toBeGreaterThanOrEqual(32);

  const setCookie = response.headers()["set-cookie"] ?? "";
  expect(setCookie).toContain("mal_oauth_pkce=");
  expect(setCookie.toLowerCase()).toContain("httponly");
  expect(setCookie.toLowerCase()).toContain("samesite=lax");
});

test("MAL callback rejects missing state cleanly and unauthenticated /api/me returns 401", async ({
  request,
}) => {
  const callbackRes = await request.get("/api/auth/callback/mal?code=fake&state=wrong", {
    maxRedirects: 0,
  });
  expect(callbackRes.status()).toBe(302);
  expect(callbackRes.headers()["location"]).toContain("authError=");

  const meRes = await request.get("/api/me");
  expect(meRes.status()).toBe(401);
});

test("unauthenticated dashboard redirects back to landing page", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/$/);
});

test("seeded test session renders authenticated dashboard and signs out cleanly", async ({
  page,
}) => {
  const seedRes = await page.request.post("/api/test/seed", { data: {} });
  test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");

  expect(seedRes.ok()).toBe(true);
  await page.goto("/dashboard");
  await expect(page.getByText("e2e_otaku")).toBeVisible();
  await expect(page.getByTestId("synced-anime-count")).toHaveText("6");

  await page.getByRole("button", { name: /Sign out/i }).click();
  await expect(page).toHaveURL(/\/$/);
});
