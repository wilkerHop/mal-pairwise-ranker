"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  CloudOff,
  History,
  Languages,
  ListOrdered,
  Loader2,
  RotateCcw,
  SkipForward,
  Sparkles,
  Swords,
  Trophy,
  Undo2,
} from "lucide-react";
import {
  computeRankings,
  deserializeSessionState,
  editComparison,
  getCurrentPair,
  getProgress,
  recordChoice,
  skipCurrentPair,
  undoLastChoice,
  type SortingSessionState,
} from "@/core/sorting";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { getJapaneseSubtitle } from "@/hooks/use-japanese-title-mode";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import type {
  AnimeCardDTO,
  CollectionDetailDTO,
  SortingOperation,
} from "@/server/collections/service";
import {
  AnimeComparisonCard,
  computeStrengthComparisonTiers,
} from "./anime-comparison-card";

interface PairwiseArenaProps {
  initialCollection: CollectionDetailDTO;
}

type SyncState = "saved" | "saving" | "error";

const PRELOAD_AHEAD_PAIRS = 6;

export function PairwiseArena({ initialCollection }: PairwiseArenaProps) {
  const router = useRouter();
  const [sessionState, setSessionState] = useState<SortingSessionState>(() =>
    deserializeSessionState(initialCollection.compactSession)
  );
  const sessionStateRef = useRef<SortingSessionState>(sessionState);
  const [syncState, setSyncState] = useState<SyncState>("saved");
  const [pendingCount, setPendingCount] = useState(0);
  const [resetting, setResetting] = useState(false);
  const [navigating, setNavigating] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { preferences, toggleJapaneseTitleMode } = useUserPreferences();
  const japaneseTitleMode = preferences.japaneseTitleMode;

  const pendingOpsRef = useRef<SortingOperation[]>([]);
  const inFlightPromiseRef = useRef<Promise<boolean> | null>(null);

  const collectionId = initialCollection.id;

  const animeById = useMemo(() => {
    const map = new Map<string, AnimeCardDTO>();
    for (const item of initialCollection.items) {
      map.set(item.animeEntryId, item.anime);
    }
    return map;
  }, [initialCollection.items]);

  const flushQueue = useCallback(async (): Promise<boolean> => {
    if (inFlightPromiseRef.current) {
      return inFlightPromiseRef.current;
    }

    if (pendingOpsRef.current.length === 0) {
      setSyncState("saved");
      setPendingCount(0);
      return true;
    }

    const run = (async (): Promise<boolean> => {
      try {
        while (pendingOpsRef.current.length > 0) {
          const batch = pendingOpsRef.current.splice(0, pendingOpsRef.current.length);
          setSyncState("saving");
          setError(null);
          try {
            const res = await fetch(`/api/collections/${collectionId}/compare`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ operations: batch }),
              keepalive: true,
            });
            if (!res.ok) {
              const data = (await res.json().catch(() => ({}))) as { error?: string };
              pendingOpsRef.current.unshift(...batch);
              setPendingCount(pendingOpsRef.current.length);
              setSyncState("error");
              setError(data.error ?? "Failed to save choices. Click Retry to sync.");
              return false;
            }
            setPendingCount(pendingOpsRef.current.length);
          } catch {
            pendingOpsRef.current.unshift(...batch);
            setPendingCount(pendingOpsRef.current.length);
            setSyncState("error");
            setError("Network error while saving choices. Click Retry to sync.");
            return false;
          }
        }
        setSyncState("saved");
        return true;
      } finally {
        inFlightPromiseRef.current = null;
      }
    })();

    inFlightPromiseRef.current = run;
    return run;
  }, [collectionId]);

  const enqueueOperation = useCallback(
    (op: SortingOperation) => {
      pendingOpsRef.current.push(op);
      setPendingCount(pendingOpsRef.current.length);
      setSyncState("saving");
      if (!inFlightPromiseRef.current) {
        void flushQueue();
      }
    },
    [flushQueue]
  );

  const handleSelectWinner = useCallback(
    (winnerAnimeEntryId: string) => {
      if (resetting) {
        return;
      }
      const prev = sessionStateRef.current;
      const pair = getCurrentPair(prev);
      if (!pair || (winnerAnimeEntryId !== pair.leftId && winnerAnimeEntryId !== pair.rightId)) {
        return;
      }
      const timestamp = Date.now();
      const next = recordChoice(prev, winnerAnimeEntryId, timestamp);
      sessionStateRef.current = next;
      setSessionState(next);
      enqueueOperation({ type: "pick", winnerAnimeEntryId, timestamp });
    },
    [enqueueOperation, resetting]
  );

  const handleUndo = useCallback(() => {
    if (resetting) {
      return;
    }
    const prev = sessionStateRef.current;
    if (prev.history.length === 0) {
      return;
    }
    const next = undoLastChoice(prev);
    sessionStateRef.current = next;
    setSessionState(next);
    enqueueOperation({ type: "undo" });
  }, [enqueueOperation, resetting]);

  const handleSkip = useCallback(() => {
    if (resetting) {
      return;
    }
    const prev = sessionStateRef.current;
    if (prev.currentIndex >= prev.pairs.length - 1) {
      return;
    }
    const next = skipCurrentPair(prev);
    if (next === prev) {
      return;
    }
    sessionStateRef.current = next;
    setSessionState(next);
    enqueueOperation({ type: "skip" });
  }, [enqueueOperation, resetting]);

  const handleEditComparison = useCallback(
    (historyIndex: number, newWinnerId: string) => {
      if (resetting) {
        return;
      }
      const prev = sessionStateRef.current;
      const record = prev.history[historyIndex];
      if (!record || record.winnerId === newWinnerId) {
        return;
      }
      const timestamp = Date.now();
      const next = editComparison(prev, historyIndex, newWinnerId, timestamp);
      sessionStateRef.current = next;
      setSessionState(next);
      enqueueOperation({
        type: "edit",
        historyIndex,
        winnerAnimeEntryId: newWinnerId,
        timestamp,
      });
    },
    [enqueueOperation, resetting]
  );

  const handleReset = useCallback(async () => {
    if (resetting) {
      return;
    }
    setResetting(true);
    setError(null);
    pendingOpsRef.current = [];
    setPendingCount(0);
    if (inFlightPromiseRef.current) {
      await inFlightPromiseRef.current;
    }
    try {
      const res = await fetch(`/api/collections/${collectionId}/reset`, {
        method: "POST",
      });
      const data = (await res.json()) as CollectionDetailDTO & { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to reset sorting session.");
        return;
      }
      const next = deserializeSessionState(data.compactSession);
      sessionStateRef.current = next;
      setSessionState(next);
      setSyncState("saved");
    } catch {
      setError("Network error while resetting sorting session.");
    } finally {
      setResetting(false);
    }
  }, [collectionId, resetting]);

  const handleNavigate = useCallback(
    async (href: string) => {
      if (navigating) {
        return;
      }
      setNavigating(true);
      try {
        await flushQueue();
        router.push(href);
        router.refresh();
      } finally {
        setNavigating(false);
      }
    },
    [flushQueue, navigating, router]
  );

  // Flush any remaining pending ops via sendBeacon when tab closes or backgrounds
  useEffect(() => {
    function flushBeacon() {
      if (pendingOpsRef.current.length === 0) {
        return;
      }
      const batch = pendingOpsRef.current.splice(0, pendingOpsRef.current.length);
      const blob = new Blob([JSON.stringify({ operations: batch })], {
        type: "application/json",
      });
      navigator.sendBeacon(`/api/collections/${collectionId}/compare`, blob);
    }

    function onVisibilityChange() {
      if (document.visibilityState === "hidden") {
        flushBeacon();
      }
    }

    window.addEventListener("pagehide", flushBeacon);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", flushBeacon);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [collectionId]);

  // Preload upcoming pairs' poster images so swaps are instant with zero flash
  useEffect(() => {
    const urls = new Set<string>();
    const end = Math.min(sessionState.pairs.length, sessionState.currentIndex + PRELOAD_AHEAD_PAIRS + 1);
    for (let i = sessionState.currentIndex; i < end; i += 1) {
      const pair = sessionState.pairs[i];
      if (!pair) {
        continue;
      }
      const leftUrl = animeById.get(pair.leftId)?.posterUrl;
      const rightUrl = animeById.get(pair.rightId)?.posterUrl;
      if (leftUrl) {
        urls.add(leftUrl);
      }
      if (rightUrl) {
        urls.add(rightUrl);
      }
    }
    for (const url of urls) {
      const img = new window.Image();
      img.decoding = "async";
      img.src = url;
    }
  }, [animeById, sessionState.currentIndex, sessionState.pairs]);

  const progress = useMemo(() => getProgress(sessionState), [sessionState]);
  const canUndo = sessionState.history.length > 0;
  const canSkip = !progress.isCompleted && progress.remaining > 1;

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const items: Array<{
      historyIndex: number;
      left: AnimeCardDTO;
      right: AnimeCardDTO;
      winnerId: string;
    }> = [];

    for (let i = sessionState.history.length - 1; i >= 0; i -= 1) {
      const record = sessionState.history[i]!;
      const left = animeById.get(record.leftId);
      const right = animeById.get(record.rightId);
      if (!left || !right) {
        continue;
      }
      if (
        q.length > 0 &&
        !left.titleEn.toLowerCase().includes(q) &&
        !left.titleJa.toLowerCase().includes(q) &&
        !right.titleEn.toLowerCase().includes(q) &&
        !right.titleJa.toLowerCase().includes(q)
      ) {
        continue;
      }
      items.push({
        historyIndex: i,
        left,
        right,
        winnerId: record.winnerId,
      });
    }
    return items;
  }, [animeById, historySearch, sessionState.history]);

  const currentPair = useMemo(() => {
    const pair = getCurrentPair(sessionState);
    if (!pair) {
      return null;
    }
    const left = animeById.get(pair.leftId);
    const right = animeById.get(pair.rightId);
    return left && right ? { left, right } : null;
  }, [animeById, sessionState]);

  const strengthTiers = useMemo(() => {
    if (!currentPair) {
      return { left: "prism-left" as const, right: "prism-right" as const };
    }
    if (!preferences.showStrengthBorder) {
      return computeStrengthComparisonTiers(0, 0, 0, 0, false);
    }
    const rankings = computeRankings(sessionState.itemIds, sessionState.history);
    const leftRank = rankings.find((r) => r.itemId === currentPair.left.id);
    const rightRank = rankings.find((r) => r.itemId === currentPair.right.id);
    return computeStrengthComparisonTiers(
      leftRank?.rankScore ?? 0,
      rightRank?.rankScore ?? 0,
      leftRank?.comparisonCount ?? 0,
      rightRank?.comparisonCount ?? 0,
      true
    );
  }, [currentPair, preferences.showStrengthBorder, sessionState.history, sessionState.itemIds]);

  const topThree = useMemo(() => {
    if (!progress.isCompleted) {
      return [];
    }
    return computeRankings(sessionState.itemIds, sessionState.history)
      .slice(0, 3)
      .map((ranked) => ({
        ranked,
        anime: animeById.get(ranked.itemId),
      }))
      .filter(
        (entry): entry is { ranked: (typeof entry)["ranked"]; anime: AnimeCardDTO } =>
          entry.anime != null
      );
  }, [animeById, progress.isCompleted, sessionState.history, sessionState.itemIds]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (resetting || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === "ArrowLeft" && currentPair) {
        event.preventDefault();
        handleSelectWinner(currentPair.left.id);
      } else if (event.key === "ArrowRight" && currentPair) {
        event.preventDefault();
        handleSelectWinner(currentPair.right.id);
      } else if ((event.key === "z" || event.key === "Z") && canUndo) {
        event.preventDefault();
        handleUndo();
      } else if ((event.key === "s" || event.key === "S") && canSkip) {
        event.preventDefault();
        handleSkip();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canSkip, canUndo, currentPair, handleSelectWinner, handleSkip, handleUndo, resetting]);

  return (
    <div className="space-y-8">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <button
              type="button"
              onClick={() => void handleNavigate("/dashboard")}
              disabled={navigating}
              className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Pause & Dashboard
            </button>
            <span>/</span>
            <button
              type="button"
              onClick={() => void handleNavigate(`/collections/${collectionId}`)}
              disabled={navigating}
              className="hover:text-foreground transition-colors cursor-pointer"
            >
              {initialCollection.name}
            </button>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {initialCollection.name}
          </h1>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {initialCollection.filterBadges.map((badge) => (
              <Badge key={badge} variant="outline" className="text-xs font-normal">
                {badge}
              </Badge>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className={`gap-1.5 text-xs font-normal ${
              syncState === "error" ? "border-destructive/50 bg-destructive/15 text-red-200" : ""
            }`}
            data-testid="sync-status"
            data-sync-state={syncState}
          >
            {syncState === "saving" ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" />
                Saving{pendingCount > 0 ? ` (${pendingCount})` : "..."}
              </>
            ) : syncState === "error" ? (
              <>
                <CloudOff className="h-3 w-3" />
                Unsaved ({pendingCount})
              </>
            ) : (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                Saved
              </>
            )}
          </Badge>

          {syncState === "error" ? (
            <Button variant="secondary" size="sm" onClick={() => void flushQueue()}>
              Retry Save
            </Button>
          ) : null}

          <Button
            variant="outline"
            size="sm"
            onClick={toggleJapaneseTitleMode}
            title="Switch between Japanese Kanji and Romanised Japanese title"
            data-testid="toggle-jp-title-mode"
          >
            <Languages className="h-4 w-4" />
            {japaneseTitleMode === "kanji" ? "日本語 (Kanji)" : "Romaji"}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleSkip}
            disabled={resetting || !canSkip}
            data-testid="skip-button"
          >
            <SkipForward className="h-4 w-4" />
            Skip
            <kbd className="ml-1 rounded bg-background/70 px-1.5 py-0.5 font-mono text-[10px]">
              S
            </kbd>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleUndo}
            disabled={resetting || !canUndo}
            data-testid="undo-button"
          >
            <Undo2 className="h-4 w-4" />
            Undo
            <kbd className="ml-1 rounded bg-background/70 px-1.5 py-0.5 font-mono text-[10px]">
              Z
            </kbd>
          </Button>
          <Button
            variant={showHistory ? "default" : "outline"}
            size="sm"
            onClick={() => setShowHistory((prev) => !prev)}
            disabled={!canUndo}
            data-testid="edit-history-toggle"
          >
            <History className="h-4 w-4" />
            Edit ({sessionState.history.length})
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleNavigate(`/collections/${collectionId}/constellation`)}
            disabled={navigating}
          >
            <Sparkles className="h-4 w-4" />
            Constellation
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleNavigate(`/collections/${collectionId}`)}
            disabled={navigating}
          >
            <ListOrdered className="h-4 w-4" />
            Live Rankings
          </Button>
        </div>
      </header>

      {/* Progress Section */}
      <section className="space-y-2" aria-label="Sorting progress">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-medium text-foreground" data-testid="progress-text">
            {progress.completed} / {progress.total} pairs completed
          </span>
          <span className="text-muted-foreground" data-testid="progress-percent">
            {progress.percent}% • {progress.remaining} remaining
          </span>
        </div>
        <Progress value={progress.percent} />
      </section>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-red-200"
        >
          {error}
        </div>
      ) : null}

      {showHistory && sessionState.history.length > 0 ? (
        <Card className="border-primary/30" data-testid="edit-history-panel">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <History className="h-4 w-4 text-primary" />
                Edit Past Comparisons ({sessionState.history.length})
              </CardTitle>
              <CardDescription>
                Click either title or Flip Winner to change any past decision. Rankings recalculate
                automatically.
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
              {filteredHistory.map(({ historyIndex, left, right, winnerId }) => {
                const flippedWinnerId = winnerId === left.id ? right.id : left.id;
                return (
                  <div
                    key={historyIndex}
                    data-testid={`history-row-${historyIndex}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-background/60 px-3 py-2 text-xs"
                  >
                    <div className="flex flex-1 flex-wrap items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        #{historyIndex + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleEditComparison(historyIndex, left.id)}
                        className={`truncate rounded-md px-2 py-1 font-medium transition-colors cursor-pointer ${
                          winnerId === left.id
                            ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40"
                            : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                        }`}
                      >
                        {left.titleEn}
                      </button>
                      <span className="text-muted-foreground">vs</span>
                      <button
                        type="button"
                        onClick={() => handleEditComparison(historyIndex, right.id)}
                        className={`truncate rounded-md px-2 py-1 font-medium transition-colors cursor-pointer ${
                          winnerId === right.id
                            ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40"
                            : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                        }`}
                      >
                        {right.titleEn}
                      </button>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => handleEditComparison(historyIndex, flippedWinnerId)}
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

      {/* Matchup Arena OR Completion View */}
      {currentPair && !progress.isCompleted ? (
        <section className="space-y-6" data-testid="pairwise-arena">
          <div className="text-center">
            <p className="text-sm font-medium text-muted-foreground">
              Which anime do you rank higher in{" "}
              <span className="text-foreground">{initialCollection.name}</span>?
            </p>
          </div>

          <div className="mx-auto grid max-w-4xl grid-cols-1 items-stretch gap-6 md:grid-cols-[1fr_auto_1fr]">
            <AnimeComparisonCard
              key={`left-${currentPair.left.id}`}
              anime={currentPair.left}
              side="left"
              disabled={resetting}
              japaneseTitleMode={japaneseTitleMode}
              displayFields={preferences.cardFields}
              strengthTier={strengthTiers.left}
              onSelect={handleSelectWinner}
            />

            <div className="flex items-center justify-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full border border-primary/40 bg-primary/15 text-sm font-bold text-primary shadow-md">
                <Swords className="h-5 w-5" />
              </div>
            </div>

            <AnimeComparisonCard
              key={`right-${currentPair.right.id}`}
              anime={currentPair.right}
              side="right"
              disabled={resetting}
              japaneseTitleMode={japaneseTitleMode}
              displayFields={preferences.cardFields}
              strengthTier={strengthTiers.right}
              onSelect={handleSelectWinner}
            />
          </div>

          <p className="text-center text-xs text-muted-foreground">
            Click a card or press <kbd className="rounded border px-1.5 py-0.5 font-mono">←</kbd> /{" "}
            <kbd className="rounded border px-1.5 py-0.5 font-mono">→</kbd> to choose •{" "}
            <kbd className="rounded border px-1.5 py-0.5 font-mono">S</kbd> to skip to end •{" "}
            <kbd className="rounded border px-1.5 py-0.5 font-mono">Z</kbd> to undo • Auto-saved in
            background
          </p>
        </section>
      ) : (
        <Card className="mx-auto max-w-2xl border-emerald-500/30" data-testid="sorting-complete">
          <CardHeader className="items-center text-center">
            <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-300">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <CardTitle className="text-2xl">All Pairwise Matchups Completed!</CardTitle>
            <CardDescription>
              {initialCollection.items.length < 2
                ? "Add at least 2 matching anime to run pairwise comparisons."
                : `Every combination (${progress.total} matchups) in "${initialCollection.name}" has been sorted and saved.`}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-6">
            {topThree.length > 0 ? (
              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Trophy className="h-3.5 w-3.5 text-amber-300" />
                  Top Ranked in {initialCollection.name}
                </p>
                <div className="divide-y divide-border/60 rounded-xl border border-border bg-background/50">
                  {topThree.map(({ ranked, anime }) => (
                    <div
                      key={ranked.itemId}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/20 text-xs font-bold text-primary">
                          #{ranked.rankPosition}
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-foreground">{anime.titleEn}</p>
                          <p className="text-xs text-muted-foreground">
                            {getJapaneseSubtitle(anime, japaneseTitleMode)}
                          </p>
                        </div>
                      </div>
                      <Badge variant="secondary">
                        {ranked.wins}W – {ranked.losses}L
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                size="lg"
                onClick={() => void handleNavigate(`/collections/${collectionId}`)}
                disabled={navigating}
              >
                <ListOrdered className="h-4 w-4" />
                View Full Ranked List
              </Button>
              <Button variant="outline" onClick={() => void handleReset()} disabled={resetting}>
                <RotateCcw className="h-4 w-4" />
                Sort Again
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
