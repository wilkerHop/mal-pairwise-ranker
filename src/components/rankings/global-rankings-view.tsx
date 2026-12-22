"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  Eye,
  Film,
  Languages,
  Layers,
  ListOrdered,
  Sparkles,
  Star,
  Swords,
  Trophy,
  Tv,
  Users,
  X,
} from "lucide-react";
import {
  formatEpisodeCount,
  formatMediaType,
  formatReleasedSeason,
  formatSource,
  formatTotalRuntime,
} from "@/components/sorting/anime-comparison-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  computeRankings,
  computeTierDecimalScore,
  deserializeSessionState,
  editComparison,
  formatTierDecimalScore,
  toCompactSessionState,
  type SortingSessionState,
} from "@/core/sorting";
import {
  getJapaneseSubtitle,
  useJapaneseTitleMode,
  type JapaneseTitleMode,
} from "@/hooks/use-japanese-title-mode";
import type {
  AnimeCardDTO,
  GlobalRankedItemDTO,
  GlobalRatingTierDTO,
} from "@/server/collections/service";

interface GlobalRankingsViewProps {
  username: string;
  tiers: GlobalRatingTierDTO[];
}

interface EntryMatchupRow {
  historyIndex: number;
  opponent: AnimeCardDTO;
  outcome: "win" | "loss";
}

const INITIAL_TOP_COUNT = 5;
const INITIAL_BOTTOM_COUNT = 3;
const UNCOLLAPSE_BATCH_SIZE = 10;

