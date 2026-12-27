import { expect, test, type Page } from "@playwright/test";
import { APP_VERSION_TAG } from "../src/lib/versioning";

async function performArenaSwipe(
  page: Page,
  startX: number,
  startY: number,
  endX: number,
  endY: number
) {
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  const steps = 8;
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    await page.mouse.move(startX + (endX - startX) * t, startY + (endY - startY) * t);
  }
  await page.mouse.up();
}

/**
 * Strict DOM bounding-box overflow auditor: checks BOTH document scrollWidth AND
 * every visible element's bounding rect (ignoring intentionally scrollable horizontal strips)
 * so cropped or off-screen elements are caught immediately without false positives.
 */
async function assertNoHorizontalOverflowOrCropping(page: Page, label: string) {
  const result = await page.evaluate(() => {
    const vw = window.innerWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const offenders: Array<{ tag: string; testId: string | null; right: number; text: string }> = [];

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
          testId: el.getAttribute("data-testid"),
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

test.describe("Neo-Brutalist responsive layout & Galaxy A55 (360x800) mobile-first UX", () => {
  test("Desktop (1280x800): zero overflow and side-by-side comparison cards", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    const seedRes = await page.request.post("/api/test/seed", {
      data: {
        malUserId: 999005,
        malUsername: "e2e_desktop_ui",
        includeExtended: true,
        createBasicCollections: true,
        seedManyTiers: true,
      },
    });
    test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
    expect(seedRes.ok()).toBe(true);

    const listRes = await page.request.get("/api/collections");
    const { collections } = (await listRes.json()) as {
      collections: Array<{ id: string; name: string }>;
    };
    const rated8 = collections.find((c) => c.name === "Rated 8")!;

    await page.goto(`/collections/${rated8.id}/sort`);
    await expect(page.getByTestId("pairwise-arena")).toBeVisible();
    await expect(page.getByTestId("arena-cta-prompt")).toBeVisible();
    await assertNoHorizontalOverflowOrCropping(page, "desktop /sort");

    const leftBox = await page.getByTestId("card-left").boundingBox();
    const rightBox = await page.getByTestId("card-right").boundingBox();
    expect(leftBox).not.toBeNull();
    expect(rightBox).not.toBeNull();
    expect(leftBox!.x + leftBox!.width).toBeLessThan(rightBox!.x);

    // Verify desktop Details/Inspect button stays strictly inside the floating visual card frame
    const frameBox = (await page.getByTestId("card-left-frame").boundingBox())!;
    const inspectBtn = page.getByTestId("card-left-inspect");
    await expect(inspectBtn).toBeVisible();
    const inspectBox = (await inspectBtn.boundingBox())!;
    expect(inspectBox.x).toBeGreaterThanOrEqual(frameBox.x);
    expect(inspectBox.y).toBeGreaterThanOrEqual(frameBox.y);
    expect(inspectBox.x + inspectBox.width).toBeLessThanOrEqual(frameBox.x + frameBox.width + 1);
    expect(inspectBox.y + inspectBox.height).toBeLessThanOrEqual(frameBox.y + frameBox.height + 1);

    // Clicking the Details button opens the Spotlight Focus Card without picking the card
    await inspectBtn.click({ force: true });
    await expect(page.getByTestId("anime-detail-sheet")).toBeVisible();
    await page.getByTestId("detail-sheet-close").click();
    await expect(page.getByTestId("anime-detail-sheet")).toBeHidden();
    await expect(page.getByTestId("progress-text")).toHaveText("0 / 6 pairs completed");

    for (const route of [
      "/",
      "/dashboard",
      `/collections/${rated8.id}`,
      "/rankings",
      "/profile",
      "/settings",
    ]) {
      await page.goto(route);
      await assertNoHorizontalOverflowOrCropping(page, `desktop ${route}`);

      if (route === "/settings") {
        // Verify Clear All Data button has breathing room below the danger header on desktop
        const clearContentBox = await page
          .getByTestId("settings-clear-data-content")
          .boundingBox();
        const clearButtonBox = await page
          .getByTestId("settings-clear-data-button")
          .boundingBox();
        if (!clearContentBox || !clearButtonBox) {
          throw new Error("Expected desktop Clear All Data content and button to be visible");
        }
        expect(clearButtonBox.y - clearContentBox.y).toBeGreaterThanOrEqual(20);
      }
    }

    // Verify discreet version badge appears directly next to MAL Ranker in desktop navbar
    const desktopBrand = page.locator("header").getByRole("link", { name: /MAL Ranker/i });
    const desktopVersion = page.getByTestId("navbar-app-version");
    await expect(desktopVersion).toBeVisible();
    await expect(desktopVersion).toHaveText(APP_VERSION_TAG);
    const desktopBrandBox = (await desktopBrand.boundingBox())!;
    const desktopVersionBox = (await desktopVersion.boundingBox())!;
    expect(desktopVersionBox.x).toBeGreaterThanOrEqual(
      desktopBrandBox.x + desktopBrandBox.width - 1
    );
    expect(desktopVersionBox.height).toBeLessThanOrEqual(24);
  });

  test("Galaxy A55 Mobile (360x800): 10-tier Endless Mode & single-collection compact side-by-side cards, Spotlight second-tap pick, CTA prompt, 4-way swipes & zero overflow on Profile and all pages", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });

    const seedRes = await page.request.post("/api/test/seed", {
      data: {
        malUserId: 999006,
        malUsername: "e2e_galaxy_a55",
        includeExtended: true,
        createBasicCollections: true,
        seedManyTiers: true,
      },
    });
    test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
    expect(seedRes.ok()).toBe(true);

    const listRes = await page.request.get("/api/collections");
    const { collections } = (await listRes.json()) as {
      collections: Array<{ id: string; name: string }>;
    };
    const rated8 = collections.find((c) => c.name === "Rated 8")!;

    // 1. Endless Mode "/" with 10+ horizontal rate-lock pills at 360x800!
    await page.goto("/");
    await expect(page.getByTestId("endless-arena")).toBeVisible();
    await expect(page.getByTestId("arena-cta-prompt")).toBeVisible();
    await assertNoHorizontalOverflowOrCropping(page, "Galaxy A55 / endless (10 tiers)");

    // Verify discreet navbar version badge next to brand title on 360x800 & 390x844
    for (const mobileViewport of [
      { width: 390, height: 844 },
      { width: 360, height: 800 },
    ]) {
      await page.setViewportSize(mobileViewport);
      const mobileBrand = page.locator("header").getByRole("link", { name: /MAL Ranker/i });
      const mobileVersion = page.getByTestId("navbar-app-version");
      await expect(mobileVersion).toBeVisible();
      await expect(mobileVersion).toHaveText(APP_VERSION_TAG);
      const mobileBrandBox = (await mobileBrand.boundingBox())!;
      const mobileVersionBox = (await mobileVersion.boundingBox())!;
      expect(mobileVersionBox.x).toBeGreaterThanOrEqual(
        mobileBrandBox.x + mobileBrandBox.width - 1
      );
      expect(mobileVersionBox.height).toBeLessThanOrEqual(24);
      await assertNoHorizontalOverflowOrCropping(
        page,
        `mobile ${mobileViewport.width}x${mobileViewport.height} navbar`
      );
    }

    const eLeft = (await page.getByTestId("card-left").boundingBox())!;
    const eRight = (await page.getByTestId("card-right").boundingBox())!;
    expect(eLeft.width).toBeLessThan(175);
    expect(eRight.width).toBeLessThan(175);
    expect(eLeft.height).toBeLessThan(460);
    expect(eRight.height).toBeLessThan(460);
    expect(eLeft.x + eLeft.width + 6).toBeLessThanOrEqual(eRight.x);
    expect(eRight.x + eRight.width).toBeLessThanOrEqual(360.5);

    // 2. Single-Collection Pairwise Sort Arena at 360x800
    await page.goto(`/collections/${rated8.id}/sort`);
    await expect(page.getByTestId("pairwise-arena")).toBeVisible();
    await expect(page.getByTestId("arena-cta-prompt")).toBeVisible();
    await expect(page.getByTestId("go-endless-button")).toBeVisible();
    await expect(page.getByTestId("mobile-view-rank-button")).toContainText("Rankings");
    await assertNoHorizontalOverflowOrCropping(page, "Galaxy A55 /sort");

    const viewportMetrics = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));
    expect(viewportMetrics.scrollHeight).toBeLessThanOrEqual(viewportMetrics.innerHeight + 1);

    const leftBox = (await page.getByTestId("card-left").boundingBox())!;
    const rightBox = (await page.getByTestId("card-right").boundingBox())!;
    expect(leftBox.x).toBeGreaterThanOrEqual(0);
    expect(leftBox.width).toBeLessThan(175);
    expect(rightBox.width).toBeLessThan(175);
    expect(leftBox.height).toBeLessThan(460);
    expect(rightBox.height).toBeLessThan(460);
    expect(leftBox.x + leftBox.width + 6).toBeLessThanOrEqual(rightBox.x);
    expect(rightBox.x + rightBox.width).toBeLessThanOrEqual(360.5);
    expect(Math.abs(leftBox.y - rightBox.y)).toBeLessThan(20);

    // 3. Tap card -> Spotlight Focus Card centered over blurred backdrop; second tap picks winner!
    await page.getByTestId("card-left").click();
    await expect(page.getByTestId("anime-detail-sheet")).toBeVisible();
    await assertNoHorizontalOverflowOrCropping(page, "Galaxy A55 spotlight focus card");
    await page.getByTestId("spotlight-card-tap-to-pick").click();
    await expect(page.getByTestId("anime-detail-sheet")).toBeHidden();
    await expect(page.getByTestId("progress-text")).toHaveText("1 / 6 pairs completed");

    // 4. 4-Way Swipe Gestures (Down=Undo, Up=Skip, Right=Pick, Left=Pick)
    const arenaBox = (await page.getByTestId("pairwise-arena").boundingBox())!;
    const cx = arenaBox.x + arenaBox.width / 2;
    const cy = arenaBox.y + arenaBox.height / 2;

    await performArenaSwipe(page, cx, cy - 60, cx, cy + 75);
    await expect(page.getByTestId("progress-text")).toHaveText("0 / 6 pairs completed");

    const beforeSkip = `${await page.getByTestId("card-left").getAttribute("data-anime-id")}:${await page.getByTestId("card-right").getAttribute("data-anime-id")}`;
    await performArenaSwipe(page, cx, cy + 65, cx, cy - 75);
    const afterSkip = `${await page.getByTestId("card-left").getAttribute("data-anime-id")}:${await page.getByTestId("card-right").getAttribute("data-anime-id")}`;
    expect(afterSkip).not.toBe(beforeSkip);

    // Pick 2 matchups so Profile gets Hall of Fame + Undefeated Champion + Upsets!
    await performArenaSwipe(page, cx - 60, cy, cx + 70, cy);
    await performArenaSwipe(page, cx + 60, cy, cx - 70, cy);
    await expect(page.getByTestId("progress-text")).toHaveText("2 / 6 pairs completed");
    await expect(page.getByTestId("sync-status")).toHaveAttribute("data-sync-state", "saved");

    // 4b. Mobile tools drawer exposes JP title toggle, Edit History overlay, and Constellation on 360px
    await page.getByTestId("mobile-arena-tools-toggle").click();
    await expect(page.getByTestId("mobile-arena-tools-panel")).toBeVisible();
    await expect(page.getByTestId("mobile-toggle-jp-title-mode")).toBeVisible();
    await expect(page.getByTestId("mobile-constellation-button")).toBeVisible();
    await page.getByTestId("mobile-edit-history-toggle").click();
    await expect(page.getByTestId("edit-history-panel")).toBeVisible();
    await assertNoHorizontalOverflowOrCropping(page, "Galaxy A55 /sort edit history modal");
    await page.getByRole("button", { name: "Close edit history" }).click();
    await expect(page.getByTestId("edit-history-panel")).toBeHidden();

    // 4c. Failed-save alert on mobile keeps Undo/Skip/Rankings action bar fully inside 360x800 viewport!
    let failOnce = true;
    await page.route("**/api/collections/*/compare", async (route) => {
      if (failOnce) {
        failOnce = false;
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: "Simulated save failure" }),
        });
        return;
      }
      await route.continue();
    });

    await performArenaSwipe(page, cx + 60, cy, cx - 70, cy);
    await expect(page.getByRole("alert")).toBeVisible();
    const undoBoxDuringError = (await page.getByTestId("undo-button").boundingBox())!;
    expect(undoBoxDuringError.y + undoBoxDuringError.height).toBeLessThanOrEqual(800.5);
    await assertNoHorizontalOverflowOrCropping(page, "Galaxy A55 /sort save error state");

    // Retry recovers cleanly to saved state
    await page.getByRole("alert").getByRole("button", { name: "Retry" }).click();
    await expect(page.getByTestId("sync-status")).toHaveAttribute("data-sync-state", "saved");
    await page.unroute("**/api/collections/*/compare");

    // 5. Verify expanded Inspect drawer + Floating Undo Flip on /rankings at 360px
    await page.goto("/rankings");
    await assertNoHorizontalOverflowOrCropping(page, "Galaxy A55 /rankings");
    const inspectBtn = page.locator('[data-testid^="inspect-entry-"]').first();
    await inspectBtn.click();
    await assertNoHorizontalOverflowOrCropping(page, "Galaxy A55 /rankings expanded inspector");

    // 6. Verify heavy /profile (with 10 tiers, Hall of Fame, long titles) + all other routes at 360x800
    for (const route of [
      "/profile",
      "/dashboard",
      `/collections/${rated8.id}`,
      `/collections/${rated8.id}/constellation`,
      "/settings",
    ]) {
      await page.goto(route);
      await expect(page.getByTestId("mobile-bottom-nav")).toBeVisible();
      await assertNoHorizontalOverflowOrCropping(page, `Galaxy A55 ${route}`);

      if (route === "/settings") {
        // Verify Clear All Data button has breathing room below the danger header on mobile (360x800)
        const mobileClearContentBox = await page
          .getByTestId("settings-clear-data-content")
          .boundingBox();
        const mobileClearButtonBox = await page
          .getByTestId("settings-clear-data-button")
          .boundingBox();
        if (!mobileClearContentBox || !mobileClearButtonBox) {
          throw new Error("Expected mobile Clear All Data content and button to be visible");
        }
        expect(mobileClearButtonBox.y - mobileClearContentBox.y).toBeGreaterThanOrEqual(16);
      }
    }
  });
});
