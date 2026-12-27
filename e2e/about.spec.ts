import { expect, test, type Page } from "@playwright/test";

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const result = await page.evaluate(() => {
    const vw = window.innerWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const offenders: Array<{ tag: string; right: number; text: string }> = [];

    const isInsideHorizontalScroller = (el: Element): boolean => {
      let cur: Element | null = el.parentElement;
      while (cur && cur !== document.body) {
        const style = window.getComputedStyle(cur);
        if (style.overflowX === "auto" || style.overflowX === "scroll") {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    };

    for (const el of Array.from(document.querySelectorAll("body *"))) {
      if (el instanceof SVGElement) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (isInsideHorizontalScroller(el)) continue;
      if (rect.right > vw + 2) {
        offenders.push({
          tag: el.tagName.toLowerCase(),
          right: Math.round(rect.right),
          text: (el.textContent ?? "").trim().slice(0, 40),
        });
        if (offenders.length >= 5) break;
      }
    }

    return { vw, scrollWidth, offenders };
  });

  expect(result.scrollWidth, `scrollWidth overflow on ${label}`).toBeLessThanOrEqual(
    result.vw + 1
  );
  expect(result.offenders, `Elements extending past ${result.vw}px on ${label}`).toEqual([]);
}

async function assertAboutCoreSectionsVisible(page: Page) {
  await expect(page.getByTestId("about-page")).toBeVisible();
  await expect(page.getByTestId("about-hero")).toBeVisible();
  await expect(page.getByTestId("about-features")).toBeVisible();
  await expect(page.getByTestId("about-algorithms")).toBeVisible();
  await expect(page.getByTestId("about-credits")).toBeVisible();
  await expect(page.getByTestId("about-changelog")).toBeVisible();

  await expect(page.getByRole("heading", { name: /About MAL Pairwise Ranker/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Feature Showcase/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /How the Algorithms Work/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Credits & External Sources/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /App Changelog/i })).toBeVisible();

  // Spot-check accurate algorithmic & credits details
  await expect(page.getByText(/Mulberry32/i).first()).toBeVisible();
  await expect(page.getByText(/Strength-Weighted Iterative Ranking/i)).toBeVisible();
  await expect(page.getByText(/Decimal Tier Score Mapping/i)).toBeVisible();
  await expect(page.getByText(/Constellation Graph Neighbor Layout/i)).toBeVisible();
  await expect(page.getByText(/MyAnimeList API v2/i).first()).toBeVisible();
  await expect(page.getByText(/CodeQL, npm audit, OSV-Scanner & Trivy/i)).toBeVisible();

  // Verify budget badge is purged and historical founding-value note is present
  await expect(page.getByText(/ZERO-COST FULL-STACK/i)).toHaveCount(0);
  await expect(page.getByTestId("about-origin-note")).toBeVisible();
  await expect(page.getByTestId("about-origin-note")).toContainText(/founding value/i);
}

test.describe("About Page (/about)", () => {
  test("signed-out visitor can navigate to /about on desktop & mobile with zero overflow and dark mode support", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");

    const aboutLink = page.getByTestId("nav-about-link");
    await expect(aboutLink).toBeVisible();
    await aboutLink.click();

    await expect(page).toHaveURL(/\/about$/);
    await assertAboutCoreSectionsVisible(page);
    await expect(page.getByRole("link", { name: /Connect to MAL/i }).first()).toBeVisible();

    // Changelog starts collapsed to only the latest version (v0.2.1)
    await expect(page.getByTestId("changelog-count")).toContainText("Showing 1 of 4 versions");
    await expect(page.getByTestId("changelog-version-v0.2.1")).toBeVisible();
    await expect(page.getByTestId("changelog-version-v0.2.0")).toHaveCount(0);

    // Expand next 5 reveals older versions, and collapse folds back to latest
    await page.getByTestId("changelog-expand-next").click();
    await expect(page.getByTestId("changelog-count")).toContainText("Showing 4 of 4 versions");
    await expect(page.getByTestId("changelog-version-v0.2.0")).toBeVisible();
    await expect(page.getByTestId("changelog-version-v0.1.0")).toBeVisible();
    await expect(page.getByTestId("changelog-version-poc-rating")).toBeVisible();
    await assertNoHorizontalOverflow(page, "signed-out desktop /about (changelog expanded)");

    await page.getByTestId("changelog-collapse").click();
    await expect(page.getByTestId("changelog-count")).toContainText("Showing 1 of 4 versions");
    await expect(page.getByTestId("changelog-version-v0.2.0")).toHaveCount(0);

    // Expand all shows every release
    await page.getByTestId("changelog-expand-all").click();
    await expect(page.getByTestId("changelog-count")).toContainText("Showing 4 of 4 versions");
    await expect(page.getByTestId("changelog-version-poc-rating")).toBeVisible();

    await assertNoHorizontalOverflow(page, "signed-out desktop /about (light)");

    // Toggle Dark Mode and verify styling + persistence
    const themeToggle = page.getByTestId("theme-toggle").first();
    await expect(themeToggle).toBeVisible();
    await themeToggle.click();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);

    const darkMetrics = await page.evaluate(() => ({
      bodyBg: window.getComputedStyle(document.body).backgroundColor,
      bodyColor: window.getComputedStyle(document.body).color,
    }));
    expect(darkMetrics.bodyBg).toBe("rgb(17, 17, 22)");
    expect(darkMetrics.bodyColor).toBe("rgb(245, 242, 235)");

    await page.reload();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await assertNoHorizontalOverflow(page, "signed-out desktop /about (dark)");

    // Mobile 360x800 in dark mode (collapsed & expanded) and light mode
    await page.setViewportSize({ width: 360, height: 800 });
    await assertNoHorizontalOverflow(page, "signed-out mobile /about (dark, collapsed)");

    await page.getByTestId("changelog-expand-all").click();
    await expect(page.getByTestId("changelog-version-poc-rating")).toBeVisible();
    await assertNoHorizontalOverflow(page, "signed-out mobile /about (dark, expanded)");

    await page.getByTestId("theme-toggle").first().click();
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
    await assertNoHorizontalOverflow(page, "signed-out mobile /about (light)");
  });

  test("signed-in user sees AppNavbar on /about across desktop & mobile with 5-tab bottom bar intact and zero overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    const seedRes = await page.request.post("/api/test/seed", {
      data: {
        malUserId: 999008,
        malUsername: "e2e_about_user",
        includeExtended: false,
        createBasicCollections: true,
      },
    });
    test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
    expect(seedRes.ok()).toBe(true);

    await page.goto("/");
    await expect(page.getByTestId("navbar-user-avatar")).toBeVisible();

    const desktopAboutLink = page.getByTestId("nav-about-link");
    await expect(desktopAboutLink).toBeVisible();
    await desktopAboutLink.click();

    await expect(page).toHaveURL(/\/about$/);
    await assertAboutCoreSectionsVisible(page);
    await expect(page.getByTestId("navbar-user-avatar")).toBeVisible();
    await expect(page.getByRole("link", { name: /Back to Endless Arena/i })).toBeVisible();
    await assertNoHorizontalOverflow(page, "signed-in desktop /about");

    // Verify Dark Mode on signed-in /about
    await page.getByTestId("theme-toggle").first().click();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await assertNoHorizontalOverflow(page, "signed-in desktop /about (dark)");

    // Switch to Mobile 360x800: top header has compact About pill, bottom bar stays 5 tabs
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/dashboard");

    const bottomNavLinks = page.getByTestId("mobile-bottom-nav").locator("a");
    await expect(bottomNavLinks).toHaveCount(5);

    const mobileAboutLink = page.getByTestId("nav-about-link-mobile");
    await expect(mobileAboutLink).toBeVisible();
    await mobileAboutLink.click();

    await expect(page).toHaveURL(/\/about$/);
    await assertAboutCoreSectionsVisible(page);
    await assertNoHorizontalOverflow(page, "signed-in mobile /about (dark)");

    await page.getByTestId("theme-toggle").first().click();
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
    await assertNoHorizontalOverflow(page, "signed-in mobile /about (light)");
  });
});
