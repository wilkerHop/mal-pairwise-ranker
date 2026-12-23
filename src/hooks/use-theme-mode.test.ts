import { describe, expect, it } from "vitest";
import { parseStoredTheme, resolveInitialTheme } from "./use-theme-mode";

describe("use-theme-mode helpers", () => {
  it("parses valid theme strings and rejects invalid values", () => {
    expect(parseStoredTheme("dark")).toBe("dark");
    expect(parseStoredTheme("light")).toBe("light");
    expect(parseStoredTheme("sepia")).toBeNull();
    expect(parseStoredTheme(null)).toBeNull();
  });

  it("prefers explicit stored theme over system preference", () => {
    expect(resolveInitialTheme("light", true)).toBe("light");
    expect(resolveInitialTheme("dark", false)).toBe("dark");
  });

  it("falls back to system preference when no stored theme exists", () => {
    expect(resolveInitialTheme(null, true)).toBe("dark");
    expect(resolveInitialTheme(null, false)).toBe("light");
    expect(resolveInitialTheme("invalid", true)).toBe("dark");
  });
});
