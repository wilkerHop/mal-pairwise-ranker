"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, ListOrdered, RotateCcw, Swords, Trophy, Undo2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { CollectionDetailDTO } from "@/server/collections/service";
import { AnimeComparisonCard } from "./anime-comparison-card";

interface PairwiseArenaProps {
  initialCollection: CollectionDetailDTO;
}

export function PairwiseArena({ initialCollection }: PairwiseArenaProps) {
  const [collection, setCollection] = useState<CollectionDetailDTO>(initialCollection);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSelectWinner = useCallback(
    async (winnerAnimeEntryId: string) => {
      if (busy) {
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const res = await fetch(`/api/collections/${collection.id}/compare`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ winnerAnimeEntryId }),
        });
        const data = (await res.json()) as CollectionDetailDTO & { error?: string };
        if (!res.ok) {
          setError(data.error ?? "Failed to save choice. Please retry.");
          return;
        }
        setCollection(data);
      } catch {
        setError("Network error while saving comparison.");
      } finally {
        setBusy(false);
      }
    },
    [busy, collection.id]
  );

  const handleUndo = useCallback(async () => {
    if (busy || !collection.canUndo) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/collections/${collection.id}/undo`, {
        method: "POST",
      });
      const data = (await res.json()) as CollectionDetailDTO & { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to undo choice.");
        return;
      }
      setCollection(data);
    } catch {
      setError("Network error while undoing comparison.");
    } finally {
      setBusy(false);
    }
  }, [busy, collection.canUndo, collection.id]);

  const handleReset = useCallback(async () => {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/collections/${collection.id}/reset`, {
        method: "POST",
      });
      const data = (await res.json()) as CollectionDetailDTO & { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to reset sorting session.");
        return;
      }
      setCollection(data);
    } catch {
      setError("Network error while resetting sorting session.");
    } finally {
      setBusy(false);
    }
  }, [busy, collection.id]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (busy || event.metaKey || event.ctrlKey || event.altKey) {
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

      if (event.key === "ArrowLeft" && collection.currentPair) {
        event.preventDefault();
        void handleSelectWinner(collection.currentPair.left.id);
      } else if (event.key === "ArrowRight" && collection.currentPair) {
        event.preventDefault();
        void handleSelectWinner(collection.currentPair.right.id);
      } else if ((event.key === "z" || event.key === "Z") && collection.canUndo) {
        event.preventDefault();
        void handleUndo();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, collection.canUndo, collection.currentPair, handleSelectWinner, handleUndo]);

  const { progress } = collection;
  const topThree = collection.items.slice(0, 3);

  return (
    <div className="space-y-8">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Pause & Dashboard
            </Link>
            <span>/</span>
            <Link
              href={`/collections/${collection.id}`}
              className="hover:text-foreground transition-colors"
            >
              {collection.name}
            </Link>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{collection.name}</h1>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {collection.filterBadges.map((badge) => (
              <Badge key={badge} variant="outline" className="text-xs font-normal">
                {badge}
              </Badge>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleUndo()}
            disabled={busy || !collection.canUndo}
            data-testid="undo-button"
          >
            <Undo2 className="h-4 w-4" />
            Undo
            <kbd className="ml-1 rounded bg-background/70 px-1.5 py-0.5 font-mono text-[10px]">
              Z
            </kbd>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/collections/${collection.id}`}>
              <ListOrdered className="h-4 w-4" />
              Live Rankings
            </Link>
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

      {/* Matchup Arena OR Completion View */}
      {collection.currentPair && !progress.isCompleted ? (
        <section className="space-y-6" data-testid="pairwise-arena">
          <div className="text-center">
            <p className="text-sm font-medium text-muted-foreground">
              Which anime do you rank higher in{" "}
              <span className="text-foreground">{collection.name}</span>?
            </p>
          </div>

          <div className="mx-auto grid max-w-4xl grid-cols-1 items-stretch gap-6 md:grid-cols-[1fr_auto_1fr]">
            <AnimeComparisonCard
              anime={collection.currentPair.left}
              side="left"
              disabled={busy}
              onSelect={(id) => void handleSelectWinner(id)}
            />

            <div className="flex items-center justify-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full border border-primary/40 bg-primary/15 text-sm font-bold text-primary shadow-md">
                <Swords className="h-5 w-5" />
              </div>
            </div>

            <AnimeComparisonCard
              anime={collection.currentPair.right}
              side="right"
              disabled={busy}
              onSelect={(id) => void handleSelectWinner(id)}
            />
          </div>

          <p className="text-center text-xs text-muted-foreground">
            Click a card or press <kbd className="rounded border px-1.5 py-0.5 font-mono">←</kbd> /{" "}
            <kbd className="rounded border px-1.5 py-0.5 font-mono">→</kbd> to choose •{" "}
            <kbd className="rounded border px-1.5 py-0.5 font-mono">Z</kbd> to undo • Saved after
            every choice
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
              {collection.items.length < 2
                ? "Add at least 2 matching anime to run pairwise comparisons."
                : `Every combination (${progress.total} matchups) in "${collection.name}" has been sorted and saved.`}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-6">
            {topThree.length > 0 ? (
              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Trophy className="h-3.5 w-3.5 text-amber-300" />
                  Top Ranked in {collection.name}
                </p>
                <div className="divide-y divide-border/60 rounded-xl border border-border bg-background/50">
                  {topThree.map((item, idx) => (
                    <div
                      key={item.collectionItemId}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/20 text-xs font-bold text-primary">
                          #{item.rankPosition ?? idx + 1}
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-foreground">
                            {item.anime.titleEn}
                          </p>
                          <p className="text-xs text-muted-foreground">{item.anime.titleJa}</p>
                        </div>
                      </div>
                      <Badge variant="secondary">
                        {item.wins}W – {item.losses}L
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button asChild size="lg">
                <Link href={`/collections/${collection.id}`}>
                  <ListOrdered className="h-4 w-4" />
                  View Full Ranked List
                </Link>
              </Button>
              <Button variant="outline" onClick={() => void handleReset()} disabled={busy}>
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
