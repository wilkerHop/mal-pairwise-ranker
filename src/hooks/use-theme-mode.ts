"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

export type ThemeMode = "light" | "dark";

export const THEME_STORAGE_KEY = "mal-ranker-theme";
const THEME_CHANGE_EVENT = "mal-ranker-theme-change";
const DARK_MEDIA_QUERY = "(prefers-color-scheme: dark)";

/**
 * In-memory fallback so toggling still keeps all subscribers & DOM in sync
 * even when localStorage is blocked or read-only.
 */
let memoryThemeOverride: ThemeMode | null = null;

export function resetThemeMemoryOverrideForTests(): void {
  memoryThemeOverride = null;
}

export function parseStoredTheme(raw: string | null): ThemeMode | null {
  if (raw === "dark" || raw === "light") {
    return raw;
  }
  return null;
}

export function resolveInitialTheme(
  storedRaw: string | null,
  prefersDark: boolean
): ThemeMode {
  return parseStoredTheme(storedRaw) ?? (prefersDark ? "dark" : "light");
}

function readStoredThemeSafely(): ThemeMode | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return parseStoredTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return null;
  }
}

function readSystemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    return window.matchMedia(DARK_MEDIA_QUERY).matches;
  } catch {
    return false;
  }
}

export function readThemeSnapshot(): ThemeMode {
  if (typeof window === "undefined") {
    return "light";
  }
  if (memoryThemeOverride !== null) {
    return memoryThemeOverride;
  }
  return resolveInitialTheme(readStoredThemeSafely(), readSystemPrefersDark());
}

export function subscribeTheme(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === THEME_STORAGE_KEY) {
      memoryThemeOverride = parseStoredTheme(event.newValue);
      onStoreChange();
    }
  };

  const onMediaChange = () => {
    if (memoryThemeOverride === null && readStoredThemeSafely() === null) {
      applyThemeToDocument(readThemeSnapshot());
      onStoreChange();
    }
  };

  window.addEventListener("storage", onStorage);
  window.addEventListener(THEME_CHANGE_EVENT, onStoreChange);

  let mediaQueryList: MediaQueryList | null = null;
  if (typeof window.matchMedia === "function") {
    try {
      mediaQueryList = window.matchMedia(DARK_MEDIA_QUERY);
      mediaQueryList.addEventListener("change", onMediaChange);
    } catch {
      mediaQueryList = null;
    }
  }

  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(THEME_CHANGE_EVENT, onStoreChange);
    mediaQueryList?.removeEventListener("change", onMediaChange);
  };
}

export function applyThemeToDocument(mode: ThemeMode): void {
  if (typeof document === "undefined") {
    return;
  }
  const root = document.documentElement;
  root.classList.toggle("dark", mode === "dark");
  root.dataset.theme = mode;
  root.style.colorScheme = mode;
}

export function writeThemeMode(mode: ThemeMode): void {
  if (typeof window === "undefined") {
    return;
  }
  memoryThemeOverride = mode;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Keep memoryThemeOverride active so UI & DOM stay consistent without storage
  }
  applyThemeToDocument(mode);
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

export function useThemeMode() {
  const theme = useSyncExternalStore<ThemeMode>(
    subscribeTheme,
    readThemeSnapshot,
    () => "light"
  );

  // Sync using the real client snapshot so hydration never overwrites the pre-paint
  // dark class with the temporary "light" server snapshot.
  useEffect(() => {
    applyThemeToDocument(readThemeSnapshot());
  }, [theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    writeThemeMode(next);
  }, []);

  const toggleTheme = useCallback(() => {
    writeThemeMode(readThemeSnapshot() === "dark" ? "light" : "dark");
  }, []);

  return { theme, isDark: theme === "dark", setTheme, toggleTheme };
}
