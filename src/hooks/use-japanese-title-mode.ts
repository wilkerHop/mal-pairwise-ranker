"use client";

import {
  useUserPreferences,
  type JapaneseTitleMode,
} from "./use-user-preferences";

export type { JapaneseTitleMode };

export function useJapaneseTitleMode(): {
  mode: JapaneseTitleMode;
  setMode: (next: JapaneseTitleMode) => void;
  toggleMode: () => void;
} {
  const { preferences, setJapaneseTitleMode, toggleJapaneseTitleMode } = useUserPreferences();
  return {
    mode: preferences.japaneseTitleMode,
    setMode: setJapaneseTitleMode,
    toggleMode: toggleJapaneseTitleMode,
  };
}

export function getJapaneseSubtitle(
  anime: { titleJa: string; titleMain: string },
  mode: JapaneseTitleMode
): string {
  return mode === "romaji" ? anime.titleMain : anime.titleJa;
}
