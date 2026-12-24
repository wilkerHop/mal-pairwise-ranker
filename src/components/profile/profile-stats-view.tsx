"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  Clock,
  Crown,
  Film,
  Flame,
  Globe,
  Infinity as InfinityIcon,
  Layers,
  Lock,
  RefreshCw,
  Scale,
  Sparkles,
  Star,
  Swords,
  Tag,
  TrendingUp,
  Trophy,
  Tv,
  User,
  Users,
  Zap,
} from "lucide-react";
import {
  formatMediaType,
  formatSource,
  formatTotalRuntime,
} from "@/components/sorting/anime-comparison-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  formatCooldownDuration,
  formatSnapshotDateShort,
  getManualRefreshState,
  isShareUpdateUnacknowledged,
  makeShareUpdateToken,
  type CategoryStat,
  type ProfileSnapshotDiff,
  type ProfileStatsSummary,
  type ShareCardKind,
} from "@/core/sorting";
import { getJapaneseSubtitle, useJapaneseTitleMode } from "@/hooks/use-japanese-title-mode";
import { ProfileShareModal } from "./profile-share-modal";
import { TimidShareButton } from "./timid-share-button";

export interface ProfileShowcaseSnapshot {
  username: string;
  avatarUrl: string | null;
  excludeHentai: boolean;
  stats: ProfileStatsSummary;
  statsHash: string;
  refreshedAt: string;
  statsUpdatedAt: string;
  diff: ProfileSnapshotDiff | null;
  changedAreas: ShareCardKind[];
  publicPath: string;
  wasAutoRefreshed?: boolean;
  devModeBypass?: boolean;
}

interface ProfileStatsViewProps {
  mode: "owner" | "public";
  initialSnapshot: ProfileShowcaseSnapshot;
  viewerIsSignedIn?: boolean;
}

const PERSONA_BG: Record<ProfileStatsSummary["persona"]["accent"], string> = {
  amber: "bg-[#FFE600] text-black",
  cyan: "bg-[#00F0FF] text-black",
  fuchsia: "bg-[#FF2E93] text-white",
  emerald: "bg-[#A3E635] text-black",
  rose: "bg-[#FF2E93] text-white",
};

const SHARE_ACK_EVENT = "mal-ranker:profile-share-ack-change";

function shareAckStorageKey(username: string): string {
  return `mal-ranker:profile-share-ack:${username.trim().toLowerCase()}`;
}

function subscribeShareAck(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(SHARE_ACK_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(SHARE_ACK_EVENT, handler);
  };
}

function readAcknowledgedShareToken(username: string): string | null {
  try {
    return window.localStorage.getItem(shareAckStorageKey(username));
  } catch {
    return null;
  }
}

