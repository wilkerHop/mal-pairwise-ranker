"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUp,
  Check,
  CheckCircle2,
  CloudOff,
  History,
  Infinity as InfinityIcon,
  Languages,
  ListOrdered,
  Loader2,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Undo2,
  X,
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
import { FloatingUndoToast } from "@/components/ui/floating-undo-toast";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { ThemeToggleButton } from "@/components/layout/theme-toggle-button";
import { getJapaneseSubtitle } from "@/hooks/use-japanese-title-mode";
import { useLiveAnimeRelations } from "@/hooks/use-live-anime-relations";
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
import { AnimeDetailSheet } from "./anime-detail-sheet";
import { ArenaPromptBanner } from "./arena-prompt-banner";
import { useArenaSwipe } from "./use-arena-swipe";
import { RouteTutorialController } from "@/components/tutorials/route-tutorial-controller";
import { emitTutorialAction } from "@/hooks/use-tutorials";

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
  const [showMobileTools, setShowMobileTools] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [focusedEntry, setFocusedEntry] = useState<{
    anime: AnimeCardDTO;
    side: "left" | "right";
  } | null>(null);
  const [flipUndoStack, setFlipUndoStack] = useState<
    Array<{ historyIndex: number; previousWinnerId: string; label: string }>
  >([]);
  const [actionToast, setActionToast] = useState<{ label: string; color: string } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { preferences, toggleJapaneseTitleMode } = useUserPreferences();
  const japaneseTitleMode = preferences.japaneseTitleMode;

  const pendingOpsRef = useRef<SortingOperation[]>([]);
  const inFlightPromiseRef = useRef<Promise<boolean> | null>(null);

  const collectionId = initialCollection.id;

  const baseAnimeById = useMemo(() => {
    const map = new Map<string, AnimeCardDTO>();
    for (const item of initialCollection.items) {
      map.set(item.animeEntryId, item.anime);
    }
    return map;
  }, [initialCollection.items]);

  const upcomingEntryIds = useMemo(() => {
    const ids: string[] = [];
    const seen = new Set<string>();
    const end = Math.min(sessionState.pairs.length, sessionState.currentIndex + 3);
    for (let i = sessionState.currentIndex; i < end; i += 1) {
      const pair = sessionState.pairs[i];
      if (!pair) continue;
      for (const id of [pair.leftId, pair.rightId]) {
        if (!seen.has(id)) {
          seen.add(id);
          ids.push(id);
        }
      }
    }
    return ids;
  }, [sessionState.currentIndex, sessionState.pairs]);

  const liveRelationsById = useLiveAnimeRelations(
    upcomingEntryIds,
    baseAnimeById,
    preferences.cardFields.showRelation
  );

  const animeById = useMemo(() => {
    if (Object.keys(liveRelationsById).length === 0) {
      return baseAnimeById;
    }
    const map = new Map<string, AnimeCardDTO>(baseAnimeById);
    for (const [id, relationSummary] of Object.entries(liveRelationsById)) {
      const existing = map.get(id);
      if (existing) {
        map.set(id, { ...existing, relationSummary, relationChecked: true });
      }
    }
    return map;
  }, [baseAnimeById, liveRelationsById]);

  const showToast = useCallback((label: string, color: string) => {
    setActionToast({ label, color });
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => setActionToast(null), 650);
  }, []);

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
      setFocusedEntry(null);
      showToast(`+1 ${winnerTitle.slice(0, 20)}`, "bg-[#A3E635] text-black");
      enqueueOperation({ type: "pick", winnerAnimeEntryId, timestamp });
      emitTutorialAction("ranking:pick");
    },
    [animeById, enqueueOperation, resetting, showToast]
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
    setFocusedEntry(null);
    showToast("UNDONE", "bg-[#FF2E93] text-white");
    enqueueOperation({ type: "undo" });
    emitTutorialAction("ranking:undo");
  }, [enqueueOperation, resetting, showToast]);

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
    setFocusedEntry(null);
    showToast("SKIPPED", "bg-[#00F0FF] text-black");
    enqueueOperation({ type: "skip" });
    emitTutorialAction("ranking:skip");
  }, [enqueueOperation, resetting, showToast]);

  const handleEditComparison = useCallback(
    (historyIndex: number, newWinnerId: string, recordForUndo = true) => {
      if (resetting) {
        return;
      }
      const prev = sessionStateRef.current;
      const record = prev.history[historyIndex];
      if (!record || record.winnerId === newWinnerId) {
        return;
      }
      const previousWinnerId = record.winnerId;
      const newWinnerTitle = animeById.get(newWinnerId)?.titleEn ?? "entry";
      const timestamp = Date.now();
      const next = editComparison(prev, historyIndex, newWinnerId, timestamp);
      sessionStateRef.current = next;
      setSessionState(next);
      if (recordForUndo) {
        setFlipUndoStack((stack) => [
          ...stack,
          { historyIndex, previousWinnerId, label: `Flipped #${historyIndex + 1} to ${newWinnerTitle}` },
        ]);
      }
      enqueueOperation({
        type: "edit",
        historyIndex,
        winnerAnimeEntryId: newWinnerId,
        timestamp,
      });
    },
    [animeById, enqueueOperation, resetting]
  );

  const handleUndoFlip = useCallback(() => {
    setFlipUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const last = stack[stack.length - 1]!;
      handleEditComparison(last.historyIndex, last.previousWinnerId, false);
      showToast("FLIP UNDONE", "bg-[#FFE600] text-black");
      return stack.slice(0, -1);
    });
  }, [handleEditComparison, showToast]);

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

  useEffect(() => {
    const urls = new Set<string>();
    const end = Math.min(
      sessionState.pairs.length,
      sessionState.currentIndex + PRELOAD_AHEAD_PAIRS + 1
    );
    for (let i = sessionState.currentIndex; i < end; i += 1) {
      const pair = sessionState.pairs[i];
      if (!pair) continue;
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
      if (!left || !right) continue;
      if (
        q.length > 0 &&
        !left.titleEn.toLowerCase().includes(q) &&
        !left.titleJa.toLowerCase().includes(q) &&
        !right.titleEn.toLowerCase().includes(q) &&
        !right.titleJa.toLowerCase().includes(q)
      ) {
        continue;
      }
      items.push({ historyIndex: i, left, right, winnerId: record.winnerId });
    }
    return items;
  }, [animeById, historySearch, sessionState.history]);

  const currentPair = useMemo(() => {
    const pair = getCurrentPair(sessionState);
    if (!pair) return null;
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
    if (!progress.isCompleted) return [];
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

  const isSortingActive = Boolean(currentPair && !progress.isCompleted);

  const { swipeState, wasRecentSwipe, handlers: swipeHandlers } = useArenaSwipe({
    enabled: isSortingActive && !resetting && focusedEntry == null && !showHistory,
    canUndo,
    canSkip,
    onSwipeLeft: () => {
      if (currentPair) handleSelectWinner(currentPair.left.id);
    },
    onSwipeRight: () => {
      if (currentPair) handleSelectWinner(currentPair.right.id);
    },
    onSwipeDown: handleUndo,
    onSwipeUp: handleSkip,
  });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (showHistory) {
        if (event.key === "Escape") {
          event.preventDefault();
          setShowHistory(false);
        }
        return;
      }
      if (resetting || focusedEntry != null || event.metaKey || event.ctrlKey || event.altKey) {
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
  }, [
    canSkip,
    canUndo,
    currentPair,
    focusedEntry,
    handleSelectWinner,
    handleSkip,
    handleUndo,
    resetting,
    showHistory,
  ]);

  const stageTranslateX = swipeState.active
    ? Math.max(-22, Math.min(22, swipeState.dx * 0.16))
    : 0;
  const stageTranslateY = swipeState.active
    ? Math.max(-18, Math.min(18, swipeState.dy * 0.14))
    : 0;

  return (
    <>
      <div
        className={
          isSortingActive
            ? "flex h-full min-h-0 w-full min-w-0 max-w-full flex-col gap-1.5 md:h-auto md:gap-6"
            : "h-full min-h-0 w-full min-w-0 max-w-full space-y-6 overflow-y-auto py-2 md:h-auto md:overflow-visible md:py-0"
        }
      >
        {/* Top Header + Progress Bar */}
        <header className="w-full min-w-0 max-w-full shrink-0 space-y-1.5 overflow-hidden rounded-[2px] border-[3px] border-black bg-white p-2 shadow-[4px_4px_0px_#000000] md:p-4 md:shadow-[6px_6px_0px_#000000]">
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
                  Unsaved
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

            <Button
              variant="default"
              size="sm"
              onClick={() => void handleNavigate("/")}
              disabled={navigating}
              data-testid="go-endless-button"
              className="h-7 shrink-0 px-2 text-[10px] md:h-9 md:px-3 md:text-xs"
            >
              <InfinityIcon className="h-3.5 w-3.5 md:h-4 md:w-4" />
              <span>Endless</span>
            </Button>

            <ThemeToggleButton compact className="md:hidden" />

            <Button
              variant={showMobileTools ? "secondary" : "outline"}
              size="sm"
              onClick={() => setShowMobileTools((prev) => !prev)}
              aria-expanded={showMobileTools}
              aria-label="More sorting tools"
              data-testid="mobile-arena-tools-toggle"
              className="h-7 shrink-0 px-2 text-[10px] md:hidden"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </Button>

            <div className="hidden items-center gap-2 md:flex">
              <Button
                variant="outline"
                size="sm"
                onClick={toggleJapaneseTitleMode}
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

        <section className="space-y-1" aria-label="Sorting progress">
          <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase text-black md:text-xs">
            <span data-testid="progress-text">
              {progress.completed} / {progress.total} pairs completed
            </span>
            <div className="flex items-center gap-1.5">
              <AnimatePresence>
                {actionToast ? (
                  <motion.span
                    key={actionToast.label}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.14 }}
                    className={`rounded-[2px] border border-black px-1.5 py-0.5 text-[9px] font-bold ${actionToast.color}`}
                  >
                    {actionToast.label}
                  </motion.span>
                ) : null}
              </AnimatePresence>
              <span data-testid="progress-percent">
                {progress.percent}%
              </span>
            </div>
          </div>
          <Progress value={progress.percent} className="h-2.5 md:h-4" />
        </section>

        {/* Mobile Tools Strip (Kanji/Romaji, Edit History, Constellation) */}
        {showMobileTools ? (
          <div
            data-testid="mobile-arena-tools-panel"
            className="flex flex-wrap items-center gap-1.5 border-t-2 border-black pt-1.5 md:hidden"
          >
            <Button
              variant="outline"
              size="sm"
              onClick={toggleJapaneseTitleMode}
              data-testid="mobile-toggle-jp-title-mode"
              className="h-8 px-2.5 text-[10px]"
            >
              <Languages className="h-3.5 w-3.5" />
              {japaneseTitleMode === "kanji" ? "日本語" : "Romaji"}
            </Button>
            <Button
              variant={showHistory ? "default" : "outline"}
              size="sm"
              onClick={() => {
                setShowHistory(true);
                setShowMobileTools(false);
              }}
              disabled={!canUndo}
              data-testid="mobile-edit-history-toggle"
              className="h-8 px-2.5 text-[10px]"
            >
              <History className="h-3.5 w-3.5" />
              Edit ({sessionState.history.length})
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleNavigate(`/collections/${collectionId}/constellation`)}
              disabled={navigating}
              data-testid="mobile-constellation-button"
              className="h-8 px-2.5 text-[10px]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Constellation
            </Button>
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-[#FF2E93] px-2.5 py-1.5 font-mono text-[11px] font-bold text-white"
          >
            <span className="min-w-0 flex-1 truncate">{error}</span>
            <Button
              variant="default"
              size="sm"
              className="h-7 shrink-0 px-2 text-[10px]"
              onClick={() => void flushQueue()}
            >
              Retry
            </Button>
          </div>
        ) : null}
      </header>

      {/* Side-by-Side Floating Cards Stage with 4-Way Swipe Gestures */}
      {isSortingActive && currentPair ? (
        <>
          <section
            {...swipeHandlers}
            data-testid="pairwise-arena"
            className="arena-gesture-stage relative flex min-h-0 w-full min-w-0 max-w-full flex-1 flex-col justify-center gap-1.5 overflow-hidden px-0.5 py-1 md:mx-auto md:max-w-5xl md:flex-none md:gap-3 md:overflow-visible md:px-0 md:py-3"
          >
            <ArenaPromptBanner
              promptKey={`${collectionId}:${currentPair.left.id}:${currentPair.right.id}`}
            />

            {/* Live Swipe Directional Intent HUD */}
            <AnimatePresence>
              {swipeState.intent !== "none" ? (
                <motion.div
                  key={swipeState.intent}
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={{ duration: 0.1 }}
                  data-testid="swipe-intent-hud"
                  className="pointer-events-none absolute inset-x-0 top-1 z-40 flex justify-center"
                >
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-[2px] border-[3px] border-black px-3 py-1 font-display text-xs uppercase tracking-wider shadow-[4px_4px_0px_#000000] ${
                      swipeState.intent === "undo"
                        ? "bg-[#FF2E93] text-white"
                        : swipeState.intent === "skip"
                          ? "bg-[#00F0FF] text-black"
                          : "bg-[#A3E635] text-black"
                    }`}
                  >
                    {swipeState.intent === "pick-left" ? "← SWIPE: PICK LEFT" : null}
                    {swipeState.intent === "pick-right" ? "SWIPE: PICK RIGHT →" : null}
                    {swipeState.intent === "undo" ? (
                      <>
                        <ArrowDown className="h-3.5 w-3.5" />
                        RELEASE TO UNDO
                      </>
                    ) : null}
                    {swipeState.intent === "skip" ? (
                      <>
                        <ArrowUp className="h-3.5 w-3.5" />
                        RELEASE TO SKIP
                      </>
                    ) : null}
                  </span>
                </motion.div>
              ) : null}
            </AnimatePresence>

            {/* Side-by-Side Non-Touching Floating Cards */}
            <div
              data-tutorial-id="arena-cards-stage"
              style={{
                transform: `translate3d(${stageTranslateX}px, ${stageTranslateY}px, 0)`,
                transition: swipeState.active ? "none" : "transform 160ms ease-out",
              }}
              className="relative grid w-full min-w-0 max-w-full grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-3 sm:gap-5 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:items-stretch md:gap-7"
            >
              <div className="min-w-0">
                <AnimeComparisonCard
                  key={`left-${currentPair.left.id}-${sessionState.currentIndex}`}
                  anime={currentPair.left}
                  side="left"
                  disabled={resetting}
                  japaneseTitleMode={japaneseTitleMode}
                  displayFields={preferences.cardFields}
                  strengthTier={strengthTiers.left}
                  isSwipeTarget={swipeState.intent === "pick-left"}
                  isFocused={focusedEntry?.anime.id === currentPair.left.id}
                  shouldSuppressClick={wasRecentSwipe}
                  onSelect={handleSelectWinner}
                  onInspect={(anime, side) => {
                    setFocusedEntry({ anime, side });
                    emitTutorialAction("ranking:inspect-open");
                  }}
                />
              </div>

              {/* Desktop inline VS Sticker */}
              <div className="hidden items-center justify-center md:flex">
                <div
                  aria-hidden="true"
                  className="flex h-14 w-16 -rotate-6 items-center justify-center rounded-[2px] border-[3px] border-black bg-[#FF2E93] font-display text-2xl uppercase tracking-wider text-white shadow-[4px_4px_0px_#000000]"
                >
                  VS
                </div>
              </div>

              <div className="min-w-0">
                <AnimeComparisonCard
                  key={`right-${currentPair.right.id}-${sessionState.currentIndex}`}
                  anime={currentPair.right}
                  side="right"
                  disabled={resetting}
                  japaneseTitleMode={japaneseTitleMode}
                  displayFields={preferences.cardFields}
                  strengthTier={strengthTiers.right}
                  isSwipeTarget={swipeState.intent === "pick-right"}
                  isFocused={focusedEntry?.anime.id === currentPair.right.id}
                  shouldSuppressClick={wasRecentSwipe}
                  onSelect={handleSelectWinner}
                  onInspect={(anime, side) => {
                    setFocusedEntry({ anime, side });
                    emitTutorialAction("ranking:inspect-open");
                  }}
                />
              </div>
            </div>

            {/* Mobile Gesture Hint Bar */}
            <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 pt-1 font-mono text-[10px] font-bold uppercase text-[#3F3F46] md:hidden">
              <span className="rounded-[2px] border border-black bg-[#FFE600] px-1.5 py-0.5 text-black">
                ←/→ SWIPE PICK
              </span>
              <span className="rounded-[2px] border border-black bg-white px-1.5 py-0.5 text-black">
                TAP DETAILS
              </span>
              <span className="rounded-[2px] border border-black bg-[#00F0FF] px-1.5 py-0.5 text-black">
                ↑ SKIP
              </span>
              <span className="rounded-[2px] border border-black bg-[#FF2E93] px-1.5 py-0.5 text-white">
                ↓ UNDO
              </span>
            </div>
          </section>

          {/* Thumb-Friendly Bottom Action Bar */}
          <footer className="flex w-full min-w-0 max-w-full shrink-0 items-center justify-between gap-1.5 overflow-hidden rounded-[2px] border-[3px] border-black bg-white p-1.5 shadow-[4px_4px_0px_#000000] md:px-4 md:py-3">
            <div className="flex items-center gap-1 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleNavigate("/dashboard")}
                disabled={navigating}
                className="min-h-[42px] px-2 text-[10px] sm:px-2.5 sm:text-[11px] md:min-h-[40px] md:px-3 md:text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5 md:h-4 md:w-4" />
                <span>Lists</span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                onClick={handleSkip}
                disabled={resetting || !canSkip}
                data-testid="skip-button"
                className="min-h-[42px] px-2 text-[10px] sm:px-2.5 sm:text-[11px] md:min-h-[40px] md:px-3 md:text-xs"
              >
                <SkipForward className="h-3.5 w-3.5 md:h-4 md:w-4" />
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

            <div className="flex items-center gap-1 sm:gap-2">
              <Button
                type="button"
                variant="destructive"
                onClick={handleUndo}
                disabled={resetting || !canUndo}
                data-testid="undo-button"
                className="min-h-[42px] px-2 text-[10px] sm:px-2.5 sm:text-[11px] md:min-h-[40px] md:px-3 md:text-xs"
              >
                <Undo2 className="h-3.5 w-3.5 md:h-4 md:w-4" />
                <span>Undo</span>
                <kbd className="hidden rounded-[2px] border border-black bg-black px-1 py-0.5 font-mono text-[10px] text-white md:inline">
                  Z
                </kbd>
              </Button>

              <Button
                type="button"
                variant="default"
                onClick={() => void handleNavigate(`/collections/${collectionId}`)}
                disabled={navigating}
                data-testid="mobile-view-rank-button"
                className="min-h-[42px] px-2 text-[10px] sm:px-2.5 sm:text-[11px] md:hidden"
              >
                <Trophy className="h-3.5 w-3.5" />
                <span>Rankings</span>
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
            <CardTitle className="text-xl sm:text-2xl">All Pairwise Matchups Completed!</CardTitle>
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
                      className="flex items-center justify-between gap-2 px-3 py-2.5 sm:px-4"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-8 w-10 shrink-0 items-center justify-center rounded-[2px] border-2 border-black font-display text-xs ${
                            idx === 0
                              ? "bg-[#FFE600] text-black"
                              : idx === 1
                                ? "bg-[#00F0FF] text-black"
                                : "bg-[#FF2E93] text-white"
                          }`}
                        >
                          #{String(ranked.rankPosition).padStart(2, "0")}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-extrabold text-black">
                            {anime.titleEn}
                          </p>
                          <p className="truncate text-xs text-[#3F3F46]">
                            {getJapaneseSubtitle(anime, japaneseTitleMode)}
                          </p>
                        </div>
                      </div>
                      <Badge variant="success" className="shrink-0">
                        {ranked.wins}W – {ranked.losses}L
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-center gap-3">
              {canUndo ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="lg"
                  onClick={handleUndo}
                  disabled={resetting}
                  data-testid="complete-undo-button"
                >
                  <Undo2 className="h-4 w-4" />
                  Undo Last Choice
                </Button>
              ) : null}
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

      {/* Edit History Overlay Modal (rendered outside active flex layout) */}
      {showHistory && sessionState.history.length > 0 ? (
        <div
          onClick={() => setShowHistory(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 backdrop-blur-[2px] sm:p-5"
        >
          <Card
            onClick={(e) => e.stopPropagation()}
            data-testid="edit-history-panel"
            className="flex max-h-[82dvh] w-full max-w-2xl flex-col overflow-hidden"
          >
            <CardHeader className="flex shrink-0 flex-row flex-wrap items-center justify-between gap-2 border-b-2 border-black bg-[#FFE600] pb-3">
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2 text-sm sm:text-base">
                  <History className="h-4 w-4 shrink-0" />
                  Edit Past Comparisons ({sessionState.history.length})
                </CardTitle>
                <CardDescription className="text-xs text-black/80">
                  Click either title or Flip to revise any past decision.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Close edit history"
                onClick={() => setShowHistory(false)}
                className="h-8 w-8 shrink-0"
              >
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="flex min-h-0 flex-1 flex-col gap-3 pt-3">
              <Input
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Filter comparisons..."
                className="h-9 w-full shrink-0 text-xs"
              />
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                {filteredHistory.map(({ historyIndex, left, right, winnerId }) => {
                  const flippedWinnerId = winnerId === left.id ? right.id : left.id;
                  return (
                    <div
                      key={historyIndex}
                      data-testid={`history-row-${historyIndex}`}
                      className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2.5 py-2 text-xs"
                    >
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] font-bold text-[#3F3F46]">
                          #{historyIndex + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleEditComparison(historyIndex, left.id)}
                          className={`max-w-full truncate rounded-[2px] border-2 px-2 py-0.5 font-bold cursor-pointer ${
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
                          className={`max-w-full truncate rounded-[2px] border-2 px-2 py-0.5 font-bold cursor-pointer ${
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
                        className="h-7 shrink-0 px-2 text-[11px]"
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
        </div>
      ) : null}

      {/* Tap-to-Focus Spotlight Card */}
      <AnimeDetailSheet
        anime={focusedEntry ? (animeById.get(focusedEntry.anime.id) ?? focusedEntry.anime) : null}
        side={focusedEntry?.side ?? null}
        japaneseTitleMode={japaneseTitleMode}
        showRelation={preferences.cardFields.showRelation}
        onClose={() => {
          setFocusedEntry(null);
          emitTutorialAction("ranking:inspect-close");
        }}
        onPickWinner={handleSelectWinner}
      />

      {/* Always-Visible Floating Undo Flip Toast */}
      <FloatingUndoToast
        count={flipUndoStack.length}
        label={flipUndoStack.length > 0 ? flipUndoStack[flipUndoStack.length - 1]!.label : null}
        onUndo={handleUndoFlip}
        onDismiss={() => setFlipUndoStack([])}
      />

      <RouteTutorialController route="sort" />
    </>
  );
}
