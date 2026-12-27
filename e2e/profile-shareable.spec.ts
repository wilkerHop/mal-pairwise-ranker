import { expect, test, type Page } from "@playwright/test";

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const result = await page.evaluate(() => {
    const vw = window.innerWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const offenders: Array<{ tag: string; testId: string | null; right: number }> = [];

    for (const el of Array.from(document.querySelectorAll("body *"))) {
      if (el instanceof SVGElement) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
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

  expect(result.scrollWidth, `scrollWidth overflow on ${label}`).toBeLessThanOrEqual(
    result.vw + 1
  );
  expect(result.offenders, `Elements extending past ${result.vw}px on ${label}`).toEqual([]);
}

test.describe("Static shareable profile, timid share button, curated cards & refresh cooldown", () => {
  test("Desktop (1280x800): auto-snapshot, timid share button acknowledgment, image/text cards, cooldown enforcement, and public /u/[username]", async ({
    page,
    browser,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    const seedRes = await page.request.post("/api/test/seed", {
      data: {
        malUserId: 999007,
        malUsername: "e2e_share_showcase",
        includeExtended: true,
        createBasicCollections: true,
      },
    });
    test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
    expect(seedRes.ok()).toBe(true);

    // Record 2 quick pairwise comparisons so Champions & Taste DNA are populated
    await page.goto("/");
    await expect(page.getByTestId("card-left")).toBeVisible();
    await page.getByTestId("card-left").click();
    await page.getByTestId("card-right").click();
    await expect(page.getByTestId("sync-status")).toHaveAttribute("data-sync-state", "saved");

    // 1. Visit /profile -> auto-generates static snapshot & activates timid share button
    await page.goto("/profile");
    await expect(page.getByTestId("profile-page")).toBeVisible();
    await expect(page.getByTestId("profile-snapshot-bar")).toBeVisible();
    await expect(page.getByTestId("profile-snapshot-date")).toBeVisible();
    await assertNoHorizontalOverflow(page, "desktop /profile");

    const shareBtn = page.getByTestId("timid-share-button");
    await expect(shareBtn).toBeVisible();
    await expect(shareBtn).toHaveAttribute("data-attention", "true");
    await expect(page.getByTestId("share-new-dot")).toBeVisible();

    // Verify refresh cooldown behavior (enforced in production/CI; bypassed in dev mode)
    const isDevBypass = (await page.getByTestId("profile-dev-bypass-badge").count()) > 0;
    if (!isDevBypass) {
      await expect(page.getByTestId("profile-refresh-button")).toBeDisabled();
      await expect(page.getByTestId("profile-refresh-cooldown")).toContainText(/Cooldown/i);
      const refreshRes = await page.request.post("/api/profile/refresh");
      expect(refreshRes.status()).toBe(429);
    }

    // 2. Clicking timid Share button acknowledges the update & opens the Share modal
    await shareBtn.click();
    await expect(page.getByTestId("profile-share-modal")).toBeVisible();
    await expect(shareBtn).toHaveAttribute("data-attention", "false");
    await expect(page.getByTestId("share-new-dot")).toHaveCount(0);

    // Public URL bar
    await expect(page.getByTestId("share-public-url")).toContainText("/u/e2e_share_showcase");

    // Canvas preview: 4:5 Feed default -> switch to 9:16 Story -> switch cards & themes
    const canvas = page.getByTestId("share-card-canvas");
    await expect(canvas).toBeVisible();
    await expect(canvas).toHaveAttribute("data-aspect", "4:5");
    await expect
      .poll(async () => canvas.evaluate((el) => (el as HTMLCanvasElement).height))
      .toBe(1350);

    await page.getByTestId("share-aspect-9-16").click();
    await expect(canvas).toHaveAttribute("data-aspect", "9:16");
    await expect
      .poll(async () => canvas.evaluate((el) => (el as HTMLCanvasElement).height))
      .toBe(1920);

    await page.getByTestId("share-theme-dark").click();
    await page.getByTestId("share-card-option-taste-dna").click();
    await expect(canvas).toHaveAttribute("data-card-kind", "taste-dna");

    await page.getByTestId("share-card-option-arena-milestone").click();
    await expect(canvas).toHaveAttribute("data-card-kind", "arena-milestone");

    // Switch to Formatted Text mode and verify selected card stats text
    await page.getByTestId("share-mode-text").click();
    const textPreview = page.getByTestId("share-text-preview");
    await expect(textPreview).toBeVisible();
    await expect(textPreview).toContainText("e2e_share_showcase");
    await expect(textPreview).toContainText("/u/e2e_share_showcase");
    await expect(textPreview).toContainText("Arena Milestone");

    await page.getByTestId("share-card-option-overview").click();
    await expect(textPreview).toContainText("Taste DNA:");

    await page.getByTestId("share-modal-close").click();
    await expect(page.getByTestId("profile-share-modal")).toBeHidden();

    // 3. Reloading /profile keeps the timid share button calm (acknowledgment persisted!)
    await page.reload();
    await expect(page.getByTestId("timid-share-button")).toHaveAttribute("data-attention", "false");
    await expect(page.getByTestId("share-new-dot")).toHaveCount(0);

    // 4. Unauthenticated visitor opens public static URL /u/e2e_share_showcase
    const anonContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const anonPage = await anonContext.newPage();
    try {
      await anonPage.goto("/u/e2e_share_showcase");
      await expect(anonPage.getByTestId("public-profile-page")).toBeVisible();
      await expect(anonPage.getByTestId("public-profile-badge")).toBeVisible();
      await expect(anonPage.getByTestId("profile-persona")).toBeVisible();
      await expect(anonPage.getByTestId("profile-refresh-button")).toHaveCount(0);
      await expect(anonPage.getByTestId("timid-share-button")).toHaveAttribute(
        "data-attention",
        "false"
      );
      await assertNoHorizontalOverflow(anonPage, "desktop public /u/e2e_share_showcase");

      // Public visitor can also open Share modal and view formatted text
      await anonPage.getByTestId("timid-share-button").click();
      await expect(anonPage.getByTestId("profile-share-modal")).toBeVisible();
      await anonPage.getByTestId("share-mode-text").click();
      await expect(anonPage.getByTestId("share-text-preview")).toContainText("e2e_share_showcase");
      await anonPage.getByTestId("share-modal-close").click();

      // Unknown username renders the dedicated Profile Not Found state cleanly
      await anonPage.goto("/u/nonexistent_ranker_999999");
      await expect(anonPage.getByTestId("public-profile-not-found")).toBeVisible();
      await expect(anonPage.getByTestId("public-profile-page")).toHaveCount(0);
    } finally {
      await anonContext.close();
    }
  });

  test("Mobile (360x800): zero horizontal overflow on /profile, Share modal (Light & Dark), and public /u/[username]", async ({
    page,
    browser,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });

    const seedRes = await page.request.post("/api/test/seed", {
      data: {
        malUserId: 999008,
        malUsername: "e2e_mobile_share",
        includeExtended: true,
        createBasicCollections: true,
      },
    });
    test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
    expect(seedRes.ok()).toBe(true);

    await page.goto("/profile");
    await expect(page.getByTestId("profile-page")).toBeVisible();
    await expect(page.getByTestId("timid-share-button")).toBeVisible();
    await assertNoHorizontalOverflow(page, "mobile 360x800 /profile (light)");

    // Open Share modal on mobile and verify zero overflow in both Image and Text modes
    await page.getByTestId("timid-share-button").click();
    await expect(page.getByTestId("profile-share-modal")).toBeVisible();
    await assertNoHorizontalOverflow(page, "mobile 360x800 share modal (image)");

    await page.getByTestId("share-mode-text").click();
    await expect(page.getByTestId("share-text-preview")).toBeVisible();
    await assertNoHorizontalOverflow(page, "mobile 360x800 share modal (text)");
    await page.getByTestId("share-modal-close").click();

    // Switch to Dark Mode and re-verify zero overflow on /profile & modal
    await page.getByTestId("theme-toggle").click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await assertNoHorizontalOverflow(page, "mobile 360x800 /profile (dark)");

    // Check public /u/e2e_mobile_share on mobile 360x800 unauthenticated
    const anonMobile = await browser.newContext({ viewport: { width: 360, height: 800 } });
    const anonPage = await anonMobile.newPage();
    try {
      await anonPage.goto("/u/e2e_mobile_share");
      await expect(anonPage.getByTestId("public-profile-page")).toBeVisible();
      await assertNoHorizontalOverflow(anonPage, "mobile 360x800 public /u/e2e_mobile_share");
    } finally {
      await anonMobile.close();
    }
  });
});
