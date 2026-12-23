"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

export type ThemeMode = "light" | "dark";

export const THEME_STORAGE_KEY = "mal-ranker-theme";
const THEME_CHANGE_EVENT = "mal-ranker-theme-change";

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

function readThemeSnapshot(): ThemeMode {
  if (typeof window === "undefined") {
    return "light";
  }
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    const prefersDark =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;
    return resolveInitialTheme(stored, prefersDark);
  } catch {
    return "light";
  }
}

function subscribeTheme(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === THEME_STORAGE_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(THEME_CHANGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(THEME_CHANGE_EVENT, onStoreChange);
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
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota / privacy mode errors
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

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    writeThemeMode(next);
  }, []);

  const toggleTheme = useCallback(() => {
    writeThemeMode(readThemeSnapshot() === "dark" ? "light" : "dark");
  }, []);

  return { theme, isDark: theme === "dark", setTheme, toggleTheme };
}
