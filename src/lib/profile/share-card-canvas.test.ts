import { describe, expect, it } from "vitest";
import { wrapTextLines } from "./share-card-canvas";

function makeFakeContext(charWidth = 10): CanvasRenderingContext2D {
  return {
    measureText: (text: string) => ({ width: text.length * charWidth }),
  } as unknown as CanvasRenderingContext2D;
}

describe("wrapTextLines", () => {
  it("fills the final allowed line before breaking and truncating", () => {
    const ctx = makeFakeContext(10);
    // maxWidth = 120 (12 chars): line 1 = "Alpha Beta" (10), line 2 = "Gamma Delta" (11)
    // "Epsilon" overflows -> trailing ellipsis applied after keeping both words on line 2.
    const lines = wrapTextLines(ctx, "Alpha Beta Gamma Delta Epsilon", 120, 2);

    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe("Alpha Beta");
    expect(lines[1]).toBe("Gamma Delta…");
  });

  it("does not truncate when text fits cleanly within maxLines", () => {
    const ctx = makeFakeContext(10);
    const lines = wrapTextLines(ctx, "Alpha Beta Gamma Delta", 120, 2);

    expect(lines).toEqual(["Alpha Beta", "Gamma Delta"]);
  });

  it("truncates to maxWidth when adding an ellipsis on the final line", () => {
    const ctx = makeFakeContext(10);
    // maxWidth = 110 (11 chars): "Gamma Delta" (11) + "…" (12) trims down to fit 11 chars.
    const lines = wrapTextLines(ctx, "Alpha Beta Gamma Delta Epsilon", 110, 2);

    expect(lines).toEqual(["Alpha Beta", "Gamma Delt…"]);
    expect((lines[1] ?? "").length).toBeLessThanOrEqual(11);
  });

  it("truncates single-line overflow with an ellipsis", () => {
    const ctx = makeFakeContext(10);
    const lines = wrapTextLines(ctx, "Alpha Beta Gamma", 80, 1);

    expect(lines).toEqual(["Alpha…"]);
  });
});
