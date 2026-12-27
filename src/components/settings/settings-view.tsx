"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Check,
  Compass,
  EyeOff,
  Languages,
  LogOut,
  Moon,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  User,
} from "lucide-react";
import {
  AnimeComparisonCard,
  STRENGTH_TIER_META,
  type StrengthComparisonTier,
} from "@/components/sorting/anime-comparison-card";
import { RouteTutorialController } from "@/components/tutorials/route-tutorial-controller";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  emitTutorialAction,
  setPendingTutorialLaunch,
  useTutorials,
} from "@/hooks/use-tutorials";
import {
  useUserPreferences,
  type CardDisplayPreferences,
  type UserPreferences,
} from "@/hooks/use-user-preferences";
import { useThemeMode } from "@/hooks/use-theme-mode";
import { TUTORIAL_DEFINITIONS, type TutorialId } from "@/lib/tutorials";
import type { AnimeCardDTO } from "@/server/collections/service";

interface SettingsViewProps {
  username: string;
  avatarUrl: string | null;
  syncedAnimeCount: number;
  collectionCount: number;
  initialSyncedAt: string | null;
  initialExcludeHentai: boolean;
}

const SAMPLE_PREVIEW_ANIME: AnimeCardDTO = {
  id: "preview-sample",
  malAnimeId: 52991,
  titleMain: "Sousou no Frieren",
  titleEn: "Frieren: Beyond Journey's End",
  titleJa: "葬送のフリーレン",
  posterUrl: null,
  season: "Fall",
  seasonYear: 2023,
  studios: ["Madhouse"],
  genres: ["Adventure", "Drama", "Fantasy"],
  malScore: 10,
  meanScore: 9.3,
  numEpisodes: 28,
  averageEpisodeDuration: 1440,
  mediaType: "tv",
  source: "manga",
  rating: "pg_13",
  relationSummary: "Prequel of Frieren: Season 2",
};

const CARD_PROPERTY_TOGGLES: ReadonlyArray<{
  key: keyof CardDisplayPreferences;
  label: string;
  description: string;
}> = [
  {
    key: "showJapaneseTitle",
    label: "Native Japanese Title",
    description: "Display the Kanji or Romaji Japanese subtitle below the English title",
  },
  {
    key: "showRelation",
    label: "Related Entry Description",
    description:
      'Show MAL franchise relation context (e.g. "3rd entry of X", "Prequel of X", "Side story of X")',
  },
  {
    key: "showMalScore",
    label: "MAL Community Score",
    description: "Show the MAL community score badge on the card",
  },
  {
    key: "showSeason",
    label: "Release Season & Year",
    description: "Show release season tag (e.g. Fall 2023)",
  },
  {
    key: "showMediaType",
    label: "Media Type",
    description: "Show format (TV, Movie, OVA, ONA, Special)",
  },
  {
    key: "showSource",
    label: "Adapted Source",
    description:
      "Show original source material on desktop cards and in the mobile Tap-to-Focus Spotlight view",
  },
  {
    key: "showEpisodes",
    label: "Episode Count (> 1 ep)",
    description: "Show total episodes for multi-episode series (hidden on 1-episode entries)",
  },
  {
    key: "showRuntime",
    label: "Total Runtime",
    description: "Show total watch duration (episode duration × episodes)",
  },
  {
    key: "showStudios",
    label: "Studios",
    description:
      "Show animation studio pills on desktop cards and in the mobile Tap-to-Focus Spotlight view",
  },
  {
    key: "showGenres",
    label: "Genres & Themes",
    description:
      "Show genre/theme badges on desktop cards and in the mobile Tap-to-Focus Spotlight view",
  },
];

const STRENGTH_TIERS_SHOWCASE: readonly StrengthComparisonTier[] = [
  "sovereign",
  "ascendant",
  "contender",
  "eclipse",
  "underdog",
];

