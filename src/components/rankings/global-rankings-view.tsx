"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronUp,
  Crown,
  Film,
  Languages,
  ListOrdered,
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
import {
  getJapaneseSubtitle,
  useJapaneseTitleMode,
  type JapaneseTitleMode,
} from "@/hooks/use-japanese-title-mode";
import type { GlobalRankedItemDTO, GlobalRatingTierDTO } from "@/server/collections/service";

interface GlobalRankingsViewProps {
  username: string;
  tiers: GlobalRatingTierDTO[];
}

const INITIAL_TOP_COUNT = 5;
const INITIAL_BOTTOM_COUNT = 3;
const UNCOLLAPSE_BATCH_SIZE = 10;

function RankedEntryRow({
  item,
  tierScore,
  globalIndex,
  japaneseTitleMode,
}: {
  item: GlobalRankedItemDTO;
  tierScore: number;
  globalIndex: number;
  japaneseTitleMode: JapaneseTitleMode;
}) {
  const seasonLabel = formatReleasedSeason(item.anime.season, item.anime.seasonYear);
  const isMasterpiece = tierScore === 10;
  const isTopThree = item.tierRank <= 3;

  return (
    <div
      data-testid={`tier-${tierScore}-item-${item.tierRank}`}
      className="flex flex-col gap-3 rounded-xl border border-border/70 bg-card/80 p-3.5 transition-colors hover:border-primary/40 sm:flex-row sm:items-center"
    >
      <div className="flex items-center gap-3">
        {/* Decimal Tier Score Pill */}
        <div
          className={`flex min-w-[82px] flex-col items-center justify-center rounded-xl border px-2.5 py-1.5 text-center ${
            isMasterpiece
              ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
              : isTopThree
                ? "border-primary/50 bg-primary/15 text-primary"
                : "border-border bg-secondary/50 text-foreground"
          }`}
          data-testid={`tier-${tierScore}-score-${item.tierRank}`}
        >
          <span className="font-mono text-base font-bold leading-tight">
            {item.decimalScoreFormatted}
          </span>
          <span className="text-[10px] text-muted-foreground">
            #{item.tierRank} • All #{globalIndex}
          </span>
        </div>

        {/* Poster */}
        <div className="relative h-16 w-12 shrink-0 overflow-hidden rounded-lg border border-border bg-secondary">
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
              <Film className="h-4 w-4 text-muted-foreground" />
            </div>
          )}
        </div>
      </div>

      {/* Metadata */}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-baseline gap-2">
          <h3 className="truncate text-sm font-bold text-foreground sm:text-base">
            {item.anime.titleEn}
          </h3>
          <span className="truncate text-xs text-muted-foreground">
            {getJapaneseSubtitle(item.anime, japaneseTitleMode)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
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
        </div>
      </div>

      {/* W-L Record */}
      <div className="flex shrink-0 items-center gap-3 border-t border-border/50 pt-2 sm:border-t-0 sm:pt-0">
        {item.comparisonCount > 0 ? (
          <Badge variant="secondary" className="font-mono text-xs">
            {item.wins}W – {item.losses}L
          </Badge>
        ) : (
          <Badge variant="outline" className="text-xs font-normal text-muted-foreground">
            Provisional
          </Badge>
        )}
      </div>
    </div>
  );
}

