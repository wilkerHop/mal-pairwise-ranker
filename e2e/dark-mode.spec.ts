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

test("hovering the expanded spotlight card preserves high-contrast readability in dark mode and light mode", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });

  const seedRes = await page.request.post("/api/test/seed", {
    data: {
      malUserId: 999008,
      malUsername: "e2e_dark_hover_card",
      includeExtended: true,
      createBasicCollections: true,
    },
  });
  test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
  expect(seedRes.ok()).toBe(true);

  await page.goto("/");
  await expect(page.getByTestId("endless-arena")).toBeVisible();

  // Switch to Dark Mode
  const toggle = page.getByTestId("theme-toggle").first();
  await toggle.click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);

  // Helper to measure effective background + WCAG contrast ratio for text inside the expanded card
  async function measureExpandedCardContrast() {
    return page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });

      function colorToRgba(raw: string): [number, number, number, number] {
        if (!ctx) {
          return [0, 0, 0, 1];
        }
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = "rgba(0, 0, 0, 0)";
        ctx.fillStyle = raw;
        ctx.fillRect(0, 0, 1, 1);
        const data = ctx.getImageData(0, 0, 1, 1).data;
        const r = data[0] ?? 0;
        const g = data[1] ?? 0;
        const b = data[2] ?? 0;
        const a = (data[3] ?? 255) / 255;
        return [r, g, b, a];
      }

      function blendOver(
        fg: [number, number, number, number],
        bg: [number, number, number]
      ): [number, number, number] {
        const a = fg[3];
        return [
          Math.round(fg[0] * a + bg[0] * (1 - a)),
          Math.round(fg[1] * a + bg[1] * (1 - a)),
          Math.round(fg[2] * a + bg[2] * (1 - a)),
        ];
      }

      function relativeLuminance([r, g, b]: [number, number, number]): number {
        const toLinear = (channel: number) => {
          const s = channel / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
      }

      function contrastRatio(
        fg: [number, number, number],
        bg: [number, number, number]
      ): number {
        const l1 = relativeLuminance(fg);
        const l2 = relativeLuminance(bg);
        const lighter = Math.max(l1, l2);
        const darker = Math.min(l1, l2);
        return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
      }

      const dialog = document.querySelector('[role="dialog"]');
      const body = document.querySelector('[data-testid="spotlight-card-tap-to-pick"]');
      const dialogBgRaw = dialog ? window.getComputedStyle(dialog).backgroundColor : "rgb(0, 0, 0)";
      const bodyBgRaw = body ? window.getComputedStyle(body).backgroundColor : "rgba(0, 0, 0, 0)";
      const dialogRgb = colorToRgba(dialogBgRaw);
      const effectiveBg = blendOver(colorToRgba(bodyBgRaw), [
        dialogRgb[0],
        dialogRgb[1],
        dialogRgb[2],
      ]);

      function measureNode(selector: string) {
        const el = document.querySelector(selector);
        if (!el) {
          return null;
        }
        const style = window.getComputedStyle(el);
        const fg = colorToRgba(style.color);
        const bg = colorToRgba(style.backgroundColor);
        const surface = bg[3] > 0 ? blendOver(bg, effectiveBg) : effectiveBg;
        return {
          color: style.color,
          surface: `rgb(${surface[0]}, ${surface[1]}, ${surface[2]})`,
          contrast: contrastRatio([fg[0], fg[1], fg[2]], surface),
        };
      }

      return {
        bodyBgRaw,
        effectiveSurface: `rgb(${effectiveBg[0]}, ${effectiveBg[1]}, ${effectiveBg[2]})`,
        surfaceLuminance: Number(relativeLuminance(effectiveBg).toFixed(4)),
        titleEn: measureNode('[data-testid="detail-sheet-title-en"]'),
        titleJa: measureNode('[data-testid="detail-sheet-title-ja"]'),
        studiosLabel: measureNode('[data-testid="detail-sheet-studios-label"]'),
        genresLabel: measureNode('[data-testid="detail-sheet-genres-label"]'),
      };
    });
  }

  // Open expanded spotlight card on Endless Arena (desktop inspect button floats with card)
  const inspectBtn = page.getByTestId("card-left-inspect");
  await expect(inspectBtn).toBeVisible();
  await inspectBtn.click({ force: true });

  const detailSheet = page.getByTestId("anime-detail-sheet");
  const cardBody = page.getByTestId("spotlight-card-tap-to-pick");
  await expect(detailSheet).toBeVisible();
  await expect(cardBody).toBeVisible();

  // Hover the expanded card body in Dark Mode and wait for CSS hover transition to settle
  await cardBody.hover();
  await expect(cardBody).toHaveCSS("background-color", "rgb(36, 36, 48)");

  const darkHovered = await measureExpandedCardContrast();
  expect(darkHovered.effectiveSurface).toBe("rgb(36, 36, 48)");
  expect(darkHovered.surfaceLuminance).toBeLessThan(0.05);
  expect(darkHovered.titleEn?.contrast).toBeGreaterThanOrEqual(10);
  expect(darkHovered.titleJa?.contrast).toBeGreaterThanOrEqual(7);
  expect(darkHovered.studiosLabel?.contrast).toBeGreaterThanOrEqual(7);
  expect(darkHovered.genresLabel?.contrast).toBeGreaterThanOrEqual(7);

  // Close button inside neon yellow header must also preserve contrast when hovered in Dark Mode
  const closeBtn = page.getByTestId("detail-sheet-close");
  await closeBtn.hover();
  await expect(closeBtn).toHaveCSS("background-color", "rgb(255, 230, 0)");
  const closeHoverStyles = await closeBtn.evaluate((el) => {
    const style = window.getComputedStyle(el);
    const svg = el.querySelector("svg");
    return {
      bg: style.backgroundColor,
      color: style.color,
      svgColor: svg ? window.getComputedStyle(svg).color : "",
    };
  });
  expect(closeHoverStyles.bg).toBe("rgb(255, 230, 0)");
  expect(closeHoverStyles.color).toBe("rgb(9, 9, 11)");
  expect(closeHoverStyles.svgColor).toBe("rgb(9, 9, 11)");

  await closeBtn.click();
  await expect(detailSheet).toBeHidden();

  // Also verify Light Mode hovered expanded card remains high-contrast
  await toggle.click();
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);

  await inspectBtn.click({ force: true });
  await expect(cardBody).toBeVisible();
  await cardBody.hover();
  await expect(cardBody).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  const lightHovered = await measureExpandedCardContrast();
  expect(lightHovered.surfaceLuminance).toBeGreaterThan(0.8);
  expect(lightHovered.titleEn?.contrast).toBeGreaterThanOrEqual(10);
  expect(lightHovered.titleJa?.contrast).toBeGreaterThanOrEqual(7);
  expect(lightHovered.studiosLabel?.contrast).toBeGreaterThanOrEqual(7);
  expect(lightHovered.genresLabel?.contrast).toBeGreaterThanOrEqual(7);
});
