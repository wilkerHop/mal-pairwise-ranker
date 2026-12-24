"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  CloudOff,
  Infinity as InfinityIcon,
  ListOrdered,
  Loader2,
  Lock,
  RefreshCw,
  SkipForward,
  Sparkles,
  Swords,
  Trophy,
  Undo2,
  Unlock,
} from "lucide-react";
import {
  computeRankings,
  deserializeSessionState,
  getCurrentPair,
  getProgress,
  pickNextEndlessCollection,
  recordChoice,
  skipCurrentPair,
  undoLastChoice,
  type SortingSessionState,
} from "@/core/sorting";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useLiveAnimeRelations } from "@/hooks/use-live-anime-relations";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import type {
  AnimeCardDTO,
  EndlessCollectionDTO,
  EndlessSortingDataDTO,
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

interface EndlessArenaProps {
  initialData: EndlessSortingDataDTO;
}

type SyncState = "saved" | "saving" | "error";

const PRELOAD_AHEAD = 6;

export function EndlessArena({ initialData }: EndlessArenaProps) {
  const router = useRouter();
  const { preferences } = useUserPreferences();

  const [sessionsById, setSessionsById] = useState<Record<string, SortingSessionState>>(() => {
    const record: Record<string, SortingSessionState> = {};
    for (const col of initialData.collections) {
      record[col.id] = deserializeSessionState(col.compactSession);
    }
    return record;
  });
  const sessionsRef = useRef<Record<string, SortingSessionState>>(sessionsById);

  const [lockedCollectionId, setLockedCollectionId] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const undoStackRef = useRef<string[]>([]);

  const [syncState, setSyncState] = useState<SyncState>("saved");
  const [pendingTotal, setPendingTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [syncingMal, setSyncingMal] = useState(false);
  const [focusedEntry, setFocusedEntry] = useState<{
    anime: AnimeCardDTO;
    side: "left" | "right";
  } | null>(null);

  const pendingOpsByCollectionRef = useRef<Map<string, SortingOperation[]>>(new Map());
  const inFlightPromiseRef = useRef<Promise<boolean> | null>(null);

  const baseAnimeById = useMemo(() => {
    const map = new Map<string, AnimeCardDTO>();
    for (const entry of initialData.animeEntries) {
      map.set(entry.id, entry);
    }
    return map;
  }, [initialData.animeEntries]);

  const collectionsById = useMemo(() => {
    const map = new Map<string, EndlessCollectionDTO>();
    for (const col of initialData.collections) {
      map.set(col.id, col);
    }
    return map;
  }, [initialData.collections]);

  const countPendingOps = useCallback((): number => {
    let total = 0;
    for (const ops of pendingOpsByCollectionRef.current.values()) {
      total += ops.length;
    }
    return total;
  }, []);

  const flushQueues = useCallback(async (): Promise<boolean> => {
    if (inFlightPromiseRef.current) {
      return inFlightPromiseRef.current;
    }

    if (countPendingOps() === 0) {
      setSyncState("saved");
      setPendingTotal(0);
      return true;
    }

    const run = (async (): Promise<boolean> => {
      try {
        while (countPendingOps() > 0) {
          let targetCollectionId: string | null = null;
          let batch: SortingOperation[] = [];
          for (const [colId, ops] of pendingOpsByCollectionRef.current.entries()) {
            if (ops.length > 0) {
              targetCollectionId = colId;
              batch = ops.splice(0, ops.length);
              break;
            }
          }
          if (!targetCollectionId || batch.length === 0) {
            break;
          }

          setSyncState("saving");
          setError(null);
          try {
            const res = await fetch(`/api/collections/${targetCollectionId}/compare`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ operations: batch }),
              keepalive: true,
            });
            if (!res.ok) {
              const data = (await res.json().catch(() => ({}))) as { error?: string };
              const existing = pendingOpsByCollectionRef.current.get(targetCollectionId) ?? [];
              pendingOpsByCollectionRef.current.set(targetCollectionId, [...batch, ...existing]);
              setPendingTotal(countPendingOps());
              setSyncState("error");
              setError(data.error ?? "Failed to save choices. Click Retry to sync.");
              return false;
            }
            setPendingTotal(countPendingOps());
          } catch {
            const existing = pendingOpsByCollectionRef.current.get(targetCollectionId) ?? [];
            pendingOpsByCollectionRef.current.set(targetCollectionId, [...batch, ...existing]);
            setPendingTotal(countPendingOps());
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
  }, [countPendingOps]);

  const enqueueOperation = useCallback(
    (collectionId: string, op: SortingOperation) => {
      const list = pendingOpsByCollectionRef.current.get(collectionId) ?? [];
      list.push(op);
      pendingOpsByCollectionRef.current.set(collectionId, list);
      setPendingTotal(countPendingOps());
      setSyncState("saving");
      if (!inFlightPromiseRef.current) {
        void flushQueues();
      }
    },
    [countPendingOps, flushQueues]
  );

  useEffect(() => {
    function flushBeacons() {
      for (const [colId, ops] of pendingOpsByCollectionRef.current.entries()) {
        if (ops.length === 0) continue;
        const batch = ops.splice(0, ops.length);
        const blob = new Blob([JSON.stringify({ operations: batch })], {
          type: "application/json",
        });
        navigator.sendBeacon(`/api/collections/${colId}/compare`, blob);
      }
    }

    function onVisibilityChange() {
      if (document.visibilityState === "hidden") {
        flushBeacons();
      }
    }

    window.addEventListener("pagehide", flushBeacons);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", flushBeacons);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  const candidates = useMemo(
    () =>
      initialData.collections.map((col) => {
        const session = sessionsById[col.id];
        const progress = session
          ? getProgress(session)
          : { completed: 0, total: 0, remaining: 0, percent: 100, isCompleted: true };
        return {
          id: col.id,
          completedPairs: progress.completed,
          totalPairs: progress.total,
          score: col.score,
        };
      }),
    [initialData.collections, sessionsById]
  );

  const activeCandidate = useMemo(
    () => pickNextEndlessCollection(candidates, lockedCollectionId),
    [candidates, lockedCollectionId]
  );

  const activeCollection = activeCandidate ? collectionsById.get(activeCandidate.id) ?? null : null;
  const activeSession = activeCollection ? sessionsById[activeCollection.id] ?? null : null;
  const activeProgress = useMemo(
    () => (activeSession ? getProgress(activeSession) : null),
    [activeSession]
  );

  const upcomingEntryIds = useMemo(() => {
    const ids: string[] = [];
    const seen = new Set<string>();
    const simulated = candidates.map((c) => ({ ...c }));
    const cursorByCol = new Map<string, number>();
    for (const col of initialData.collections) {
      cursorByCol.set(col.id, sessionsById[col.id]?.currentIndex ?? 0);
    }

    for (let step = 0; step < 3; step += 1) {
      const nextCand = pickNextEndlessCollection(simulated, lockedCollectionId);
      if (!nextCand) break;
      const session = sessionsById[nextCand.id];
      const idx = cursorByCol.get(nextCand.id) ?? 0;
      const pair = session?.pairs[idx];
      if (pair) {
        for (const id of [pair.leftId, pair.rightId]) {
          if (!seen.has(id)) {
            seen.add(id);
            ids.push(id);
          }
        }
      }
      cursorByCol.set(nextCand.id, idx + 1);
      const simEntry = simulated.find((c) => c.id === nextCand.id);
      if (simEntry) {
        simEntry.completedPairs += 1;
      }
    }
    return ids;
  }, [candidates, initialData.collections, lockedCollectionId, sessionsById]);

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

  const currentPair = useMemo(() => {
    if (!activeSession) return null;
    const pair = getCurrentPair(activeSession);
    if (!pair) return null;
    const left = animeById.get(pair.leftId);
    const right = animeById.get(pair.rightId);
    return left && right ? { left, right } : null;
  }, [activeSession, animeById]);

  const strengthTiers = useMemo(() => {
    if (!activeSession || !currentPair) {
      return { left: "prism-left" as const, right: "prism-right" as const };
    }
    if (!preferences.showStrengthBorder) {
      return computeStrengthComparisonTiers(0, 0, 0, 0, false);
    }
    const rankings = computeRankings(activeSession.itemIds, activeSession.history);
    const leftRank = rankings.find((r) => r.itemId === currentPair.left.id);
    const rightRank = rankings.find((r) => r.itemId === currentPair.right.id);
    return computeStrengthComparisonTiers(
      leftRank?.rankScore ?? 0,
      rightRank?.rankScore ?? 0,
      leftRank?.comparisonCount ?? 0,
      rightRank?.comparisonCount ?? 0,
      true
    );
  }, [activeSession, currentPair, preferences.showStrengthBorder]);

  const overallStats = useMemo(() => {
    let completed = 0;
    let total = 0;
    for (const c of candidates) {
      completed += c.completedPairs;
      total += c.totalPairs;
    }
    const percent = total === 0 ? 100 : Math.round((completed / total) * 100);
    return { completed, total, remaining: Math.max(0, total - completed), percent };
  }, [candidates]);

  useEffect(() => {
    const urls = new Set<string>();
    const simulated = candidates.map((c) => ({ ...c }));
    const cursorByCol = new Map<string, number>();
    for (const col of initialData.collections) {
      cursorByCol.set(col.id, sessionsById[col.id]?.currentIndex ?? 0);
    }

    for (let step = 0; step < PRELOAD_AHEAD; step += 1) {
      const nextCand = pickNextEndlessCollection(simulated, lockedCollectionId);
      if (!nextCand) break;
      const session = sessionsById[nextCand.id];
      const idx = cursorByCol.get(nextCand.id) ?? 0;
      const pair = session?.pairs[idx];
      if (pair) {
        const leftUrl = animeById.get(pair.leftId)?.posterUrl;
        const rightUrl = animeById.get(pair.rightId)?.posterUrl;
        if (leftUrl) urls.add(leftUrl);
        if (rightUrl) urls.add(rightUrl);
      }
      cursorByCol.set(nextCand.id, idx + 1);
      const simEntry = simulated.find((c) => c.id === nextCand.id);
      if (simEntry) {
        simEntry.completedPairs += 1;
      }
    }

    for (const url of urls) {
      const img = new window.Image();
      img.decoding = "async";
      img.src = url;
    }
  }, [animeById, candidates, initialData.collections, lockedCollectionId, sessionsById]);

  const handleSelectWinner = useCallback(
    (winnerAnimeEntryId: string) => {
      if (!activeCollection) return;
      const colId = activeCollection.id;
      const prevSession = sessionsRef.current[colId];
      if (!prevSession) return;
      const pair = getCurrentPair(prevSession);
      if (!pair || (winnerAnimeEntryId !== pair.leftId && winnerAnimeEntryId !== pair.rightId)) {
        return;
      }

      const timestamp = Date.now();
      const nextSession = recordChoice(prevSession, winnerAnimeEntryId, timestamp);
      const nextMap = { ...sessionsRef.current, [colId]: nextSession };
      sessionsRef.current = nextMap;
      setSessionsById(nextMap);
      setFocusedEntry(null);

      const nextUndo = [...undoStackRef.current, colId];
      undoStackRef.current = nextUndo;
      setUndoStack(nextUndo);

      enqueueOperation(colId, { type: "pick", winnerAnimeEntryId, timestamp });
      emitTutorialAction("ranking:pick");
    },
    [activeCollection, enqueueOperation]
  );

  const handleSkip = useCallback(() => {
    if (!activeCollection) return;
    const colId = activeCollection.id;
    const prevSession = sessionsRef.current[colId];
    if (!prevSession || prevSession.currentIndex >= prevSession.pairs.length - 1) return;
    const nextSession = skipCurrentPair(prevSession);
    if (nextSession === prevSession) return;
    const nextMap = { ...sessionsRef.current, [colId]: nextSession };
    sessionsRef.current = nextMap;
    setSessionsById(nextMap);
    setFocusedEntry(null);
    enqueueOperation(colId, { type: "skip" });
    emitTutorialAction("ranking:skip");
  }, [activeCollection, enqueueOperation]);

  const handleUndo = useCallback(() => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    const targetColId = stack[stack.length - 1]!;
    const prevSession = sessionsRef.current[targetColId];
    if (!prevSession || prevSession.history.length === 0) return;

    const nextSession = undoLastChoice(prevSession);
    const nextMap = { ...sessionsRef.current, [targetColId]: nextSession };
    sessionsRef.current = nextMap;
    setSessionsById(nextMap);
    setFocusedEntry(null);

    const nextUndo = stack.slice(0, -1);
    undoStackRef.current = nextUndo;
    setUndoStack(nextUndo);

    enqueueOperation(targetColId, { type: "undo" });
    emitTutorialAction("ranking:undo");
  }, [enqueueOperation]);

  const canUndo = undoStack.length > 0;
  const canSkip =
    activeProgress != null && !activeProgress.isCompleted && activeProgress.remaining > 1;
  const isSortingActive = Boolean(activeCollection && activeProgress && currentPair);

  const { swipeState, wasRecentSwipe, handlers: swipeHandlers } = useArenaSwipe({
    enabled: isSortingActive && focusedEntry == null,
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
      if (focusedEntry != null || event.metaKey || event.ctrlKey || event.altKey) {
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
  }, [canSkip, canUndo, currentPair, focusedEntry, handleSelectWinner, handleSkip, handleUndo]);

  async function handleQuickSync() {
    setSyncingMal(true);
    try {
      await fetch("/api/mal/sync", { method: "POST" });
      router.refresh();
    } finally {
      setSyncingMal(false);
    }
  }

  if (initialData.collections.length === 0) {
    return (
      <Card className="mx-auto mt-6 max-w-xl">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-[2px] border-2 border-black bg-[#FFE600] shadow-[3px_3px_0px_#000000]">
            <Swords className="h-6 w-6 text-black" />
          </div>
          <CardTitle>Ready to Start Endless Ranking</CardTitle>
          <CardDescription>
            Sync your MyAnimeList scored entries to automatically generate your Rated 10–1 lists
            and start ranking immediately.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap justify-center gap-3">
          <Button onClick={() => void handleQuickSync()} disabled={syncingMal}>
            <RefreshCw className={`h-4 w-4 ${syncingMal ? "animate-spin" : ""}`} />
            {syncingMal ? "Syncing from MAL..." : "Sync from MAL"}
          </Button>
          <Button asChild variant="outline">
            <Link href="/dashboard">Open Collections</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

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
            ? "flex h-full min-h-0 w-full min-w-0 max-w-full flex-col gap-1.5 md:h-auto md:gap-5"
            : "h-full min-h-0 w-full min-w-0 max-w-full space-y-6 overflow-y-auto py-2 md:h-auto md:overflow-visible md:py-0"
        }
      >
        {/* Top Rate-Lock + Progress Panel */}
        <section
          aria-label="Sorting mode and rate lock"
          data-tutorial-id="endless-mode-strip"
          className="w-full min-w-0 max-w-full shrink-0 space-y-1.5 overflow-hidden rounded-[2px] border-[3px] border-black bg-white p-2 shadow-[4px_4px_0px_#000000] md:space-y-2 md:p-4 md:shadow-[6px_6px_0px_#000000]"
        >
        <div className="flex min-w-0 max-w-full items-center gap-1.5">
          <div
            data-tutorial-id="endless-lock-pills"
            className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5"
          >
            <button
              type="button"
              onClick={() => {
                setLockedCollectionId(null);
                emitTutorialAction("endless:unlock-all");
              }}
              data-testid="mode-endless-button"
              className={`inline-flex shrink-0 items-center gap-1 rounded-[2px] border-2 border-black px-2 py-1 font-mono text-[10px] font-bold uppercase cursor-pointer md:px-2.5 md:text-[11px] ${
                lockedCollectionId === null
                  ? "bg-[#FFE600] text-black shadow-[2px_2px_0px_#000000]"
                  : "bg-white text-black hover:bg-[#00F0FF]"
              }`}
            >
              <InfinityIcon className="h-3 w-3" />
              <span>Endless</span>
            </button>

            {initialData.collections.map((col) => {
              const session = sessionsById[col.id];
              const prog = session ? getProgress(session) : null;
              const isLocked = lockedCollectionId === col.id;
              const isActive = activeCollection?.id === col.id;
              const isDone = prog?.isCompleted ?? true;

              return (
                <button
                  key={col.id}
                  type="button"
                  data-testid={`lock-collection-${col.id}`}
                  onClick={() => {
                    const unlocking = lockedCollectionId === col.id;
                    setLockedCollectionId(unlocking ? null : col.id);
                    emitTutorialAction(unlocking ? "endless:unlock-all" : "endless:lock-list");
                  }}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-[2px] border-2 border-black px-2 py-1 font-mono text-[10px] font-bold uppercase cursor-pointer md:text-[11px] ${
                    isLocked
                      ? "bg-[#FF2E93] text-white shadow-[2px_2px_0px_#000000]"
                      : isActive && lockedCollectionId === null
                        ? "bg-[#FFE600] text-black shadow-[2px_2px_0px_#000000]"
                        : isDone
                          ? "bg-[#A3E635] text-black opacity-85"
                          : "bg-[#F4F0EA] text-black hover:bg-[#00F0FF]"
                  }`}
                >
                  {isLocked ? (
                    <Lock className="h-2.5 w-2.5" />
                  ) : (
                    <Unlock className="h-2.5 w-2.5 opacity-60" />
                  )}
                  <span>{col.name}</span>
                </button>
              );
            })}
          </div>

          <Badge
            variant={
              syncState === "error"
                ? "magenta"
                : syncState === "saving"
                  ? "default"
                  : "success"
            }
            className="shrink-0 gap-1 px-1.5 py-0.5 text-[10px]"
            data-testid="sync-status"
            data-sync-state={syncState}
          >
            {syncState === "saving" ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" />
                {pendingTotal > 0 ? pendingTotal : "..."}
              </>
            ) : syncState === "error" ? (
              <>
                <CloudOff className="h-3 w-3" />
                Err
              </>
            ) : (
              <>
                <Check className="h-3 w-3" />
                Saved
              </>
            )}
          </Badge>
        </div>

        {activeCollection && activeProgress ? (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase text-black md:text-[11px]">
              <div className="flex min-w-0 items-center gap-1.5">
                <Badge
                  variant={lockedCollectionId ? "magenta" : "default"}
                  className="shrink-0 gap-1 px-1.5 py-0 text-[10px]"
                >
                  {lockedCollectionId ? (
                    <Lock className="h-2.5 w-2.5" />
                  ) : (
                    <InfinityIcon className="h-2.5 w-2.5" />
                  )}
                  {activeCollection.name}
                </Badge>
                <span className="truncate">
                  {activeProgress.completed}/{activeProgress.total} ({activeProgress.percent}%)
                </span>
                <span className="hidden text-[#3F3F46] sm:inline">
                  • All: {overallStats.completed}/{overallStats.total} ({overallStats.percent}%)
                </span>
              </div>

              <div
                data-tutorial-id="endless-collection-links"
                className="hidden items-center gap-3 md:flex"
              >
                <Link
                  href={`/collections/${activeCollection.id}/constellation`}
                  onClick={() => emitTutorialAction("endless:open-link")}
                  className="inline-flex items-center gap-1 hover:underline"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Constellation
                </Link>
                <Link
                  href={`/collections/${activeCollection.id}`}
                  onClick={() => emitTutorialAction("endless:open-link")}
                  className="inline-flex items-center gap-1 hover:underline"
                >
                  <ListOrdered className="h-3.5 w-3.5" />
                  Rankings
                </Link>
              </div>
            </div>
            <Progress value={activeProgress.percent} className="h-2.5 md:h-4" />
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
              onClick={() => void flushQueues()}
            >
              Retry
            </Button>
          </div>
        ) : null}
      </section>

      {/* Side-by-Side Floating Cards Stage with 4-Way Swipe */}
      {isSortingActive && activeCollection && currentPair ? (
        <>
          <section
            {...swipeHandlers}
            data-testid="endless-arena"
            className="arena-gesture-stage relative flex min-h-0 w-full min-w-0 max-w-full flex-1 flex-col justify-center gap-1.5 overflow-hidden px-0.5 py-1 md:mx-auto md:max-w-5xl md:flex-none md:gap-3 md:overflow-visible md:px-0 md:py-3"
          >
            <ArenaPromptBanner
              promptKey={`${activeCollection.id}:${currentPair.left.id}:${currentPair.right.id}`}
            />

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
                  key={`${activeCollection.id}-left-${currentPair.left.id}-${activeSession?.currentIndex ?? 0}`}
                  anime={currentPair.left}
                  side="left"
                  disabled={false}
                  japaneseTitleMode={preferences.japaneseTitleMode}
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
                  key={`${activeCollection.id}-right-${currentPair.right.id}-${activeSession?.currentIndex ?? 0}`}
                  anime={currentPair.right}
                  side="right"
                  disabled={false}
                  japaneseTitleMode={preferences.japaneseTitleMode}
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

            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 pt-0.5 font-mono text-[9px] font-bold uppercase text-[#3F3F46] md:hidden">
              <span className="rounded-[2px] border border-black bg-[#FFE600] px-1.5 py-0.5 text-black">
                ←/→ PICK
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

          {/* Bottom Controls */}
          <footer className="flex w-full min-w-0 max-w-full shrink-0 items-center justify-between gap-2 overflow-hidden rounded-[2px] border-[3px] border-black bg-white p-1.5 shadow-[4px_4px_0px_#000000] md:px-4 md:py-3">
            <Button
              type="button"
              variant="secondary"
              onClick={handleSkip}
              disabled={!canSkip}
              data-testid="endless-skip-button"
              className="min-h-[40px] px-3 text-[11px] md:text-xs"
            >
              <SkipForward className="h-4 w-4" />
              Skip
              <kbd className="hidden rounded-[2px] border border-black bg-white px-1 py-0.5 font-mono text-[10px] md:inline">
                S
              </kbd>
            </Button>

            <p className="hidden font-mono text-xs font-bold uppercase text-[#3F3F46] lg:block">
              <kbd className="rounded-[2px] border-2 border-black bg-[#FFE600] px-1.5 py-0.5 text-black">
                ←
              </kbd>{" "}
              /{" "}
              <kbd className="rounded-[2px] border-2 border-black bg-[#00F0FF] px-1.5 py-0.5 text-black">
                →
              </kbd>{" "}
              RANK •{" "}
              <kbd className="rounded-[2px] border-2 border-black bg-[#FF2E93] px-1.5 py-0.5 text-white">
                Z
              </kbd>{" "}
              UNDO • LEAST-ACTIVE LISTS FIRST
            </p>

            <Button
              type="button"
              variant="destructive"
              onClick={handleUndo}
              disabled={!canUndo}
              data-testid="endless-undo-button"
              className="min-h-[40px] px-3 text-[11px] md:text-xs"
            >
              <Undo2 className="h-4 w-4" />
              Undo
              <kbd className="hidden rounded-[2px] border border-black bg-black px-1 py-0.5 font-mono text-[10px] text-white md:inline">
                Z
              </kbd>
            </Button>
          </footer>
        </>
      ) : (
        <Card className="mx-auto max-w-xl" data-testid="endless-complete">
          <CardHeader className="items-center text-center">
            <div className="mb-2 flex h-14 w-14 items-center justify-center rounded-[2px] border-[3px] border-black bg-[#A3E635] shadow-[4px_4px_0px_#000000]">
              <CheckCircle2 className="h-7 w-7 text-black" />
            </div>
            <CardTitle className="text-xl sm:text-2xl">
              {lockedCollectionId
                ? `${collectionsById.get(lockedCollectionId)?.name ?? "Collection"} Completed!`
                : "All Comparisons Completed!"}
            </CardTitle>
            <CardDescription>
              {lockedCollectionId
                ? "Every matchup in this locked list is sorted. Switch back to Endless Mode to continue other lists."
                : `Every single matchup (${overallStats.total} comparisons) across all your collections has been ranked!`}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap justify-center gap-3">
            {canUndo ? (
              <Button
                type="button"
                variant="destructive"
                onClick={handleUndo}
                data-testid="endless-complete-undo-button"
              >
                <Undo2 className="h-4 w-4" />
                Undo Last Choice
              </Button>
            ) : null}
            {lockedCollectionId ? (
              <Button onClick={() => setLockedCollectionId(null)}>
                <InfinityIcon className="h-4 w-4" />
                Back to Endless Mode
              </Button>
            ) : null}
            <Button asChild variant={lockedCollectionId ? "outline" : "default"}>
              <Link href="/rankings">
                <Trophy className="h-4 w-4" />
                View Global Rankings
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}
      </div>

      {/* Tap-to-Focus Spotlight Card (rendered outside active flex layout) */}
      <AnimeDetailSheet
        anime={focusedEntry ? (animeById.get(focusedEntry.anime.id) ?? focusedEntry.anime) : null}
        side={focusedEntry?.side ?? null}
        japaneseTitleMode={preferences.japaneseTitleMode}
        showRelation={preferences.cardFields.showRelation}
        onClose={() => {
          setFocusedEntry(null);
          emitTutorialAction("ranking:inspect-close");
        }}
        onPickWinner={handleSelectWinner}
      />

      <RouteTutorialController route="endless" />
    </>
  );
}
