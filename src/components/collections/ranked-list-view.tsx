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
  editComparison,
  toCompactSessionState,
} from "@/core/sorting";
import { getJapaneseSubtitle, useJapaneseTitleMode } from "@/hooks/use-japanese-title-mode";
import type { CollectionDetailDTO } from "@/server/collections/service";

interface RankedListViewProps {
  initialCollection: CollectionDetailDTO;
}

export function RankedListView({ initialCollection }: RankedListViewProps) {
  const [collection, setCollection] = useState<CollectionDetailDTO>(initialCollection);
  const [copied, setCopied] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const { mode: japaneseTitleMode, toggleMode: toggleJapaneseTitleMode } = useJapaneseTitleMode();

  const sessionState = useMemo(
    () => deserializeSessionState(collection.compactSession),
    [collection.compactSession]
  );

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

    for (let i = sessionState.history.length - 1; i >= 0; i -= 1) {
      const record = sessionState.history[i]!;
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
  }, [animeById, sessionState.history]);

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
    for (let i = sessionState.history.length - 1; i >= 0; i -= 1) {
      const record = sessionState.history[i]!;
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
  }, [animeById, historySearch, sessionState.history]);

  async function handleEditHistory(historyIndex: number, newWinnerId: string) {
    const record = sessionState.history[historyIndex];
    if (!record || record.winnerId === newWinnerId) {
      return;
    }
    setEditingIndex(historyIndex);
    setMessage(null);
    const timestamp = record.timestamp;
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
      const nextSession = editComparison(sessionState, historyIndex, newWinnerId, timestamp);
      const nextRankings = computeRankings(nextSession.itemIds, nextSession.history);
      const rankMap = new Map(nextRankings.map((r) => [r.itemId, r]));
      const nextItems = collection.items
        .map((item) => {
          const stats = rankMap.get(item.animeEntryId);
          return stats
            ? {
                ...item,
                rankPosition: nextSession.history.length > 0 ? stats.rankPosition : null,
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
        compactSession: toCompactSessionState(nextSession),
        items: nextItems,
      }));
      setMessage("Comparison updated and rankings recalculated.");
    } finally {
      setEditingIndex(null);
    }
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
      const res = await fetch(`/api/collections/${collection.id}/sync`, {
        method: "POST",
      });
      if (res.ok) {
        const updated = (await res.json()) as CollectionDetailDTO;
        setCollection(updated);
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
      const res = await fetch(`/api/collections/${collection.id}/reset`, {
        method: "POST",
      });
      if (res.ok) {
        const updated = (await res.json()) as CollectionDetailDTO;
        setCollection(updated);
        setConfirmReset(false);
        setMessage("Sorting session reset for this collection only.");
      }
    } finally {
      setResetting(false);
    }
  }

  const { progress } = collection;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-[2px] border-[3px] border-black bg-white p-4 shadow-[4px_4px_0px_#000000] sm:p-5 sm:shadow-[6px_6px_0px_#000000]">
        <div className="space-y-2">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase text-[#3F3F46] hover:text-black hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Dashboard
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl uppercase tracking-tight text-black sm:text-3xl">
              {collection.name}
            </h1>
            {progress.isCompleted ? (
              <Badge variant="success">Complete</Badge>
            ) : (
              <Badge variant="default">{progress.percent}% sorted</Badge>
            )}
          </div>
          {collection.description ? (
            <p className="text-sm text-[#3F3F46]">{collection.description}</p>
          ) : null}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {collection.filterBadges.map((badge) => (
              <Badge key={badge} variant="secondary">
                {badge}
              </Badge>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!progress.isCompleted ? (
            <Button asChild size="sm">
              <Link href={`/collections/${collection.id}/sort`}>
                <Swords className="h-4 w-4" />
                {progress.completed > 0 ? "Resume Sorting" : "Start Sorting"}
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
              Constellation
            </Link>
          </Button>
          {sessionState.history.length > 0 ? (
            <Button
              variant={showHistory ? "default" : "outline"}
              size="sm"
              onClick={() => setShowHistory((prev) => !prev)}
            >
              <History className="h-4 w-4" />
              Edit ({sessionState.history.length})
            </Button>
          ) : null}
          <Button variant="outline" size="sm" onClick={handleCopyMarkdown}>
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied!" : "Markdown"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleRefreshMembership()}
            disabled={syncing}
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
            Refresh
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
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs font-bold uppercase text-black">
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" />
                Unique entries compared
              </span>
              <span>
                {comparedEntriesCount} / {collection.items.length} ({comparedEntriesPercent}%)
              </span>
            </div>
            <Progress value={comparedEntriesPercent} indicatorClassName="bg-[#00F0FF]" />
          </div>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs font-bold uppercase text-black">
              <span>Pairwise matchups completed</span>
              <span>
                {progress.completed} / {progress.total} ({progress.percent}%)
              </span>
            </div>
            <Progress
              value={progress.percent}
              indicatorClassName={progress.isCompleted ? "bg-[#A3E635]" : "bg-[#FFE600]"}
            />
          </div>
        </CardContent>
      </Card>

      {message ? (
        <div className="rounded-[2px] border-2 border-black bg-[#A3E635] px-4 py-3 font-mono text-xs font-bold uppercase text-black shadow-[4px_4px_0px_#000000]">
          {message}
        </div>
      ) : null}

      {showHistory && sessionState.history.length > 0 ? (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <History className="h-4 w-4" />
                Edit Past Comparisons ({sessionState.history.length})
              </CardTitle>
              <CardDescription>
                Flip any matchup below to update this collection&apos;s rankings immediately.
              </CardDescription>
            </div>
            <Input
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Filter comparisons..."
              className="h-9 w-56 text-xs"
            />
          </CardHeader>
          <CardContent>
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {filteredHistory.map((row) => {
                const flippedWinnerId = row.winnerId === row.leftId ? row.rightId : row.leftId;
                return (
                  <div
                    key={row.historyIndex}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-[#F4F0EA] px-3 py-2 text-xs"
                  >
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-[#3F3F46]">
                        #{row.historyIndex + 1}
                      </span>
                      <button
                        type="button"
                        disabled={editingIndex === row.historyIndex}
                        onClick={() => void handleEditHistory(row.historyIndex, row.leftId)}
                        className={`truncate rounded-[2px] border-2 px-2 py-0.5 font-bold cursor-pointer ${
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
                        disabled={editingIndex === row.historyIndex}
                        onClick={() => void handleEditHistory(row.historyIndex, row.rightId)}
                        className={`truncate rounded-[2px] border-2 px-2 py-0.5 font-bold cursor-pointer ${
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
                      className="h-7 px-2 text-xs"
                      disabled={editingIndex === row.historyIndex}
                      onClick={() => void handleEditHistory(row.historyIndex, flippedWinnerId)}
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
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
              Sync your MAL list and click &ldquo;Refresh&rdquo; to populate entries.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="space-y-3" data-testid="ranked-list">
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
                className="rounded-[2px] border-[3px] border-black bg-white shadow-[4px_4px_0px_#000000] transition-transform duration-100 sm:shadow-[5px_5px_0px_#000000] sm:hover:-translate-x-[1px] sm:hover:-translate-y-[1px] sm:hover:shadow-[7px_7px_0px_#000000]"
              >
                <div className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:p-4">
                  {/* Rank Badge + 2:3 Poster */}
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-12 w-14 shrink-0 items-center justify-center rounded-[2px] border-2 border-black font-display text-lg shadow-[3px_3px_0px_#000000] ${rankBadgeStyle}`}
                      data-testid={`ranked-position-${idx + 1}`}
                    >
                      <span>{rankFormatted}</span>
                    </div>

                    <div className="relative aspect-[2/3] w-12 shrink-0 overflow-hidden rounded-[2px] border-2 border-black bg-[#F4F0EA]">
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
                  </div>

                  {/* Titles & Tags */}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h2 className="truncate font-sans text-base font-extrabold text-black">
                        {item.anime.titleEn}
                      </h2>
                      <span className="truncate text-xs font-medium text-[#3F3F46]">
                        {getJapaneseSubtitle(item.anime, japaneseTitleMode)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] font-bold">
                      <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#00F0FF] px-1.5 py-0.5 text-black">
                        <Calendar className="h-3 w-3" />
                        {seasonLabel}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#FFE600] px-1.5 py-0.5 text-black">
                        <Star className="h-3 w-3 fill-black" />
                        MAL {item.anime.meanScore != null ? item.anime.meanScore.toFixed(2) : "N/A"}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#F4F0EA] px-1.5 py-0.5 text-black">
                        <Tv className="h-3 w-3" />
                        {formatMediaType(item.anime.mediaType)}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-white px-1.5 py-0.5 text-black">
                        <BookOpen className="h-3 w-3" />
                        {formatSource(item.anime.source)}
                      </span>
                      {formatEpisodeCount(item.anime.numEpisodes) ? (
                        <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-white px-1.5 py-0.5 text-black">
                          <Layers className="h-3 w-3" />
                          {formatEpisodeCount(item.anime.numEpisodes)}
                        </span>
                      ) : null}
                      {formatTotalRuntime(
                        item.anime.averageEpisodeDuration,
                        item.anime.numEpisodes
                      ) ? (
                        <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#A3E635] px-1.5 py-0.5 text-black">
                          <Clock className="h-3 w-3" />
                          {formatTotalRuntime(
                            item.anime.averageEpisodeDuration,
                            item.anime.numEpisodes
                          )}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {/* Stats & Inspect */}
                  <div className="flex shrink-0 flex-wrap items-center gap-3 border-t-2 border-black pt-2.5 sm:border-t-0 sm:pt-0">
                    <div className="text-right">
                      <p className="font-mono text-[10px] font-bold uppercase text-[#3F3F46]">
                        Record
                      </p>
                      <p
                        className="font-mono text-sm font-bold text-black"
                        data-testid={`ranked-record-${idx + 1}`}
                      >
                        {item.wins}W – {item.losses}L
                      </p>
                    </div>
                    <div className="rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2.5 py-1 text-right">
                      <p className="font-mono text-[9px] font-bold uppercase text-[#3F3F46]">
                        Score
                      </p>
                      <p className="font-mono text-sm font-bold text-black">
                        {item.rankScore.toFixed(1)}
                      </p>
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
                        className="h-8 gap-1.5 px-2.5 text-xs"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {isExpanded ? "Close" : `Inspect (${entryMatchups.length})`}
                      </Button>
                    ) : null}
                  </div>
                </div>

                {isExpanded ? (
                  <div className="border-t-2 border-black bg-[#F4F0EA] px-4 py-3.5 text-xs">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-xs font-bold text-black">
                        Comparisons for {item.anime.titleEn} — click Flip only to change a result.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => setExpandedEntryId(null)}
                      >
                        <X className="h-3.5 w-3.5" />
                        Close
                      </Button>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="space-y-1.5 rounded-[2px] border-2 border-black bg-[#A3E635]/25 p-2.5">
                        <p className="font-mono font-bold uppercase text-black">
                          Defeated ({entryWins.length})
                        </p>
                        {entryWins.length > 0 ? (
                          <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                            {entryWins.map((m) => (
                              <div
                                key={m.historyIndex}
                                className="flex items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-white px-2.5 py-1.5"
                              >
                                <span className="truncate font-bold text-black">
                                  {m.opponentTitle}
                                </span>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-6 shrink-0 gap-1 px-2 text-[11px]"
                                  disabled={editingIndex === m.historyIndex}
                                  onClick={() =>
                                    void handleEditHistory(m.historyIndex, m.opponentId)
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

                      <div className="space-y-1.5 rounded-[2px] border-2 border-black bg-[#FF2E93]/15 p-2.5">
                        <p className="font-mono font-bold uppercase text-black">
                          Lost To ({entryLosses.length})
                        </p>
                        {entryLosses.length > 0 ? (
                          <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                            {entryLosses.map((m) => (
                              <div
                                key={m.historyIndex}
                                className="flex items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-white px-2.5 py-1.5"
                              >
                                <span className="truncate font-bold text-black">
                                  {m.opponentTitle}
                                </span>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-6 shrink-0 gap-1 px-2 text-[11px]"
                                  disabled={editingIndex === m.historyIndex}
                                  onClick={() =>
                                    void handleEditHistory(m.historyIndex, item.animeEntryId)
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