export function SettingsView({
  username,
  avatarUrl,
  syncedAnimeCount,
  collectionCount,
  initialSyncedAt,
  initialExcludeHentai,
}: SettingsViewProps) {
  const router = useRouter();
  const {
    preferences,
    setJapaneseTitleMode,
    setShowStrengthBorder,
    setCardField,
    resetPreferences,
  } = useUserPreferences();
  const { theme, setTheme } = useThemeMode();
  const {
    state: tutorialState,
    hydrated: tutorialsHydrated,
    activeTutorialId,
    activeSessionId,
    startTutorial,
    resetTutorialPrompts,
  } = useTutorials();

  const isSettingsTutorialActive = activeTutorialId === "settings-guide";
  const [tutorialDraft, setTutorialDraft] = useState<{
    sessionId: number;
    prefs: UserPreferences;
  } | null>(null);
  const displayedPreferences =
    isSettingsTutorialActive && tutorialDraft?.sessionId === activeSessionId
      ? tutorialDraft.prefs
      : preferences;

  const [tutorialResetNote, setTutorialResetNote] = useState<string | null>(null);
  const [excludeHentai, setExcludeHentai] = useState(initialExcludeHentai);
  const latestExcludeHentaiRef = useRef(initialExcludeHentai);
  const [filterStatus, setFilterStatus] = useState<string | null>(null);
  const [previewTier, setPreviewTier] = useState<StrengthComparisonTier>("sovereign");

  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(
    initialSyncedAt ? `Last synced ${new Date(initialSyncedAt).toLocaleString()}` : null
  );
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearStatus, setClearStatus] = useState<string | null>(null);

  function handleToggleExcludeHentai() {
    if (isSettingsTutorialActive) {
      emitTutorialAction("settings:appearance-or-filter");
      return;
    }
    const nextValue = !excludeHentai;
    latestExcludeHentaiRef.current = nextValue;
    // 100% Optimistic toggle — takes effect instantaneously without waiting on network
    setExcludeHentai(nextValue);
    setFilterStatus(
      nextValue
        ? "Hentai (Rx) & Erotica entries excluded across your collections."
        : "Hentai (Rx) & Erotica entries restored across your collections."
    );

    void fetch("/api/user/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ excludeHentai: nextValue }),
      keepalive: true,
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          refreshedCollections?: number;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error ?? "Could not update Content Filter preference.");
        }
        if (latestExcludeHentaiRef.current === nextValue && data.refreshedCollections != null) {
          setFilterStatus(
            nextValue
              ? `Hentai (Rx) & Erotica entries excluded across ${data.refreshedCollections} collections.`
              : `Hentai (Rx) & Erotica entries restored across ${data.refreshedCollections} collections.`
          );
        }
      })
      .catch((err: unknown) => {
        if (latestExcludeHentaiRef.current === nextValue) {
          latestExcludeHentaiRef.current = !nextValue;
          setExcludeHentai(!nextValue);
          setFilterStatus(
            err instanceof Error ? err.message : "Network error while updating content filter."
          );
        }
      });
  }

  async function handleSyncFromMal() {
    setSyncing(true);
    setSyncStatus(null);
    try {
      const res = await fetch("/api/mal/sync", { method: "POST" });
      const data = (await res.json()) as {
        syncedCount?: number;
        collectionsCreated?: number;
        error?: string;
      };
      if (!res.ok) {
        setSyncStatus(data.error ?? "Sync failed");
        return;
      }
      const suffix =
        data.collectionsCreated && data.collectionsCreated > 0
          ? ` • ${data.collectionsCreated} new rating collections created`
          : "";
      setSyncStatus(`Synced ${data.syncedCount ?? 0} scored anime from MAL${suffix}`);
      router.refresh();
    } catch {
      setSyncStatus("Network error while syncing from MAL.");
    } finally {
      setSyncing(false);
    }
  }

  async function handleClearUserData() {
    setClearing(true);
    setClearStatus(null);
    try {
      const res = await fetch("/api/user/reset-data", { method: "POST" });
      const data = (await res.json()) as {
        preservedEntries?: number;
        recreatedCollections?: number;
        error?: string;
      };
      if (!res.ok) {
        setClearStatus(data.error ?? "Failed to clear user data.");
        return;
      }
      setConfirmClear(false);
      setClearStatus(
        `Cleared all rankings & collections. Kept ${data.preservedEntries ?? 0} synced entries and created ${data.recreatedCollections ?? 0} fresh rating lists.`
      );
      router.refresh();
    } catch {
      setClearStatus("Network error while clearing user data.");
    } finally {
      setClearing(false);
    }
  }

  function handleLaunchTutorial(id: TutorialId) {
    setTutorialResetNote(null);
    if (id === "settings-guide") {
      startTutorial(id);
      return;
    }
    const def = TUTORIAL_DEFINITIONS.find((item) => item.id === id);
    const targetHref = def?.launchHref ?? "/";
    setPendingTutorialLaunch(id);
    router.push(`${targetHref}?tutorial=${encodeURIComponent(id)}`);
  }

  function handleResetTutorials() {
    resetTutorialPrompts();
    setTutorialResetNote("All guided tutorial prompts have been reset.");
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  function handleSelectTheme(nextTheme: "light" | "dark") {
    if (isSettingsTutorialActive) {
      emitTutorialAction("settings:appearance-or-filter");
      return;
    }
    setTheme(nextTheme);
  }

  function handleSelectJapaneseTitleMode(mode: "kanji" | "romaji") {
    if (isSettingsTutorialActive) {
      setTutorialDraft((prev) => {
        const base = prev?.sessionId === activeSessionId ? prev.prefs : preferences;
        return {
          sessionId: activeSessionId,
          prefs: { ...base, japaneseTitleMode: mode },
        };
      });
      emitTutorialAction("settings:script-or-border");
      return;
    }
    setJapaneseTitleMode(mode);
  }

  function handleToggleStrengthBorder() {
    if (isSettingsTutorialActive) {
      setTutorialDraft((prev) => {
        const base = prev?.sessionId === activeSessionId ? prev.prefs : preferences;
        return {
          sessionId: activeSessionId,
          prefs: { ...base, showStrengthBorder: !base.showStrengthBorder },
        };
      });
      emitTutorialAction("settings:script-or-border");
      return;
    }
    setShowStrengthBorder(!preferences.showStrengthBorder);
  }

  function handlePreviewStrengthTier(tier: StrengthComparisonTier) {
    if (isSettingsTutorialActive) {
      setTutorialDraft((prev) => {
        const base = prev?.sessionId === activeSessionId ? prev.prefs : preferences;
        return {
          sessionId: activeSessionId,
          prefs: { ...base, showStrengthBorder: true },
        };
      });
      setPreviewTier(tier);
      emitTutorialAction("settings:script-or-border");
      return;
    }
    if (!preferences.showStrengthBorder) {
      setShowStrengthBorder(true);
    }
    setPreviewTier(tier);
  }

  function handleToggleCardField(field: keyof CardDisplayPreferences) {
    if (isSettingsTutorialActive) {
      setTutorialDraft((prev) => {
        const base = prev?.sessionId === activeSessionId ? prev.prefs : preferences;
        return {
          sessionId: activeSessionId,
          prefs: {
            ...base,
            cardFields: {
              ...base.cardFields,
              [field]: !base.cardFields[field],
            },
          },
        };
      });
      emitTutorialAction("settings:toggle-card-field");
      return;
    }
    setCardField(field, !preferences.cardFields[field]);
  }

  const effectivePreviewTier: StrengthComparisonTier = displayedPreferences.showStrengthBorder
    ? previewTier
    : "prism-left";

  return (
    <div className="space-y-8">
      <header className="space-y-2 rounded-[2px] border-[3px] border-black bg-white p-4 shadow-[4px_4px_0px_#000000] sm:p-5 sm:shadow-[6px_6px_0px_#000000]">
        <h1 className="flex items-center gap-2.5 font-display text-2xl uppercase tracking-tight text-black sm:text-3xl">
          <Settings className="h-7 w-7" />
          Settings
        </h1>
        <p className="text-sm font-medium text-[#3F3F46]">
          Customize card visibility, content filters, Japanese title style, zine border frames, MAL
          sync, and data resets.
        </p>
      </header>

      <RouteTutorialController route="settings" />

      {/* Account & MAL Sync */}
      <Card data-tutorial-id="settings-account-sync">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[2px] border-2 border-black bg-[#FFE600] shadow-[3px_3px_0px_#000000]">
                {avatarUrl ? (
                  <Image
                    src={avatarUrl}
                    alt={username}
                    fill
                    unoptimized
                    sizes="48px"
                    className="object-cover"
                  />
                ) : (
                  <User className="h-5 w-5 text-black" />
                )}
              </div>
              <div>
                <CardTitle className="text-lg">{username}</CardTitle>
                <CardDescription className="font-mono text-xs font-bold">
                  {syncedAnimeCount} synced anime • {collectionCount} collections
                </CardDescription>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleSyncFromMal()}
                disabled={syncing || clearing}
                data-testid="settings-sync-mal"
              >
                <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
                {syncing ? "Syncing..." : "Sync Data from MAL"}
              </Button>
              <Button variant="outline" size="sm" onClick={() => void handleLogout()}>
                <LogOut className="h-4 w-4" />
                Sign out
              </Button>
            </div>
          </div>
        </CardHeader>
        {syncStatus ? (
          <CardContent className="pt-0">
            <p className="font-mono text-xs font-bold text-[#3F3F46]" data-testid="settings-sync-status">
              {syncStatus}
            </p>
          </CardContent>
        ) : null}
      </Card>

      {/* Appearance (Light / Dark Mode) */}
      <Card data-tutorial-id="settings-appearance">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            {theme === "dark" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            Appearance Theme
          </CardTitle>
          <CardDescription>
            Switch anytime between Light Paper Zine and High-Contrast Dark Ink Zine. You can also
            toggle directly from the top navigation bar.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => handleSelectTheme("light")}
            data-testid="settings-theme-light"
            className={`zine-press rounded-[2px] border-2 border-black p-3 text-left shadow-[3px_3px_0px_#000000] cursor-pointer ${
              theme === "light" ? "bg-[#FFE600] text-black" : "bg-[#F4F0EA] text-black"
            }`}
          >
            <p className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase">
              <Sun className="h-3.5 w-3.5" />
              Light Mode
            </p>
            <p className="mt-1 text-xs font-medium text-[#3F3F46]">Warm zine paper &amp; black ink</p>
          </button>
          <button
            type="button"
            onClick={() => handleSelectTheme("dark")}
            data-testid="settings-theme-dark"
            className={`zine-press rounded-[2px] border-2 border-black p-3 text-left shadow-[3px_3px_0px_#000000] cursor-pointer ${
              theme === "dark" ? "bg-[#FFE600] text-black" : "bg-[#F4F0EA] text-black"
            }`}
          >
            <p className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase">
              <Moon className="h-3.5 w-3.5" />
              Dark Mode
            </p>
            <p className="mt-1 text-xs font-medium text-[#3F3F46]">Charcoal canvas &amp; bright ink</p>
          </button>
        </CardContent>
      </Card>

      {/* Content Filter + Japanese Title Format */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card data-tutorial-id="settings-content-filter">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <EyeOff className="h-4 w-4" />
              Content Filter
            </CardTitle>
            <CardDescription>
              Hide Hentai (Rx / Hentai genre) &amp; Erotica entries from sorting queues, Endless
              Mode, collections, and Global Rankings.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <button
              type="button"
              role="switch"
              aria-checked={excludeHentai}
              data-testid="settings-exclude-hentai-toggle"
              onClick={handleToggleExcludeHentai}
              className={`zine-press flex w-full items-center justify-between gap-2 rounded-[2px] border-2 border-black px-3 py-3 text-left font-mono text-xs font-bold uppercase shadow-[3px_3px_0px_#000000] cursor-pointer sm:px-4 ${
                excludeHentai ? "bg-[#A3E635] text-black" : "bg-[#F4F0EA] text-black"
              }`}
            >
              <span className="min-w-0 leading-snug">Exclude Hentai (Rx) &amp; Erotica entries</span>
              <Badge variant={excludeHentai ? "default" : "outline"}>
                {excludeHentai ? "ON" : "OFF"}
              </Badge>
            </button>
            {filterStatus ? (
              <p
                className="rounded-[2px] border-2 border-black bg-[#A3E635] px-2.5 py-1.5 font-mono text-xs font-bold text-black"
                data-testid="settings-exclude-hentai-status"
              >
                {filterStatus}
              </p>
            ) : (
              <p className="font-mono text-[11px] text-[#3F3F46]">
                Synced MAL metadata stays intact — toggle off anytime to restore.
              </p>
            )}
          </CardContent>
        </Card>

        <Card data-tutorial-id="settings-jp-script">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Languages className="h-4 w-4" />
              Native Japanese Title Format
            </CardTitle>
            <CardDescription>
              Choose whether cards display native Kanji/Kana or Romanised Japanese titles.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleSelectJapaneseTitleMode("kanji")}
              data-testid="settings-jp-kanji"
              className={`zine-press rounded-[2px] border-2 border-black p-3 text-left shadow-[3px_3px_0px_#000000] cursor-pointer ${
                displayedPreferences.japaneseTitleMode === "kanji"
                  ? "bg-[#FFE600] text-black"
                  : "bg-[#F4F0EA] text-black hover:bg-white"
              }`}
            >
              <p className="font-mono text-xs font-bold uppercase">日本語 (Kanji)</p>
              <p className="mt-1 text-xs font-medium text-[#3F3F46]">葬送のフリーレン</p>
            </button>
            <button
              type="button"
              onClick={() => handleSelectJapaneseTitleMode("romaji")}
              data-testid="settings-jp-romaji"
              className={`zine-press rounded-[2px] border-2 border-black p-3 text-left shadow-[3px_3px_0px_#000000] cursor-pointer ${
                displayedPreferences.japaneseTitleMode === "romaji"
                  ? "bg-[#FFE600] text-black"
                  : "bg-[#F4F0EA] text-black hover:bg-white"
              }`}
            >
              <p className="font-mono text-xs font-bold uppercase">Romaji</p>
              <p className="mt-1 text-xs font-medium text-[#3F3F46]">Sousou no Frieren</p>
            </button>
          </CardContent>
        </Card>
      </div>

      {/* Fancy Strength Distinction Borders */}
      <Card data-tutorial-id="settings-strength-borders">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4" />
            Manga Zine Card Border Distinction
          </CardTitle>
          <CardDescription>
            Every comparison pair always displays two distinct graphic frames. Toggle ON to encode
            relative strength, or OFF for neutral Acid Yellow & Electric Cyan frames.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <button
            type="button"
            role="switch"
            aria-checked={displayedPreferences.showStrengthBorder}
            data-testid="settings-strength-border-toggle"
            onClick={handleToggleStrengthBorder}
            className={`zine-press flex w-full items-center justify-between gap-2 rounded-[2px] border-2 border-black px-3 py-3 text-left font-mono text-xs font-bold uppercase shadow-[3px_3px_0px_#000000] cursor-pointer sm:px-4 ${
              displayedPreferences.showStrengthBorder ? "bg-[#FFE600] text-black" : "bg-[#F4F0EA] text-black"
            }`}
          >
            <span className="min-w-0 leading-snug">
              Encode relative card strength with unique zine borders
            </span>
            <Badge variant={displayedPreferences.showStrengthBorder ? "success" : "outline"}>
              {displayedPreferences.showStrengthBorder ? "ON" : "OFF"}
            </Badge>
          </button>

          <div className="space-y-2">
            <p className="font-mono text-xs font-bold uppercase text-[#3F3F46]">
              Click a frame style to preview on the live card below:
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {STRENGTH_TIERS_SHOWCASE.map((tier) => {
                const meta = STRENGTH_TIER_META[tier];
                const isSelected = effectivePreviewTier === tier;
                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => handlePreviewStrengthTier(tier)}
                    className={`${meta.frameClass} zine-press rounded-[2px] p-[4px] text-left cursor-pointer ${
                      isSelected ? "ring-2 ring-black ring-offset-2 ring-offset-white" : ""
                    }`}
                  >
                    <div className="border border-black bg-white px-2 py-2">
                      <p className="truncate font-display text-[11px] uppercase text-black">
                        {meta.label}
                      </p>
                      <p className="truncate font-mono text-[10px] text-[#3F3F46]">
                        {meta.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Card Properties Selector + Live Preview */}
      <Card data-tutorial-id="settings-card-customization">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <SlidersHorizontal className="h-4 w-4" />
              Card Display Properties
            </CardTitle>
            <CardDescription>
              Toggle which metadata fields appear on anime comparison cards.
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (isSettingsTutorialActive) {
                setTutorialDraft(null);
                return;
              }
              resetPreferences();
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </Button>
        </CardHeader>
        <CardContent className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-7">
            {CARD_PROPERTY_TOGGLES.map(({ key, label, description }) => {
              const checked = displayedPreferences.cardFields[key];
              return (
                <button
                  key={key}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  data-testid={`settings-field-${key}`}
                  onClick={() => handleToggleCardField(key)}
                  className="flex w-full items-center justify-between gap-3 rounded-[2px] border-2 border-black bg-[#F4F0EA] px-3.5 py-2.5 text-left transition-colors hover:bg-[#FFE600]/40 cursor-pointer"
                >
                  <div>
                    <p className="text-sm font-bold text-black">{label}</p>
                    <p className="text-xs text-[#3F3F46]">{description}</p>
                  </div>
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] border-2 border-black ${
                      checked ? "bg-[#A3E635] text-black" : "bg-white"
                    }`}
                  >
                    {checked ? <Check className="h-4 w-4 stroke-[3]" /> : null}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-5" data-tutorial-id="settings-live-preview">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="font-mono text-xs font-bold uppercase text-black">Live Card Preview</p>
              <Badge variant="secondary">{STRENGTH_TIER_META[effectivePreviewTier].label}</Badge>
            </div>
            <div className="pointer-events-none mx-auto max-w-[260px] sm:mx-0 sm:max-w-[300px]">
              <AnimeComparisonCard
                anime={SAMPLE_PREVIEW_ANIME}
                side="left"
                disabled={false}
                japaneseTitleMode={displayedPreferences.japaneseTitleMode}
                displayFields={displayedPreferences.cardFields}
                strengthTier={effectivePreviewTier}
                floatAnimation={false}
                onSelect={() => {}}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Guided Tutorials Hub */}
      <Card data-testid="settings-tutorials-section">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Compass className="h-4 w-4" />
              Guided Tutorials
            </CardTitle>
            <CardDescription>
              Interactive step-by-step walkthroughs for pairwise ranking, Endless Mode list
              filtering, and comparison card customization.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleResetTutorials}
            data-testid="settings-reset-tutorials-button"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Tutorial Prompts
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3">
            {TUTORIAL_DEFINITIONS.map((tutorial) => {
              const record = tutorialsHydrated ? tutorialState[tutorial.id] : null;
              const isCompleted = record?.status === "completed";
              return (
                <div
                  key={tutorial.id}
                  data-testid={`settings-tutorial-item-${tutorial.id}`}
                  className="flex flex-col justify-between gap-3 rounded-[2px] border-2 border-black bg-[#F4F0EA] p-3.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-display text-sm uppercase tracking-tight text-black">
                        {tutorial.title}
                      </p>
                      <Badge variant="secondary" className="text-[10px]">
                        {tutorial.viewportLabel}
                      </Badge>
                      <Badge
                        variant={isCompleted ? "success" : "outline"}
                        data-testid={`tutorial-status-${tutorial.id}`}
                        className="text-[10px]"
                      >
                        {isCompleted ? "Completed" : "Ready"}
                      </Badge>
                    </div>
                    <p className="text-xs font-medium leading-relaxed text-[#3F3F46]">
                      {tutorial.description}
                    </p>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant={isCompleted ? "outline" : "default"}
                    onClick={() => handleLaunchTutorial(tutorial.id)}
                    data-testid={`start-tutorial-${tutorial.id}`}
                    className="shrink-0 self-start sm:self-center"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {isCompleted ? "Replay" : "Start Tour"}
                  </Button>
                </div>
              );
            })}
          </div>

          {tutorialResetNote ? (
            <p
              data-testid="settings-reset-tutorials-status"
              className="rounded-[2px] border-2 border-black bg-[#A3E635] px-3 py-2 font-mono text-xs font-bold text-black"
            >
              {tutorialResetNote}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {/* Clear User Data */}
      <Card data-tutorial-id="settings-reset-data">
        <CardHeader className="border-b-2 border-black bg-[#FF2E93] text-white">
          <CardTitle className="flex items-center gap-2 text-base text-white">
            <ShieldAlert className="h-4 w-4" />
            Clear User Sorting Data
          </CardTitle>
          <CardDescription className="text-white/90">
            Wipes all pairwise comparisons, rankings, sorting progress, and custom collections,
            while keeping your synced anime entries and recreating fresh 0%-sorted Rated 10–1 lists.
          </CardDescription>
        </CardHeader>
        <CardContent
          className="space-y-3 pt-5 sm:pt-6"
          data-testid="settings-clear-data-content"
        >
          {confirmClear ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="destructive"
                size="sm"
                onClick={() => void handleClearUserData()}
                disabled={clearing}
                data-testid="settings-confirm-clear-data"
              >
                <Trash2 className="h-4 w-4" />
                {clearing ? "Clearing..." : "Confirm Clear All Sorting Data"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirmClear(false)}
                disabled={clearing}
              >
                Cancel
              </Button>
            </div>
          ) : (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setConfirmClear(true)}
              disabled={syncing || clearing}
              data-testid="settings-clear-data-button"
            >
              <Trash2 className="h-4 w-4" />
              Clear All User Data (Keep Anime Entries)
            </Button>
          )}
          {clearStatus ? (
            <p
              className="rounded-[2px] border-2 border-black bg-[#A3E635] px-3 py-2 font-mono text-xs font-bold text-black"
              data-testid="settings-clear-status"
            >
              {clearStatus}
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
