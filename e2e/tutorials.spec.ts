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

test.describe("Interactive Guided Tutorials", () => {
  test("Desktop: first-time polite prompt on Endless Mode & Settings, stepping through, skipping mid-tour, delayed hint, and Settings Tutorial Hub cross-page launch", async ({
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

    // 1. First visit to "/" shows polite non-blocking first-time prompt for ranking-basics
    await page.goto("/");
    await expect(page.getByTestId("endless-arena")).toBeVisible();
    const promptBanner = page.getByTestId("tutorial-prompt-banner");
    await expect(promptBanner).toBeVisible();
    await expect(promptBanner).toHaveAttribute("data-tutorial-id", "ranking-basics");

    // Prompt does NOT block clicking cards while visible
    await page.getByTestId("card-left").click();
    await expect(page.getByTestId("endless-undo-button")).toBeEnabled();
    await page.getByTestId("endless-undo-button").click();

    // Start tour from prompt banner -> steps through Desktop controls, then Skip mid-tour
    await page.getByTestId("tutorial-prompt-start").click();
    await expect(page.getByTestId("tutorial-overlay")).toBeVisible();
    await expect(page.getByTestId("tutorial-viewport-badge")).toContainText("Desktop Controls");
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 1 / 4");
    await expect(page.getByTestId("tutorial-step-title")).toContainText(/Pick Left or Right/i);

    // Step forward -> Step 2 (Inspect Full Details)
    await page.getByTestId("tutorial-next-button").click();
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 2 / 4");
    await expect(page.getByTestId("tutorial-step-title")).toContainText(/Inspect Full Details/i);

    // Skip mid-tour -> marks dismissed (not completed) and hides overlay
    await page.getByTestId("tutorial-skip-button").click();
    await expect(page.getByTestId("tutorial-overlay")).toBeHidden();
    await expect(page.getByTestId("tutorial-prompt-banner")).toBeHidden();

    // 2. Navigate to /settings -> first-time prompt for settings-guide appears
    await page.goto("/settings");
    await expect(page.getByTestId("settings-tutorials-section")).toBeVisible();
    await expect(page.getByTestId("tutorial-prompt-banner")).toBeVisible();
    await expect(page.getByTestId("tutorial-prompt-banner")).toHaveAttribute(
      "data-tutorial-id",
      "settings-guide"
    );

    // Dismiss via "Maybe Later"
    await page.getByTestId("tutorial-prompt-later").click();
    await expect(page.getByTestId("tutorial-prompt-banner")).toBeHidden();

    // Verify Settings Guided Tutorials Hub lists all 3 tutorials
    await expect(page.getByTestId("start-tutorial-ranking-basics")).toBeVisible();
    await expect(page.getByTestId("start-tutorial-endless-mode")).toBeVisible();
    await expect(page.getByTestId("start-tutorial-settings-guide")).toBeVisible();

    // Launch settings-guide immediately from Settings Hub and complete all 4 steps
    await page.getByTestId("start-tutorial-settings-guide").click();
    await expect(page.getByTestId("tutorial-overlay")).toBeVisible();
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 1 / 4");
    await expect(page.getByTestId("tutorial-step-title")).toContainText(/Live Card Preview/i);

    await page.getByTestId("tutorial-next-button").click();
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 2 / 4");
    await page.getByTestId("tutorial-next-button").click();
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 3 / 4");
    await page.getByTestId("tutorial-next-button").click();
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 4 / 4");
    await page.getByTestId("tutorial-next-button").click();

    await expect(page.getByTestId("tutorial-overlay")).toBeHidden();
    await expect(page.getByTestId("tutorial-status-settings-guide")).toHaveText("Completed");
    await expect(page.getByTestId("start-tutorial-settings-guide")).toContainText("Replay");

    // 3. Launch endless-mode from Settings Hub -> navigates to "/" and auto-starts endless-mode!
    await page.getByTestId("start-tutorial-endless-mode").click();
    await expect(page).toHaveURL(/^https?:\/\/[^/]+\/$/);
    await expect(page.getByTestId("tutorial-overlay")).toBeVisible();
    await expect(page.getByTestId("tutorial-overlay")).toHaveAttribute(
      "data-tutorial-active",
      "endless-mode"
    );
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 1 / 3");
    await expect(page.getByTestId("tutorial-step-title")).toContainText(
      /Endless Mode vs\. Single-Collection Sorting/i
    );

    // Step through and complete endless-mode
    await page.getByTestId("tutorial-next-button").click();
    await expect(page.getByTestId("tutorial-step-title")).toContainText(/Filter \/ Lock/i);
    await page.getByTestId("tutorial-next-button").click();
    await expect(page.getByTestId("tutorial-step-counter")).toHaveText("Step 3 / 3");
    await page.getByTestId("tutorial-next-button").click();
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

  test("Mobile (360x800): adaptive swipe/tap steps and zero horizontal overflow", async ({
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

    // Start ranking-basics on mobile -> shows adaptive Mobile swipe/tap copy
    await page.getByTestId("tutorial-prompt-start").click();
    await expect(page.getByTestId("tutorial-overlay")).toBeVisible();
    await expect(page.getByTestId("tutorial-viewport-badge")).toContainText("Mobile Controls");
    await expect(page.getByTestId("tutorial-step-title")).toContainText(/Swipe Left or Right/i);
    await assertNoHorizontalOverflow(page, "mobile / tutorial overlay step 1");

    await page.getByTestId("tutorial-next-button").click();
    await expect(page.getByTestId("tutorial-step-title")).toContainText(/Tap a Card for Details/i);
    await assertNoHorizontalOverflow(page, "mobile / tutorial overlay step 2");

    await page.getByTestId("tutorial-next-button").click();
    await expect(page.getByTestId("tutorial-step-title")).toContainText(/Swipe Down/i);

    await page.getByTestId("tutorial-next-button").click();
    await expect(page.getByTestId("tutorial-step-title")).toContainText(/Swipe Up/i);
    await page.getByTestId("tutorial-next-button").click();
    await expect(page.getByTestId("tutorial-overlay")).toBeHidden();

    // Settings Guided Tutorials section also has zero horizontal overflow at 360x800
    await page.goto("/settings");
    await expect(page.getByTestId("settings-tutorials-section")).toBeVisible();
    await assertNoHorizontalOverflow(page, "mobile /settings with tutorial hub & prompt");

    // Test Reset Tutorial Prompts button
    await page.getByTestId("tutorial-prompt-mute").click();
    await expect(page.getByTestId("tutorial-prompt-banner")).toBeHidden();
    await page.getByTestId("settings-reset-tutorials-button").click();
    await expect(page.getByTestId("settings-reset-tutorials-status")).toBeVisible();
    await expect(page.getByTestId("tutorial-status-ranking-basics")).toHaveText("Ready");
  });
});
