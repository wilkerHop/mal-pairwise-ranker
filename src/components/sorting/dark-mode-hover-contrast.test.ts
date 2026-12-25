import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const GLOBALS_CSS_PATH = path.resolve(process.cwd(), "src/app/globals.css");
const DETAIL_SHEET_PATH = path.resolve(
  process.cwd(),
  "src/components/sorting/anime-detail-sheet.tsx"
);

function parseHexColor(hex: string): [number, number, number] {
  const normalized = hex.replace("#", "").trim();
  const r = Number.parseInt(normalized.slice(0, 2), 16);
  const g = Number.parseInt(normalized.slice(2, 4), 16);
  const b = Number.parseInt(normalized.slice(4, 6), 16);
  return [r, g, b];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(parseHexColor(fgHex));
  const l2 = relativeLuminance(parseHexColor(bgHex));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("Dark mode hover contrast safeguards", () => {
  const globalsCss = fs.readFileSync(GLOBALS_CSS_PATH, "utf8");
  const detailSheetTsx = fs.readFileSync(DETAIL_SHEET_PATH, "utf8");

  it("overrides light paper hover tint on the expanded spotlight card in html.dark", () => {
    expect(detailSheetTsx).toContain("hover:bg-[#F4F0EA]/60");
    expect(globalsCss).toMatch(
      /html\.dark\s+\.hover\\:bg-\\\[\\#F4F0EA\\\]\\\/60:hover\s*\{[\s\S]*?background-color:\s*#242430;/
    );
    expect(globalsCss).toMatch(
      /html\.dark\s+\.hover\\:bg-\\\[\\#F4F0EA\\\]\\\/60:hover\s+\.text-\\\[\\#3F3F46\\\]\s*\{[\s\S]*?color:\s*#D4D4E2;/
    );
  });

  it("maintains WCAG AAA (>= 7:1) contrast on dark expanded card hover surfaces", () => {
    const hoveredSurface = "#242430";
    const englishTitleInk = "#F5F2EB";
    const secondaryLabelInk = "#D4D4E2";

    expect(contrastRatio(englishTitleInk, hoveredSurface)).toBeGreaterThanOrEqual(10);
    expect(contrastRatio(secondaryLabelInk, hoveredSurface)).toBeGreaterThanOrEqual(7);
  });

  it("overrides light white/yellow-tint hover utilities and neon hover backgrounds in html.dark", () => {
    expect(globalsCss).toMatch(
      /html\.dark\s+\.hover\\:bg-white:hover[^{]*\{[^}]*?background-color:\s*#2E2E3D;[^}]*?color:\s*#F5F2EB;/
    );
    expect(globalsCss).toMatch(
      /html\.dark\s+\.hover\\:bg-\\\[\\#FFE600\\\]\\\/40:hover\s*\{[^}]*?background-color:\s*#2E2D24;[^}]*?color:\s*#F5F2EB;/
    );
    expect(globalsCss).toMatch(
      /html\.dark\s+\.hover\\:bg-\\\[\\#FFE600\\\]:hover\s*\{[^}]*?background-color:\s*#FFE600;[^}]*?color:\s*#09090B;/
    );
    expect(globalsCss).toMatch(
      /html\.dark\s+\.hover\\:bg-\\\[\\#00F0FF\\\]:hover[^{]*\{[^}]*?background-color:\s*#00F0FF;[^}]*?color:\s*#09090B;/
    );
    expect(globalsCss).toMatch(
      /html\.dark\s+\.hover\\:bg-\\\[\\#A3E635\\\]:hover\s*\{[^}]*?background-color:\s*#A3E635;[^}]*?color:\s*#09090B;/
    );
    expect(globalsCss).toMatch(
      /html\.dark\s+\.hover\\:text-black:hover\s*\{[^}]*?color:\s*#F5F2EB;/
    );
  });

  it("prevents hover:text-black and nested neon-surface rules from overriding neon hover/active ink", () => {
    const hoverTextBlackIdx = globalsCss.indexOf("html.dark .hover\\:text-black:hover");
    const neonYellowHoverIdx = globalsCss.indexOf("html.dark .hover\\:bg-\\[\\#FFE600\\]:hover");
    const neonCyanHoverIdx = globalsCss.indexOf("html.dark .hover\\:bg-\\[\\#00F0FF\\]:hover");
    const neonLimeHoverIdx = globalsCss.indexOf("html.dark .hover\\:bg-\\[\\#A3E635\\]:hover");
    const neonMagentaHoverIdx = globalsCss.indexOf("html.dark .hover\\:bg-\\[\\#FF2E93\\]:hover");

    expect(hoverTextBlackIdx).toBeGreaterThan(-1);
    expect(neonYellowHoverIdx).toBeGreaterThan(hoverTextBlackIdx);
    expect(neonCyanHoverIdx).toBeGreaterThan(hoverTextBlackIdx);
    expect(neonLimeHoverIdx).toBeGreaterThan(hoverTextBlackIdx);
    expect(neonMagentaHoverIdx).toBeGreaterThan(hoverTextBlackIdx);

    const expectedExclusion =
      ":where(:not(.bg-\\[\\#FFE600\\], .bg-\\[\\#00F0FF\\], .bg-\\[\\#A3E635\\], .hover\\:bg-\\[\\#FFE600\\]:hover, .hover\\:bg-\\[\\#00F0FF\\]:hover, .hover\\:bg-\\[\\#A3E635\\]:hover, .active\\:bg-\\[\\#00F0FF\\]:active))";
    const nestedSelectors = [
      "html.dark .bg-\\[\\#FFE600\\] .bg-white .text-black",
      "html.dark .bg-\\[\\#00F0FF\\] .bg-white .text-black",
      "html.dark .bg-\\[\\#A3E635\\] .bg-white .text-black",
      "html.dark .bg-\\[\\#FFE600\\] .bg-\\[\\#F4F0EA\\] .text-black",
      "html.dark .bg-\\[\\#00F0FF\\] .bg-\\[\\#F4F0EA\\] .text-black",
      "html.dark .bg-\\[\\#A3E635\\] .bg-\\[\\#F4F0EA\\] .text-black",
    ];
    for (const selector of nestedSelectors) {
      expect(globalsCss).toContain(`${selector}${expectedExclusion}`);
    }
  });

  it("maintains WCAG AAA contrast on neon hover backgrounds with dark/white ink", () => {
    expect(contrastRatio("#09090B", "#FFE600")).toBeGreaterThanOrEqual(10);
    expect(contrastRatio("#09090B", "#00F0FF")).toBeGreaterThanOrEqual(10);
    expect(contrastRatio("#09090B", "#A3E635")).toBeGreaterThanOrEqual(10);
    expect(contrastRatio("#F5F2EB", "#2E2E3D")).toBeGreaterThanOrEqual(10);
    expect(contrastRatio("#F5F2EB", "#2E2D24")).toBeGreaterThanOrEqual(10);
  });
});
