"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Check,
  Languages,
  LogOut,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import {
  AnimeComparisonCard,
  type StrengthComparisonTier,
} from "@/components/sorting/anime-comparison-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  useUserPreferences,
  type CardDisplayPreferences,
} from "@/hooks/use-user-preferences";
import type { AnimeCardDTO } from "@/server/collections/service";

interface SettingsViewProps {
  username: string;
  avatarUrl: string | null;
  syncedAnimeCount: number;
  collectionCount: number;
  initialSyncedAt: string | null;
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
  mediaType: "tv",
  source: "manga",
  rating: "pg_13",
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
    key: "showMalScore",
    label: "MAL Community Score",
    description: "Show the yellow star MAL average score badge at the top of the card",
  },
  {
    key: "showSeason",
    label: "Release Season & Year",
    description: "Show release season (e.g. Fall 2023)",
  },
  {
    key: "showMediaType",
    label: "Media Type",
    description: "Show format (TV, Movie, OVA, ONA, Special)",
  },
  {
    key: "showSource",
    label: "Adapted Source",
    description: "Show original source material (Manga, Light Novel, Original, etc.)",
  },
  {
    key: "showStudios",
    label: "Studios",
    description: "Show animation studio pills",
  },
  {
    key: "showGenres",
    label: "Genres & Themes",
    description: "Show genre/theme badges",
  },
];

export function SettingsView({
  username,
  avatarUrl,
  syncedAnimeCount,
  collectionCount,
  initialSyncedAt,
}: SettingsViewProps) {
  const router = useRouter();
  const {
    preferences,
    setJapaneseTitleMode,
    setShowStrengthBorder,
    setCardField,
    resetPreferences,
  } = useUserPreferences();

  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(
    initialSyncedAt ? `Last synced ${new Date(initialSyncedAt).toLocaleString()}` : null
  );
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearStatus, setClearStatus] = useState<string | null>(null);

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

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  const previewTier: StrengthComparisonTier = preferences.showStrengthBorder
    ? "strong-favorite"
    : "none";

  return (
    <div className="space-y-8">
      <header className="space-y-2 border-b border-border/70 pb-6">
        <h1 className="flex items-center gap-2.5 text-3xl font-bold tracking-tight text-foreground">
          <Settings className="h-7 w-7 text-primary" />
          Settings
        </h1>
        <p className="text-sm text-muted-foreground">
          Customize card visibility, Japanese title style, strength border hints, MAL sync, and
          data resets.
        </p>
      </header>

      {/* Account & MAL Sync */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-secondary">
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
                  <User className="h-5 w-5 text-muted-foreground" />
                )}
              </div>
              <div>
                <CardTitle className="text-lg">{username}</CardTitle>
                <CardDescription>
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
            <p className="text-xs text-muted-foreground" data-testid="settings-sync-status">
              {syncStatus}
            </p>
          </CardContent>
        ) : null}
      </Card>

      {/* Japanese Title & Strength Border Toggles */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Languages className="h-4 w-4 text-primary" />
              Native Japanese Title Format
            </CardTitle>
            <CardDescription>
              Choose whether cards display native Kanji/Kana or Romanised Japanese titles.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setJapaneseTitleMode("kanji")}
              data-testid="settings-jp-kanji"
              className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                preferences.japaneseTitleMode === "kanji"
                  ? "border-primary bg-primary/15 text-foreground"
                  : "border-border bg-secondary/30 text-muted-foreground hover:bg-secondary/60"
              }`}
            >
              <p className="text-sm font-semibold">日本語 (Kanji)</p>
              <p className="mt-1 text-xs opacity-80">葬送のフリーレン</p>
            </button>
            <button
              type="button"
              onClick={() => setJapaneseTitleMode("romaji")}
              data-testid="settings-jp-romaji"
              className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                preferences.japaneseTitleMode === "romaji"
                  ? "border-primary bg-primary/15 text-foreground"
                  : "border-border bg-secondary/30 text-muted-foreground hover:bg-secondary/60"
              }`}
            >
              <p className="text-sm font-semibold">Romaji</p>
              <p className="mt-1 text-xs opacity-80">Sousou no Frieren</p>
            </button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-primary" />
              Strength Distinction Border
            </CardTitle>
            <CardDescription>
              Visually hint the current relative strength between the two cards using border styles.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <button
              type="button"
              role="switch"
              aria-checked={preferences.showStrengthBorder}
              data-testid="settings-strength-border-toggle"
              onClick={() => setShowStrengthBorder(!preferences.showStrengthBorder)}
              className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-sm font-medium transition-colors cursor-pointer ${
                preferences.showStrengthBorder
                  ? "border-primary bg-primary/15 text-foreground"
                  : "border-border bg-secondary/30 text-muted-foreground hover:bg-secondary/60"
              }`}
            >
              <span>Display strength distinction on card borders</span>
              <Badge variant={preferences.showStrengthBorder ? "default" : "outline"}>
                {preferences.showStrengthBorder ? "ON" : "OFF"}
              </Badge>
            </button>
            <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
              <span className="rounded border-2 border-amber-400/90 px-2 py-0.5 text-amber-200">
                Strong Favorite
              </span>
              <span className="rounded border-2 border-emerald-400/75 px-2 py-0.5 text-emerald-200">
                Slight Favorite
              </span>
              <span className="rounded border-2 border-dashed border-indigo-400/60 px-2 py-0.5 text-indigo-200">
                Even Match
              </span>
              <span className="rounded border border-rose-400/45 px-2 py-0.5 text-rose-200">
                Underdog
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Card Properties Selector + Live Preview */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <SlidersHorizontal className="h-4 w-4 text-primary" />
              Card Display Properties
            </CardTitle>
            <CardDescription>
              Toggle which metadata fields appear on anime comparison cards.
            </CardDescription>
          </div>
          <Button variant="ghost" size="sm" onClick={resetPreferences}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </Button>
        </CardHeader>
        <CardContent className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-7">
            {CARD_PROPERTY_TOGGLES.map(({ key, label, description }) => {
              const checked = preferences.cardFields[key];
              return (
                <button
                  key={key}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  data-testid={`settings-field-${key}`}
                  onClick={() => setCardField(key, !checked)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-border/70 bg-background/50 px-3.5 py-2.5 text-left hover:border-primary/40 transition-colors cursor-pointer"
                >
                  <div>
                    <p className="text-sm font-medium text-foreground">{label}</p>
                    <p className="text-xs text-muted-foreground">{description}</p>
                  </div>
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                      checked
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-secondary/40"
                    }`}
                  >
                    {checked ? <Check className="h-3.5 w-3.5" /> : null}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Live Card Preview
            </p>
            <div className="pointer-events-none max-w-[290px]">
              <AnimeComparisonCard
                anime={SAMPLE_PREVIEW_ANIME}
                side="left"
                disabled={false}
                japaneseTitleMode={preferences.japaneseTitleMode}
                displayFields={preferences.cardFields}
                strengthTier={previewTier}
                onSelect={() => {}}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Clear User Data (Keeps Entries Details) */}
      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base text-red-200">
            <ShieldAlert className="h-4 w-4 text-destructive" />
            Clear User Sorting Data
          </CardTitle>
          <CardDescription>
            Wipes all pairwise comparisons, rankings, sorting progress, and custom collections,
            while keeping your synced anime entries and recreating fresh 0%-sorted Rated 10–1 lists.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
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
                variant="ghost"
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
            <p className="text-xs text-emerald-300" data-testid="settings-clear-status">
              {clearStatus}
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
