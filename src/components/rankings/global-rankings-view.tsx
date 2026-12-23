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
  Undo2,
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
  formatTierDecimalScore,
  type ComparisonRecord,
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

interface FlipUndoEntry {
  score: number;
  collectionId: string;
  collectionName: string;
  historyIndex: number;
  previousWinnerId: string;
  label: string;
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

  const scorePillStyle =
    item.tierRank === 1
      ? "bg-[#FFE600] text-black"
      : item.tierRank === 2
        ? "bg-[#00F0FF] text-black"
        : item.tierRank === 3
          ? "bg-[#FF2E93] text-white"
          : "bg-[#F4F0EA] text-black";

  const wins = matchups.filter((m) => m.outcome === "win");
  const losses = matchups.filter((m) => m.outcome === "loss");

  return (
    <div
      data-testid={`tier-${tierScore}-item-${item.tierRank}`}
      className="min-w-0 max-w-full overflow-hidden rounded-[2px] border-2 border-black bg-white shadow-[3px_3px_0px_#000000] sm:shadow-[4px_4px_0px_#000000]"
    >
      <div className="flex min-w-0 flex-col gap-2.5 p-2.5 sm:flex-row sm:items-center sm:gap-3 sm:p-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          {/* Decimal Tier Score Pill */}
          <div
            className={`flex min-w-[76px] shrink-0 flex-col items-center justify-center rounded-[2px] border-2 border-black px-1.5 py-1 text-center shadow-[2px_2px_0px_#000000] sm:min-w-[88px] sm:px-2 sm:py-1.5 ${scorePillStyle}`}
            data-testid={`tier-${tierScore}-score-${item.tierRank}`}
          >
            <span className="font-display text-xs leading-tight sm:text-sm">
              {item.decimalScoreFormatted}
            </span>
            <span className="font-mono text-[9px] font-bold opacity-85 sm:text-[10px]">
              #{String(item.tierRank).padStart(2, "0")} • #{globalIndex}
            </span>
          </div>

          {/* 2:3 Poster */}
          <div className="relative aspect-[2/3] w-10 shrink-0 overflow-hidden rounded-[2px] border-2 border-black bg-[#F4F0EA] sm:w-11">
            {item.anime.posterUrl ? (
              <Image
                src={item.anime.posterUrl}
                alt={item.anime.titleEn}
                fill
                unoptimized
                sizes="44px"
                className="object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <Film className="h-4 w-4 text-black" />
              </div>
            )}
          </div>

          {/* Mobile inline title next to poster */}
          <div className="min-w-0 flex-1 sm:hidden">
            <h3 className="line-clamp-2 break-words font-sans text-xs font-extrabold leading-snug text-black">
              {item.anime.titleEn}
            </h3>
            <p className="truncate text-[10px] font-medium text-[#3F3F46]">
              {getJapaneseSubtitle(item.anime, japaneseTitleMode)}
            </p>
          </div>
        </div>

        {/* Metadata */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="hidden min-w-0 flex-wrap items-baseline gap-2 sm:flex">
            <h3 className="break-words font-sans text-sm font-extrabold text-black sm:text-base">
              {item.anime.titleEn}
            </h3>
            <span className="truncate text-xs font-medium text-[#3F3F46]">
              {getJapaneseSubtitle(item.anime, japaneseTitleMode)}
            </span>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-1 font-mono text-[10px] font-bold sm:gap-1.5 sm:text-[11px]">
            <span className="inline-flex max-w-full items-center gap-1 truncate rounded-[2px] border border-black bg-[#00F0FF] px-1.5 py-0.5 text-black">
              <Calendar className="h-3 w-3 shrink-0" />
              <span className="truncate">{seasonLabel}</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#FFE600] px-1.5 py-0.5 text-black">
              <Star className="h-3 w-3 shrink-0 fill-black" />
              <span>MAL {item.anime.meanScore != null ? item.anime.meanScore.toFixed(2) : "N/A"}</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#F4F0EA] px-1.5 py-0.5 text-black">
              <Tv className="h-3 w-3 shrink-0" />
              <span>{formatMediaType(item.anime.mediaType)}</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-white px-1.5 py-0.5 text-black">
              <BookOpen className="h-3 w-3 shrink-0" />
              <span>{formatSource(item.anime.source)}</span>
            </span>
            {episodeLabel ? (
              <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-white px-1.5 py-0.5 text-black">
                <Layers className="h-3 w-3 shrink-0" />
                <span>{episodeLabel}</span>
              </span>
            ) : null}
            {runtimeLabel ? (
              <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#A3E635] px-1.5 py-0.5 text-black">
                <Clock className="h-3 w-3 shrink-0" />
                <span>{runtimeLabel}</span>
              </span>
            ) : null}
          </div>
        </div>

        {/* W-L Record + Inspect/Edit Trigger */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t-2 border-black pt-2 sm:justify-end sm:border-t-0 sm:pt-0">
          {item.comparisonCount > 0 ? (
            <>
              <Badge variant="outline" className="font-mono text-xs">
                {item.wins}W – {item.losses}L
              </Badge>
              <Button
                type="button"
                size="sm"
                variant={isExpanded ? "default" : "outline"}
                onClick={onToggleInspect}
                data-testid={`inspect-entry-${item.animeEntryId}`}
                className="min-h-[34px] gap-1.5 px-2.5 text-[11px]"
              >
                <Eye className="h-3.5 w-3.5" />
                {isExpanded ? "Close" : `Inspect (${item.comparisonCount})`}
              </Button>
            </>
          ) : (
            <Badge variant="outline" className="bg-[#F4F0EA] text-[10px] text-[#3F3F46]">
              Uncompared
            </Badge>
          )}
        </div>
      </div>

      {/* Expandable Per-Entry Comparison Inspector (strictly min-w-0 for 360px safety) */}
      {isExpanded ? (
        <div
          className="min-w-0 max-w-full overflow-hidden border-t-2 border-black bg-[#F4F0EA] p-3 text-xs sm:px-4 sm:py-3.5"
          data-testid={`inspector-panel-${item.animeEntryId}`}
        >
          <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 flex-1 break-words font-mono text-[11px] font-bold text-black">
              {item.anime.titleEn} ({matchups.length} comparison
              {matchups.length === 1 ? "" : "s"}). Click Flip to revise — Undo is always available.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-[30px] shrink-0 px-2 text-[11px]"
              onClick={onToggleInspect}
            >
              <X className="h-3.5 w-3.5" />
              Close
            </Button>
          </div>

          <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
            <div className="min-w-0 space-y-1.5 rounded-[2px] border-2 border-black bg-[#A3E635]/25 p-2.5">
              <p className="font-mono font-bold uppercase text-black">Defeated ({wins.length})</p>
              {wins.length > 0 ? (
                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-0.5">
                  {wins.map((match) => {
                    const rowKey = `${tierScore}:${match.historyIndex}`;
                    return (
                      <div
                        key={match.historyIndex}
                        className="flex min-w-0 items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-white px-2 py-1.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold text-black">{match.opponent.titleEn}</p>
                          <p className="truncate font-mono text-[10px] text-[#3F3F46]">
                            #{match.historyIndex + 1} • MAL{" "}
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
                          className="min-h-[30px] shrink-0 gap-1 px-2 text-[10px]"
                        >
                          <ArrowLeftRight className="h-3 w-3" />
                          {editingKey === rowKey ? "..." : "Flip"}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="font-mono text-[11px] text-[#3F3F46]">No wins recorded yet.</p>
              )}
            </div>

            <div className="min-w-0 space-y-1.5 rounded-[2px] border-2 border-black bg-[#FF2E93]/15 p-2.5">
              <p className="font-mono font-bold uppercase text-black">Lost To ({losses.length})</p>
              {losses.length > 0 ? (
                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-0.5">
                  {losses.map((match) => {
                    const rowKey = `${tierScore}:${match.historyIndex}`;
                    return (
                      <div
                        key={match.historyIndex}
                        className="flex min-w-0 items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-white px-2 py-1.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold text-black">{match.opponent.titleEn}</p>
                          <p className="truncate font-mono text-[10px] text-[#3F3F46]">
                            #{match.historyIndex + 1} • MAL{" "}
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
                          className="min-h-[30px] shrink-0 gap-1 px-2 text-[10px]"
                        >
                          <ArrowLeftRight className="h-3 w-3" />
                          {editingKey === rowKey ? "..." : "Flip"}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="font-mono text-[11px] text-[#3F3F46]">Undefeated so far.</p>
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
  const [flipUndoStack, setFlipUndoStack] = useState<FlipUndoEntry[]>([]);
  const [tierMessage, setTierMessage] = useState<{ score: number; text: string } | null>(null);
  const { mode: japaneseTitleMode, toggleMode: toggleJapaneseTitleMode } = useJapaneseTitleMode();

  const totalEntries = tiers.reduce((sum, t) => sum + t.items.length, 0);
  const totalComparedEntries = tiers.reduce((sum, t) => sum + t.comparedEntryCount, 0);
  const overallComparedPercent =
    totalEntries === 0 ? 0 : Math.round((totalComparedEntries / totalEntries) * 100);

  const matchupsByScore = useMemo(() => {
    const map = new Map<number, Map<string, EntryMatchupRow[]>>();

    for (const tier of tiers) {
      const animeById = new Map<string, AnimeCardDTO>(
        tier.items.map((item) => [item.animeEntryId, item.anime])
      );
      const matchupsByEntryId = new Map<string, EntryMatchupRow[]>();

      for (let idx = tier.history.length - 1; idx >= 0; idx -= 1) {
        const record = tier.history[idx]!;
        const winner = animeById.get(record.winnerId);
        const loser = animeById.get(record.loserId);
        if (!winner || !loser) continue;

        const winRow: EntryMatchupRow = { historyIndex: idx, opponent: loser, outcome: "win" };
        const wList = matchupsByEntryId.get(record.winnerId);
        if (wList) wList.push(winRow);
        else matchupsByEntryId.set(record.winnerId, [winRow]);

        const lossRow: EntryMatchupRow = { historyIndex: idx, opponent: winner, outcome: "loss" };
        const lList = matchupsByEntryId.get(record.loserId);
        if (lList) lList.push(lossRow);
        else matchupsByEntryId.set(record.loserId, [lossRow]);
      }

      map.set(tier.score, matchupsByEntryId);
    }

    return map;
  }, [tiers]);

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

  async function applyTierFlip(
    tier: GlobalRatingTierDTO,
    historyIndex: number,
    newWinnerId: string,
    recordForUndo: boolean
  ) {
    const existing = tier.history[historyIndex];
    if (!existing || existing.winnerId === newWinnerId) {
      return;
    }

    const previousWinnerId = existing.winnerId;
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

      const nextHistory: ComparisonRecord[] = tier.history.map((rec, idx) =>
        idx === historyIndex
          ? {
              ...rec,
              winnerId: newWinnerId,
              loserId: newWinnerId === rec.leftId ? rec.rightId : rec.leftId,
            }
          : rec
      );

      const itemIds = tier.items.map((item) => item.animeEntryId);
      const nextRankings = computeRankings(itemIds, nextHistory);
      const rankMap = new Map(nextRankings.map((r) => [r.itemId, r]));

      const updatedItems = tier.items
        .map((item) => {
          const stats = rankMap.get(item.animeEntryId);
          return stats
            ? {
                ...item,
                isSorted: nextHistory.length > 0,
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
                history: nextHistory,
                items: finalItems,
              }
            : t
        )
      );

      if (recordForUndo) {
        const winnerTitle =
          tier.items.find((i) => i.animeEntryId === newWinnerId)?.anime.titleEn ?? "entry";
        setFlipUndoStack((prev) => [
          ...prev,
          {
            score: tier.score,
            collectionId: tier.collectionId,
            collectionName: tier.collectionName,
            historyIndex,
            previousWinnerId,
            label: `${tier.collectionName}: flipped #${historyIndex + 1} → ${winnerTitle}`,
          },
        ]);
        setTierMessage({
          score: tier.score,
          text: `Comparison flipped — ${tier.collectionName} recalculated.`,
        });
      } else {
        setTierMessage({
          score: tier.score,
          text: `Flip undone — ${tier.collectionName} restored.`,
        });
      }
    } catch {
      setTierMessage({
        score: tier.score,
        text: "Network error while saving comparison edit.",
      });
    } finally {
      setEditingKey(null);
    }
  }

  async function handleUndoLastFlip() {
    if (flipUndoStack.length === 0) return;
    const last = flipUndoStack[flipUndoStack.length - 1]!;
    const targetTier = tiers.find((t) => t.score === last.score);
    if (!targetTier) return;
    setFlipUndoStack((prev) => prev.slice(0, -1));
    await applyTierFlip(targetTier, last.historyIndex, last.previousWinnerId, false);
  }

  return (
    <div className="min-w-0 max-w-full space-y-6 sm:space-y-8">
      {/* Header */}
      <header className="flex min-w-0 flex-wrap items-start justify-between gap-3 rounded-[2px] border-[3px] border-black bg-white p-4 shadow-[4px_4px_0px_#000000] sm:p-5 sm:shadow-[6px_6px_0px_#000000]">
        <div className="min-w-0 flex-1 space-y-2">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase text-[#3F3F46] hover:text-black hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Dashboard
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="flex items-center gap-2 font-display text-xl uppercase tracking-tight text-black sm:text-3xl">
              <Trophy className="h-6 w-6 shrink-0 text-black sm:h-7 sm:w-7" />
              Global Rankings
            </h1>
            <Badge variant="default">{totalEntries} entries</Badge>
            <Badge variant="secondary" className="gap-1">
              <Users className="h-3 w-3 shrink-0" />
              {overallComparedPercent}% compared
            </Badge>
            <Badge variant="outline">{username}</Badge>
          </div>
          <p className="text-xs text-[#3F3F46] sm:text-sm">
            Continuous 3-decimal scores derived from your manual pairwise sorting. Click{" "}
            <strong className="text-black">Inspect</strong> on any compared entry to review matchups
            and optionally flip any decision.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={toggleJapaneseTitleMode}>
          <Languages className="h-4 w-4" />
          {japaneseTitleMode === "kanji" ? "日本語" : "Romaji"}
        </Button>
      </header>

      {/* Global Undo Flip Banner (always visible after any flip) */}
      {flipUndoStack.length > 0 ? (
        <div
          data-testid="undo-flip-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border-[3px] border-black bg-[#FFE600] px-3.5 py-2.5 font-mono text-xs font-bold text-black shadow-[4px_4px_0px_#000000]"
        >
          <span className="min-w-0 flex-1 break-words">
            {flipUndoStack[flipUndoStack.length - 1]!.label}
          </span>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => void handleUndoLastFlip()}
            disabled={editingKey != null}
            data-testid="undo-flip-button"
            className="shrink-0"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Undo Flip ({flipUndoStack.length})
          </Button>
        </div>
      ) : null}

      {tiers.length === 0 ? (
        <Card>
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
          {/* Quick-Jump & Direct Sort Bar (Horizontal scroll on mobile, sticky on desktop) */}
          <nav
            aria-label="Rating tiers quick jump"
            className="min-w-0 max-w-full rounded-[2px] border-[3px] border-black bg-white p-2.5 shadow-[4px_4px_0px_#000000] md:sticky md:top-16 md:z-20 md:p-3"
          >
            <div className="no-scrollbar flex flex-nowrap items-center gap-2 overflow-x-auto pb-0.5 md:flex-wrap md:overflow-visible md:pb-0">
              <span className="mr-1 shrink-0 font-mono text-[11px] font-bold uppercase text-black">
                Tiers:
              </span>
              {tiers.map((tier) => (
                <div
                  key={tier.score}
                  className="inline-flex shrink-0 items-center overflow-hidden rounded-[2px] border-2 border-black bg-[#F4F0EA] font-mono text-xs font-bold shadow-[2px_2px_0px_#000000]"
                >
                  <a
                    href={`#tier-${tier.score}`}
                    className="inline-flex items-center gap-1 px-2 py-1 text-black hover:bg-[#00F0FF]"
                  >
                    {tier.score === 10 ? (
                      <Crown className="h-3.5 w-3.5" />
                    ) : (
                      <Star className="h-3 w-3 fill-[#FFE600]" />
                    )}
                    <span>{tier.score}</span>
                    <span className="text-[10px] text-[#3F3F46]">
                      ({tier.comparedEntryPercent}%)
                    </span>
                  </a>
                  <Link
                    href={`/collections/${tier.collectionId}/sort`}
                    prefetch={false}
                    title={`Sort Rated ${tier.score}`}
                    className="inline-flex items-center gap-1 border-l-2 border-black bg-[#FFE600] px-2 py-1 text-black hover:bg-[#A3E635]"
                  >
                    <Swords className="h-3 w-3" />
                    <span className="hidden sm:inline">Sort</span>
                  </Link>
                </div>
              ))}
            </div>
          </nav>

          {/* Tier Sections */}
          <div className="min-w-0 space-y-6 sm:space-y-8">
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
              const tierMatchupsMap = matchupsByScore.get(tier.score);

              return (
                <section
                  key={tier.score}
                  id={`tier-${tier.score}`}
                  data-testid={`ranking-tier-${tier.score}`}
                  className="min-w-0 scroll-mt-24 space-y-3"
                >
                  <Card>
                    <CardHeader
                      className={`border-b-2 border-black pb-4 ${
                        tier.score === 10 ? "bg-[#FFE600]" : "bg-[#F4F0EA]"
                      }`}
                    >
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <CardTitle className="flex items-center gap-1.5 text-lg sm:text-xl">
                              {tier.score === 10 ? (
                                <Crown className="h-5 w-5 shrink-0" />
                              ) : (
                                <Star className="h-5 w-5 shrink-0 fill-[#FFE600]" />
                              )}
                              {tier.collectionName}
                            </CardTitle>
                            <Badge variant="outline" className="text-[10px]">
                              {tier.score === 10
                                ? "10.000–100.000"
                                : `${tier.score}.000–${tier.score}.999`}
                            </Badge>
                            <Badge
                              variant="secondary"
                              className="text-[10px]"
                              data-testid={`tier-${tier.score}-coverage`}
                            >
                              <Users className="mr-1 h-3 w-3 shrink-0" />
                              {tier.comparedEntryPercent}% ({tier.comparedEntryCount}/{total})
                            </Badge>
                            <Badge
                              variant={tier.progress.isCompleted ? "success" : "outline"}
                              className="text-[10px]"
                            >
                              {tier.progress.percent}% pairs
                            </Badge>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button asChild size="sm" data-testid={`sort-tier-${tier.score}`}>
                            <Link href={`/collections/${tier.collectionId}/sort`} prefetch={false}>
                              <Swords className="h-3.5 w-3.5" />
                              {tier.progress.isCompleted
                                ? "Re-sort"
                                : tier.progress.completed > 0
                                  ? `Resume`
                                  : `Sort`}
                            </Link>
                          </Button>
                          <Button asChild variant="outline" size="sm">
                            <Link
                              href={`/collections/${tier.collectionId}/constellation`}
                              prefetch={false}
                            >
                              <Sparkles className="h-3.5 w-3.5" />
                              Map
                            </Link>
                          </Button>
                          <Button asChild variant="outline" size="sm">
                            <Link href={`/collections/${tier.collectionId}`} prefetch={false}>
                              <ListOrdered className="h-3.5 w-3.5" />
                              List
                            </Link>
                          </Button>
                        </div>
                      </div>

                      {/* Dual Progress */}
                      <div className="grid gap-2.5 pt-3 sm:grid-cols-2 sm:gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase text-black sm:text-[11px]">
                            <span className="truncate">Unique entries</span>
                            <span className="shrink-0">
                              {tier.comparedEntryCount}/{total} ({tier.comparedEntryPercent}%)
                            </span>
                          </div>
                          <Progress value={tier.comparedEntryPercent} indicatorClassName="bg-[#00F0FF]" />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase text-black sm:text-[11px]">
                            <span className="truncate">Pairwise matchups</span>
                            <span className="shrink-0">
                              {tier.progress.completed}/{tier.progress.total} ({tier.progress.percent}%)
                            </span>
                          </div>
                          <Progress
                            value={tier.progress.percent}
                            indicatorClassName={
                              tier.progress.isCompleted ? "bg-[#A3E635]" : "bg-[#FFE600]"
                            }
                          />
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="min-w-0 space-y-2.5 pt-4">
                      {tierMessage && tierMessage.score === tier.score ? (
                        <div className="rounded-[2px] border-2 border-black bg-[#A3E635] px-3 py-2 font-mono text-xs font-bold uppercase text-black">
                          {tierMessage.text}
                        </div>
                      ) : null}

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
                              void applyTierFlip(tier, historyIndex, newWinnerId, true)
                            }
                          />
                        );
                      })}

                      {hiddenRemaining > 0 ? (
                        <div className="flex flex-wrap items-center justify-center gap-2 py-2">
                          <div className="hidden h-[2px] flex-1 bg-black sm:block" />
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
                              variant="outline"
                              size="sm"
                              onClick={() => handleCollapse(tier.score)}
                            >
                              <ChevronUp className="h-4 w-4" />
                              Collapse
                            </Button>
                          ) : null}
                          <div className="hidden h-[2px] flex-1 bg-black sm:block" />
                        </div>
                      ) : canCollapse && revealedMiddle > 0 ? (
                        <div className="flex justify-center pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleCollapse(tier.score)}
                          >
                            <ChevronUp className="h-4 w-4" />
                            Collapse back to Top 5 & Bottom 3
                          </Button>
                        </div>
                      ) : null}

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
                              void applyTierFlip(tier, historyIndex, newWinnerId, true)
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
