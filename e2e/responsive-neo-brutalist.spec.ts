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

test.describe("Neo-Brutalist responsive layout & Galaxy A55 (360x800) mobile-first UX", () => {
  test("Desktop (1280x800): zero horizontal overflow and side-by-side comparison cards", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    const seedRes = await page.request.post("/api/test/seed", { data: {} });
    test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
    expect(seedRes.ok()).toBe(true);

    const colRes = await page.request.post("/api/collections", {
      data: { filters: { scores: [8] } },
    });
    expect(colRes.ok()).toBe(true);
    const collection = (await colRes.json()) as { id: string };

    await page.goto(`/collections/${collection.id}/sort`);
    await expect(page.getByTestId("pairwise-arena")).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

    // Side-by-side cards with clean separation on desktop
    const leftBox = await page.getByTestId("card-left").boundingBox();
    const rightBox = await page.getByTestId("card-right").boundingBox();
    expect(leftBox).not.toBeNull();
    expect(rightBox).not.toBeNull();
    expect(leftBox!.x + leftBox!.width).toBeLessThan(rightBox!.x);

    for (const route of [
      "/",
      "/dashboard",
      `/collections/${collection.id}`,
      `/collections/${collection.id}/constellation`,
      "/rankings",
      "/profile",
      "/settings",
    ]) {
      await page.goto(route);
      const dims = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(dims.scrollWidth, `Horizontal overflow on desktop ${route}`).toBeLessThanOrEqual(
        dims.innerWidth
      );
    }
  });

  test("Galaxy A55 Mobile (360x800): side-by-side non-touching cards, tap-to-focus sheet, 4-way swipes, and zero cropping across all pages", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });

    const seedRes = await page.request.post("/api/test/seed", { data: {} });
    test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
    expect(seedRes.ok()).toBe(true);

    const colRes = await page.request.post("/api/collections", {
      data: { filters: { scores: [8] } },
    });
    expect(colRes.ok()).toBe(true);
    const collection = (await colRes.json()) as { id: string };

    await page.goto(`/collections/${collection.id}/sort`);
    await expect(page.getByTestId("pairwise-arena")).toBeVisible();

    // 1. Zero horizontal AND zero vertical scrolling inside 360x800
    const viewportMetrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));
    expect(viewportMetrics.scrollWidth).toBeLessThanOrEqual(viewportMetrics.innerWidth);
    expect(viewportMetrics.scrollHeight).toBeLessThanOrEqual(viewportMetrics.innerHeight + 1);

    // 2. Cards, progress bar, skip, and undo fit strictly inside 360x800 with zero cropping
    for (const testId of ["progress-text", "card-left", "card-right", "skip-button", "undo-button"]) {
      const box = await page.getByTestId(testId).boundingBox();
      expect(box, `Missing boundingBox for ${testId}`).not.toBeNull();
      expect(box!.x, `${testId} left edge`).toBeGreaterThanOrEqual(0);
      expect(box!.y, `${testId} top edge`).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, `${testId} right edge`).toBeLessThanOrEqual(360.5);
      expect(box!.y + box!.height, `${testId} bottom edge`).toBeLessThanOrEqual(800.5);
    }

    // 3. Cards are SIDE-BY-SIDE and NOT touching (clear horizontal gap >= 8px)
    const leftBox = await page.getByTestId("card-left").boundingBox();
    const rightBox = await page.getByTestId("card-right").boundingBox();
    expect(leftBox!.x + leftBox!.width + 8).toBeLessThanOrEqual(rightBox!.x);
    expect(Math.abs(leftBox!.y - rightBox!.y)).toBeLessThan(20);

    // 4. Tap card on mobile -> focuses & opens Entry Detail Sheet (does not immediately advance)
    await page.getByTestId("card-left").click();
    await expect(page.getByTestId("anime-detail-sheet")).toBeVisible();
    await expect(page.getByTestId("progress-text")).toHaveText("0 / 3 pairs completed");
    await page.getByTestId("detail-sheet-close").click();
    await expect(page.getByTestId("anime-detail-sheet")).toBeHidden();

    // 5. 4-Way Swipe Gestures on the stage:
    const arenaBox = (await page.getByTestId("pairwise-arena").boundingBox())!;
    const cx = arenaBox.x + arenaBox.width / 2;
    const cy = arenaBox.y + arenaBox.height / 2;

    // 5a. Swipe LEFT -> picks Left card (0/3 -> 1/3)
    await performArenaSwipe(page, cx + 60, cy, cx - 70, cy);
    await expect(page.getByTestId("progress-text")).toHaveText("1 / 3 pairs completed");

    // 5b. Swipe DOWN -> undoes (1/3 -> 0/3)
    await performArenaSwipe(page, cx, cy - 60, cx, cy + 75);
    await expect(page.getByTestId("progress-text")).toHaveText("0 / 3 pairs completed");

    // 5c. Swipe UP -> skips current pair to back of queue (pair changes, count stays 0/3)
    const initialPairKey = `${await page.getByTestId("card-left").getAttribute("data-anime-id")}:${await page.getByTestId("card-right").getAttribute("data-anime-id")}`;
    await performArenaSwipe(page, cx, cy + 65, cx, cy - 75);
    await expect(page.getByTestId("progress-text")).toHaveText("0 / 3 pairs completed");
    const skippedPairKey = `${await page.getByTestId("card-left").getAttribute("data-anime-id")}:${await page.getByTestId("card-right").getAttribute("data-anime-id")}`;
    expect(skippedPairKey).not.toBe(initialPairKey);

    // 5d. Swipe RIGHT -> picks Right card (0/3 -> 1/3)
    await performArenaSwipe(page, cx - 60, cy, cx + 70, cy);
    await expect(page.getByTestId("progress-text")).toHaveText("1 / 3 pairs completed");

    // 6. Verify ALL other pages at 360x800 have zero horizontal overflow & visible mobile bottom nav
    for (const route of [
      "/",
      "/dashboard",
      `/collections/${collection.id}`,
      `/collections/${collection.id}/constellation`,
      "/rankings",
      "/profile",
      "/settings",
    ]) {
      await page.goto(route);
      await expect(page.getByTestId("mobile-bottom-nav")).toBeVisible();
      const dims = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(dims.scrollWidth, `Horizontal overflow on Galaxy A55 ${route}`).toBeLessThanOrEqual(
        dims.innerWidth
      );
    }
  });
});
