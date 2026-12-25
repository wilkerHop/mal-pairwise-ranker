"use client";

import { useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Eye,
  Film,
  History,
  Languages,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Star,
  Swords,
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
import { FloatingUndoToast } from "@/components/ui/floating-undo-toast";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { deserializeSessionState } from "@/core/sorting";
import { getJapaneseSubtitle, useJapaneseTitleMode } from "@/hooks/use-japanese-title-mode";
import {
  COLLECTION_RANKED_BOTTOM_COUNT,
  COLLECTION_RANKED_PAGE_BATCH_SIZE,
  COLLECTION_RANKED_TOP_COUNT,
  getNextCollectionMiddlePage,
  sliceCollectionRankedItems,
} from "@/lib/collections/pagination";
import type {
  CollectionDetailDTO,
  CollectionRankedPageDTO,
  CollectionRankedSliceDTO,
  IndexedComparisonRecord,
  OpponentSummaryDTO,
  RankedCollectionItemDTO,
} from "@/server/collections/service";

interface RankedListViewProps {
  initialCollection: CollectionRankedPageDTO;
}

interface FlipUndoEntry {
  historyIndex: number;
  previousWinnerId: string;
  label: string;
}

const SERVER_PAGE_BATCH = COLLECTION_RANKED_PAGE_BATCH_SIZE;

export function RankedListView({ initialCollection }: RankedListViewProps) {
  const [collection, setCollection] = useState<CollectionRankedPageDTO>(initialCollection);
  const [middleItems, setMiddleItems] = useState<RankedCollectionItemDTO[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);

  const [historyByIndex, setHistoryByIndex] = useState<Map<number, IndexedComparisonRecord>>(() => {
    const map = new Map<number, IndexedComparisonRecord>();
    for (const rec of initialCollection.history) {
      map.set(rec.historyIndex, rec);
    }
    return map;
  });
  const [opponentsById, setOpponentsById] = useState<Record<string, OpponentSummaryDTO>>(
    initialCollection.opponentSummaryById
  );
  const [fullHistoryLoaded, setFullHistoryLoaded] = useState(
    initialCollection.hiddenMiddleCount === 0
  );
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [copied, setCopied] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);
  const [flipUndoStack, setFlipUndoStack] = useState<FlipUndoEntry[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const { mode: japaneseTitleMode, toggleMode: toggleJapaneseTitleMode } = useJapaneseTitleMode();
  const pendingFlipRef = useRef(0);

  const remainingHiddenCount = Math.max(0, collection.hiddenMiddleCount - middleItems.length);
  const hasCollapsedMiddle = collection.hiddenMiddleCount > 0;

  const comparedEntriesPercent =
    collection.totalItems === 0
      ? 0
      : Math.round((collection.comparedEntryCount / collection.totalItems) * 100);

  const sortedHistory = useMemo(
    () =>
      [...historyByIndex.values()].sort((a, b) => b.historyIndex - a.historyIndex),
    [historyByIndex]
  );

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

    for (const record of sortedHistory) {
      const winner = opponentsById[record.winnerId];
      const loser = opponentsById[record.loserId];
      if (!winner || !loser) continue;

      const winItem = {
        historyIndex: record.historyIndex,
        opponentId: loser.id,
        opponentTitle: loser.titleEn,
        opponentMeanScore: loser.meanScore,
        outcome: "win" as const,
      };
      const wList = map.get(record.winnerId);
      if (wList) wList.push(winItem);
      else map.set(record.winnerId, [winItem]);

      const lossItem = {
        historyIndex: record.historyIndex,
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
  }, [opponentsById, sortedHistory]);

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
    for (const record of sortedHistory) {
      const left = opponentsById[record.leftId];
      const right = opponentsById[record.rightId];
      if (!left || !right) continue;
      if (
        q.length > 0 &&
        !left.titleEn.toLowerCase().includes(q) &&
        !right.titleEn.toLowerCase().includes(q)
      ) {
        continue;
      }
      rows.push({
        historyIndex: record.historyIndex,
        leftTitle: left.titleEn,
        rightTitle: right.titleEn,
        leftId: left.id,
        rightId: right.id,
        winnerId: record.winnerId,
      });
    }
    return rows;
  }, [historySearch, opponentsById, sortedHistory]);

  function mergeHistoryAndOpponents(
    records: readonly IndexedComparisonRecord[],
    opponents: Record<string, OpponentSummaryDTO>
  ) {
    setHistoryByIndex((prev) => {
      const next = new Map(prev);
      for (const rec of records) {
        next.set(rec.historyIndex, rec);
      }
      return next;
    });
    setOpponentsById((prev) => ({ ...prev, ...opponents }));
  }

  async function handleLoadNextBatch() {
    if (loadingMore || remainingHiddenCount <= 0) return;
    setLoadingMore(true);
    setMessage(null);
    try {
      const { offset, limit } = getNextCollectionMiddlePage(
        collection.topItems.length,
        middleItems.length,
        collection.hiddenMiddleCount,
        SERVER_PAGE_BATCH
      );
      if (limit <= 0) return;
      const res = await fetch(
        `/api/collections/${collection.id}/items?offset=${offset}&limit=${limit}`
      );
      if (!res.ok) {
        setMessage("Could not load next entries.");
        return;
      }
      const data = (await res.json()) as CollectionRankedSliceDTO;
      setMiddleItems((prev) => {
        const existingIds = new Set(prev.map((item) => item.collectionItemId));
        const fresh = data.items.filter((item) => !existingIds.has(item.collectionItemId));
        return [...prev, ...fresh];
      });
      mergeHistoryAndOpponents(data.history, data.opponentSummaryById);
    } catch {
      setMessage("Network error while loading more entries.");
    } finally {
      setLoadingMore(false);
    }
  }

  function handleCollapseMiddle() {
    setMiddleItems([]);
  }

  async function handleToggleHistoryDrawer() {
    const nextOpen = !showHistory;
    setShowHistory(nextOpen);
    if (nextOpen && !fullHistoryLoaded && !loadingHistory) {
      setLoadingHistory(true);
      try {
        const res = await fetch(`/api/collections/${collection.id}/items?mode=history`);
        if (res.ok) {
          const data = (await res.json()) as {
            history: IndexedComparisonRecord[];
            opponentSummaryById: Record<string, OpponentSummaryDTO>;
          };
          mergeHistoryAndOpponents(data.history, data.opponentSummaryById);
          setFullHistoryLoaded(true);
        }
      } finally {
        setLoadingHistory(false);
      }
    }
  }

  function adjustItemRecordOptimistically(
    items: RankedCollectionItemDTO[],
    newWinnerId: string,
    previousWinnerId: string
  ): RankedCollectionItemDTO[] {
    return items.map((item) => {
      if (item.animeEntryId === newWinnerId) {
        return {
          ...item,
          wins: item.wins + 1,
          losses: Math.max(0, item.losses - 1),
        };
      }
      if (item.animeEntryId === previousWinnerId) {
        return {
          ...item,
          wins: Math.max(0, item.wins - 1),
          losses: item.losses + 1,
        };
      }
      return item;
    });
  }

  /**
   * 100% Optimistic Flip: updates history, wins/losses, and floating Undo Flip toast
   * immediately in <1ms, then persists to PostgreSQL asynchronously (rolling back only on error).
   */
  function applyHistoryEditOptimistic(
    historyIndex: number,
    newWinnerId: string,
    recordForUndo: boolean
  ) {
    const record = historyByIndex.get(historyIndex);
    if (!record || record.winnerId === newWinnerId) {
      return;
    }

    const previousWinnerId = record.winnerId;
    const updatedRecord: IndexedComparisonRecord = {
      ...record,
      winnerId: newWinnerId,
      loserId: newWinnerId === record.leftId ? record.rightId : record.leftId,
    };

    // Optimistic state update (instant!)
    setHistoryByIndex((prev) => {
      const next = new Map(prev);
      next.set(historyIndex, updatedRecord);
      return next;
    });
    setCollection((prev) => ({
      ...prev,
      topItems: adjustItemRecordOptimistically(prev.topItems, newWinnerId, previousWinnerId),
      bottomItems: adjustItemRecordOptimistically(prev.bottomItems, newWinnerId, previousWinnerId),
    }));
    setMiddleItems((prev) =>
      adjustItemRecordOptimistically(prev, newWinnerId, previousWinnerId)
    );

    if (recordForUndo) {
      const winnerTitle = opponentsById[newWinnerId]?.titleEn ?? "entry";
      setFlipUndoStack((prev) => [
        ...prev,
        {
          historyIndex,
          previousWinnerId,
          label: `Flipped #${historyIndex + 1} → ${winnerTitle}`,
        },
      ]);
    }
    setMessage(null);

    // Persist asynchronously in background
    pendingFlipRef.current += 1;
    void fetch(`/api/collections/${collection.id}/compare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        operations: [{ type: "edit", historyIndex, winnerAnimeEntryId: newWinnerId }],
      }),
      keepalive: true,
    })
      .then((res) => {
        if (!res.ok) {
          throw new Error("Save failed");
        }
      })
      .catch(() => {
        // Rollback on failure
        setHistoryByIndex((prev) => {
          const next = new Map(prev);
          next.set(historyIndex, record);
          return next;
        });
        setCollection((prev) => ({
          ...prev,
          topItems: adjustItemRecordOptimistically(prev.topItems, previousWinnerId, newWinnerId),
          bottomItems: adjustItemRecordOptimistically(
            prev.bottomItems,
            previousWinnerId,
            newWinnerId
          ),
        }));
        setMiddleItems((prev) =>
          adjustItemRecordOptimistically(prev, previousWinnerId, newWinnerId)
        );
        setMessage("Could not save flipped comparison — change was rolled back.");
      })
      .finally(() => {
        pendingFlipRef.current = Math.max(0, pendingFlipRef.current - 1);
      });
  }

  function handleUndoFlip() {
    if (flipUndoStack.length === 0) return;
    const last = flipUndoStack[flipUndoStack.length - 1]!;
    setFlipUndoStack((prev) => prev.slice(0, -1));
    applyHistoryEditOptimistic(last.historyIndex, last.previousWinnerId, false);
  }

  function replaceFromFullDetail(updated: CollectionDetailDTO) {
    const session = deserializeSessionState(updated.compactSession);
    const totalItems = updated.items.length;
    const { topItems, bottomItems, hiddenMiddleCount } = sliceCollectionRankedItems(
      updated.items,
      COLLECTION_RANKED_TOP_COUNT,
      COLLECTION_RANKED_BOTTOM_COUNT
    );

    const nextHistoryMap = new Map<number, IndexedComparisonRecord>();
    session.history.forEach((rec, idx) => {
      nextHistoryMap.set(idx, { ...rec, historyIndex: idx });
    });
    const nextOpponents: Record<string, OpponentSummaryDTO> = {};
    for (const item of updated.items) {
      nextOpponents[item.animeEntryId] = {
        id: item.anime.id,
        titleEn: item.anime.titleEn,
        meanScore: item.anime.meanScore,
      };
    }

    setCollection({
      id: updated.id,
      name: updated.name,
      description: updated.description,
      filters: updated.filters,
      filterBadges: updated.filterBadges,
      isBasicRating: updated.isBasicRating,
      progress: updated.progress,
      totalItems,
      comparedEntryCount: updated.items.filter((i) => i.comparisonCount > 0).length,
      topItems,
      bottomItems,
      hiddenMiddleCount,
      history: [...nextHistoryMap.values()],
      opponentSummaryById: nextOpponents,
      totalHistoryCount: session.history.length,
    });
    setMiddleItems([]);
    setHistoryByIndex(nextHistoryMap);
    setOpponentsById(nextOpponents);
    setFullHistoryLoaded(true);
  }

  async function handleCopyMarkdown() {
    let exportItems: RankedCollectionItemDTO[] = [
      ...collection.topItems,
      ...middleItems,
      ...collection.bottomItems,
    ];
    if (remainingHiddenCount > 0) {
      try {
        const res = await fetch(`/api/collections/${collection.id}/items?mode=all`);
        if (res.ok) {
          const data = (await res.json()) as { items: RankedCollectionItemDTO[] };
          exportItems = data.items;
        }
      } catch {
        // Fallback to currently loaded entries
      }
    }

    const lines = [
      `# ${collection.name}`,
      "",
      ...exportItems.map((item, idx) => {
        const rank = item.rankPosition ?? idx + 1;
        const season = formatReleasedSeason(item.anime.season, item.anime.seasonYear);
        const malScoreLabel =
          item.anime.meanScore != null ? item.anime.meanScore.toFixed(2) : "N/A";
        return `${rank}. **${item.anime.titleEn}** (${item.anime.titleJa}) — ${season} | Score: ${item.rankScore} (${item.wins}W-${item.losses}L) | MAL ${malScoreLabel}`;
      }),
    ];

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMessage("Clipboard unavailable in this browser context.");
    }
  }

  async function handleSyncCollection() {
    setSyncing(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/collections/${collection.id}/sync`, { method: "POST" });
      const data = (await res.json()) as CollectionDetailDTO & { error?: string };
      if (!res.ok) {
        setMessage(data.error ?? "Failed to reconcile collection.");
        return;
      }
      replaceFromFullDetail(data);
      setMessage("Reconciled with your latest MAL entries while preserving existing decisions.");
    } catch {
      setMessage("Network error while reconciling collection.");
    } finally {
      setSyncing(false);
    }
  }

  async function handleResetRankings() {
    setResetting(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/collections/${collection.id}/reset`, { method: "POST" });
      const data = (await res.json()) as CollectionDetailDTO & { error?: string };
      if (!res.ok) {
        setMessage(data.error ?? "Failed to reset collection rankings.");
        return;
      }
      replaceFromFullDetail(data);
      setFlipUndoStack([]);
      setConfirmReset(false);
      setMessage("Sorting session reset to 0%.");
    } catch {
      setMessage("Network error while resetting rankings.");
    } finally {
      setResetting(false);
    }
  }

  function renderRankedCard(item: RankedCollectionItemDTO, displayRank: number) {
    const rank = item.rankPosition ?? displayRank;
    const rankFormatted = `#${String(rank).padStart(2, "0")}`;
    const seasonLabel = formatReleasedSeason(item.anime.season, item.anime.seasonYear);

    const rankBadgeStyle =
      rank === 1
        ? "bg-[#FFE600] text-black"
        : rank === 2
          ? "bg-[#00F0FF] text-black"
          : rank === 3
            ? "bg-[#FF2E93] text-white"
            : "bg-[#F4F0EA] text-black";

    const entryMatchups = matchupsByEntryId.get(item.animeEntryId) ?? [];
    const isExpanded = expandedEntryId === item.animeEntryId;
    const entryWins = entryMatchups.filter((m) => m.outcome === "win");
    const entryLosses = entryMatchups.filter((m) => m.outcome === "loss");

    return (
      <div
        key={item.collectionItemId}
        data-testid={`ranked-item-${displayRank}`}
        data-anime-title={item.anime.titleEn}
        className="min-w-0 max-w-full overflow-hidden rounded-[2px] border-[3px] border-black bg-white shadow-[4px_4px_0px_#000000] sm:shadow-[5px_5px_0px_#000000]"
      >
        <div className="flex min-w-0 flex-col gap-3 p-3 sm:flex-row sm:items-center sm:p-4">
          {/* Rank Badge + Poster */}
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <div
              className={`flex h-11 w-12 shrink-0 items-center justify-center rounded-[2px] border-2 border-black font-display text-base shadow-[2px_2px_0px_#000000] sm:h-12 sm:w-14 sm:text-lg sm:shadow-[3px_3px_0px_#000000] ${rankBadgeStyle}`}
              data-testid={`ranked-position-${displayRank}`}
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
              {formatTotalRuntime(item.anime.averageEpisodeDuration, item.anime.numEpisodes) ? (
                <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#A3E635] px-1.5 py-0.5 text-black">
                  <Clock className="h-3 w-3 shrink-0" />
                  {formatTotalRuntime(item.anime.averageEpisodeDuration, item.anime.numEpisodes)}
                </span>
              ) : null}
            </div>
          </div>

          {/* Stats & Inspect */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t-2 border-black pt-2.5 sm:justify-end sm:gap-3 sm:border-t-0 sm:pt-0">
            <div className="flex items-center gap-2.5">
              <div className="text-left sm:text-right">
                <p className="font-mono text-[9px] font-bold uppercase text-[#3F3F46]">Record</p>
                <p
                  className="font-mono text-xs font-bold text-black sm:text-sm"
                  data-testid={`ranked-record-${displayRank}`}
                >
                  {item.wins}W – {item.losses}L
                </p>
              </div>
              <div className="rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2 py-1 text-right">
                <p className="font-mono text-[9px] font-bold uppercase text-[#3F3F46]">Score</p>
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
                Comparisons for {item.anime.titleEn} — instant optimistic Flip with floating Undo.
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
                          data-testid={`flip-ranked-match-${m.historyIndex}`}
                          onClick={() =>
                            applyHistoryEditOptimistic(m.historyIndex, m.opponentId, true)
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
                          data-testid={`flip-ranked-match-${m.historyIndex}`}
                          onClick={() =>
                            applyHistoryEditOptimistic(m.historyIndex, item.animeEntryId, true)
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
  }

  const bottomStartRank = collection.totalItems - collection.bottomItems.length + 1;

  return (
    <div className="min-w-0 max-w-full space-y-6">
      <header className="min-w-0 max-w-full space-y-4 overflow-hidden rounded-[2px] border-[3px] border-black bg-white p-4 shadow-[4px_4px_0px_#000000] sm:p-6 sm:shadow-[6px_6px_0px_#000000]">
        <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-2">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1 font-mono text-xs font-bold uppercase text-[#3F3F46] hover:text-black hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Collections
            </Link>
            <h1 className="break-words font-display text-2xl uppercase tracking-tight text-black sm:text-3xl">
              {collection.name}
            </h1>
            {collection.description ? (
              <p className="break-words text-sm font-medium text-[#3F3F46]">
                {collection.description}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {collection.filterBadges.map((badge) => (
                <Badge key={badge} variant="secondary">
                  {badge}
                </Badge>
              ))}
              <Badge variant="outline">{collection.totalItems} anime</Badge>
              <Badge variant="default" className="gap-1">
                <Users className="h-3 w-3" />
                {comparedEntriesPercent}% compared
              </Badge>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="sm">
              <Link href={`/collections/${collection.id}/sort`}>
                <Swords className="h-4 w-4" />
                {collection.progress.isCompleted
                  ? "Review Sorting"
                  : collection.progress.completed > 0
                    ? "Resume Sorting"
                    : "Start Sorting"}
              </Link>
            </Button>
            <Button asChild variant="secondary" size="sm">
              <Link href={`/collections/${collection.id}/constellation`} prefetch={false}>
                <Sparkles className="h-4 w-4" />
                Constellation
              </Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={toggleJapaneseTitleMode}
              data-testid="ranked-toggle-jp-title-mode"
            >
              <Languages className="h-4 w-4" />
              {japaneseTitleMode === "kanji" ? "日本語" : "Romaji"}
            </Button>
            {collection.totalHistoryCount > 0 ? (
              <Button
                variant={showHistory ? "default" : "outline"}
                size="sm"
                onClick={() => void handleToggleHistoryDrawer()}
                data-testid="ranked-edit-history-toggle"
              >
                <History className="h-4 w-4" />
                Edit ({collection.totalHistoryCount})
              </Button>
            ) : null}
            <Button variant="outline" size="sm" onClick={() => void handleCopyMarkdown()}>
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied!" : "Markdown"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleSyncCollection()}
              disabled={syncing || resetting}
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
              Sync
            </Button>
            {confirmReset ? (
              <div className="flex items-center gap-1.5">
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => void handleResetRankings()}
                  disabled={resetting}
                >
                  {resetting ? "Resetting..." : "Confirm Reset"}
                </Button>
                <Button variant="outline" size="sm" onClick={() => setConfirmReset(false)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirmReset(true)}
                disabled={resetting || syncing}
              >
                <RotateCcw className="h-4 w-4" />
                Reset
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-1.5 border-t-2 border-black pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs font-bold uppercase text-black">
            <span>
              Sorting progress: {collection.progress.completed} / {collection.progress.total} pairs
            </span>
            <span>{collection.progress.percent}%</span>
          </div>
          <Progress value={collection.progress.percent} className="h-4" />
        </div>

        {message ? (
          <p className="rounded-[2px] border-2 border-black bg-[#A3E635] px-3 py-2 font-mono text-xs font-bold text-black">
            {message}
          </p>
        ) : null}
      </header>

      {/* Edit Past Comparisons Drawer (lazy-loaded on demand) */}
      {showHistory && collection.totalHistoryCount > 0 ? (
        <Card data-testid="ranked-edit-history-panel" className="min-w-0 max-w-full overflow-hidden">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2 text-base">
                <History className="h-4 w-4 shrink-0" />
                Edit Past Comparisons ({collection.totalHistoryCount})
              </CardTitle>
              <CardDescription>
                Instant optimistic Flip — floating Undo button stays visible at the bottom.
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
            {loadingHistory ? (
              <div className="flex items-center justify-center gap-2 py-6 font-mono text-xs font-bold text-[#3F3F46]">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading full comparison history...
              </div>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {filteredHistory.map((row) => {
                  const flippedWinnerId = row.winnerId === row.leftId ? row.rightId : row.leftId;
                  return (
                    <div
                      key={row.historyIndex}
                      className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-[#F4F0EA] px-3 py-2 text-xs"
                    >
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] font-bold text-[#3F3F46]">
                          #{row.historyIndex + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            applyHistoryEditOptimistic(row.historyIndex, row.leftId, true)
                          }
                          className={`max-w-full truncate rounded-[2px] border-2 px-2 py-0.5 font-bold cursor-pointer ${
                            row.winnerId === row.leftId
                              ? "border-black bg-[#A3E635] text-black"
                              : "border-transparent bg-white text-[#3F3F46] hover:border-black hover:text-black"
                          }`}
                        >
                          {row.leftTitle}
                        </button>
                        <span className="font-display text-[11px] text-[#FF2E93]">VS</span>
                        <button
                          type="button"
                          onClick={() =>
                            applyHistoryEditOptimistic(row.historyIndex, row.rightId, true)
                          }
                          className={`max-w-full truncate rounded-[2px] border-2 px-2 py-0.5 font-bold cursor-pointer ${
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
                        className="h-7 shrink-0 px-2 text-[11px]"
                        onClick={() =>
                          applyHistoryEditOptimistic(row.historyIndex, flippedWinnerId, true)
                        }
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                        Flip
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* Ranked Leaderboard with Server-Side Top 5 / Bottom 5 (+20) Pagination */}
      {collection.totalItems === 0 ? (
        <Card>
          <CardContent className="p-8 text-center font-mono text-sm font-bold text-[#3F3F46]">
            No anime entries currently match this collection&apos;s filters.
          </CardContent>
        </Card>
      ) : (
        <div className="min-w-0 max-w-full space-y-3" data-testid="ranked-list">
          {/* Top 5 (or all items if <= 10) */}
          {collection.topItems.map((item, idx) => renderRankedCard(item, idx + 1))}

          {/* Expanded Middle Pages (fetched server-side in batches of 20) */}
          {middleItems.map((item, idx) =>
            renderRankedCard(item, collection.topItems.length + idx + 1)
          )}

          {/* Server-Side Expand / Collapse Bar */}
          {hasCollapsedMiddle ? (
            <div
              data-testid="collection-pagination-bar"
              className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border-[3px] border-dashed border-black bg-[#FFE600] px-3 py-3 shadow-[4px_4px_0px_#000000] sm:px-4"
            >
              <span className="font-mono text-xs font-bold uppercase text-black">
                {remainingHiddenCount > 0
                  ? `${remainingHiddenCount} middle ${remainingHiddenCount === 1 ? "entry" : "entries"} collapsed (Top ${collection.topItems.length} • Bottom ${collection.bottomItems.length})`
                  : `All ${collection.totalItems} entries loaded`}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {remainingHiddenCount > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={loadingMore}
                    onClick={() => void handleLoadNextBatch()}
                    data-testid="collection-load-more-20"
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Loading...
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" />
                        Show Next {Math.min(SERVER_PAGE_BATCH, remainingHiddenCount)} ({remainingHiddenCount} left)
                      </>
                    )}
                  </Button>
                ) : null}
                {middleItems.length > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleCollapseMiddle}
                    data-testid="collection-collapse-middle"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                    Collapse
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Bottom 5 */}
          {collection.bottomItems.map((item, idx) =>
            renderRankedCard(item, bottomStartRank + idx)
          )}
        </div>
      )}

      {/* Floating Always-Visible Undo Flip Toast */}
      <FloatingUndoToast
        count={flipUndoStack.length}
        label={flipUndoStack.length > 0 ? flipUndoStack[flipUndoStack.length - 1]!.label : null}
        onUndo={handleUndoFlip}
        onDismiss={() => setFlipUndoStack([])}
      />
    </div>
  );
}
