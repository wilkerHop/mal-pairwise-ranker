"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  Calendar,
  Check,
  Clock,
  Copy,
  Eye,
  Film,
  History,
  Languages,
  Layers,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Star,
  Swords,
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
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  computeRankings,
  deserializeSessionState,
  type ComparisonRecord,
} from "@/core/sorting";
import { getJapaneseSubtitle, useJapaneseTitleMode } from "@/hooks/use-japanese-title-mode";
import type {
  CollectionDetailDTO,
  CollectionHistoryDetailDTO,
} from "@/server/collections/service";

interface RankedListViewProps {
  initialCollection: CollectionHistoryDetailDTO;
}

interface FlipUndoEntry {
  historyIndex: number;
  previousWinnerId: string;
  label: string;
}

export function RankedListView({ initialCollection }: RankedListViewProps) {
  const [collection, setCollection] = useState<CollectionHistoryDetailDTO>(initialCollection);
  const [copied, setCopied] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [flipUndoStack, setFlipUndoStack] = useState<FlipUndoEntry[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const { mode: japaneseTitleMode, toggleMode: toggleJapaneseTitleMode } = useJapaneseTitleMode();

  const animeById = useMemo(
    () => new Map(collection.items.map((item) => [item.animeEntryId, item.anime])),
    [collection.items]
  );

  const comparedEntriesCount = useMemo(
    () => collection.items.filter((item) => item.comparisonCount > 0).length,
    [collection.items]
  );
  const comparedEntriesPercent =
    collection.items.length === 0
      ? 0
      : Math.round((comparedEntriesCount / collection.items.length) * 100);

  const matchupsByEntryId = useMemo(() => {
    const map = new Map<
      string,
      Array<{
        historyIndex: number;
        opponentId: string;
        opponentTitle: string;
        opponentMeanScore: number | null;
        outcome: "win" | "loss";
      }>
    >();

    for (let i = collection.history.length - 1; i >= 0; i -= 1) {
      const record = collection.history[i]!;
      const winner = animeById.get(record.winnerId);
      const loser = animeById.get(record.loserId);
      if (!winner || !loser) continue;

      const winItem = {
        historyIndex: i,
        opponentId: loser.id,
        opponentTitle: loser.titleEn,
        opponentMeanScore: loser.meanScore,
        outcome: "win" as const,
      };
      const wList = map.get(record.winnerId);
      if (wList) wList.push(winItem);
      else map.set(record.winnerId, [winItem]);

      const lossItem = {
        historyIndex: i,
        opponentId: winner.id,
        opponentTitle: winner.titleEn,
        opponentMeanScore: winner.meanScore,
        outcome: "loss" as const,
      };
      const lList = map.get(record.loserId);
      if (lList) lList.push(lossItem);
      else map.set(record.loserId, [lossItem]);
    }
    return map;
  }, [animeById, collection.history]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const rows: Array<{
      historyIndex: number;
      leftTitle: string;
      rightTitle: string;
      leftId: string;
      rightId: string;
      winnerId: string;
    }> = [];
    for (let i = collection.history.length - 1; i >= 0; i -= 1) {
      const record = collection.history[i]!;
      const left = animeById.get(record.leftId);
      const right = animeById.get(record.rightId);
      if (!left || !right) continue;
      if (
        q.length > 0 &&
        !left.titleEn.toLowerCase().includes(q) &&
        !right.titleEn.toLowerCase().includes(q)
      ) {
        continue;
      }
      rows.push({
        historyIndex: i,
        leftTitle: left.titleEn,
        rightTitle: right.titleEn,
        leftId: left.id,
        rightId: right.id,
        winnerId: record.winnerId,
      });
    }
    return rows;
  }, [animeById, collection.history, historySearch]);

  async function applyHistoryEdit(
    historyIndex: number,
    newWinnerId: string,
    recordForUndo: boolean
  ) {
    const record = collection.history[historyIndex];
    if (!record || record.winnerId === newWinnerId) {
      return;
    }
    const previousWinnerId = record.winnerId;
    setEditingIndex(historyIndex);
    setMessage(null);
    try {
      const res = await fetch(`/api/collections/${collection.id}/compare`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operations: [{ type: "edit", historyIndex, winnerAnimeEntryId: newWinnerId }],
        }),
      });
      if (!res.ok) {
        setMessage("Could not save edited comparison.");
        return;
      }
      const nextHistory: ComparisonRecord[] = collection.history.map((rec, idx) =>
        idx === historyIndex
          ? {
              ...rec,
              winnerId: newWinnerId,
              loserId: newWinnerId === rec.leftId ? rec.rightId : rec.leftId,
            }
          : rec
      );
      const itemIds = collection.items.map((item) => item.animeEntryId);
      const nextRankings = computeRankings(itemIds, nextHistory);
      const rankMap = new Map(nextRankings.map((r) => [r.itemId, r]));
      const nextItems = collection.items
        .map((item) => {
          const stats = rankMap.get(item.animeEntryId);
          return stats
            ? {
                ...item,
                rankPosition: nextHistory.length > 0 ? stats.rankPosition : null,
                rankScore: stats.rankScore,
                wins: stats.wins,
                losses: stats.losses,
                comparisonCount: stats.comparisonCount,
              }
            : item;
        })
        .sort((a, b) => {
          const posA = a.rankPosition ?? Number.MAX_SAFE_INTEGER;
          const posB = b.rankPosition ?? Number.MAX_SAFE_INTEGER;
          return posA - posB || b.rankScore - a.rankScore;
        });

      setCollection((prev) => ({
        ...prev,
        history: nextHistory,
        items: nextItems,
      }));

      if (recordForUndo) {
        const winnerTitle = animeById.get(newWinnerId)?.titleEn ?? "entry";
        setFlipUndoStack((prev) => [
          ...prev,
          { historyIndex, previousWinnerId, label: `Flipped #${historyIndex + 1} → ${winnerTitle}` },
        ]);
        setMessage("Comparison updated and rankings recalculated.");
      } else {
        setMessage("Flip undone — rankings restored.");
      }
    } finally {
      setEditingIndex(null);
    }
  }

  async function handleUndoFlip() {
    if (flipUndoStack.length === 0) return;
    const last = flipUndoStack[flipUndoStack.length - 1]!;
    setFlipUndoStack((prev) => prev.slice(0, -1));
    await applyHistoryEdit(last.historyIndex, last.previousWinnerId, false);
  }

  function convertDetailToHistoryDTO(updated: CollectionDetailDTO): CollectionHistoryDetailDTO {
    const session = deserializeSessionState(updated.compactSession);
    return {
      id: updated.id,
      name: updated.name,
      description: updated.description,
      filters: updated.filters,
      filterBadges: updated.filterBadges,
      isBasicRating: updated.isBasicRating,
      progress: updated.progress,
      history: [...session.history],
      items: updated.items,
    };
  }

  async function handleCopyMarkdown() {
    const lines = [
      `# ${collection.name}`,
      "",
      ...collection.items.map((item, idx) => {
        const rank = item.rankPosition ?? idx + 1;
        const season = formatReleasedSeason(item.anime.season, item.anime.seasonYear);
        const malScoreLabel =
          item.anime.meanScore != null ? item.anime.meanScore.toFixed(2) : "N/A";
        return `${rank}. **${item.anime.titleEn}** (${item.anime.titleJa}) — ${season} | Score: ${item.rankScore} (${item.wins}W-${item.losses}L) | MAL ${malScoreLabel}`;
      }),
    ];
    await navigator.clipboard.writeText(lines.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleRefreshMembership() {
    setSyncing(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/collections/${collection.id}/sync`, { method: "POST" });
      if (res.ok) {
        const updated = (await res.json()) as CollectionDetailDTO;
        setCollection(convertDetailToHistoryDTO(updated));
        setMessage("Collection items refreshed while preserving existing comparisons.");
      }
    } finally {
      setSyncing(false);
    }
  }

  async function handleReset() {
    setResetting(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/collections/${collection.id}/reset`, { method: "POST" });
      if (res.ok) {
        const updated = (await res.json()) as CollectionDetailDTO;
        setCollection(convertDetailToHistoryDTO(updated));
        setFlipUndoStack([]);
        setConfirmReset(false);
        setMessage("Sorting session reset for this collection only.");
      }
    } finally {
      setResetting(false);
    }
  }

  const { progress } = collection;

  return (
    <div className="min-w-0 max-w-full space-y-6 sm:space-y-8">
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
            <h1 className="break-words font-display text-xl uppercase tracking-tight text-black sm:text-3xl">
              {collection.name}
            </h1>
            {progress.isCompleted ? (
              <Badge variant="success">Complete</Badge>
            ) : (
              <Badge variant="default">{progress.percent}% sorted</Badge>
            )}
          </div>
          {collection.description ? (
            <p className="text-xs text-[#3F3F46] sm:text-sm">{collection.description}</p>
          ) : null}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {collection.filterBadges.map((badge) => (
              <Badge key={badge} variant="secondary">
                {badge}
              </Badge>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {!progress.isCompleted ? (
            <Button asChild size="sm">
              <Link href={`/collections/${collection.id}/sort`}>
                <Swords className="h-4 w-4" />
                {progress.completed > 0 ? "Resume" : "Sort"}
              </Link>
            </Button>
          ) : null}
          <Button variant="outline" size="sm" onClick={toggleJapaneseTitleMode}>
            <Languages className="h-4 w-4" />
            {japaneseTitleMode === "kanji" ? "日本語" : "Romaji"}
          </Button>
          <Button asChild variant="secondary" size="sm">
            <Link href={`/collections/${collection.id}/constellation`}>
              <Sparkles className="h-4 w-4" />
              Map
            </Link>
          </Button>
          {collection.history.length > 0 ? (
            <Button
              variant={showHistory ? "default" : "outline"}
              size="sm"
              onClick={() => setShowHistory((prev) => !prev)}
            >
              <History className="h-4 w-4" />
              Edit ({collection.history.length})
            </Button>
          ) : null}
          <Button variant="outline" size="sm" onClick={handleCopyMarkdown}>
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied!" : "MD"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleRefreshMembership()}
            disabled={syncing}
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
            Sync
          </Button>
          {confirmReset ? (
            <div className="flex items-center gap-1.5">
              <Button
                variant="destructive"
                size="sm"
                onClick={() => void handleReset()}
                disabled={resetting}
              >
                Confirm Reset
              </Button>
              <Button variant="outline" size="sm" onClick={() => setConfirmReset(false)}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button variant="destructive" size="sm" onClick={() => setConfirmReset(true)}>
              <RotateCcw className="h-4 w-4" />
              Reset
            </Button>
          )}
        </div>
      </header>

      {/* Dual Progress Banner */}
      <Card>
        <CardContent className="grid gap-3 pt-5 sm:grid-cols-2 sm:gap-4 sm:pt-6">
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center justify-between gap-2 font-mono text-[11px] font-bold uppercase text-black sm:text-xs">
              <span className="inline-flex items-center gap-1 truncate">
                <Users className="h-3.5 w-3.5 shrink-0" />
                Unique entries
              </span>
              <span className="shrink-0">
                {comparedEntriesCount}/{collection.items.length} ({comparedEntriesPercent}%)
              </span>
            </div>
            <Progress value={comparedEntriesPercent} indicatorClassName="bg-[#00F0FF]" />
          </div>
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center justify-between gap-2 font-mono text-[11px] font-bold uppercase text-black sm:text-xs">
              <span className="truncate">Pairwise matchups</span>
              <span className="shrink-0">
                {progress.completed}/{progress.total} ({progress.percent}%)
              </span>
            </div>
            <Progress
              value={progress.percent}
              indicatorClassName={progress.isCompleted ? "bg-[#A3E635]" : "bg-[#FFE600]"}
            />
          </div>
        </CardContent>
      </Card>

      {/* Undo Flip Banner */}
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
            onClick={() => void handleUndoFlip()}
            disabled={editingIndex != null}
            data-testid="undo-flip-button"
            className="shrink-0"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Undo Flip ({flipUndoStack.length})
          </Button>
        </div>
      ) : null}

      {message ? (
        <div className="rounded-[2px] border-2 border-black bg-[#A3E635] px-4 py-2.5 font-mono text-xs font-bold uppercase text-black shadow-[3px_3px_0px_#000000]">
          {message}
        </div>
      ) : null}

      {showHistory && collection.history.length > 0 ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <History className="h-4 w-4" />
                Edit Past Comparisons ({collection.history.length})
              </CardTitle>
              <CardDescription>
                Flip any matchup below — Undo Flip stays available immediately above.
              </CardDescription>
            </div>
            <Input
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Filter comparisons..."
              className="h-9 w-full text-xs sm:w-56"
            />
          </CardHeader>
          <CardContent>
            <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
              {filteredHistory.map((row) => {
                const flippedWinnerId = row.winnerId === row.leftId ? row.rightId : row.leftId;
                return (
                  <div
                    key={row.historyIndex}
                    className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2.5 py-2 text-xs"
                  >
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold text-[#3F3F46]">
                        #{row.historyIndex + 1}
                      </span>
                      <button
                        type="button"
                        disabled={editingIndex === row.historyIndex}
                        onClick={() => void applyHistoryEdit(row.historyIndex, row.leftId, true)}
                        className={`max-w-full truncate rounded-[2px] border-2 px-1.5 py-0.5 font-bold cursor-pointer ${
                          row.winnerId === row.leftId
                            ? "border-black bg-[#A3E635] text-black"
                            : "border-transparent bg-white text-[#3F3F46] hover:border-black hover:text-black"
                        }`}
                      >
                        {row.leftTitle}
                      </button>
                      <span className="font-display text-[10px] text-[#FF2E93]">VS</span>
                      <button
                        type="button"
                        disabled={editingIndex === row.historyIndex}
                        onClick={() => void applyHistoryEdit(row.historyIndex, row.rightId, true)}
                        className={`max-w-full truncate rounded-[2px] border-2 px-1.5 py-0.5 font-bold cursor-pointer ${
                          row.winnerId === row.rightId
                            ? "border-black bg-[#A3E635] text-black"
                            : "border-transparent bg-white text-[#3F3F46] hover:border-black hover:text-black"
                        }`}
                      >
                        {row.rightTitle}
                      </button>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-[30px] shrink-0 px-2 text-[11px]"
                      disabled={editingIndex === row.historyIndex}
                      onClick={() => void applyHistoryEdit(row.historyIndex, flippedWinnerId, true)}
                    >
                      <ArrowLeftRight className="h-3 w-3" />
                      Flip
                    </Button>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* High-Contrast Numbered Leaderboard */}
      {collection.items.length === 0 ? (
        <Card>
          <CardHeader className="items-center text-center">
            <CardTitle>No anime in this collection</CardTitle>
            <CardDescription>
              Sync your MAL list and click &ldquo;Sync&rdquo; to populate entries.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="min-w-0 space-y-3" data-testid="ranked-list">
          {collection.items.map((item, idx) => {
            const displayRank = item.rankPosition ?? idx + 1;
            const rankFormatted = `#${String(displayRank).padStart(2, "0")}`;
            const seasonLabel = formatReleasedSeason(item.anime.season, item.anime.seasonYear);
            const rankBadgeStyle =
              displayRank === 1
                ? "bg-[#FFE600] text-black"
                : displayRank === 2
                  ? "bg-[#00F0FF] text-black"
                  : displayRank === 3
                    ? "bg-[#FF2E93] text-white"
                    : "bg-white text-black";

            const entryMatchups = matchupsByEntryId.get(item.animeEntryId) ?? [];
            const isExpanded = expandedEntryId === item.animeEntryId;
            const entryWins = entryMatchups.filter((m) => m.outcome === "win");
            const entryLosses = entryMatchups.filter((m) => m.outcome === "loss");

            return (
              <div
                key={item.collectionItemId}
                data-testid={`ranked-item-${idx + 1}`}
                data-anime-title={item.anime.titleEn}
                className="min-w-0 max-w-full overflow-hidden rounded-[2px] border-[3px] border-black bg-white shadow-[4px_4px_0px_#000000] sm:shadow-[5px_5px_0px_#000000]"
              >
                <div className="flex min-w-0 flex-col gap-3 p-3 sm:flex-row sm:items-center sm:p-4">
                  {/* Rank Badge + Poster */}
                  <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                    <div
                      className={`flex h-11 w-12 shrink-0 items-center justify-center rounded-[2px] border-2 border-black font-display text-base shadow-[2px_2px_0px_#000000] sm:h-12 sm:w-14 sm:text-lg sm:shadow-[3px_3px_0px_#000000] ${rankBadgeStyle}`}
                      data-testid={`ranked-position-${idx + 1}`}
                    >
                      <span>{rankFormatted}</span>
                    </div>

                    <div className="relative aspect-[2/3] w-11 shrink-0 overflow-hidden rounded-[2px] border-2 border-black bg-[#F4F0EA] sm:w-12">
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
                          <Film className="h-4 w-4 text-black" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 sm:hidden">
                      <h2 className="line-clamp-2 break-words font-sans text-sm font-extrabold leading-snug text-black">
                        {item.anime.titleEn}
                      </h2>
                      <p className="truncate text-[11px] font-medium text-[#3F3F46]">
                        {getJapaneseSubtitle(item.anime, japaneseTitleMode)}
                      </p>
                    </div>
                  </div>

                  {/* Titles & Tags */}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="hidden min-w-0 flex-wrap items-baseline gap-2 sm:flex">
                      <h2 className="break-words font-sans text-base font-extrabold text-black">
                        {item.anime.titleEn}
                      </h2>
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
                        MAL {item.anime.meanScore != null ? item.anime.meanScore.toFixed(2) : "N/A"}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#F4F0EA] px-1.5 py-0.5 text-black">
                        <Tv className="h-3 w-3 shrink-0" />
                        {formatMediaType(item.anime.mediaType)}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-white px-1.5 py-0.5 text-black">
                        <BookOpen className="h-3 w-3 shrink-0" />
                        {formatSource(item.anime.source)}
                      </span>
                      {formatEpisodeCount(item.anime.numEpisodes) ? (
                        <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-white px-1.5 py-0.5 text-black">
                          <Layers className="h-3 w-3 shrink-0" />
                          {formatEpisodeCount(item.anime.numEpisodes)}
                        </span>
                      ) : null}
                      {formatTotalRuntime(
                        item.anime.averageEpisodeDuration,
                        item.anime.numEpisodes
                      ) ? (
                        <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#A3E635] px-1.5 py-0.5 text-black">
                          <Clock className="h-3 w-3 shrink-0" />
                          {formatTotalRuntime(
                            item.anime.averageEpisodeDuration,
                            item.anime.numEpisodes
                          )}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {/* Stats & Inspect */}
                  <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t-2 border-black pt-2.5 sm:justify-end sm:gap-3 sm:border-t-0 sm:pt-0">
                    <div className="flex items-center gap-2.5">
                      <div className="text-left sm:text-right">
                        <p className="font-mono text-[9px] font-bold uppercase text-[#3F3F46]">
                          Record
                        </p>
                        <p
                          className="font-mono text-xs font-bold text-black sm:text-sm"
                          data-testid={`ranked-record-${idx + 1}`}
                        >
                          {item.wins}W – {item.losses}L
                        </p>
                      </div>
                      <div className="rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2 py-1 text-right">
                        <p className="font-mono text-[9px] font-bold uppercase text-[#3F3F46]">
                          Score
                        </p>
                        <p className="font-mono text-xs font-bold text-black sm:text-sm">
                          {item.rankScore.toFixed(1)}
                        </p>
                      </div>
                    </div>
                    {entryMatchups.length > 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={isExpanded ? "default" : "outline"}
                        onClick={() =>
                          setExpandedEntryId((prev) =>
                            prev === item.animeEntryId ? null : item.animeEntryId
                          )
                        }
                        data-testid={`inspect-ranked-entry-${item.animeEntryId}`}
                        className="min-h-[34px] gap-1.5 px-2.5 text-[11px]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {isExpanded ? "Close" : `Inspect (${entryMatchups.length})`}
                      </Button>
                    ) : null}
                  </div>
                </div>

                {isExpanded ? (
                  <div className="min-w-0 max-w-full overflow-hidden border-t-2 border-black bg-[#F4F0EA] p-3 text-xs sm:px-4 sm:py-3.5">
                    <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <p className="min-w-0 flex-1 break-words font-mono text-[11px] font-bold text-black">
                        Comparisons for {item.anime.titleEn} — Undo Flip is always available.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-[30px] shrink-0 px-2 text-[11px]"
                        onClick={() => setExpandedEntryId(null)}
                      >
                        <X className="h-3.5 w-3.5" />
                        Close
                      </Button>
                    </div>
                    <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
                      <div className="min-w-0 space-y-1.5 rounded-[2px] border-2 border-black bg-[#A3E635]/25 p-2.5">
                        <p className="font-mono font-bold uppercase text-black">
                          Defeated ({entryWins.length})
                        </p>
                        {entryWins.length > 0 ? (
                          <div className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
                            {entryWins.map((m) => (
                              <div
                                key={m.historyIndex}
                                className="flex min-w-0 items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-white px-2 py-1.5"
                              >
                                <span className="min-w-0 flex-1 truncate font-bold text-black">
                                  {m.opponentTitle}
                                </span>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="min-h-[30px] shrink-0 gap-1 px-2 text-[10px]"
                                  disabled={editingIndex === m.historyIndex}
                                  data-testid={`flip-ranked-match-${m.historyIndex}`}
                                  onClick={() =>
                                    void applyHistoryEdit(m.historyIndex, m.opponentId, true)
                                  }
                                >
                                  <ArrowLeftRight className="h-3 w-3" />
                                  Flip
                                </Button>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="font-mono text-[11px] text-[#3F3F46]">No wins yet.</p>
                        )}
                      </div>

                      <div className="min-w-0 space-y-1.5 rounded-[2px] border-2 border-black bg-[#FF2E93]/15 p-2.5">
                        <p className="font-mono font-bold uppercase text-black">
                          Lost To ({entryLosses.length})
                        </p>
                        {entryLosses.length > 0 ? (
                          <div className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
                            {entryLosses.map((m) => (
                              <div
                                key={m.historyIndex}
                                className="flex min-w-0 items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-white px-2 py-1.5"
                              >
                                <span className="min-w-0 flex-1 truncate font-bold text-black">
                                  {m.opponentTitle}
                                </span>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="min-h-[30px] shrink-0 gap-1 px-2 text-[10px]"
                                  disabled={editingIndex === m.historyIndex}
                                  data-testid={`flip-ranked-match-${m.historyIndex}`}
                                  onClick={() =>
                                    void applyHistoryEdit(m.historyIndex, item.animeEntryId, true)
                                  }
                                >
                                  <ArrowLeftRight className="h-3 w-3" />
                                  Flip
                                </Button>
                              </div>
                            ))}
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
          })}
        </div>
      )}
    </div>
  );
}
