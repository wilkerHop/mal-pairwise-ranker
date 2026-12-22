import { expect, test } from "@playwright/test";

test.describe("Neo-Brutalist responsive layout & mobile zero-scroll arena", () => {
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

    // Verify sorting arena on desktop
    await page.goto(`/collections/${collection.id}/sort`);
    await expect(page.getByTestId("pairwise-arena")).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

    // Side-by-side cards on desktop
    const leftBox = await page.getByTestId("card-left").boundingBox();
    const rightBox = await page.getByTestId("card-right").boundingBox();
    expect(leftBox).not.toBeNull();
    expect(rightBox).not.toBeNull();
    expect(leftBox!.x).toBeLessThan(rightBox!.x);

    // Verify Dashboard, Ranked List, Profile, Settings have zero horizontal overflow
    for (const route of [
      "/dashboard",
      `/collections/${collection.id}`,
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

  test("Mobile (390x844): zero-scroll pairwise arena fits both cards, progress bar, and undo inside viewport", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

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

    // Zero horizontal AND zero vertical scrolling on 390x844
    const viewportMetrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));
    expect(viewportMetrics.scrollWidth).toBeLessThanOrEqual(viewportMetrics.innerWidth);
    expect(viewportMetrics.scrollHeight).toBeLessThanOrEqual(viewportMetrics.innerHeight + 1);

    // Verify cards, progress text, and undo button all fit strictly inside 390x844 without scrolling
    for (const testId of ["progress-text", "card-left", "card-right", "undo-button"]) {
      const box = await page.getByTestId(testId).boundingBox();
      expect(box, `Missing boundingBox for ${testId}`).not.toBeNull();
      expect(box!.x, `${testId} left edge`).toBeGreaterThanOrEqual(0);
      expect(box!.y, `${testId} top edge`).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, `${testId} right edge`).toBeLessThanOrEqual(390.5);
      expect(box!.y + box!.height, `${testId} bottom edge`).toBeLessThanOrEqual(844.5);
    }

    // Verify cards stack vertically on mobile
    const leftBox = await page.getByTestId("card-left").boundingBox();
    const rightBox = await page.getByTestId("card-right").boundingBox();
    expect(leftBox!.y).toBeLessThan(rightBox!.y);

    // Verify thumb-friendly undo button >= 44px height
    const undoBox = await page.getByTestId("undo-button").boundingBox();
    expect(undoBox!.height).toBeGreaterThanOrEqual(44);

    // Verify picking + undo works smoothly on mobile
    await page.getByTestId("card-left").click();
    await expect(page.getByTestId("progress-text")).toHaveText("1 / 3 pairs completed");
    await page.getByTestId("undo-button").click();
    await expect(page.getByTestId("progress-text")).toHaveText("0 / 3 pairs completed");

    // Verify Dashboard, Ranked List, and Profile have zero horizontal overflow on mobile
    for (const route of ["/dashboard", `/collections/${collection.id}`, "/profile"]) {
      await page.goto(route);
      const dims = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(dims.scrollWidth, `Horizontal overflow on mobile ${route}`).toBeLessThanOrEqual(
        dims.innerWidth
      );
    }
  });
});
