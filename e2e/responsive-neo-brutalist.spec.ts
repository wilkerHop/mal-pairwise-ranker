import { expect, test, type Page } from "@playwright/test";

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
    await assertNoHorizontalOverflowOrCropping(page, "desktop /sort");

    const leftBox = await page.getByTestId("card-left").boundingBox();
    const rightBox = await page.getByTestId("card-right").boundingBox();
    expect(leftBox).not.toBeNull();
    expect(rightBox).not.toBeNull();
    expect(leftBox!.x + leftBox!.width).toBeLessThan(rightBox!.x);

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
    }
  });

  test("Galaxy A55 Mobile (360x800): compact side-by-side non-touching cards with long titles, tap-to-focus sheet, 4-way swipes & zero cropping in all pages and expanded drawers", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });

    const seedRes = await page.request.post("/api/test/seed", {
      data: {
        malUserId: 999006,
        malUsername: "e2e_galaxy_a55",
        includeExtended: true,
        createBasicCollections: true,
      },
    });
    test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
    expect(seedRes.ok()).toBe(true);

    const listRes = await page.request.get("/api/collections");
    const { collections } = (await listRes.json()) as {
      collections: Array<{ id: string; name: string }>;
    };
    const rated8 = collections.find((c) => c.name === "Rated 8")!;

    // 1. Pairwise Sort Arena at 360x800 (contains long-titled WorldEnd entry!)
    await page.goto(`/collections/${rated8.id}/sort`);
    await expect(page.getByTestId("pairwise-arena")).toBeVisible();
    await assertNoHorizontalOverflowOrCropping(page, "Galaxy A55 /sort");

    const viewportMetrics = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));
    expect(viewportMetrics.scrollHeight).toBeLessThanOrEqual(viewportMetrics.innerHeight + 1);

    // 2. Both cards are SIDE-BY-SIDE, NOT touching, and NOT comically huge!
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

    // 3. Tap card -> opens Tap-to-Focus Detail Sheet cleanly inside 360x800
    await page.getByTestId("card-left").click();
    await expect(page.getByTestId("anime-detail-sheet")).toBeVisible();
    await assertNoHorizontalOverflowOrCropping(page, "Galaxy A55 detail sheet");
    await page.getByTestId("detail-sheet-close").click();
    await expect(page.getByTestId("anime-detail-sheet")).toBeHidden();

    // 4. 4-Way Swipe Gestures (Left, Down=Undo, Up=Skip, Right)
    const arenaBox = (await page.getByTestId("pairwise-arena").boundingBox())!;
    const cx = arenaBox.x + arenaBox.width / 2;
    const cy = arenaBox.y + arenaBox.height / 2;

    await performArenaSwipe(page, cx + 60, cy, cx - 70, cy);
    await expect(page.getByTestId("progress-text")).toHaveText("1 / 6 pairs completed");

    await performArenaSwipe(page, cx, cy - 60, cx, cy + 75);
    await expect(page.getByTestId("progress-text")).toHaveText("0 / 6 pairs completed");

    const beforeSkip = `${await page.getByTestId("card-left").getAttribute("data-anime-id")}:${await page.getByTestId("card-right").getAttribute("data-anime-id")}`;
    await performArenaSwipe(page, cx, cy + 65, cx, cy - 75);
    const afterSkip = `${await page.getByTestId("card-left").getAttribute("data-anime-id")}:${await page.getByTestId("card-right").getAttribute("data-anime-id")}`;
    expect(afterSkip).not.toBe(beforeSkip);

    await performArenaSwipe(page, cx - 60, cy, cx + 70, cy);
    await expect(page.getByTestId("progress-text")).toHaveText("1 / 6 pairs completed");
    await expect(page.getByTestId("sync-status")).toHaveAttribute("data-sync-state", "saved");

    // 5. Verify Endless Mode on "/" also shows BOTH cards side-by-side inside 360x800!
    await page.goto("/");
    await expect(page.getByTestId("endless-arena")).toBeVisible();
    await assertNoHorizontalOverflowOrCropping(page, "Galaxy A55 / endless");
    const eLeft = (await page.getByTestId("card-left").boundingBox())!;
    const eRight = (await page.getByTestId("card-right").boundingBox())!;
    expect(eLeft.x + eLeft.width + 6).toBeLessThanOrEqual(eRight.x);
    expect(eRight.x + eRight.width).toBeLessThanOrEqual(360.5);

    // 6. Verify expanded Inspect drawer on /rankings has ZERO stretched elements on 360px
    await page.goto("/rankings");
    await assertNoHorizontalOverflowOrCropping(page, "Galaxy A55 /rankings");
    const inspectBtn = page.locator('[data-testid^="inspect-entry-"]').first();
    await inspectBtn.click();
    await assertNoHorizontalOverflowOrCropping(page, "Galaxy A55 /rankings expanded inspector");

    // 7. Verify all other routes at 360x800
    for (const route of [
      "/dashboard",
      `/collections/${rated8.id}`,
      `/collections/${rated8.id}/constellation`,
      "/profile",
      "/settings",
    ]) {
      await page.goto(route);
      await expect(page.getByTestId("mobile-bottom-nav")).toBeVisible();
      await assertNoHorizontalOverflowOrCropping(page, `Galaxy A55 ${route}`);
    }
  });
});
