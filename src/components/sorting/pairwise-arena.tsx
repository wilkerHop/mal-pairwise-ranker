"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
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
  const [lastPickToast, setLastPickToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
      const winnerTitle = animeById.get(winnerAnimeEntryId)?.titleEn ?? "Picked";
      const timestamp = Date.now();
      const next = recordChoice(prev, winnerAnimeEntryId, timestamp);
      sessionStateRef.current = next;
      setSessionState(next);

      setLastPickToast(winnerTitle);
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = setTimeout(() => setLastPickToast(null), 650);

      enqueueOperation({ type: "pick", winnerAnimeEntryId, timestamp });
    },
    [animeById, enqueueOperation, resetting]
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
    setLastPickToast(null);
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

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Flush remaining pending ops via sendBeacon on tab hide/close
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

  // Preload upcoming pairs' posters so swaps have zero image flicker
  useEffect(() => {
    const urls = new Set<string>();
    const end = Math.min(
      sessionState.pairs.length,
      sessionState.currentIndex + PRELOAD_AHEAD_PAIRS + 1
    );
    for (let i = sessionState.currentIndex; i < end; i += 1) {
      const pair = sessionState.pairs[i];
      if (!pair) {
        continue;
      }
      const leftUrl = animeById.get(pair.leftId)?.posterUrl;
      const rightUrl = animeById.get(pair.rightId)?.posterUrl;
      if (leftUrl) urls.add(leftUrl);
      if (rightUrl) urls.add(rightUrl);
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

  const isSortingActive = Boolean(currentPair && !progress.isCompleted);

  return (
    <div
      className={
        isSortingActive
          ? "grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-2 md:flex md:h-auto md:flex-col md:gap-6"
          : "space-y-6 overflow-y-auto py-2"
      }
    >
      {/* Top Header + Progress Bar */}
      <header className="space-y-2 rounded-[2px] border-[3px] border-black bg-white p-2.5 shadow-[4px_4px_0px_#000000] md:p-4 md:shadow-[6px_6px_0px_#000000]">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="hidden items-center gap-2 font-mono text-[11px] font-bold uppercase text-[#3F3F46] md:flex">
              <button
                type="button"
                onClick={() => void handleNavigate("/dashboard")}
                disabled={navigating}
                className="inline-flex items-center gap-1 hover:text-black hover:underline cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Dashboard
              </button>
              <span>/</span>
              <button
                type="button"
                onClick={() => void handleNavigate(`/collections/${collectionId}`)}
                disabled={navigating}
                className="hover:text-black hover:underline cursor-pointer"
              >
                {initialCollection.name}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate font-display text-sm uppercase tracking-tight text-black md:text-2xl">
                {initialCollection.name}
              </h1>
              <div className="hidden flex-wrap gap-1 md:flex">
                {initialCollection.filterBadges.map((badge) => (
                  <Badge key={badge} variant="secondary" className="text-[10px]">
                    {badge}
                  </Badge>
                ))}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
            <Badge
              variant={
                syncState === "error"
                  ? "magenta"
                  : syncState === "saving"
                    ? "default"
                    : "success"
              }
              className="gap-1 px-1.5 py-0.5 text-[10px] md:px-2 md:text-[11px]"
              data-testid="sync-status"
              data-sync-state={syncState}
            >
              {syncState === "saving" ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Saving{pendingCount > 0 ? ` (${pendingCount})` : ""}
                </>
              ) : syncState === "error" ? (
                <>
                  <CloudOff className="h-3 w-3" />
                  Unsaved ({pendingCount})
                </>
              ) : (
                <>
                  <Check className="h-3 w-3" />
                  Saved
                </>
              )}
            </Badge>

            {syncState === "error" ? (
              <Button variant="destructive" size="sm" onClick={() => void flushQueue()}>
                Retry
              </Button>
            ) : null}

            {/* Desktop utility triggers */}
            <div className="hidden items-center gap-2 md:flex">
              <Button
                variant="outline"
                size="sm"
                onClick={toggleJapaneseTitleMode}
                title="Switch between Japanese Kanji and Romanised Japanese title"
                data-testid="toggle-jp-title-mode"
              >
                <Languages className="h-4 w-4" />
                {japaneseTitleMode === "kanji" ? "日本語" : "Romaji"}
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
                variant="secondary"
                size="sm"
                onClick={() => void handleNavigate(`/collections/${collectionId}`)}
                disabled={navigating}
              >
                <ListOrdered className="h-4 w-4" />
                Rankings
              </Button>
            </div>
          </div>
        </div>

        {/* Chunky Neo-Brutalist Progress Bar */}
        <section className="space-y-1" aria-label="Sorting progress">
          <div className="flex items-center justify-between gap-2 font-mono text-[11px] font-bold uppercase text-black md:text-xs">
            <span data-testid="progress-text">
              {progress.completed} / {progress.total} pairs completed
            </span>
            <div className="flex items-center gap-2">
              <AnimatePresence>
                {lastPickToast ? (
                  <motion.span
                    key={lastPickToast}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.14 }}
                    className="hidden items-center gap-1 rounded-[2px] border border-black bg-[#A3E635] px-1.5 py-0.5 text-[10px] font-bold text-black sm:inline-flex"
                  >
                    +1 {lastPickToast.slice(0, 22)}
                  </motion.span>
                ) : null}
              </AnimatePresence>
              <span data-testid="progress-percent">
                {progress.percent}% • {progress.remaining} left
              </span>
            </div>
          </div>
          <Progress value={progress.percent} className="h-3 md:h-4" />
        </section>
      </header>

      {error ? (
        <div
          role="alert"
          className="rounded-[2px] border-2 border-black bg-[#FF2E93] px-3 py-2 font-mono text-xs font-bold text-white shadow-[3px_3px_0px_#000000]"
        >
          {error}
        </div>
      ) : null}

      {/* Edit History Drawer (Desktop) */}
      {showHistory && sessionState.history.length > 0 ? (
        <Card data-testid="edit-history-panel">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <History className="h-4 w-4" />
                Edit Past Comparisons ({sessionState.history.length})
              </CardTitle>
              <CardDescription>
                Click either title or Flip Winner to revise any past decision.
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
            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {filteredHistory.map(({ historyIndex, left, right, winnerId }) => {
                const flippedWinnerId = winnerId === left.id ? right.id : left.id;
                return (
                  <div
                    key={historyIndex}
                    data-testid={`history-row-${historyIndex}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-[#F4F0EA] px-3 py-2 text-xs"
                  >
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-[#3F3F46]">
                        #{historyIndex + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleEditComparison(historyIndex, left.id)}
                        className={`truncate rounded-[2px] border-2 px-2 py-0.5 font-bold transition-colors cursor-pointer ${
                          winnerId === left.id
                            ? "border-black bg-[#A3E635] text-black"
                            : "border-transparent bg-white text-[#3F3F46] hover:border-black hover:text-black"
                        }`}
                      >
                        {left.titleEn}
                      </button>
                      <span className="font-display text-[11px] text-[#FF2E93]">VS</span>
                      <button
                        type="button"
                        onClick={() => handleEditComparison(historyIndex, right.id)}
                        className={`truncate rounded-[2px] border-2 px-2 py-0.5 font-bold transition-colors cursor-pointer ${
                          winnerId === right.id
                            ? "border-black bg-[#A3E635] text-black"
                            : "border-transparent bg-white text-[#3F3F46] hover:border-black hover:text-black"
                        }`}
                      >
                        {right.titleEn}
                      </button>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-[11px]"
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
      {isSortingActive && currentPair ? (
        <>
          <section
            className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch gap-2 md:mx-auto md:w-full md:max-w-5xl md:grid-cols-[1fr_auto_1fr] md:grid-rows-1 md:gap-6"
            data-testid="pairwise-arena"
          >
            <div className="min-h-0">
              <AnimeComparisonCard
                key={`left-${currentPair.left.id}-${sessionState.currentIndex}`}
                anime={currentPair.left}
                side="left"
                disabled={resetting}
                japaneseTitleMode={japaneseTitleMode}
                displayFields={preferences.cardFields}
                strengthTier={strengthTiers.left}
                onSelect={handleSelectWinner}
              />
            </div>

            {/* Bold Rotated Hot Magenta VS Sticker */}
            <div className="flex items-center justify-center py-0.5 md:py-0">
              <div
                aria-hidden="true"
                className="flex h-9 w-12 -rotate-6 items-center justify-center rounded-[2px] border-[3px] border-black bg-[#FF2E93] font-display text-base uppercase tracking-wider text-white shadow-[4px_4px_0px_#000000] md:h-14 md:w-16 md:text-2xl"
              >
                VS
              </div>
            </div>

            <div className="min-h-0">
              <AnimeComparisonCard
                key={`right-${currentPair.right.id}-${sessionState.currentIndex}`}
                anime={currentPair.right}
                side="right"
                disabled={resetting}
                japaneseTitleMode={japaneseTitleMode}
                displayFields={preferences.cardFields}
                strengthTier={strengthTiers.right}
                onSelect={handleSelectWinner}
              />
            </div>
          </section>

          {/* Thumb-Friendly Bottom Bar (Mobile >=44px + Desktop Shortcut Bar) */}
          <footer className="flex items-center justify-between gap-2 rounded-[2px] border-[3px] border-black bg-white p-2 shadow-[4px_4px_0px_#000000] md:px-4 md:py-3">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleNavigate("/dashboard")}
                disabled={navigating}
                className="min-h-[44px] px-3 text-xs md:min-h-[40px]"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back</span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                onClick={handleSkip}
                disabled={resetting || !canSkip}
                data-testid="skip-button"
                className="min-h-[44px] px-3 text-xs md:min-h-[40px]"
              >
                <SkipForward className="h-4 w-4" />
                <span>Skip</span>
                <kbd className="hidden rounded-[2px] border border-black bg-white px-1 py-0.5 font-mono text-[10px] md:inline">
                  S
                </kbd>
              </Button>
            </div>

            <p className="hidden font-mono text-xs font-bold uppercase text-[#3F3F46] lg:block">
              <kbd className="rounded-[2px] border-2 border-black bg-[#FFE600] px-1.5 py-0.5 text-black">
                ←
              </kbd>{" "}
              /{" "}
              <kbd className="rounded-[2px] border-2 border-black bg-[#00F0FF] px-1.5 py-0.5 text-black">
                →
              </kbd>{" "}
              PICK •{" "}
              <kbd className="rounded-[2px] border-2 border-black bg-[#FF2E93] px-1.5 py-0.5 text-white">
                Z
              </kbd>{" "}
              UNDO •{" "}
              <kbd className="rounded-[2px] border-2 border-black bg-white px-1.5 py-0.5 text-black">
                S
              </kbd>{" "}
              SKIP
            </p>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="destructive"
                onClick={handleUndo}
                disabled={resetting || !canUndo}
                data-testid="undo-button"
                className="min-h-[44px] px-3 text-xs md:min-h-[40px]"
              >
                <Undo2 className="h-4 w-4" />
                <span>Undo</span>
                <kbd className="hidden rounded-[2px] border border-black bg-black px-1 py-0.5 font-mono text-[10px] text-white md:inline">
                  Z
                </kbd>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => void handleNavigate(`/collections/${collectionId}`)}
                disabled={navigating}
                aria-label="Live Rankings"
                className="min-h-[44px] px-3 text-xs md:hidden"
              >
                <ListOrdered className="h-4 w-4" />
              </Button>
            </div>
          </footer>
        </>
      ) : (
        <Card className="mx-auto max-w-2xl bg-white" data-testid="sorting-complete">
          <CardHeader className="items-center text-center">
            <div className="mb-2 flex h-14 w-14 items-center justify-center rounded-[2px] border-[3px] border-black bg-[#A3E635] text-black shadow-[4px_4px_0px_#000000]">
              <CheckCircle2 className="h-7 w-7" />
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
                <p className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase text-black">
                  <Trophy className="h-4 w-4" />
                  Top Ranked in {initialCollection.name}
                </p>
                <div className="divide-y-2 divide-black rounded-[2px] border-2 border-black bg-[#F4F0EA]">
                  {topThree.map(({ ranked, anime }, idx) => (
                    <div
                      key={ranked.itemId}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-8 w-10 items-center justify-center rounded-[2px] border-2 border-black font-display text-xs ${
                            idx === 0
                              ? "bg-[#FFE600] text-black"
                              : idx === 1
                                ? "bg-[#00F0FF] text-black"
                                : "bg-[#FF2E93] text-white"
                          }`}
                        >
                          #{String(ranked.rankPosition).padStart(2, "0")}
                        </span>
                        <div>
                          <p className="text-sm font-extrabold text-black">{anime.titleEn}</p>
                          <p className="text-xs text-[#3F3F46]">
                            {getJapaneseSubtitle(anime, japaneseTitleMode)}
                          </p>
                        </div>
                      </div>
                      <Badge variant="success">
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
