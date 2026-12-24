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

test.describe("Interactive Guided Tutorials", () => {
  test("Desktop: slim fixed hovering prompt, interaction-driven progression (no Next button), skipping mid-tour, Settings Hub, cross-page launch, and delayed hint", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    const seedRes = await page.request.post("/api/test/seed", {
      data: {
        malUserId: 999008,
        malUsername: "e2e_tutorials_desktop",
        includeExtended: true,
        createBasicCollections: true,
      },
    });
    test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
    expect(seedRes.ok()).toBe(true);

    // 1. First visit to "/" shows slim fixed hovering prompt for ranking-basics
    await page.goto("/");
    await expect(page.getByTestId("endless-arena")).toBeVisible();
    const promptBanner = page.getByTestId("tutorial-prompt-banner");
    await expect(promptBanner).toBeVisible();
    await expect(promptBanner).toHaveAttribute("data-tutorial-id", "ranking-basics");

    // Verify prompt is slim (single compact row) and fixed-positioned
    const promptLayout = await promptBanner.evaluate((el) => {
      const aside = el.closest("aside");
      const rect = el.getBoundingClientRect();
      return {
        position: aside ? window.getComputedStyle(aside).position : "",
        height: Math.round(rect.height),
      };
    });
    expect(promptLayout.position).toBe("fixed");
    expect(promptLayout.height).toBeLessThanOrEqual(56);

    // Fixed hovering prompt does NOT block clicking cards or Undo
    await page.getByTestId("card-left").click();
    await expect(page.getByTestId("endless-undo-button")).toBeEnabled();
    await page.getByTestId("endless-undo-button").click();

    // Start tour -> no Next button; real card pick advances Step 1 -> Step 2!
    await page.getByTestId("tutorial-prompt-start").click();
    await expect(page.getByTestId("tutorial-overlay")).toBeVisible();
    await expect(page.getByTestId("tutorial-next-button")).toHaveCount(0);
    await expect(page.getByTestId("tutorial-viewport-badge")).toContainText("Desktop Controls");
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 1 / 4");
    await expect(page.getByTestId("tutorial-step-title")).toContainText(/Pick Left or Right/i);
    await expect(page.getByTestId("tutorial-action-prompt")).toBeVisible();

    // Perform real interaction: click card-left -> advances automatically to Step 2!
    await page.getByTestId("card-left").click();
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 2 / 4");
    await expect(page.getByTestId("tutorial-step-title")).toContainText(/Inspect Full Details/i);

    // Skip mid-tour -> marks dismissed (not completed) and hides overlay
    await page.getByTestId("tutorial-skip-button").click();
    await expect(page.getByTestId("tutorial-overlay")).toBeHidden();
    await expect(page.getByTestId("tutorial-prompt-banner")).toBeHidden();

    // 2. Navigate to /settings -> slim fixed prompt for settings-guide appears
    await page.goto("/settings");
    await expect(page.getByTestId("settings-tutorials-section")).toBeVisible();
    await expect(page.getByTestId("tutorial-prompt-banner")).toBeVisible();
    await expect(page.getByTestId("tutorial-prompt-banner")).toHaveAttribute(
      "data-tutorial-id",
      "settings-guide"
    );

    // Dismiss via "Later"
    await page.getByTestId("tutorial-prompt-later").click();
    await expect(page.getByTestId("tutorial-prompt-banner")).toBeHidden();

    // Verify Settings Guided Tutorials Hub lists all 4 tutorials
    await expect(page.getByTestId("start-tutorial-ranking-basics")).toBeVisible();
    await expect(page.getByTestId("start-tutorial-endless-mode")).toBeVisible();
    await expect(page.getByTestId("start-tutorial-settings-guide")).toBeVisible();
    await expect(page.getByTestId("start-tutorial-constellation-guide")).toBeVisible();

    // Launch settings-guide immediately and complete via REAL Settings interactions!
    await page.getByTestId("start-tutorial-settings-guide").click();
    await expect(page.getByTestId("tutorial-overlay")).toBeVisible();
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 1 / 3");
    await expect(page.getByTestId("tutorial-step-title")).toContainText(/Live Card Preview/i);

    // Step 1: Toggle a card display field -> advances to Step 2
    await page.getByTestId("settings-field-showMalScore").click();
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 2 / 3");

    // Step 2: Toggle Strength Borders -> advances to Step 3
    await page.getByTestId("settings-strength-border-toggle").click();
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 3 / 3");

    // Step 3: Switch theme to Dark Mode -> completes settings-guide!
    await page.getByTestId("settings-theme-dark").click();
    await expect(page.getByTestId("tutorial-overlay")).toBeHidden();
    await expect(page.getByTestId("tutorial-status-settings-guide")).toHaveText("Completed");
    await expect(page.getByTestId("start-tutorial-settings-guide")).toContainText("Replay");

    // Verify none of the Settings tutorial interactions mutated the user's real saved settings!
    await expect(page.getByTestId("settings-field-showMalScore")).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await expect(page.getByTestId("settings-strength-border-toggle")).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);

    // 3. Launch endless-mode from Settings Hub -> navigates to "/" and auto-starts endless-mode!
    await page.getByTestId("start-tutorial-endless-mode").click();
    await expect(page).toHaveURL(/^https?:\/\/[^/]+\/$/);
    await expect(page.getByTestId("tutorial-overlay")).toBeVisible();
    await expect(page.getByTestId("tutorial-overlay")).toHaveAttribute(
      "data-tutorial-active",
      "endless-mode"
    );
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 1 / 3");

    // Step 1: Click a collection lock pill -> advances to Step 2
    await page.locator('[data-testid^="lock-collection-"]').first().click();
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 2 / 3");

    // Step 2: Click Endless button to unlock -> advances to Step 3
    await page.getByTestId("mode-endless-button").click();
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 3 / 3");

    // Step 3: Pick a card -> completes endless-mode!
    await page.getByTestId("card-left").click();
    await expect(page.getByTestId("tutorial-overlay")).toBeHidden();

    // 4. Verify delayed re-hint pill triggers for previously skipped ranking-basics after 3 visits
    for (let visit = 1; visit <= 3; visit += 1) {
      await page.reload();
      await expect(page.getByTestId("endless-arena")).toBeVisible();
      await page.waitForFunction(
        (expectedVisits) => {
          const raw = window.localStorage.getItem("mal_ranker_tutorials_v1");
          if (!raw) return false;
          const parsed = JSON.parse(raw) as Record<string, { visitCount?: number }>;
          return (parsed["ranking-basics"]?.visitCount ?? 0) >= expectedVisits;
        },
        visit
      );
    }
    await expect(page.getByTestId("tutorial-hint-pill")).toBeVisible();
    await expect(page.getByTestId("tutorial-hint-pill")).toHaveAttribute(
      "data-tutorial-id",
      "ranking-basics"
    );
  });

  test("Mobile (360x800): adaptive swipe/tap interaction progression and zero horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });

    const seedRes = await page.request.post("/api/test/seed", {
      data: {
        malUserId: 999009,
        malUsername: "e2e_tutorials_mobile",
        includeExtended: true,
        createBasicCollections: true,
      },
    });
    test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
    expect(seedRes.ok()).toBe(true);

    await page.goto("/");
    await expect(page.getByTestId("endless-arena")).toBeVisible();
    await expect(page.getByTestId("tutorial-prompt-banner")).toBeVisible();
    await assertNoHorizontalOverflow(page, "mobile / with tutorial prompt banner");

    // Start ranking-basics on mobile -> shows adaptive Mobile swipe/tap copy (no Next button)
    await page.getByTestId("tutorial-prompt-start").click();
    await expect(page.getByTestId("tutorial-overlay")).toBeVisible();
    await expect(page.getByTestId("tutorial-next-button")).toHaveCount(0);
    await expect(page.getByTestId("tutorial-viewport-badge")).toContainText("Mobile Controls");
    await expect(page.getByTestId("tutorial-step-title")).toContainText(/Swipe Left or Right/i);
    await assertNoHorizontalOverflow(page, "mobile / tutorial overlay step 1");

    // Step 1: Swipe right on arena stage to pick -> advances automatically to Step 2!
    const arenaBox = (await page.getByTestId("endless-arena").boundingBox())!;
    const cx = arenaBox.x + arenaBox.width / 2;
    const cy = arenaBox.y + arenaBox.height / 2;
    await performArenaSwipe(page, cx - 60, cy, cx + 70, cy);
    await expect(page.getByTestId("tutorial-step-title")).toContainText(/Tap a Card for Details/i);
    // Wait for the 160ms swipe stage snap-back transition to finish before measuring bounding boxes
    await page.waitForFunction(() => {
      const stage = document.querySelector('[data-tutorial-id="arena-cards-stage"]');
      if (!stage) return true;
      const transform = window.getComputedStyle(stage).transform;
      return transform === "none" || transform === "matrix(1, 0, 0, 1, 0, 0)";
    });
    await assertNoHorizontalOverflow(page, "mobile / tutorial overlay step 2");

    // Step 2: Tap card-left to open Spotlight (after the 260ms post-swipe click debounce) -> close -> advances to Step 3!
    await page.waitForTimeout(300);
    await page.getByTestId("card-left").click();
    await expect(page.getByTestId("anime-detail-sheet")).toBeVisible();
    await expect(page.getByTestId("tutorial-overlay")).toHaveAttribute(
      "data-tutorial-awaiting-close",
      "true"
    );
    await page.getByTestId("detail-sheet-close").click();
    await expect(page.getByTestId("anime-detail-sheet")).toBeHidden();
    await expect(page.getByTestId("tutorial-step-title")).toContainText(/Swipe Down/i);

    // Step 3: Tap Undo -> advances to Step 4!
    await page.getByTestId("endless-undo-button").click();
    await expect(page.getByTestId("tutorial-step-title")).toContainText(/Swipe Up/i);

    // Step 4: Tap Skip -> completes ranking-basics automatically!
    await page.getByTestId("endless-skip-button").click();
    await expect(page.getByTestId("tutorial-overlay")).toBeHidden();
    await expect(page.getByTestId("tutorial-complete-toast")).toBeVisible();

    // Settings Guided Tutorials section also has zero horizontal overflow at 360x800
    await page.goto("/settings");
    await expect(page.getByTestId("settings-tutorials-section")).toBeVisible();
    await assertNoHorizontalOverflow(page, "mobile /settings with tutorial hub & prompt");

    // Test Mute & Reset Tutorial Prompts button
    await page.getByTestId("tutorial-prompt-mute").click();
    await expect(page.getByTestId("tutorial-prompt-banner")).toBeHidden();
    await page.getByTestId("settings-reset-tutorials-button").click();
    await expect(page.getByTestId("settings-reset-tutorials-status")).toBeVisible();
    await expect(page.getByTestId("tutorial-status-ranking-basics")).toHaveText("Ready");
  });
});
