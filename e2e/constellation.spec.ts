import { expect, test, type Page } from "@playwright/test";

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const metrics = await page.evaluate(() => {
    const vw = window.innerWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const offenders: Array<{ tag: string; testId: string | null; right: number }> = [];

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
        });
        if (offenders.length >= 5) break;
      }
    }

    return { vw, scrollWidth, offenders };
  });

  expect(metrics.scrollWidth, `scrollWidth overflow on ${label}`).toBeLessThanOrEqual(
    metrics.vw + 1
  );
  expect(metrics.offenders, `Elements extending past ${metrics.vw}px on ${label}`).toEqual([]);
}

test.describe("Native Neo-Brutalist Constellation Graph & Guided Tutorial", () => {
  test("Desktop (1280x800): HiDPI Canvas, collection selector, search jump, Focus mode, inline Flip + Undo, Dark Mode, and interactive Constellation tutorial", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    const seedRes = await page.request.post("/api/test/seed", {
      data: {
        malUserId: 999012,
        malUsername: "e2e_constellation_desktop",
        includeExtended: true,
        createBasicCollections: true,
        extraBulkRated8Count: 30,
      },
    });
    test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
    expect(seedRes.ok()).toBe(true);

    // Play a few comparisons first so the constellation has illuminated win/loss edges
    await page.goto("/");
    await expect(page.getByTestId("endless-arena")).toBeVisible();
    for (let i = 0; i < 3; i += 1) {
      await page.getByTestId("card-left").click();
    }
    await expect(page.getByTestId("sync-status")).toHaveAttribute("data-sync-state", "saved");

    // 1. Navigate to standalone /constellation via top nav or direct URL
    await page.goto("/constellation");
    const canvas = page.getByTestId("constellation-canvas");
    await expect(canvas).toBeVisible();
    await assertNoHorizontalOverflow(page, "desktop /constellation");

    // Verify HiDPI canvas has non-zero dimensions
    const canvasDims = await canvas.evaluate((el) => {
      const c = el as HTMLCanvasElement;
      return { width: c.width, height: c.height };
    });
    expect(canvasDims.width).toBeGreaterThan(300);
    expect(canvasDims.height).toBeGreaterThan(200);

    // 2. First visit offers the polite hovering Constellation tutorial prompt!
    const promptBanner = page.getByTestId("tutorial-prompt-banner");
    await expect(promptBanner).toBeVisible();
    await expect(promptBanner).toHaveAttribute("data-tutorial-id", "constellation-guide");

    // Start the interactive Constellation tutorial and complete all 3 steps via real actions
    await page.getByTestId("tutorial-prompt-start").click();
    await expect(page.getByTestId("tutorial-overlay")).toBeVisible();
    await expect(page.getByTestId("tutorial-overlay")).toHaveAttribute(
      "data-tutorial-active",
      "constellation-guide"
    );
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 1 / 3");

    // Step 1: Click Fit View (navigation interaction) -> advances to Step 2
    await page.getByTestId("constellation-fit-view").click();
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 2 / 3");

    // Step 2: Select a star via Top Stars Quick-Jump -> opens Inspector & advances to Step 3
    await page.locator('[data-testid^="constellation-quick-node-"]').first().click();
    await expect(page.getByTestId("constellation-inspector")).toBeVisible();
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 3 / 3");

    // Step 3: Toggle Focus mode -> completes constellation-guide!
    await page.getByTestId("constellation-mode-focus").click();
    await expect(page.getByTestId("tutorial-overlay")).toBeHidden();
    await expect(page.getByTestId("tutorial-complete-toast")).toBeVisible();

    // Return to Full Web
    await page.getByTestId("constellation-mode-full").click();

    // 3. Test Search/Jump combobox
    const searchInput = page.getByTestId("constellation-search-input");
    await searchInput.click();
    await expect(page.getByTestId("constellation-search-results")).toBeVisible();
    await page.locator('[data-testid^="constellation-search-option-"]').first().click();
    await expect(page.getByTestId("constellation-inspector")).toBeVisible();

    // 4. Test Optimistic Flip + Floating Undo Flip inside the Constellation Inspector
    const flipBtn = page.locator('[data-testid^="flip-constellation-"]').first();
    if ((await flipBtn.count()) > 0) {
      await flipBtn.click();
      await expect(page.getByTestId("undo-flip-banner")).toBeVisible();
      await page.getByTestId("undo-flip-button").click();
      await expect(page.getByTestId("undo-flip-banner")).toBeHidden();
    }

    // 5. Switch collections using the Collection Filter Selector
    const selector = page.getByTestId("constellation-collection-select");
    await expect(selector).toBeVisible();
    const options = await selector.locator("option").evaluateAll((els) =>
      els.map((el) => (el as HTMLOptionElement).value)
    );
    expect(options.length).toBeGreaterThanOrEqual(2);
    const currentVal = await selector.inputValue();
    const otherVal = options.find((v) => v !== currentVal)!;
    await selector.selectOption(otherVal);
    await expect(selector).toHaveValue(otherVal);
    await expect(canvas).toBeVisible();

    // 6. Toggle Dark Mode seamlessly on /constellation
    await page.getByTestId("theme-toggle").first().click();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await assertNoHorizontalOverflow(page, "desktop /constellation dark mode");

    // 7. Launch Constellation tutorial from /settings Guided Tutorials Hub
    await page.goto("/settings");
    await expect(page.getByTestId("tutorial-status-constellation-guide")).toHaveText("Completed");
    await page.getByTestId("start-tutorial-constellation-guide").click();
    await expect(page).toHaveURL(/\/constellation/);
    await expect(page.getByTestId("tutorial-overlay")).toBeVisible();
    await expect(page.getByTestId("tutorial-overlay")).toHaveAttribute(
      "data-tutorial-active",
      "constellation-guide"
    );
    await page.getByTestId("tutorial-skip-button").click();
    await expect(page.getByTestId("tutorial-overlay")).toBeHidden();
  });

  test("Mobile (360x800 & 390x844): zero horizontal overflow, responsive slide-up inspector drawer, and touch-friendly controls", async ({
    page,
  }) => {
    const seedRes = await page.request.post("/api/test/seed", {
      data: {
        malUserId: 999013,
        malUsername: "e2e_constellation_mobile",
        includeExtended: true,
        createBasicCollections: true,
      },
    });
    test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
    expect(seedRes.ok()).toBe(true);

    for (const vp of [
      { width: 360, height: 800, label: "360x800" },
      { width: 390, height: 844, label: "390x844" },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/constellation");
      await expect(page.getByTestId("constellation-canvas")).toBeVisible();
      await assertNoHorizontalOverflow(page, `mobile ${vp.label} /constellation`);

      // Dismiss tutorial banner on first viewport so we can test the slide-up inspector cleanly
      const laterBtn = page.getByTestId("tutorial-prompt-later");
      if (await laterBtn.isVisible()) {
        await laterBtn.click();
      }

      // Tap quick star -> opens mobile slide-up bottom drawer inspector
      await page.locator('[data-testid^="constellation-quick-node-"]').first().click();
      await expect(page.getByTestId("constellation-inspector")).toBeVisible();
      await assertNoHorizontalOverflow(page, `mobile ${vp.label} /constellation inspector drawer`);

      // Close slide-up inspector
      await page.getByTestId("constellation-inspector-close").click();
      await expect(page.getByTestId("constellation-inspector")).toBeHidden();
    }
  });
});
