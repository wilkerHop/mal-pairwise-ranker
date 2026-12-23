import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  parseStoredTheme,
  readThemeSnapshot,
  resetThemeMemoryOverrideForTests,
  resolveInitialTheme,
  subscribeTheme,
  THEME_STORAGE_KEY,
  writeThemeMode,
} from "./use-theme-mode";

describe("use-theme-mode helpers", () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;

  beforeEach(() => {
    resetThemeMemoryOverrideForTests();
  });

  afterEach(() => {
    resetThemeMemoryOverrideForTests();
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, "window", {
      value: originalWindow,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "document", {
      value: originalDocument,
      configurable: true,
      writable: true,
    });
  });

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

  it("falls back to system dark preference when localStorage throws", () => {
    const mockWindow = {
      localStorage: {
        getItem: () => {
          throw new Error("SecurityError: storage blocked");
        },
        setItem: () => {
          throw new Error("SecurityError: storage blocked");
        },
      },
      matchMedia: () => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    };
    Object.defineProperty(globalThis, "window", {
      value: mockWindow,
      configurable: true,
      writable: true,
    });

    expect(readThemeSnapshot()).toBe("dark");
  });

  it("keeps snapshots and DOM consistent in memory when localStorage.setItem fails", () => {
    const listeners = new Map<string, Set<EventListener>>();
    const classSet = new Set<string>();
    const mockDocument = {
      documentElement: {
        classList: {
          toggle: (name: string, force?: boolean) => {
            if (force) classSet.add(name);
            else classSet.delete(name);
          },
        },
        dataset: {} as Record<string, string>,
        style: { colorScheme: "" },
      },
    };
    const mockWindow = {
      localStorage: {
        getItem: () => null,
        setItem: () => {
          throw new Error("QuotaExceededError");
        },
      },
      matchMedia: () => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
      addEventListener: (type: string, fn: EventListener) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)?.add(fn);
      },
      removeEventListener: (type: string, fn: EventListener) => {
        listeners.get(type)?.delete(fn);
      },
      dispatchEvent: (event: Event) => {
        listeners.get(event.type)?.forEach((fn) => fn(event));
        return true;
      },
    };
    Object.defineProperty(globalThis, "window", {
      value: mockWindow,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "document", {
      value: mockDocument,
      configurable: true,
      writable: true,
    });

    const onChange = vi.fn();
    const unsub = subscribeTheme(onChange);

    writeThemeMode("dark");
    expect(readThemeSnapshot()).toBe("dark");
    expect(classSet.has("dark")).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);

    writeThemeMode("light");
    expect(readThemeSnapshot()).toBe("light");
    expect(classSet.has("dark")).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(2);

    unsub();
  });

  it("reacts to OS prefers-color-scheme media query changes when no explicit theme is stored", () => {
    let prefersDark = false;
    const mediaHandlers: Array<() => void> = [];
    const store = new Map<string, string>();
    const classSet = new Set<string>();

    const mockDocument = {
      documentElement: {
        classList: {
          toggle: (name: string, force?: boolean) => {
            if (force) classSet.add(name);
            else classSet.delete(name);
          },
        },
        dataset: {} as Record<string, string>,
        style: { colorScheme: "" },
      },
    };
    const mockWindow = {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, val: string) => store.set(key, val),
      },
      matchMedia: () => ({
        get matches() {
          return prefersDark;
        },
        addEventListener: (_event: string, fn: () => void) => {
          mediaHandlers.push(fn);
        },
        removeEventListener: vi.fn(),
      }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    };
    Object.defineProperty(globalThis, "window", {
      value: mockWindow,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "document", {
      value: mockDocument,
      configurable: true,
      writable: true,
    });

    const onChange = vi.fn();
    const unsub = subscribeTheme(onChange);
    expect(readThemeSnapshot()).toBe("light");

    prefersDark = true;
    mediaHandlers.forEach((fn) => fn());
    expect(readThemeSnapshot()).toBe("dark");
    expect(classSet.has("dark")).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);

    // Explicit user preference takes precedence over subsequent OS changes
    store.set(THEME_STORAGE_KEY, "light");
    prefersDark = false;
    mediaHandlers.forEach((fn) => fn());
    expect(readThemeSnapshot()).toBe("light");
    expect(onChange).toHaveBeenCalledTimes(1);

    unsub();
  });
});