function RankedEntryRow({
  item,
  tierScore,
  globalIndex,
  japaneseTitleMode,
  isExpanded,
  matchups,
  editingKey,
  onToggleInspect,
  onFlipComparison,
}: {
  item: GlobalRankedItemDTO;
  tierScore: number;
  globalIndex: number;
  japaneseTitleMode: JapaneseTitleMode;
  isExpanded: boolean;
  matchups: readonly EntryMatchupRow[];
  editingKey: string | null;
  onToggleInspect: () => void;
  onFlipComparison: (historyIndex: number, newWinnerId: string) => void;
}) {
  const seasonLabel = formatReleasedSeason(item.anime.season, item.anime.seasonYear);
  const episodeLabel = formatEpisodeCount(item.anime.numEpisodes);
  const runtimeLabel = formatTotalRuntime(
    item.anime.averageEpisodeDuration,
    item.anime.numEpisodes
  );
  const isMasterpiece = tierScore === 10;
  const isTopThree = item.tierRank <= 3;

  const wins = matchups.filter((m) => m.outcome === "win");
  const losses = matchups.filter((m) => m.outcome === "loss");

  return (
    <div
      data-testid={`tier-${tierScore}-item-${item.tierRank}`}
      className={`rounded-xl border transition-colors ${
        isExpanded
          ? "border-primary/60 bg-card shadow-md"
          : "border-border/70 bg-card/80 hover:border-primary/40"
      }`}
    >
      <div className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          {/* Decimal Tier Score Pill */}
          <div
            className={`flex min-w-[82px] flex-col items-center justify-center rounded-xl border px-2.5 py-1.5 text-center ${
              isMasterpiece
                ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                : isTopThree
                  ? "border-primary/50 bg-primary/15 text-primary"
                  : "border-border bg-secondary/50 text-foreground"
            }`}
            data-testid={`tier-${tierScore}-score-${item.tierRank}`}
          >
            <span className="font-mono text-base font-bold leading-tight">
              {item.decimalScoreFormatted}
            </span>
            <span className="text-[10px] text-muted-foreground">
              #{item.tierRank} • All #{globalIndex}
            </span>
          </div>

          {/* Poster */}
          <div className="relative h-16 w-12 shrink-0 overflow-hidden rounded-lg border border-border bg-secondary">
            {item.anime.posterUrl ? (
              <Image
                src={item.anime.posterUrl}
                alt={item.anime.titleEn}
                fill
                unoptimized
                sizes="48px"
                className="object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <Film className="h-4 w-4 text-muted-foreground" />
              </div>
            )}
          </div>
        </div>

        {/* Metadata */}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <h3 className="truncate text-sm font-bold text-foreground sm:text-base">
              {item.anime.titleEn}
            </h3>
            <span className="truncate text-xs text-muted-foreground">
              {getJapaneseSubtitle(item.anime, japaneseTitleMode)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5 text-primary" />
              {seasonLabel}
            </span>
            <span className="inline-flex items-center gap-1 text-amber-300">
              <Star className="h-3.5 w-3.5 fill-amber-300" />
              MAL {item.anime.meanScore != null ? item.anime.meanScore.toFixed(2) : "N/A"}
            </span>
            <span className="inline-flex items-center gap-1">
              <Tv className="h-3.5 w-3.5 text-primary/80" />
              {formatMediaType(item.anime.mediaType)}
            </span>
            <span className="inline-flex items-center gap-1">
              <BookOpen className="h-3.5 w-3.5 text-primary/80" />
              {formatSource(item.anime.source)}
            </span>
            {episodeLabel ? (
              <span className="inline-flex items-center gap-1">
                <Layers className="h-3.5 w-3.5 text-primary/80" />
                {episodeLabel}
              </span>
            ) : null}
            {runtimeLabel ? (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-primary/80" />
                {runtimeLabel}
              </span>
            ) : null}
          </div>
        </div>

        {/* W-L Record + Inspect/Edit Trigger */}
        <div className="flex shrink-0 items-center gap-2 border-t border-border/50 pt-2 sm:border-t-0 sm:pt-0">
          {item.comparisonCount > 0 ? (
            <>
              <Badge variant="secondary" className="font-mono text-xs">
                {item.wins}W – {item.losses}L
              </Badge>
              <Button
                type="button"
                size="sm"
                variant={isExpanded ? "default" : "outline"}
                onClick={onToggleInspect}
                data-testid={`inspect-entry-${item.animeEntryId}`}
                className="h-7 gap-1.5 px-2.5 text-xs"
              >
                <Eye className="h-3.5 w-3.5" />
                {isExpanded ? "Close" : `Inspect (${item.comparisonCount})`}
              </Button>
            </>
          ) : (
            <Badge variant="outline" className="text-xs font-normal text-muted-foreground">
              Uncompared
            </Badge>
          )}
        </div>
      </div>

      {/* Expandable Per-Entry Comparison Inspector & Optional Flip Editor */}
      {isExpanded ? (
        <div
          className="border-t border-border/70 bg-background/60 px-4 py-3.5 text-xs"
          data-testid={`inspector-panel-${item.animeEntryId}`}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Inspecting{" "}
              <span className="font-semibold text-foreground">{item.anime.titleEn}</span> (
              {matchups.length} recorded comparison{matchups.length === 1 ? "" : "s"}). Review
              results freely — click <span className="font-medium text-foreground">Flip</span> only
              if you want to change a decision.
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs"
              onClick={onToggleInspect}
            >
              <X className="h-3.5 w-3.5" />
              Close
            </Button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {/* Defeated Column */}
            <div className="space-y-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-2.5">
              <p className="font-semibold text-emerald-300">Defeated ({wins.length})</p>
              {wins.length > 0 ? (
                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  {wins.map((match) => {
                    const rowKey = `${tierScore}:${match.historyIndex}`;
                    return (
                      <div
                        key={match.historyIndex}
                        className="flex items-center justify-between gap-2 rounded-md border border-emerald-500/25 bg-background/70 px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">
                            {match.opponent.titleEn}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            Match #{match.historyIndex + 1} • MAL{" "}
                            {match.opponent.meanScore != null
                              ? match.opponent.meanScore.toFixed(2)
                              : "N/A"}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={editingKey === rowKey}
                          onClick={() => onFlipComparison(match.historyIndex, match.opponent.id)}
                          data-testid={`flip-tier-${tierScore}-match-${match.historyIndex}`}
                          className="h-6 shrink-0 gap-1 px-2 text-[11px]"
                        >
                          <ArrowLeftRight className="h-3 w-3" />
                          {editingKey === rowKey ? "Saving..." : "Flip"}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[11px] text-muted-foreground">No wins recorded yet.</p>
              )}
            </div>

            {/* Lost To Column */}
            <div className="space-y-1.5 rounded-lg border border-rose-500/20 bg-rose-500/5 p-2.5">
              <p className="font-semibold text-rose-300">Lost To ({losses.length})</p>
              {losses.length > 0 ? (
                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  {losses.map((match) => {
                    const rowKey = `${tierScore}:${match.historyIndex}`;
                    return (
                      <div
                        key={match.historyIndex}
                        className="flex items-center justify-between gap-2 rounded-md border border-rose-500/25 bg-background/70 px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">
                            {match.opponent.titleEn}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            Match #{match.historyIndex + 1} • MAL{" "}
                            {match.opponent.meanScore != null
                              ? match.opponent.meanScore.toFixed(2)
                              : "N/A"}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={editingKey === rowKey}
                          onClick={() => onFlipComparison(match.historyIndex, item.animeEntryId)}
                          data-testid={`flip-tier-${tierScore}-match-${match.historyIndex}`}
                          className="h-6 shrink-0 gap-1 px-2 text-[11px]"
                        >
                          <ArrowLeftRight className="h-3 w-3" />
                          {editingKey === rowKey ? "Saving..." : "Flip"}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[11px] text-muted-foreground">Undefeated so far.</p>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function GlobalRankingsView({ username, tiers: initialTiers }: GlobalRankingsViewProps) {
  const [tiers, setTiers] = useState<GlobalRatingTierDTO[]>(initialTiers);
  const [revealedByScore, setRevealedByScore] = useState<Record<number, number>>({});
  const [expandedEntryKey, setExpandedEntryKey] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [tierMessage, setTierMessage] = useState<{ score: number; text: string } | null>(null);
  const { mode: japaneseTitleMode, toggleMode: toggleJapaneseTitleMode } = useJapaneseTitleMode();

  const totalEntries = tiers.reduce((sum, t) => sum + t.items.length, 0);
  const totalComparedEntries = tiers.reduce((sum, t) => sum + t.comparedEntryCount, 0);
  const overallComparedPercent =
    totalEntries === 0 ? 0 : Math.round((totalComparedEntries / totalEntries) * 100);

  // Precompute deserialized sessions and per-entry matchup index per tier
  const sessionDataByScore = useMemo(() => {
    const map = new Map<
      number,
      {
        session: SortingSessionState;
        matchupsByEntryId: Map<string, EntryMatchupRow[]>;
      }
    >();

    for (const tier of tiers) {
      const session = deserializeSessionState(tier.compactSession);
      const animeById = new Map<string, AnimeCardDTO>(
        tier.items.map((item) => [item.animeEntryId, item.anime])
      );
      const matchupsByEntryId = new Map<string, EntryMatchupRow[]>();

      for (let idx = session.history.length - 1; idx >= 0; idx -= 1) {
        const record = session.history[idx]!;
        const winner = animeById.get(record.winnerId);
        const loser = animeById.get(record.loserId);
        if (!winner || !loser) {
          continue;
        }

        const winRow: EntryMatchupRow = {
          historyIndex: idx,
          opponent: loser,
          outcome: "win",
        };
        const wList = matchupsByEntryId.get(record.winnerId);
        if (wList) wList.push(winRow);
        else matchupsByEntryId.set(record.winnerId, [winRow]);

        const lossRow: EntryMatchupRow = {
          historyIndex: idx,
          opponent: winner,
          outcome: "loss",
        };
        const lList = matchupsByEntryId.get(record.loserId);
        if (lList) lList.push(lossRow);
        else matchupsByEntryId.set(record.loserId, [lossRow]);
      }

      map.set(tier.score, { session, matchupsByEntryId });
    }

    return map;
  }, [tiers]);

  // Precompute global #1..N offset for each tier
  const tierStartOffsets = new Map<number, number>();
  let runningOffset = 0;
  for (const tier of tiers) {
    tierStartOffsets.set(tier.score, runningOffset);
    runningOffset += tier.items.length;
  }

  function handleUncollapse(score: number, maxMiddle: number) {
    setRevealedByScore((prev) => ({
      ...prev,
      [score]: Math.min(maxMiddle, (prev[score] ?? 0) + UNCOLLAPSE_BATCH_SIZE),
    }));
  }

  function handleCollapse(score: number) {
    setRevealedByScore((prev) => ({
      ...prev,
      [score]: 0,
    }));
  }

  async function handleFlipComparison(
    tier: GlobalRatingTierDTO,
    historyIndex: number,
    newWinnerId: string
  ) {
    const bundle = sessionDataByScore.get(tier.score);
    const existing = bundle?.session.history[historyIndex];
    if (!bundle || !existing || existing.winnerId === newWinnerId) {
      return;
    }

    const key = `${tier.score}:${historyIndex}`;
    setEditingKey(key);
    setTierMessage(null);

    try {
      const res = await fetch(`/api/collections/${tier.collectionId}/compare`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operations: [{ type: "edit", historyIndex, winnerAnimeEntryId: newWinnerId }],
        }),
      });

      if (!res.ok) {
        setTierMessage({
          score: tier.score,
          text: "Could not save comparison edit. Please try again.",
        });
        return;
      }

      const nextSession = editComparison(
        bundle.session,
        historyIndex,
        newWinnerId,
        existing.timestamp
      );
      const nextRankings = computeRankings(nextSession.itemIds, nextSession.history);
      const rankMap = new Map(nextRankings.map((r) => [r.itemId, r]));

      const updatedItems = tier.items
        .map((item) => {
          const stats = rankMap.get(item.animeEntryId);
          return stats
            ? {
                ...item,
                isSorted: nextSession.history.length > 0,
                rankScore: stats.rankScore,
                wins: stats.wins,
                losses: stats.losses,
                comparisonCount: stats.comparisonCount,
                _rankPosition: stats.rankPosition,
              }
            : { ...item, _rankPosition: Number.MAX_SAFE_INTEGER };
        })
        .sort((a, b) => {
          if (a._rankPosition !== b._rankPosition) {
            return a._rankPosition - b._rankPosition;
          }
          if (b.rankScore !== a.rankScore) {
            return b.rankScore - a.rankScore;
          }
          return a.anime.titleEn.localeCompare(b.anime.titleEn);
        });

      const totalItems = updatedItems.length;
      let comparedEntryCount = 0;
      const finalItems: GlobalRankedItemDTO[] = updatedItems.map((item, idx) => {
        if (item.comparisonCount > 0) {
          comparedEntryCount += 1;
        }
        const tierRank = idx + 1;
        const decimalScore = computeTierDecimalScore(tier.score, tierRank, totalItems);
        return {
          collectionItemId: item.collectionItemId,
          animeEntryId: item.animeEntryId,
          tierRank,
          decimalScore,
          decimalScoreFormatted: formatTierDecimalScore(decimalScore),
          isSorted: item.isSorted,
          wins: item.wins,
          losses: item.losses,
          comparisonCount: item.comparisonCount,
          rankScore: item.rankScore,
          anime: item.anime,
        };
      });

      const comparedEntryPercent =
        totalItems === 0 ? 0 : Math.round((comparedEntryCount / totalItems) * 100);

      setTiers((prev) =>
        prev.map((t) =>
          t.score === tier.score
            ? {
                ...t,
                comparedEntryCount,
                comparedEntryPercent,
                compactSession: toCompactSessionState(nextSession),
                items: finalItems,
              }
            : t
        )
      );
      setTierMessage({
        score: tier.score,
        text: `Comparison flipped — ${tier.collectionName} rankings and decimal scores recalculated.`,
      });
    } catch {
      setTierMessage({
        score: tier.score,
        text: "Network error while saving comparison edit.",
      });
    } finally {
      setEditingKey(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 pb-6">
        <div className="space-y-2">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Dashboard
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="flex items-center gap-2.5 text-3xl font-bold tracking-tight text-foreground">
              <Trophy className="h-7 w-7 text-amber-300" />
              Global Anime Rankings
            </h1>
            <Badge variant="secondary">{totalEntries} ranked entries</Badge>
            <Badge variant="outline" className="gap-1">
              <Users className="h-3 w-3 text-primary" />
              {overallComparedPercent}% unique entries compared ({totalComparedEntries}/
              {totalEntries})
            </Badge>
            <Badge variant="outline">{username}</Badge>
          </div>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Continuous 3-decimal scores derived from your manual pairwise sorting within each MAL
            rating tier. Click <strong>Inspect</strong> on any compared entry to review its
            head-to-head matchups and optionally flip any decision.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={toggleJapaneseTitleMode}>
          <Languages className="h-4 w-4" />
          {japaneseTitleMode === "kanji" ? "日本語 (Kanji)" : "Romaji"}
        </Button>
      </header>

      {tiers.length === 0 ? (
        <Card className="border-dashed">
          <CardHeader className="items-center text-center">
            <CardTitle>No rating tiers available yet</CardTitle>
            <CardDescription>
              Sync your MyAnimeList from the Dashboard to automatically generate your Rated 10
              through Rated 1 collections.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center">
            <Button asChild>
              <Link href="/dashboard">Go to Dashboard</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Sticky Quick-Jump & Direct Sort Bar */}
          <nav
            aria-label="Rating tiers quick jump"
            className="sticky top-16 z-20 rounded-2xl border border-border/80 bg-background/90 p-3 shadow-lg backdrop-blur-md"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Jump / Sort Tier:
              </span>
              {tiers.map((tier) => (
                <div
                  key={tier.score}
                  className="inline-flex items-center overflow-hidden rounded-lg border border-border bg-secondary/40 text-xs"
                >
                  <a
                    href={`#tier-${tier.score}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-foreground hover:bg-secondary transition-colors"
                  >
                    {tier.score === 10 ? (
                      <Crown className="h-3.5 w-3.5 text-amber-300" />
                    ) : (
                      <Star className="h-3 w-3 fill-amber-300 text-amber-300" />
                    )}
                    <span>{tier.score}</span>
                    <span className="text-[11px] font-normal text-muted-foreground">
                      ({tier.comparedEntryPercent}%)
                    </span>
                  </a>
                  <Link
                    href={`/collections/${tier.collectionId}/sort`}
                    title={`Sort Rated ${tier.score}`}
                    className="inline-flex items-center gap-1 border-l border-border/70 bg-primary/15 px-2 py-1.5 text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
                  >
                    <Swords className="h-3 w-3" />
                    <span className="hidden sm:inline">Sort</span>
                  </Link>
                </div>
              ))}
            </div>
          </nav>

          {/* Tier Sections */}
          <div className="space-y-8">
            {tiers.map((tier) => {
              const offset = tierStartOffsets.get(tier.score) ?? 0;
              const total = tier.items.length;
              const canCollapse = total > INITIAL_TOP_COUNT + INITIAL_BOTTOM_COUNT;
              const middleTotal = canCollapse
                ? total - INITIAL_TOP_COUNT - INITIAL_BOTTOM_COUNT
                : 0;
              const revealedMiddle = revealedByScore[tier.score] ?? 0;
              const hiddenRemaining = Math.max(0, middleTotal - revealedMiddle);

              const topSlice = canCollapse
                ? tier.items.slice(0, INITIAL_TOP_COUNT + revealedMiddle)
                : tier.items;
              const bottomSlice =
                canCollapse && hiddenRemaining > 0
                  ? tier.items.slice(total - INITIAL_BOTTOM_COUNT)
                  : canCollapse
                    ? tier.items.slice(INITIAL_TOP_COUNT + revealedMiddle)
                    : [];

              const nextBatchSize = Math.min(UNCOLLAPSE_BATCH_SIZE, hiddenRemaining);
              const tierMatchupsMap = sessionDataByScore.get(tier.score)?.matchupsByEntryId;

              return (
                <section
                  key={tier.score}
                  id={`tier-${tier.score}`}
                  data-testid={`ranking-tier-${tier.score}`}
                  className="scroll-mt-32 space-y-3"
                >
                  <Card
                    className={
                      tier.score === 10
                        ? "border-amber-400/35 bg-card/95"
                        : "border-border/80 bg-card/90"
                    }
                  >
                    <CardHeader className="pb-4">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <CardTitle className="flex items-center gap-2 text-xl">
                              {tier.score === 10 ? (
                                <Crown className="h-5 w-5 text-amber-300" />
                              ) : (
                                <Star className="h-5 w-5 fill-amber-300 text-amber-300" />
                              )}
                              {tier.collectionName}
                            </CardTitle>
                            <Badge variant="outline" className="font-mono text-xs">
                              {tier.score === 10
                                ? "10.000 – 100.000"
                                : `${tier.score}.000 – ${tier.score}.999`}
                            </Badge>
                            <Badge variant="secondary" className="text-xs">
                              {total} {total === 1 ? "entry" : "entries"}
                            </Badge>
                            <Badge
                              variant="outline"
                              className="gap-1 border-cyan-400/40 bg-cyan-400/10 text-xs text-cyan-200"
                              data-testid={`tier-${tier.score}-coverage`}
                            >
                              <Users className="h-3 w-3" />
                              {tier.comparedEntryPercent}% entries compared ({tier.comparedEntryCount}
                              /{total})
                            </Badge>
                            <Badge
                              variant={tier.progress.isCompleted ? "success" : "outline"}
                              className="text-xs"
                            >
                              {tier.progress.percent}% pairs sorted
                            </Badge>
                          </div>
                          {tier.score === 10 ? (
                            <CardDescription className="text-xs">
                              Masterpiece tier: ranked from 10.000 (floor) up to 100.000 (#1
                              all-time).
                            </CardDescription>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Button asChild size="sm" data-testid={`sort-tier-${tier.score}`}>
                            <Link href={`/collections/${tier.collectionId}/sort`}>
                              <Swords className="h-4 w-4" />
                              {tier.progress.isCompleted
                                ? `Re-sort Rated ${tier.score}`
                                : tier.progress.completed > 0
                                  ? `Resume Sorting (${tier.progress.percent}%)`
                                  : `Sort Rated ${tier.score}`}
                            </Link>
                          </Button>
                          <Button asChild variant="outline" size="sm">
                            <Link href={`/collections/${tier.collectionId}/constellation`}>
                              <Sparkles className="h-4 w-4" />
                              Constellation
                            </Link>
                          </Button>
                          <Button asChild variant="ghost" size="sm">
                            <Link href={`/collections/${tier.collectionId}`}>
                              <ListOrdered className="h-4 w-4" />
                              Details
                            </Link>
                          </Button>
                        </div>
                      </div>

                      {/* Dual Progress: Unique Entries Compared + All-Pairs Completion */}
                      <div className="grid gap-3 pt-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                            <span>Unique entries compared</span>
                            <span className="font-mono text-cyan-200">
                              {tier.comparedEntryCount}/{total} ({tier.comparedEntryPercent}%)
                            </span>
                          </div>
                          <Progress value={tier.comparedEntryPercent} />
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                            <span>Pairwise matchups completed</span>
                            <span className="font-mono text-foreground">
                              {tier.progress.completed}/{tier.progress.total} (
                              {tier.progress.percent}%)
                            </span>
                          </div>
                          <Progress value={tier.progress.percent} />
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="space-y-2.5">
                      {tierMessage && tierMessage.score === tier.score ? (
                        <div className="rounded-lg border border-primary/35 bg-primary/10 px-3 py-2 text-xs text-foreground">
                          {tierMessage.text}
                        </div>
                      ) : null}

                      {/* Top 5 (+ any uncollapsed batches of 10) */}
                      {topSlice.map((item) => {
                        const entryKey = `${tier.score}:${item.animeEntryId}`;
                        return (
                          <RankedEntryRow
                            key={item.collectionItemId}
                            item={item}
                            tierScore={tier.score}
                            globalIndex={offset + item.tierRank}
                            japaneseTitleMode={japaneseTitleMode}
                            isExpanded={expandedEntryKey === entryKey}
                            matchups={tierMatchupsMap?.get(item.animeEntryId) ?? []}
                            editingKey={editingKey}
                            onToggleInspect={() =>
                              setExpandedEntryKey((prev) => (prev === entryKey ? null : entryKey))
                            }
                            onFlipComparison={(historyIndex, newWinnerId) =>
                              void handleFlipComparison(tier, historyIndex, newWinnerId)
                            }
                          />
                        );
                      })}

                      {/* Uncollapse Middle Batch Control */}
                      {hiddenRemaining > 0 ? (
                        <div className="flex flex-wrap items-center justify-center gap-3 py-2">
                          <div className="h-px flex-1 bg-border/70" />
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            data-testid={`uncollapse-tier-${tier.score}`}
                            onClick={() => handleUncollapse(tier.score, middleTotal)}
                          >
                            <ChevronDown className="h-4 w-4" />
                            Show {nextBatchSize} more ({hiddenRemaining} hidden)
                          </Button>
                          {revealedMiddle > 0 ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleCollapse(tier.score)}
                            >
                              <ChevronUp className="h-4 w-4" />
                              Collapse
                            </Button>
                          ) : null}
                          <div className="h-px flex-1 bg-border/70" />
                        </div>
                      ) : canCollapse && revealedMiddle > 0 ? (
                        <div className="flex justify-center pt-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleCollapse(tier.score)}
                          >
                            <ChevronUp className="h-4 w-4" />
                            Collapse back to Top 5 & Bottom 3
                          </Button>
                        </div>
                      ) : null}

                      {/* Bottom 3 entries */}
                      {bottomSlice.map((item) => {
                        const entryKey = `${tier.score}:${item.animeEntryId}`;
                        return (
                          <RankedEntryRow
                            key={item.collectionItemId}
                            item={item}
                            tierScore={tier.score}
                            globalIndex={offset + item.tierRank}
                            japaneseTitleMode={japaneseTitleMode}
                            isExpanded={expandedEntryKey === entryKey}
                            matchups={tierMatchupsMap?.get(item.animeEntryId) ?? []}
                            editingKey={editingKey}
                            onToggleInspect={() =>
                              setExpandedEntryKey((prev) => (prev === entryKey ? null : entryKey))
                            }
                            onFlipComparison={(historyIndex, newWinnerId) =>
                              void handleFlipComparison(tier, historyIndex, newWinnerId)
                            }
                          />
                        );
                      })}
                    </CardContent>
                  </Card>
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
