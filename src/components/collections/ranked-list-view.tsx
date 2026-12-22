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
            <h1 className="text-3xl font-bold tracking-tight text-foreground">
              {collection.name}
            </h1>
            {progress.isCompleted ? (
              <Badge variant="success">Complete</Badge>
            ) : (
              <Badge variant="secondary">{progress.percent}% sorted</Badge>
            )}
          </div>
          {collection.description ? (
            <p className="text-sm text-muted-foreground">{collection.description}</p>
          ) : null}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {collection.filterBadges.map((badge) => (
              <Badge key={badge} variant="outline" className="text-xs font-normal">
                {badge}
              </Badge>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!progress.isCompleted ? (
            <Button asChild>
              <Link href={`/collections/${collection.id}/sort`}>
                <Swords className="h-4 w-4" />
                {progress.completed > 0 ? "Resume Sorting" : "Start Sorting"}
              </Link>
            </Button>
          ) : null}
          <Button variant="outline" size="sm" onClick={toggleJapaneseTitleMode}>
            <Languages className="h-4 w-4" />
            {japaneseTitleMode === "kanji" ? "日本語 (Kanji)" : "Romaji"}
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
              Edit Comparisons ({sessionState.history.length})
            </Button>
          ) : null}
          <Button variant="secondary" size="sm" onClick={handleCopyMarkdown}>
            {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied!" : "Copy Markdown"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleRefreshMembership()}
            disabled={syncing}
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
            Refresh Matches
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
              <Button variant="ghost" size="sm" onClick={() => setConfirmReset(false)}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button variant="outline" size="sm" onClick={() => setConfirmReset(true)}>
              <RotateCcw className="h-4 w-4" />
              Reset
            </Button>
          )}
        </div>
      </header>

      {/* Progress Banner */}
      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <Users className="h-3.5 w-3.5 text-cyan-300" />
                Unique entries compared
              </span>
              <span className="font-mono text-cyan-200">
                {comparedEntriesCount} / {collection.items.length} ({comparedEntriesPercent}%)
              </span>
            </div>
            <Progress value={comparedEntriesPercent} />
          </div>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-foreground">Pairwise matchups completed</span>
              <span className="font-mono text-muted-foreground">
                {progress.completed} / {progress.total} ({progress.percent}%)
              </span>
            </div>
            <Progress value={progress.percent} />
          </div>
        </CardContent>
      </Card>

      {message ? (
        <div className="rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-foreground">
          {message}
        </div>
      ) : null}

      {showHistory && sessionState.history.length > 0 ? (
        <Card className="border-primary/30">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <History className="h-4 w-4 text-primary" />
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
              className="h-8 w-56 text-xs"
            />
          </CardHeader>
          <CardContent>
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {filteredHistory.map((row) => {
                const flippedWinnerId = row.winnerId === row.leftId ? row.rightId : row.leftId;
                return (
                  <div
                    key={row.historyIndex}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-background/60 px-3 py-2 text-xs"
                  >
                    <div className="flex flex-1 flex-wrap items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        #{row.historyIndex + 1}
                      </span>
                      <button
                        type="button"
                        disabled={editingIndex === row.historyIndex}
                        onClick={() => void handleEditHistory(row.historyIndex, row.leftId)}
                        className={`truncate rounded-md px-2 py-1 font-medium transition-colors cursor-pointer ${
                          row.winnerId === row.leftId
                            ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40"
                            : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                        }`}
                      >
                        {row.leftTitle}
                      </button>
                      <span className="text-muted-foreground">vs</span>
                      <button
                        type="button"
                        disabled={editingIndex === row.historyIndex}
                        onClick={() => void handleEditHistory(row.historyIndex, row.rightId)}
                        className={`truncate rounded-md px-2 py-1 font-medium transition-colors cursor-pointer ${
                          row.winnerId === row.rightId
                            ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40"
                            : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                        }`}
                      >
                        {row.rightTitle}
                      </button>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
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

      {/* Ranked Table / Cards */}
      {collection.items.length === 0 ? (
        <Card className="border-dashed">
          <CardHeader className="items-center text-center">
            <CardTitle>No anime in this collection</CardTitle>
            <CardDescription>
              Sync your MAL list and click &ldquo;Refresh Matches&rdquo; to populate entries.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="space-y-3" data-testid="ranked-list">
          {collection.items.map((item, idx) => {
            const displayRank = item.rankPosition ?? idx + 1;
            const seasonLabel = formatReleasedSeason(item.anime.season, item.anime.seasonYear);
            const medalStyle =
              item.rankPosition === 1
                ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                : item.rankPosition === 2
                  ? "border-slate-300/40 bg-slate-300/15 text-slate-200"
                  : item.rankPosition === 3
                    ? "border-orange-400/40 bg-orange-400/15 text-orange-300"
                    : "border-border bg-secondary/60 text-muted-foreground";

            const entryMatchups = matchupsByEntryId.get(item.animeEntryId) ?? [];
            const isExpanded = expandedEntryId === item.animeEntryId;
            const entryWins = entryMatchups.filter((m) => m.outcome === "win");
            const entryLosses = entryMatchups.filter((m) => m.outcome === "loss");

            return (
              <div
                key={item.collectionItemId}
                data-testid={`ranked-item-${idx + 1}`}
                data-anime-title={item.anime.titleEn}
                className={`rounded-2xl border bg-card shadow-sm transition-colors ${
                  isExpanded ? "border-primary/60" : "border-border hover:border-primary/40"
                }`}
              >
                <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                  {/* Rank Position */}
                  <div className="flex items-center gap-4">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-base font-bold ${medalStyle}`}
                      data-testid={`ranked-position-${idx + 1}`}
                    >
                      {item.rankPosition === 1 ? (
                        <Trophy className="h-5 w-5" />
                      ) : (
                        <span>#{displayRank}</span>
                      )}
                    </div>

                    {/* Poster thumbnail */}
                    <div className="relative h-20 w-14 shrink-0 overflow-hidden rounded-lg border border-border bg-secondary">
                      {item.anime.posterUrl ? (
                        <Image
                          src={item.anime.posterUrl}
                          alt={item.anime.titleEn}
                          fill
                          sizes="56px"
                          className="object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Film className="h-5 w-5 text-muted-foreground" />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Titles & Metadata */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h2 className="truncate text-base font-bold text-foreground">
                        {item.anime.titleEn}
                      </h2>
                      <span className="truncate text-xs text-muted-foreground">
                        {getJapaneseSubtitle(item.anime, japaneseTitleMode)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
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
                      {formatEpisodeCount(item.anime.numEpisodes) ? (
                        <span className="inline-flex items-center gap-1">
                          <Layers className="h-3.5 w-3.5 text-primary/80" />
                          {formatEpisodeCount(item.anime.numEpisodes)}
                        </span>
                      ) : null}
                      {formatTotalRuntime(
                        item.anime.averageEpisodeDuration,
                        item.anime.numEpisodes
                      ) ? (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-primary/80" />
                          {formatTotalRuntime(
                            item.anime.averageEpisodeDuration,
                            item.anime.numEpisodes
                          )}
                        </span>
                      ) : null}
                      {item.anime.studios.length > 0 ? (
                        <span>{item.anime.studios.join(", ")}</span>
                      ) : null}
                    </div>
                  </div>

                  {/* Isolated Collection Stats + Inspect */}
                  <div className="flex shrink-0 items-center gap-4 border-t border-border/60 pt-3 sm:border-t-0 sm:pt-0">
                    <div className="text-right">
                      <p className="text-xs text-muted-foreground">Record</p>
                      <p
                        className="text-sm font-semibold text-foreground"
                        data-testid={`ranked-record-${idx + 1}`}
                      >
                        {item.wins}W – {item.losses}L
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-muted-foreground">Rank Score</p>
                      <p className="font-mono text-sm font-bold text-primary">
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
                  <div className="border-t border-border/70 bg-background/60 px-4 py-3.5 text-xs">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-muted-foreground">
                        Comparisons for{" "}
                        <span className="font-semibold text-foreground">{item.anime.titleEn}</span>{" "}
                        — inspect freely and click Flip only if you want to edit a result.
                      </p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-xs"
                        onClick={() => setExpandedEntryId(null)}
                      >
                        <X className="h-3.5 w-3.5" />
                        Close
                      </Button>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="space-y-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-2.5">
                        <p className="font-semibold text-emerald-300">
                          Defeated ({entryWins.length})
                        </p>
                        {entryWins.length > 0 ? (
                          <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                            {entryWins.map((m) => (
                              <div
                                key={m.historyIndex}
                                className="flex items-center justify-between gap-2 rounded-md border border-emerald-500/25 bg-background/70 px-2.5 py-1.5"
                              >
                                <span className="truncate font-medium text-foreground">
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
                          <p className="text-[11px] text-muted-foreground">No wins yet.</p>
                        )}
                      </div>

                      <div className="space-y-1.5 rounded-lg border border-rose-500/20 bg-rose-500/5 p-2.5">
                        <p className="font-semibold text-rose-300">
                          Lost To ({entryLosses.length})
                        </p>
                        {entryLosses.length > 0 ? (
                          <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                            {entryLosses.map((m) => (
                              <div
                                key={m.historyIndex}
                                className="flex items-center justify-between gap-2 rounded-md border border-rose-500/25 bg-background/70 px-2.5 py-1.5"
                              >
                                <span className="truncate font-medium text-foreground">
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
                          <p className="text-[11px] text-muted-foreground">Undefeated so far.</p>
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
