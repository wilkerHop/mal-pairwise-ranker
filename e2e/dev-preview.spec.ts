import { expect, test } from "@playwright/test";

test("preview developer mode endpoints fail closed (404) when ENABLE_PREVIEW_DEV_AUTH is not enabled", async ({
  page,
}) => {
  const getRes = await page.request.get("/api/auth/dev-preview");
  expect(getRes.status()).toBe(404);

  const postRes = await page.request.post("/api/auth/dev-preview", {
    data: { username: "vilcotaku" },
  });
  expect(postRes.status()).toBe(404);

  await page.goto("/");
  await expect(page.getByTestId("dev-preview-landing-card")).toHaveCount(0);
  await expect(page.getByTestId("dev-preview-floating-switch")).toHaveCount(0);
});
