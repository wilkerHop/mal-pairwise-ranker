import { expect, test } from "@playwright/test";
import { APP_VERSION_TAG } from "../src/lib/versioning";

test("dark mode toggle works anytime across desktop & mobile, persists across reload, and preserves high-contrast readability", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });

  const seedRes = await page.request.post("/api/test/seed", {
    data: {
      malUserId: 999007,
      malUsername: "e2e_dark_mode",
      includeExtended: true,
      createBasicCollections: true,
    },
  });
  test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
  expect(seedRes.ok()).toBe(true);

  await page.goto("/");
  await expect(page.getByTestId("endless-arena")).toBeVisible();

  const toggle = page.getByTestId("theme-toggle").first();
  await expect(toggle).toBeVisible();

  const versionBadge = page.getByTestId("navbar-app-version");
  await expect(versionBadge).toBeVisible();
  await expect(versionBadge).toHaveText(APP_VERSION_TAG);

  const lightBadgeColors = await versionBadge.evaluate((el) => ({
    bg: window.getComputedStyle(el).backgroundColor,
    color: window.getComputedStyle(el).color,
  }));
  expect(lightBadgeColors.bg).toBe("rgb(244, 240, 234)");
  expect(lightBadgeColors.color).toBe("rgb(63, 63, 70)");

  // Switch to Dark Mode
  await toggle.click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await expect(toggle).toHaveAttribute("data-theme-mode", "dark");

  // Verify dark canvas background and crisp readable off-white text + black text on Acid Yellow CTA
  const contrastMetrics = await page.evaluate(() => {
    const bodyBg = window.getComputedStyle(document.body).backgroundColor;
    const bodyColor = window.getComputedStyle(document.body).color;
    const promptPill = document.querySelector('[data-testid="arena-cta-prompt"] div');
    const promptBg = promptPill ? window.getComputedStyle(promptPill).backgroundColor : "";
    const promptText = promptPill ? window.getComputedStyle(promptPill).color : "";
    const badgeEl = document.querySelector('[data-testid="navbar-app-version"]');
    const badgeBg = badgeEl ? window.getComputedStyle(badgeEl).backgroundColor : "";
    const badgeText = badgeEl ? window.getComputedStyle(badgeEl).color : "";
    return { bodyBg, bodyColor, promptBg, promptText, badgeBg, badgeText };
  });

  expect(contrastMetrics.bodyBg).toBe("rgb(17, 17, 22)");
  expect(contrastMetrics.bodyColor).toBe("rgb(245, 242, 235)");
  expect(contrastMetrics.promptBg).toBe("rgb(255, 230, 0)");
  expect(contrastMetrics.promptText).toBe("rgb(9, 9, 11)");
  expect(contrastMetrics.badgeBg).toBe("rgb(38, 38, 50)");
  expect(contrastMetrics.badgeText).toBe("rgb(196, 196, 212)");

  // Persists across navigation and hard reload with zero light-mode flash
  await page.addInitScript(() => {
    const win = window as unknown as { __darkRemovedDuringLoad?: boolean };
    win.__darkRemovedDuringLoad = false;
    const observer = new MutationObserver(() => {
      if (!document.documentElement.classList.contains("dark")) {
        win.__darkRemovedDuringLoad = true;
      }
    });
    if (document.documentElement) {
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
      });
    }
  });
  await page.goto("/rankings");
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  const flashedLight = await page.evaluate(
    () => (window as unknown as { __darkRemovedDuringLoad?: boolean }).__darkRemovedDuringLoad
  );
  expect(flashedLight).toBe(false);

  // Accessible on mobile (360x800) inside single-collection sorting arena where navbar is hidden
  await page.setViewportSize({ width: 360, height: 800 });
  const listRes = await page.request.get("/api/collections");
  const { collections } = (await listRes.json()) as {
    collections: Array<{ id: string; name: string }>;
  };
  const rated8 = collections.find((c) => c.name === "Rated 8")!;

  await page.goto(`/collections/${rated8.id}/sort`);
  const mobileToggle = page.locator('[data-testid="theme-toggle"]:visible').first();
  await expect(mobileToggle).toBeVisible();
  await mobileToggle.click();
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
});