function writeAcknowledgedShareToken(username: string, token: string): void {
  try {
    window.localStorage.setItem(shareAckStorageKey(username), token);
    window.dispatchEvent(new Event(SHARE_ACK_EVENT));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function emptySubscribe(): () => void {
  return () => {};
}

function formatMinutesShort(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function CategoryBarList({
  items,
  formatLabel = (k) => k,
  accentClass = "bg-[#FFE600]",
  emptyText = "Make pairwise comparisons to populate this breakdown.",
}: {
  items: readonly CategoryStat[];
  formatLabel?: (key: string) => string;
  accentClass?: string;
  emptyText?: string;
}) {
  if (items.length === 0) {
    return <p className="font-mono text-xs text-[#3F3F46]">{emptyText}</p>;
  }

  const maxWins = Math.max(1, ...items.map((item) => item.wins));

  return (
    <div className="min-w-0 max-w-full space-y-3">
      {items.map((item) => {
        const barWidth =
          item.wins > 0 ? Math.max(8, Math.round((item.wins / maxWins) * 100)) : 0;
        return (
          <div key={item.key} className="min-w-0 max-w-full space-y-1">
            <div className="flex min-w-0 items-center justify-between gap-2 text-xs">
              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                <span className="truncate font-bold text-black">{formatLabel(item.key)}</span>
                <span className="shrink-0 font-mono text-[10px] text-[#3F3F46]">
                  ({item.entryCount})
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1 font-mono text-[10px] font-bold sm:gap-1.5 sm:text-[11px]">
                <span className="text-black">
                  {item.wins}W–{item.losses}L
                </span>
                <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                  {item.winRate}%
                </Badge>
              </div>
            </div>
            <div className="h-3 w-full overflow-hidden border-2 border-black bg-[#F4F0EA]">
              <div
                className={`h-full border-r-2 border-black transition-all ${accentClass}`}
                style={{ width: `${barWidth}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ProfileStatsView({
  mode,
  initialSnapshot,
  viewerIsSignedIn = mode === "owner",
}: ProfileStatsViewProps) {
  const { mode: japaneseTitleMode } = useJapaneseTitleMode();
  const [snapshot, setSnapshot] = useState<ProfileShowcaseSnapshot>(initialSnapshot);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshMessage, setRefreshMessage] = useState<{
    tone: "success" | "neutral" | "error";
    text: string;
  } | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  const { username, avatarUrl, excludeHentai, stats } = snapshot;
  const personaBg = PERSONA_BG[stats.persona.accent];
  const isOwner = mode === "owner";
  const devModeBypass = Boolean(snapshot.devModeBypass);

  const isClientHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const acknowledgedToken = useSyncExternalStore(
    subscribeShareAck,
    () => (isOwner ? readAcknowledgedShareToken(username) : null),
    () => null
  );

  const currentUpdateToken = useMemo(
    () => makeShareUpdateToken(snapshot.statsHash, snapshot.statsUpdatedAt),
    [snapshot.statsHash, snapshot.statsUpdatedAt]
  );

  // Periodically tick clock so cooldown countdown stays accurate
  useEffect(() => {
    if (!isOwner) {
      return;
    }
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(id);
  }, [isOwner]);

  const refreshedAtMs = useMemo(() => {
    const parsed = Date.parse(snapshot.refreshedAt);
    return Number.isNaN(parsed) ? null : parsed;
  }, [snapshot.refreshedAt]);

  const manualRefreshState = useMemo(
    () => getManualRefreshState(refreshedAtMs, nowMs, devModeBypass),
    [refreshedAtMs, nowMs, devModeBypass]
  );

  const hasUnacknowledgedUpdate =
    isOwner &&
    isClientHydrated &&
    isShareUpdateUnacknowledged(currentUpdateToken, acknowledgedToken);

  const handleOpenShare = useCallback(() => {
    if (isOwner) {
      writeAcknowledgedShareToken(username, currentUpdateToken);
    }
    setShareOpen(true);
  }, [currentUpdateToken, isOwner, username]);

  const handleManualRefresh = useCallback(async () => {
    if (!isOwner || isRefreshing) {
      return;
    }
    setIsRefreshing(true);
    setRefreshMessage(null);
    try {
      const response = await fetch("/api/profile/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const payload = (await response.json().catch(() => ({}))) as {
        updated?: boolean;
        snapshot?: ProfileShowcaseSnapshot;
        remainingMs?: number;
        error?: string;
      };

      if (response.status === 429) {
        setNowMs(Date.now());
        const remaining = formatCooldownDuration(payload.remainingMs ?? 0);
        setRefreshMessage({
          tone: "neutral",
          text: `Refresh cooldown active (${remaining} remaining).`,
        });
        return;
      }

      if (!response.ok || !payload.snapshot) {
        setRefreshMessage({
          tone: "error",
          text: payload.error ?? "Could not refresh profile snapshot.",
        });
        return;
      }

      setSnapshot(payload.snapshot);
      setNowMs(Date.now());

      if (payload.updated) {
        setRefreshMessage({
          tone: "success",
          text: "Stats updated! New shareable cards are ready.",
        });
      } else {
        setRefreshMessage({
          tone: "neutral",
          text: "Checked — your stats snapshot is already up to date.",
        });
      }
    } catch {
      setRefreshMessage({
        tone: "error",
        text: "Network error while refreshing profile snapshot.",
      });
    } finally {
      setIsRefreshing(false);
    }
  }, [isOwner, isRefreshing]);

  const snapshotDateLabel = formatSnapshotDateShort(snapshot.statsUpdatedAt);
  const cooldownLabel = formatCooldownDuration(manualRefreshState.remainingMs);

  return (
    <div
      className="w-full min-w-0 max-w-full space-y-6 sm:space-y-8"
      data-testid={isOwner ? "profile-page" : "public-profile-page"}
    >
      {/* Hero Profile Banner */}
      <section className="min-w-0 max-w-full overflow-hidden rounded-[2px] border-[3px] border-black bg-white p-4 shadow-[4px_4px_0px_#000000] sm:p-8 sm:shadow-[6px_6px_0px_#000000]">
        <div className="flex min-w-0 flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-5">
            <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-[2px] border-[3px] border-black bg-[#FFE600] shadow-[3px_3px_0px_#000000] sm:h-20 sm:w-20 sm:shadow-[4px_4px_0px_#000000]">
              {avatarUrl ? (
                <Image
                  src={avatarUrl}
                  alt={username}
                  fill
                  unoptimized
                  sizes="80px"
                  className="object-cover"
                />
              ) : (
                <User className="h-8 w-8 text-black" />
              )}
            </div>

            <div className="min-w-0 max-w-full space-y-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h1 className="max-w-full break-words font-display text-xl uppercase tracking-tight text-black sm:text-3xl">
                  {username}
                </h1>
                <span
                  className={`inline-flex max-w-full items-center gap-1.5 rounded-[2px] border-2 border-black px-2 py-0.5 font-mono text-[11px] font-bold uppercase shadow-[2px_2px_0px_#000000] sm:px-2.5 sm:text-xs ${personaBg}`}
                  data-testid="profile-persona"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{stats.persona.title}</span>
                </span>
                {excludeHentai ? <Badge variant="outline">Hentai &amp; Erotica Filtered</Badge> : null}
                {!isOwner ? (
                  <Badge variant="secondary" data-testid="public-profile-badge">
                    <Globe className="mr-1 h-3 w-3 shrink-0" />
                    Public Snapshot
                  </Badge>
                ) : null}
              </div>
              <p className="max-w-xl break-words text-xs font-medium text-[#3F3F46] sm:text-sm">
                {stats.persona.tagline}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isOwner ? (
              <>
                <Button asChild size="sm">
                  <Link href="/">
                    <InfinityIcon className="h-4 w-4" />
                    Keep Sorting
                  </Link>
                </Button>
                <Button asChild size="sm" variant="secondary">
                  <Link href="/rankings">
                    <Trophy className="h-4 w-4" />
                    Global Rankings
                  </Link>
                </Button>
              </>
            ) : viewerIsSignedIn ? (
              <Button asChild size="sm">
                <Link href="/profile">
                  <User className="h-4 w-4" />
                  My Profile
                </Link>
              </Button>
            ) : (
              <Button asChild size="sm">
                <a href="/api/auth/mal">
                  <span>Rank Your Own MAL</span>
                  <ArrowRight className="h-4 w-4" />
                </a>
              </Button>
            )}
          </div>
        </div>

        {/* Static Snapshot & Refresh Cooldown Strip */}
        <div
          className="mt-4 flex min-w-0 flex-col gap-2.5 rounded-[2px] border-2 border-black bg-[#F4F0EA] p-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-3.5"
          data-testid="profile-snapshot-bar"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] font-bold text-black">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span data-testid="profile-snapshot-date">Snapshot {snapshotDateLabel}</span>
            </span>
            {isOwner ? (
              <span className="text-[#3F3F46]">Auto-updates every 24h</span>
            ) : (
              <span className="text-[#3F3F46]">Static shareable showcase</span>
            )}
            <Link
              href={snapshot.publicPath}
              data-testid="profile-public-path-link"
              className="inline-flex max-w-full items-center gap-1 truncate underline decoration-2 underline-offset-2 hover:text-[#FF2E93]"
            >
              <Globe className="h-3 w-3 shrink-0" />
              <span className="truncate">{snapshot.publicPath}</span>
            </Link>
          </div>

          {isOwner ? (
            <div className="flex flex-wrap items-center gap-2">
              {devModeBypass ? (
                <Badge variant="secondary" data-testid="profile-dev-bypass-badge" className="text-[10px]">
                  Dev Mode • No Cooldown
                </Badge>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant={manualRefreshState.canRefresh ? "outline" : "outline"}
                disabled={!manualRefreshState.canRefresh || isRefreshing}
                onClick={handleManualRefresh}
                data-testid="profile-refresh-button"
                className="min-h-[32px] px-2.5 py-1 text-[10px] sm:text-[11px]"
              >
                {manualRefreshState.canRefresh ? (
                  <RefreshCw
                    className={`h-3.5 w-3.5 shrink-0 ${isRefreshing ? "animate-spin" : ""}`}
                  />
                ) : (
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                )}
                {isRefreshing ? (
                  <span>Refreshing…</span>
                ) : manualRefreshState.canRefresh ? (
                  <span>Refresh Stats</span>
                ) : (
                  <span data-testid="profile-refresh-cooldown">Cooldown • {cooldownLabel}</span>
                )}
              </Button>
            </div>
          ) : null}
        </div>

        {refreshMessage ? (
          <p
            role="status"
            data-testid="profile-refresh-status"
            className={`mt-2.5 rounded-[2px] border-2 border-black px-3 py-1.5 font-mono text-xs font-bold ${
              refreshMessage.tone === "success"
                ? "bg-[#A3E635] text-black"
                : refreshMessage.tone === "error"
                  ? "bg-[#FF2E93] text-white"
                  : "bg-[#00F0FF] text-black"
            }`}
          >
            {refreshMessage.text}
          </p>
        ) : null}

        {/* 4 Headline KPI Tiles */}
        <div className="mt-5 grid min-w-0 grid-cols-2 gap-2.5 sm:mt-6 sm:gap-4 lg:grid-cols-4">
          <div className="min-w-0 overflow-hidden rounded-[2px] border-2 border-black bg-[#00F0FF] p-2.5 shadow-[3px_3px_0px_#000000] sm:p-4 sm:shadow-[4px_4px_0px_#000000]">
            <div className="flex items-center justify-between gap-1 font-mono text-[10px] font-bold uppercase text-black sm:text-[11px]">
              <span className="truncate">Compared</span>
              <Users className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            </div>
            <p className="mt-1 font-display text-2xl text-black sm:mt-1.5 sm:text-3xl">
              {stats.uniqueComparedPercent}%
            </p>
            <p className="truncate font-mono text-[10px] font-bold text-black/80 sm:text-[11px]">
              {stats.uniqueComparedEntries} / {stats.totalEntries} anime
            </p>
            <Progress value={stats.uniqueComparedPercent} className="mt-2 h-2.5 sm:h-3" indicatorClassName="bg-black" />
          </div>

          <div className="min-w-0 overflow-hidden rounded-[2px] border-2 border-black bg-[#FFE600] p-2.5 shadow-[3px_3px_0px_#000000] sm:p-4 sm:shadow-[4px_4px_0px_#000000]">
            <div className="flex items-center justify-between gap-1 font-mono text-[10px] font-bold uppercase text-black sm:text-[11px]">
              <span className="truncate">Decisions</span>
              <Swords className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            </div>
            <p className="mt-1 font-display text-2xl text-black sm:mt-1.5 sm:text-3xl">
              {stats.totalComparisons.toLocaleString()}
            </p>
            <p className="truncate font-mono text-[10px] font-bold text-black/80 sm:text-[11px]">
              {stats.overallCompletionPercent}% of {stats.totalPossiblePairs.toLocaleString()}
            </p>
            <Progress value={stats.overallCompletionPercent} className="mt-2 h-2.5 sm:h-3" indicatorClassName="bg-black" />
          </div>

          <div className="min-w-0 overflow-hidden rounded-[2px] border-2 border-black bg-[#FF2E93] p-2.5 text-white shadow-[3px_3px_0px_#000000] sm:p-4 sm:shadow-[4px_4px_0px_#000000]">
            <div className="flex items-center justify-between gap-1 font-mono text-[10px] font-bold uppercase sm:text-[11px]">
              <span className="truncate">Hot-Take</span>
              <Scale className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            </div>
            <p className="mt-1 font-display text-2xl sm:mt-1.5 sm:text-3xl">
              {stats.contrarian.evaluatedComparisons > 0
                ? `${stats.contrarian.contrarianPercent}%`
                : "—"}
            </p>
            <p className="truncate font-mono text-[10px] font-bold opacity-90 sm:text-[11px]">
              {stats.contrarian.evaluatedComparisons > 0
                ? `${stats.contrarian.contrarianWins} upsets • ${stats.contrarian.consensusPercent}% MAL`
                : "Pick matchups"}
            </p>
          </div>

          <div className="min-w-0 overflow-hidden rounded-[2px] border-2 border-black bg-[#A3E635] p-2.5 shadow-[3px_3px_0px_#000000] sm:p-4 sm:shadow-[4px_4px_0px_#000000]">
            <div className="flex items-center justify-between gap-1 font-mono text-[10px] font-bold uppercase text-black sm:text-[11px]">
              <span className="truncate">Watch Time</span>
              <Clock className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            </div>
            <p className="mt-1 font-display text-2xl text-black sm:mt-1.5 sm:text-3xl">
              {stats.totalLibraryHours.toLocaleString()}h
            </p>
            <p className="truncate font-mono text-[10px] font-bold text-black/80 sm:text-[11px]">
              {stats.totalComparedHours.toLocaleString()}h compared
            </p>
          </div>
        </div>
      </section>

      {/* Hall of Fame + Giant Slayers */}
      <div className="grid min-w-0 grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-12">
        <Card className="min-w-0 max-w-full overflow-hidden lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <Crown className="h-5 w-5 shrink-0" />
              Most Chosen Cards (Hall of Fame)
            </CardTitle>
            <CardDescription>
              Highest-winning anime cards across all pairwise battles.
            </CardDescription>
          </CardHeader>
          <CardContent className="min-w-0">
            {stats.topChosenCards.length === 0 ? (
              <div className="rounded-[2px] border-2 border-dashed border-black bg-[#F4F0EA] p-6 text-center font-mono text-xs font-bold text-[#3F3F46] sm:p-8">
                No comparisons recorded yet. Jump into Endless Mode to crown top cards!
              </div>
            ) : (
              <div className="min-w-0 space-y-2.5">
                {stats.topChosenCards.map((entry, index) => (
                  <div
                    key={entry.anime.id}
                    className="flex min-w-0 flex-wrap items-center gap-2.5 rounded-[2px] border-2 border-black bg-[#F4F0EA] p-2.5 shadow-[3px_3px_0px_#000000] sm:flex-nowrap sm:gap-3"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span
                        className={`flex h-8 w-9 shrink-0 items-center justify-center rounded-[2px] border-2 border-black font-display text-xs sm:w-10 ${
                          index === 0
                            ? "bg-[#FFE600] text-black"
                            : index === 1
                              ? "bg-[#00F0FF] text-black"
                              : index === 2
                                ? "bg-[#FF2E93] text-white"
                                : "bg-white text-black"
                        }`}
                      >
                        #{String(index + 1).padStart(2, "0")}
                      </span>

                      <div className="relative aspect-[2/3] w-9 shrink-0 overflow-hidden rounded-[2px] border-2 border-black bg-white">
                        {entry.anime.posterUrl ? (
                          <Image
                            src={entry.anime.posterUrl}
                            alt={entry.anime.titleEn}
                            fill
                            unoptimized
                            sizes="36px"
                            className="object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <Film className="h-3.5 w-3.5 text-black" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-extrabold text-black">
                          {entry.anime.titleEn}
                        </p>
                        <p className="truncate font-mono text-[10px] font-bold text-[#3F3F46]">
                          {getJapaneseSubtitle(entry.anime, japaneseTitleMode)} • Rated{" "}
                          {entry.anime.malScore}
                          {formatTotalRuntime(
                            entry.anime.averageEpisodeDuration,
                            entry.anime.numEpisodes
                          )
                            ? ` • ${formatTotalRuntime(entry.anime.averageEpisodeDuration, entry.anime.numEpisodes)}`
                            : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex w-full shrink-0 items-center justify-end gap-1.5 border-t border-black/20 pt-1.5 sm:w-auto sm:border-t-0 sm:pt-0">
                      <Badge variant="outline">
                        {entry.wins}W–{entry.losses}L
                      </Badge>
                      <Badge variant="success">{entry.winRate}%</Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="min-w-0 max-w-full space-y-5 sm:space-y-6 lg:col-span-5">
          <Card className="min-w-0 max-w-full overflow-hidden">
            <CardHeader className="border-b-2 border-black bg-[#FF2E93] text-white">
              <CardTitle className="flex items-center gap-2 text-base text-white">
                <Flame className="h-4 w-4 shrink-0" />
                Biggest Giant Slayers (Hot Takes)
              </CardTitle>
              <CardDescription className="text-white/90">
                Lower MAL-rated underdogs that beat higher-rated heavyweights.
              </CardDescription>
            </CardHeader>
            <CardContent className="min-w-0 space-y-2.5 pt-4">
              {stats.contrarian.biggestUpsets.length === 0 ? (
                <p className="font-mono text-xs text-[#3F3F46]">
                  No MAL score upsets recorded yet.
                </p>
              ) : (
                stats.contrarian.biggestUpsets.map((upset, idx) => (
                  <div
                    key={`${upset.winner.id}-${upset.loser.id}-${idx}`}
                    className="min-w-0 max-w-full overflow-hidden rounded-[2px] border-2 border-black bg-[#F4F0EA] p-3 text-xs shadow-[3px_3px_0px_#000000]"
                  >
                    <div className="flex min-w-0 items-center justify-between gap-2">
                      <span className="min-w-0 flex-1 truncate font-extrabold text-black">
                        {upset.winner.titleEn}
                      </span>
                      <Badge variant="magenta" className="shrink-0 text-[10px]">
                        +{upset.upsetMargin.toFixed(2)}
                      </Badge>
                    </div>
                    <p className="mt-1 break-words font-mono text-[11px] text-[#3F3F46]">
                      MAL {upset.winnerMeanScore.toFixed(2)} beat{" "}
                      <strong className="text-black">{upset.loser.titleEn}</strong> (MAL{" "}
                      {upset.loserMeanScore.toFixed(2)})
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="min-w-0 max-w-full overflow-hidden">
            <CardHeader className="border-b-2 border-black bg-[#A3E635]">
              <CardTitle className="flex items-center gap-2 text-base">
                <Zap className="h-4 w-4 shrink-0" />
                Undefeated Champions (2+ Wins)
              </CardTitle>
            </CardHeader>
            <CardContent className="min-w-0 pt-4">
              {stats.undefeatedCards.length === 0 ? (
                <p className="font-mono text-xs text-[#3F3F46]">
                  No anime has achieved an undefeated 2+ win streak yet.
                </p>
              ) : (
                <div className="flex min-w-0 max-w-full flex-wrap gap-2">
                  {stats.undefeatedCards.map((card) => (
                    <Badge
                      key={card.anime.id}
                      variant="success"
                      className="max-w-full gap-1.5 overflow-hidden py-1"
                    >
                      <Award className="h-3.5 w-3.5 shrink-0" />
                      <span className="min-w-0 truncate">{card.anime.titleEn}</span>
                      <span className="shrink-0">({card.wins}–0)</span>
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Years, Eras, Seasons & Runtime */}
      <div className="grid min-w-0 grid-cols-1 gap-5 sm:gap-6 md:grid-cols-2 lg:grid-cols-3">
        <Card className="min-w-0 max-w-full overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Calendar className="h-4 w-4 shrink-0" />
              Top Favorite Years
            </CardTitle>
            <CardDescription>Release years winning the most head-to-head picks.</CardDescription>
          </CardHeader>
          <CardContent className="min-w-0">
            <CategoryBarList items={stats.topYears} accentClass="bg-[#FFE600]" />
          </CardContent>
        </Card>

        <Card className="min-w-0 max-w-full overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4 shrink-0" />
              Release Era Affinity
            </CardTitle>
            <CardDescription>Win rate across anime decades from Pre-2000s to 2020s.</CardDescription>
          </CardHeader>
          <CardContent className="min-w-0 space-y-5">
            <CategoryBarList items={stats.eraBreakdown} accentClass="bg-[#00F0FF]" />

            <div className="border-t-2 border-black pt-4">
              <p className="mb-2.5 font-mono text-xs font-bold uppercase text-black">
                Seasonal Bias
              </p>
              <div className="grid min-w-0 grid-cols-2 gap-2">
                {stats.seasonAffinity.map((season) => (
                  <div
                    key={season.key}
                    className="min-w-0 overflow-hidden rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2.5 py-2 text-xs shadow-[2px_2px_0px_#000000]"
                  >
                    <div className="flex items-center justify-between gap-1 font-mono font-bold">
                      <span className="truncate text-black">{season.key}</span>
                      <span className="shrink-0 bg-[#FFE600] px-1 text-black">{season.winRate}%</span>
                    </div>
                    <p className="mt-1 truncate font-mono text-[10px] text-[#3F3F46]">
                      {season.wins}W–{season.losses}L ({season.entryCount})
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0 max-w-full overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock className="h-4 w-4 shrink-0" />
              Runtime &amp; Length Taste
            </CardTitle>
            <CardDescription>Quick movies &amp; 1-cour sprints vs long-running epics.</CardDescription>
          </CardHeader>
          <CardContent className="min-w-0 space-y-4">
            {stats.lengthProfile.avgWinnerRuntimeMinutes != null &&
            stats.lengthProfile.avgLoserRuntimeMinutes != null ? (
              <div className="min-w-0 overflow-hidden rounded-[2px] border-2 border-black bg-[#FFE600] p-3 font-mono text-xs font-bold text-black shadow-[3px_3px_0px_#000000]">
                <div className="flex items-center justify-between gap-2">
                  <span>Avg Winner</span>
                  <span>{formatMinutesShort(stats.lengthProfile.avgWinnerRuntimeMinutes)}</span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 opacity-80">
                  <span>Avg Loser</span>
                  <span>{formatMinutesShort(stats.lengthProfile.avgLoserRuntimeMinutes)}</span>
                </div>
                {stats.lengthProfile.runtimeDiffMinutes != null ? (
                  <p className="mt-2 break-words border-t-2 border-black pt-2 text-[11px]">
                    {stats.lengthProfile.runtimeDiffMinutes > 15
                      ? `Winners run ~${formatMinutesShort(stats.lengthProfile.runtimeDiffMinutes)} longer on avg.`
                      : stats.lengthProfile.runtimeDiffMinutes < -15
                        ? `Winners run ~${formatMinutesShort(Math.abs(stats.lengthProfile.runtimeDiffMinutes))} shorter on avg.`
                        : "Balanced taste across short & long anime."}
                  </p>
                ) : null}
              </div>
            ) : null}

            <CategoryBarList items={stats.lengthProfile.buckets} accentClass="bg-[#FF2E93]" />
          </CardContent>
        </Card>
      </div>

      {/* Media Types, Sources, Studios, Genres */}
      <div className="grid min-w-0 grid-cols-1 gap-5 sm:gap-6 md:grid-cols-2">
        <Card className="min-w-0 max-w-full overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Tv className="h-4 w-4 shrink-0" />
              Most Chosen Media Types
            </CardTitle>
          </CardHeader>
          <CardContent className="min-w-0">
            <CategoryBarList
              items={stats.mediaTypeStats}
              formatLabel={(k) => formatMediaType(k)}
              accentClass="bg-[#00F0FF]"
            />
          </CardContent>
        </Card>

        <Card className="min-w-0 max-w-full overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BookOpen className="h-4 w-4 shrink-0" />
              Most Chosen Adapted Sources
            </CardTitle>
          </CardHeader>
          <CardContent className="min-w-0">
            <CategoryBarList
              items={stats.sourceStats}
              formatLabel={(k) => formatSource(k)}
              accentClass="bg-[#A3E635]"
            />
          </CardContent>
        </Card>

        <Card className="min-w-0 max-w-full overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Layers className="h-4 w-4 shrink-0" />
              Top Favorite Studios
            </CardTitle>
          </CardHeader>
          <CardContent className="min-w-0">
            <CategoryBarList items={stats.topStudios} accentClass="bg-[#FFE600]" />
          </CardContent>
        </Card>

        <Card className="min-w-0 max-w-full overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Tag className="h-4 w-4 shrink-0" />
              Top Favorite Genres &amp; Themes
            </CardTitle>
          </CardHeader>
          <CardContent className="min-w-0">
            <CategoryBarList items={stats.topGenres} accentClass="bg-[#FF2E93]" />
          </CardContent>
        </Card>
      </div>

      {/* Rating Tier Coverage Matrix */}
      {stats.tierSummaries.length > 0 ? (
        <Card className="min-w-0 max-w-full overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-4 w-4 shrink-0" />
              Rating Tier Coverage Matrix
            </CardTitle>
            <CardDescription>
              Unique entries compared and total pairwise completion across every Rated N tier.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5">
            {stats.tierSummaries.map((tier) => {
              const tileInner = (
                <>
                  <div className="flex min-w-0 items-center justify-between gap-1">
                    <span className="inline-flex min-w-0 items-center gap-1 font-display text-xs uppercase text-black sm:text-sm">
                      {tier.score === 10 ? (
                        <Crown className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <Star className="h-3.5 w-3.5 shrink-0 fill-[#FFE600]" />
                      )}
                      <span className="truncate">{tier.collectionName}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] font-bold text-black sm:text-xs">
                      {tier.comparedEntryPercent}%
                    </span>
                  </div>
                  <p className="mt-1 truncate font-mono text-[10px] font-bold text-[#3F3F46] sm:text-[11px]">
                    {tier.comparedEntryCount}/{tier.itemCount} entries
                  </p>
                  <Progress
                    value={tier.comparedEntryPercent}
                    className="mt-2 h-2.5"
                    indicatorClassName="bg-[#00F0FF]"
                  />
                  <p className="mt-1.5 truncate font-mono text-[10px] font-bold text-[#3F3F46]">
                    {tier.completedPairs}/{tier.totalPairs} pairs ({tier.pairsPercent}%)
                  </p>
                </>
              );

              if (!isOwner) {
                return (
                  <div
                    key={tier.collectionId}
                    className="min-w-0 overflow-hidden rounded-[2px] border-2 border-black bg-[#F4F0EA] p-2.5 shadow-[3px_3px_0px_#000000] sm:p-3"
                  >
                    {tileInner}
                  </div>
                );
              }

              return (
                <Link
                  key={tier.collectionId}
                  href={`/collections/${tier.collectionId}/sort`}
                  prefetch={false}
                  className="zine-press min-w-0 overflow-hidden rounded-[2px] border-2 border-black bg-[#F4F0EA] p-2.5 shadow-[3px_3px_0px_#000000] hover:bg-[#FFE600] sm:p-3"
                >
                  {tileInner}
                </Link>
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      {/* Timid Side-Hovering Share Button */}
      <TimidShareButton
        hasUnacknowledgedUpdate={hasUnacknowledgedUpdate}
        onClick={handleOpenShare}
      />

      {/* Curated Share Cards + Formatted Text Popup */}
      <ProfileShareModal
        open={shareOpen}
        onOpenChange={setShareOpen}
        username={username}
        stats={stats}
        snapshotDateIso={snapshot.statsUpdatedAt}
        publicPath={snapshot.publicPath}
        diff={snapshot.diff}
      />
    </div>
  );
}