export function GlobalRankingsView({ username, tiers }: GlobalRankingsViewProps) {
  const [revealedByScore, setRevealedByScore] = useState<Record<number, number>>({});
  const { mode: japaneseTitleMode, toggleMode: toggleJapaneseTitleMode } = useJapaneseTitleMode();

  const totalEntries = tiers.reduce((sum, t) => sum + t.items.length, 0);

  // Precompute global #1..N offset for each tier
  const tierStartOffsets = new Map<number, number>();
  let runningOffset = 0;
  for (const tier of tiers) {
    tierStartOffsets.set(tier.score, runningOffset);
    runningOffset += tier.items.length;
  }

  function handleUncollapse(score: number, maxMiddle: number) {
    setRevealedByScore((prev) => ({
      ...prev,
      [score]: Math.min(maxMiddle, (prev[score] ?? 0) + UNCOLLAPSE_BATCH_SIZE),
    }));
  }

  function handleCollapse(score: number) {
    setRevealedByScore((prev) => ({
      ...prev,
      [score]: 0,
    }));
  }

  return (
    <div className="space-y-8">
      {/* Header */}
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
            <h1 className="flex items-center gap-2.5 text-3xl font-bold tracking-tight text-foreground">
              <Trophy className="h-7 w-7 text-amber-300" />
              Global Anime Rankings
            </h1>
            <Badge variant="secondary">{totalEntries} ranked entries</Badge>
            <Badge variant="outline">{username}</Badge>
          </div>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Continuous 3-decimal scores derived from your manual pairwise sorting within each MAL
            rating tier. Tiers <strong>1–9</strong> span{" "}
            <code className="rounded bg-secondary px-1 py-0.5 font-mono text-xs">S.000</code>–
            <code className="rounded bg-secondary px-1 py-0.5 font-mono text-xs">S.999</code>, and{" "}
            <strong>Rated 10</strong> spans{" "}
            <code className="rounded bg-amber-400/15 px-1 py-0.5 font-mono text-xs text-amber-200">
              10.000
            </code>{" "}
            to{" "}
            <code className="rounded bg-amber-400/15 px-1 py-0.5 font-mono text-xs text-amber-200">
              100.000
            </code>{" "}
            for your all-time favorites.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={toggleJapaneseTitleMode}>
          <Languages className="h-4 w-4" />
          {japaneseTitleMode === "kanji" ? "日本語 (Kanji)" : "Romaji"}
        </Button>
      </header>

      {tiers.length === 0 ? (
        <Card className="border-dashed">
          <CardHeader className="items-center text-center">
            <CardTitle>No rating tiers available yet</CardTitle>
            <CardDescription>
              Sync your MyAnimeList from the Dashboard to automatically generate your Rated 10
              through Rated 1 collections.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center">
            <Button asChild>
              <Link href="/dashboard">Go to Dashboard</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Sticky Quick-Jump & Direct Sort Bar */}
          <nav
            aria-label="Rating tiers quick jump"
            className="sticky top-3 z-20 rounded-2xl border border-border/80 bg-background/90 p-3 shadow-lg backdrop-blur-md"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Jump / Sort Tier:
              </span>
              {tiers.map((tier) => (
                <div
                  key={tier.score}
                  className="inline-flex items-center overflow-hidden rounded-lg border border-border bg-secondary/40 text-xs"
                >
                  <a
                    href={`#tier-${tier.score}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-foreground hover:bg-secondary transition-colors"
                  >
                    {tier.score === 10 ? (
                      <Crown className="h-3.5 w-3.5 text-amber-300" />
                    ) : (
                      <Star className="h-3 w-3 fill-amber-300 text-amber-300" />
                    )}
                    <span>{tier.score}</span>
                    <span className="text-[11px] font-normal text-muted-foreground">
                      ({tier.items.length})
                    </span>
                  </a>
                  <Link
                    href={`/collections/${tier.collectionId}/sort`}
                    title={`Sort Rated ${tier.score}`}
                    className="inline-flex items-center gap-1 border-l border-border/70 bg-primary/15 px-2 py-1.5 text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
                  >
                    <Swords className="h-3 w-3" />
                    <span className="hidden sm:inline">Sort</span>
                  </Link>
                </div>
              ))}
            </div>
          </nav>

          {/* Tier Sections */}
          <div className="space-y-8">
            {tiers.map((tier) => {
              const offset = tierStartOffsets.get(tier.score) ?? 0;
              const total = tier.items.length;
              const canCollapse = total > INITIAL_TOP_COUNT + INITIAL_BOTTOM_COUNT;
              const middleTotal = canCollapse
                ? total - INITIAL_TOP_COUNT - INITIAL_BOTTOM_COUNT
                : 0;
              const revealedMiddle = revealedByScore[tier.score] ?? 0;
              const hiddenRemaining = Math.max(0, middleTotal - revealedMiddle);

              const topSlice = canCollapse
                ? tier.items.slice(0, INITIAL_TOP_COUNT + revealedMiddle)
                : tier.items;
              const bottomSlice =
                canCollapse && hiddenRemaining > 0
                  ? tier.items.slice(total - INITIAL_BOTTOM_COUNT)
                  : canCollapse
                    ? tier.items.slice(INITIAL_TOP_COUNT + revealedMiddle)
                    : [];

              const nextBatchSize = Math.min(UNCOLLAPSE_BATCH_SIZE, hiddenRemaining);

              return (
                <section
                  key={tier.score}
                  id={`tier-${tier.score}`}
                  data-testid={`ranking-tier-${tier.score}`}
                  className="scroll-mt-24 space-y-3"
                >
                  <Card
                    className={
                      tier.score === 10
                        ? "border-amber-400/35 bg-card/95"
                        : "border-border/80 bg-card/90"
                    }
                  >
                    <CardHeader className="pb-4">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <CardTitle className="flex items-center gap-2 text-xl">
                              {tier.score === 10 ? (
                                <Crown className="h-5 w-5 text-amber-300" />
                              ) : (
                                <Star className="h-5 w-5 fill-amber-300 text-amber-300" />
                              )}
                              {tier.collectionName}
                            </CardTitle>
                            <Badge variant="outline" className="font-mono text-xs">
                              {tier.score === 10
                                ? "10.000 – 100.000"
                                : `${tier.score}.000 – ${tier.score}.999`}
                            </Badge>
                            <Badge variant="secondary" className="text-xs">
                              {total} {total === 1 ? "entry" : "entries"}
                            </Badge>
                            <Badge
                              variant={tier.progress.isCompleted ? "success" : "outline"}
                              className="text-xs"
                            >
                              {tier.progress.percent}% sorted
                            </Badge>
                          </div>
                          {tier.score === 10 ? (
                            <CardDescription className="text-xs">
                              Masterpiece tier: ranked from 10.000 (floor) up to 100.000 (#1
                              all-time).
                            </CardDescription>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Button asChild size="sm" data-testid={`sort-tier-${tier.score}`}>
                            <Link href={`/collections/${tier.collectionId}/sort`}>
                              <Swords className="h-4 w-4" />
                              {tier.progress.isCompleted
                                ? `Re-sort Rated ${tier.score}`
                                : tier.progress.completed > 0
                                  ? `Resume Sorting (${tier.progress.percent}%)`
                                  : `Sort Rated ${tier.score}`}
                            </Link>
                          </Button>
                          <Button asChild variant="outline" size="sm">
                            <Link href={`/collections/${tier.collectionId}/constellation`}>
                              <Sparkles className="h-4 w-4" />
                              Constellation
                            </Link>
                          </Button>
                          <Button asChild variant="ghost" size="sm">
                            <Link href={`/collections/${tier.collectionId}`}>
                              <ListOrdered className="h-4 w-4" />
                              Details
                            </Link>
                          </Button>
                        </div>
                      </div>

                      <div className="pt-2">
                        <Progress value={tier.progress.percent} />
                      </div>
                    </CardHeader>

                    <CardContent className="space-y-2.5">
                      {/* Top 5 (+ any uncollapsed batches of 10) */}
                      {topSlice.map((item) => (
                        <RankedEntryRow
                          key={item.collectionItemId}
                          item={item}
                          tierScore={tier.score}
                          globalIndex={offset + item.tierRank}
                          japaneseTitleMode={japaneseTitleMode}
                        />
                      ))}

                      {/* Uncollapse Middle Batch Control */}
                      {hiddenRemaining > 0 ? (
                        <div className="flex flex-wrap items-center justify-center gap-3 py-2">
                          <div className="h-px flex-1 bg-border/70" />
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            data-testid={`uncollapse-tier-${tier.score}`}
                            onClick={() => handleUncollapse(tier.score, middleTotal)}
                          >
                            <ChevronDown className="h-4 w-4" />
                            Show {nextBatchSize} more ({hiddenRemaining} hidden)
                          </Button>
                          {revealedMiddle > 0 ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleCollapse(tier.score)}
                            >
                              <ChevronUp className="h-4 w-4" />
                              Collapse
                            </Button>
                          ) : null}
                          <div className="h-px flex-1 bg-border/70" />
                        </div>
                      ) : canCollapse && revealedMiddle > 0 ? (
                        <div className="flex justify-center pt-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleCollapse(tier.score)}
                          >
                            <ChevronUp className="h-4 w-4" />
                            Collapse back to Top 5 & Bottom 3
                          </Button>
                        </div>
                      ) : null}

                      {/* Bottom 3 entries */}
                      {bottomSlice.map((item) => (
                        <RankedEntryRow
                          key={item.collectionItemId}
                          item={item}
                          tierScore={tier.score}
                          globalIndex={offset + item.tierRank}
                          japaneseTitleMode={japaneseTitleMode}
                        />
                      ))}
                    </CardContent>
                  </Card>
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
