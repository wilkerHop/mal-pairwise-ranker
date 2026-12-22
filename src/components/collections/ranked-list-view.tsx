"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Check,
  Copy,
  Film,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Star,
  Swords,
  Trophy,
  Tv,
} from "lucide-react";
import {
  formatMediaType,
  formatReleasedSeason,
  formatSource,
} from "@/components/sorting/anime-comparison-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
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
  const [message, setMessage] = useState<string | null>(null);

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
          <Button asChild variant="secondary" size="sm">
            <Link href={`/collections/${collection.id}/constellation`}>
              <Sparkles className="h-4 w-4" />
              Constellation
            </Link>
          </Button>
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
        <CardContent className="pt-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-medium text-foreground">
              {collection.items.length} anime • {progress.completed} / {progress.total} pairwise
              comparisons completed
            </span>
            <span className="text-muted-foreground">{progress.percent}%</span>
          </div>
          <Progress value={progress.percent} />
        </CardContent>
      </Card>

      {message ? (
        <div className="rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-foreground">
          {message}
        </div>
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

            return (
              <div
                key={item.collectionItemId}
                data-testid={`ranked-item-${idx + 1}`}
                data-anime-title={item.anime.titleEn}
                className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm transition-colors hover:border-primary/40 sm:flex-row sm:items-center"
              >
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
                      {item.anime.titleJa}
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
                    {item.anime.studios.length > 0 ? (
                      <span>{item.anime.studios.join(", ")}</span>
                    ) : null}
                  </div>
                </div>

                {/* Isolated Collection Stats */}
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
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
