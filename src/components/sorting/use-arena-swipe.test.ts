import { describe, expect, it } from "vitest";
import { classifySwipeIntent } from "./use-arena-swipe";

describe("classifySwipeIntent", () => {
  it("detects swipe left and swipe right to pick cards", () => {
    expect(classifySwipeIntent(-80, 10, true, true)).toBe("pick-left");
    expect(classifySwipeIntent(80, -12, true, true)).toBe("pick-right");
  });

  it("detects swipe down to undo and swipe up to skip", () => {
    expect(classifySwipeIntent(8, 90, true, true)).toBe("undo");
    expect(classifySwipeIntent(-10, -90, true, true)).toBe("skip");
  });

  it("respects canUndo/canSkip guards and ignores short taps or diagonal jitter", () => {
    expect(classifySwipeIntent(0, 90, false, true)).toBe("none");
    expect(classifySwipeIntent(0, -90, true, false)).toBe("none");
    expect(classifySwipeIntent(20, 10, true, true)).toBe("none");
    expect(classifySwipeIntent(55, 55, true, true)).toBe("none");
  });
});
