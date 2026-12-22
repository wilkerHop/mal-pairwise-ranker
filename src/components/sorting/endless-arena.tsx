"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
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

  const pendingOpsByCollectionRef = useRef<Map<string, SortingOperation[]>>(new Map());
  const inFlightPromiseRef = useRef<Promise<boolean> | null>(null);

  const animeById = useMemo(() => {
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
          // Pick the first collection with pending ops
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

  // Flush pending batches via sendBeacon when tab closes or hides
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

  const currentPair = useMemo(() => {
    if (!activeSession) {
      return null;
    }
    const pair = getCurrentPair(activeSession);
    if (!pair) {
      return null;
    }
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

  // Preload upcoming posters for the next few endless/locked matchups
  useEffect(() => {
    const urls = new Set<string>();
    const simulated = candidates.map((c) => ({ ...c }));
    const cursorByCol = new Map<string, number>();
    for (const col of initialData.collections) {
      cursorByCol.set(col.id, sessionsById[col.id]?.currentIndex ?? 0);
    }

    for (let step = 0; step < PRELOAD_AHEAD; step += 1) {
      const nextCand = pickNextEndlessCollection(simulated, lockedCollectionId);
      if (!nextCand) {
        break;
      }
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
      if (!activeCollection) {
        return;
      }
      const colId = activeCollection.id;
      const prevSession = sessionsRef.current[colId];
      if (!prevSession) {
        return;
      }
      const pair = getCurrentPair(prevSession);
      if (!pair || (winnerAnimeEntryId !== pair.leftId && winnerAnimeEntryId !== pair.rightId)) {
        return;
      }

      const timestamp = Date.now();
      const nextSession = recordChoice(prevSession, winnerAnimeEntryId, timestamp);
      const nextMap = { ...sessionsRef.current, [colId]: nextSession };
      sessionsRef.current = nextMap;
      setSessionsById(nextMap);

      const nextUndo = [...undoStackRef.current, colId];
      undoStackRef.current = nextUndo;
      setUndoStack(nextUndo);

      enqueueOperation(colId, { type: "pick", winnerAnimeEntryId, timestamp });
    },
    [activeCollection, enqueueOperation]
  );

  const handleSkip = useCallback(() => {
    if (!activeCollection) {
      return;
    }
    const colId = activeCollection.id;
    const prevSession = sessionsRef.current[colId];
    if (!prevSession || prevSession.currentIndex >= prevSession.pairs.length - 1) {
      return;
    }
    const nextSession = skipCurrentPair(prevSession);
    if (nextSession === prevSession) {
      return;
    }
    const nextMap = { ...sessionsRef.current, [colId]: nextSession };
    sessionsRef.current = nextMap;
    setSessionsById(nextMap);
    enqueueOperation(colId, { type: "skip" });
  }, [activeCollection, enqueueOperation]);

  const handleUndo = useCallback(() => {
    const stack = undoStackRef.current;
    if (stack.length === 0) {
      return;
    }
    const targetColId = stack[stack.length - 1]!;
    const prevSession = sessionsRef.current[targetColId];
    if (!prevSession || prevSession.history.length === 0) {
      return;
    }

    const nextSession = undoLastChoice(prevSession);
    const nextMap = { ...sessionsRef.current, [targetColId]: nextSession };
    sessionsRef.current = nextMap;
    setSessionsById(nextMap);

    const nextUndo = stack.slice(0, -1);
    undoStackRef.current = nextUndo;
    setUndoStack(nextUndo);

    enqueueOperation(targetColId, { type: "undo" });
  }, [enqueueOperation]);

  const canUndo = undoStack.length > 0;
  const canSkip = activeProgress != null && !activeProgress.isCompleted && activeProgress.remaining > 1;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) {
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
  }, [canSkip, canUndo, currentPair, handleSelectWinner, handleSkip, handleUndo]);

  async function handleQuickSync() {
    setSyncingMal(true);
    try {
      await fetch("/api/mal/sync", { method: "POST" });
      router.refresh();
    } finally {
      setSyncingMal(false);
    }
  }

  // Empty state: no collections exist yet (e.g. brand new user before syncing)
  if (initialData.collections.length === 0) {
    return (
      <Card className="mx-auto mt-10 max-w-xl border-dashed">
        <CardHeader className="items-center text-center">
          <Swords className="mb-2 h-8 w-8 text-primary" />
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

  return (
    <div className="space-y-6">
      {/* Mode Toggle Bar: Endless vs Lock-in Rate */}
      <section
        aria-label="Sorting mode and rate lock"
        className="rounded-2xl border border-border/70 bg-card/80 p-3.5 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={lockedCollectionId === null ? "default" : "outline"}
              onClick={() => setLockedCollectionId(null)}
              data-testid="mode-endless-button"
            >
              <InfinityIcon className="h-4 w-4" />
              Endless Mode
            </Button>

            <span className="hidden text-xs text-muted-foreground sm:inline">or lock rate:</span>

            <div className="flex flex-wrap items-center gap-1.5">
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
                    onClick={() =>
                      setLockedCollectionId((prev) => (prev === col.id ? null : col.id))
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      isLocked
                        ? "border-primary bg-primary text-primary-foreground"
                        : isActive && lockedCollectionId === null
                          ? "border-primary/60 bg-primary/15 text-foreground"
                          : isDone
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 opacity-75 hover:opacity-100"
                            : "border-border bg-secondary/40 text-muted-foreground hover:bg-secondary hover:text-foreground"
                    }`}
                  >
                    {isLocked ? (
                      <Lock className="h-3 w-3" />
                    ) : (
                      <Unlock className="h-3 w-3 opacity-50" />
                    )}
                    <span>{col.name}</span>
                    {prog ? (
                      <span className="font-mono text-[10px] opacity-80">
                        {prog.completed}/{prog.total}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sync Status + Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className={`gap-1.5 text-xs font-normal ${
                syncState === "error"
                  ? "border-destructive/50 bg-destructive/15 text-red-200"
                  : ""
              }`}
              data-testid="sync-status"
              data-sync-state={syncState}
            >
              {syncState === "saving" ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Saving{pendingTotal > 0 ? ` (${pendingTotal})` : "..."}
                </>
              ) : syncState === "error" ? (
                <>
                  <CloudOff className="h-3 w-3" />
                  Unsaved ({pendingTotal})
                </>
              ) : (
                <>
                  <Check className="h-3 w-3 text-emerald-400" />
                  Saved
                </>
              )}
            </Badge>

            {syncState === "error" ? (
              <Button variant="secondary" size="sm" onClick={() => void flushQueues()}>
                Retry
              </Button>
            ) : null}

            <Button
              variant="secondary"
              size="sm"
              onClick={handleSkip}
              disabled={!canSkip}
              data-testid="endless-skip-button"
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
              disabled={!canUndo}
              data-testid="endless-undo-button"
            >
              <Undo2 className="h-4 w-4" />
              Undo
              <kbd className="ml-1 rounded bg-background/70 px-1.5 py-0.5 font-mono text-[10px]">
                Z
              </kbd>
            </Button>
          </div>
        </div>
      </section>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-red-200"
        >
          {error}
        </div>
      ) : null}

      {/* Active Matchup Arena OR Completion State */}
      {activeCollection && activeProgress && currentPair ? (
        <section className="space-y-5" data-testid="endless-arena">
          {/* Active Collection Pill + Progress */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="default" className="gap-1.5 text-xs">
                  {lockedCollectionId ? (
                    <Lock className="h-3 w-3" />
                  ) : (
                    <InfinityIcon className="h-3 w-3" />
                  )}
                  {activeCollection.name}
                </Badge>
                <span className="font-medium text-foreground">
                  {activeProgress.completed} / {activeProgress.total} pairs in this list (
                  {activeProgress.percent}%)
                </span>
                <span className="text-muted-foreground">
                  • All lists: {overallStats.completed} / {overallStats.total} ({overallStats.percent}
                  %)
                </span>
              </div>

              <div className="flex items-center gap-2">
                <Link
                  href={`/collections/${activeCollection.id}/constellation`}
                  className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors"
                >
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  Constellation
                </Link>
                <span className="text-border">|</span>
                <Link
                  href={`/collections/${activeCollection.id}`}
                  className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors"
                >
                  <ListOrdered className="h-3.5 w-3.5 text-primary" />
                  List Rankings
                </Link>
              </div>
            </div>
            <Progress value={activeProgress.percent} />
          </div>

          {/* Matchup Cards */}
          <div className="mx-auto grid max-w-4xl grid-cols-1 items-stretch gap-6 md:grid-cols-[1fr_auto_1fr]">
            <AnimeComparisonCard
              key={`${activeCollection.id}-left-${currentPair.left.id}`}
              anime={currentPair.left}
              side="left"
              disabled={false}
              japaneseTitleMode={preferences.japaneseTitleMode}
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
              key={`${activeCollection.id}-right-${currentPair.right.id}`}
              anime={currentPair.right}
              side="right"
              disabled={false}
              japaneseTitleMode={preferences.japaneseTitleMode}
              displayFields={preferences.cardFields}
              strengthTier={strengthTiers.right}
              onSelect={handleSelectWinner}
            />
          </div>

          <p className="text-center text-xs text-muted-foreground">
            Click a card or press <kbd className="rounded border px-1.5 py-0.5 font-mono">←</kbd> /{" "}
            <kbd className="rounded border px-1.5 py-0.5 font-mono">→</kbd> to rank •{" "}
            <kbd className="rounded border px-1.5 py-0.5 font-mono">S</kbd> to skip •{" "}
            <kbd className="rounded border px-1.5 py-0.5 font-mono">Z</kbd> to undo • Least-active
            collections prioritized automatically
          </p>
        </section>
      ) : (
        <Card className="mx-auto max-w-xl border-emerald-500/30" data-testid="endless-complete">
          <CardHeader className="items-center text-center">
            <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-300">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <CardTitle className="text-2xl">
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
  );
}
