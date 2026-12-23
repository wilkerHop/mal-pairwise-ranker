"use client";

import { useCallback, useSyncExternalStore } from "react";

export type JapaneseTitleMode = "kanji" | "romaji";

export interface CardDisplayPreferences {
  showJapaneseTitle: boolean;
  showRelation: boolean;
  showMalScore: boolean;
  showSeason: boolean;
  showMediaType: boolean;
  showSource: boolean;
  showRuntime: boolean;
  showEpisodes: boolean;
  showStudios: boolean;
  showGenres: boolean;
}

export interface UserPreferences {
  japaneseTitleMode: JapaneseTitleMode;
  showStrengthBorder: boolean;
  cardFields: CardDisplayPreferences;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  japaneseTitleMode: "kanji",
  showStrengthBorder: true,
  cardFields: {
    showJapaneseTitle: true,
    showRelation: true,
    showMalScore: true,
    showSeason: true,
    showMediaType: true,
    showSource: true,
    showRuntime: true,
    showEpisodes: true,
    showStudios: true,
    showGenres: true,
  },
};

const STORAGE_KEY = "mal_ranker_user_preferences_v1";
const LEGACY_JP_KEY = "mal_ranker_jp_title_mode";
const CHANGE_EVENT = "mal-ranker-user-preferences-change";

let cachedRaw: string | null = null;
let cachedSnapshot: UserPreferences = DEFAULT_USER_PREFERENCES;

function parsePreferences(): UserPreferences {
  if (typeof window === "undefined") {
    return DEFAULT_USER_PREFERENCES;
  }

  const raw = window.localStorage.getItem(STORAGE_KEY);
  const legacyJp = window.localStorage.getItem(LEGACY_JP_KEY);
  const cacheKey = `${raw ?? ""}|${legacyJp ?? ""}`;

  if (cachedRaw === cacheKey) {
    return cachedSnapshot;
  }

  let next: UserPreferences = DEFAULT_USER_PREFERENCES;
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<UserPreferences> & {
        cardFields?: Partial<CardDisplayPreferences>;
      };
      next = {
        japaneseTitleMode: parsed.japaneseTitleMode === "romaji" ? "romaji" : "kanji",
        showStrengthBorder:
          parsed.showStrengthBorder ?? DEFAULT_USER_PREFERENCES.showStrengthBorder,
        cardFields: {
          showJapaneseTitle:
            parsed.cardFields?.showJapaneseTitle ?? DEFAULT_USER_PREFERENCES.cardFields.showJapaneseTitle,
          showRelation:
            parsed.cardFields?.showRelation ?? DEFAULT_USER_PREFERENCES.cardFields.showRelation,
          showMalScore:
            parsed.cardFields?.showMalScore ?? DEFAULT_USER_PREFERENCES.cardFields.showMalScore,
          showSeason:
            parsed.cardFields?.showSeason ?? DEFAULT_USER_PREFERENCES.cardFields.showSeason,
          showMediaType:
            parsed.cardFields?.showMediaType ?? DEFAULT_USER_PREFERENCES.cardFields.showMediaType,
          showSource:
            parsed.cardFields?.showSource ?? DEFAULT_USER_PREFERENCES.cardFields.showSource,
          showRuntime:
            parsed.cardFields?.showRuntime ?? DEFAULT_USER_PREFERENCES.cardFields.showRuntime,
          showEpisodes:
            parsed.cardFields?.showEpisodes ?? DEFAULT_USER_PREFERENCES.cardFields.showEpisodes,
          showStudios:
            parsed.cardFields?.showStudios ?? DEFAULT_USER_PREFERENCES.cardFields.showStudios,
          showGenres:
            parsed.cardFields?.showGenres ?? DEFAULT_USER_PREFERENCES.cardFields.showGenres,
        },
      };
    } catch {
      next = DEFAULT_USER_PREFERENCES;
    }
  } else if (legacyJp === "romaji") {
    next = {
      ...DEFAULT_USER_PREFERENCES,
      japaneseTitleMode: "romaji",
    };
  }

  cachedRaw = cacheKey;
  cachedSnapshot = next;
  return next;
}

function writePreferences(next: UserPreferences): void {
  if (typeof window === "undefined") {
    return;
  }
  const serialized = JSON.stringify(next);
  window.localStorage.setItem(STORAGE_KEY, serialized);
  window.localStorage.setItem(LEGACY_JP_KEY, next.japaneseTitleMode);
  cachedRaw = `${serialized}|${next.japaneseTitleMode}`;
  cachedSnapshot = next;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const handler = () => callback();
  window.addEventListener("storage", handler);
  window.addEventListener(CHANGE_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(CHANGE_EVENT, handler);
  };
}

export function useUserPreferences() {
  const preferences = useSyncExternalStore<UserPreferences>(
    subscribe,
    parsePreferences,
    () => DEFAULT_USER_PREFERENCES
  );

  const updatePreferences = useCallback(
    (updater: (prev: UserPreferences) => UserPreferences) => {
      const current = parsePreferences();
      writePreferences(updater(current));
    },
    []
  );

  const setJapaneseTitleMode = useCallback(
    (mode: JapaneseTitleMode) => {
      updatePreferences((prev) => ({ ...prev, japaneseTitleMode: mode }));
    },
    [updatePreferences]
  );

  const toggleJapaneseTitleMode = useCallback(() => {
    updatePreferences((prev) => ({
      ...prev,
      japaneseTitleMode: prev.japaneseTitleMode === "kanji" ? "romaji" : "kanji",
    }));
  }, [updatePreferences]);

  const setShowStrengthBorder = useCallback(
    (enabled: boolean) => {
      updatePreferences((prev) => ({ ...prev, showStrengthBorder: enabled }));
    },
    [updatePreferences]
  );

  const setCardField = useCallback(
    (field: keyof CardDisplayPreferences, visible: boolean) => {
      updatePreferences((prev) => ({
        ...prev,
        cardFields: {
          ...prev.cardFields,
          [field]: visible,
        },
      }));
    },
    [updatePreferences]
  );

  const resetPreferences = useCallback(() => {
    writePreferences(DEFAULT_USER_PREFERENCES);
  }, []);

  return {
    preferences,
    setJapaneseTitleMode,
    toggleJapaneseTitleMode,
    setShowStrengthBorder,
    setCardField,
    resetPreferences,
  };
}
