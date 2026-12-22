"use client";

import Image from "next/image";
import Link from "next/link";
import {
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  Clock,
  Crown,
  Film,
  Flame,
  Infinity as InfinityIcon,
  Layers,
  Scale,
  Sparkles,
  Star,
  Swords,
  Tag,
  TrendingUp,
  Trophy,
  Tv,
  User,
  Users,
  Zap,
} from "lucide-react";
import {
  formatMediaType,
  formatSource,
  formatTotalRuntime,
} from "@/components/sorting/anime-comparison-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { CategoryStat, ProfileStatsSummary } from "@/core/sorting";
import { getJapaneseSubtitle, useJapaneseTitleMode } from "@/hooks/use-japanese-title-mode";

interface ProfileStatsViewProps {
  username: string;
  avatarUrl: string | null;
  excludeHentai: boolean;
  stats: ProfileStatsSummary;
}

const PERSONA_STYLE: Record<
  ProfileStatsSummary["persona"]["accent"],
  { border: string; pill: string; glow: string }
> = {
  amber: {
    border: "border-amber-400/45",
    pill: "border-amber-300/60 bg-amber-400/15 text-amber-200",
    glow: "from-amber-500/15 via-card to-card",
  },
  cyan: {
    border: "border-cyan-400/45",
    pill: "border-cyan-300/60 bg-cyan-400/15 text-cyan-200",
    glow: "from-cyan-500/15 via-card to-card",
  },
  fuchsia: {
    border: "border-fuchsia-400/45",
    pill: "border-fuchsia-300/60 bg-fuchsia-400/15 text-fuchsia-200",
    glow: "from-fuchsia-500/15 via-card to-card",
  },
  emerald: {
    border: "border-emerald-400/45",
    pill: "border-emerald-300/60 bg-emerald-400/15 text-emerald-200",
    glow: "from-emerald-500/15 via-card to-card",
  },
  rose: {
    border: "border-rose-400/45",
    pill: "border-rose-300/60 bg-rose-400/15 text-rose-200",
    glow: "from-rose-500/15 via-card to-card",
  },
};

function formatMinutesShort(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function CategoryBarList({
  items,
  formatLabel = (k) => k,
  accentClass = "bg-primary",
  emptyText = "Make pairwise comparisons to populate this breakdown.",
}: {
  items: readonly CategoryStat[];
  formatLabel?: (key: string) => string;
  accentClass?: string;
  emptyText?: string;
}) {
  if (items.length === 0) {
    return <p className="text-xs text-muted-foreground">{emptyText}</p>;
  }

  const maxWins = Math.max(1, ...items.map((item) => item.wins));

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const barWidth =
          item.wins > 0 ? Math.max(8, Math.round((item.wins / maxWins) * 100)) : 0;
        return (
          <div key={item.key} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate font-semibold text-foreground">
                  {formatLabel(item.key)}
                </span>
                <span className="shrink-0 text-[11px] text-muted-foreground">
                  ({item.entryCount} {item.entryCount === 1 ? "title" : "titles"})
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2 font-mono text-[11px]">
                <span className="text-foreground">
                  {item.wins}W–{item.losses}L
                </span>
                <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                  {item.winRate}% win
                </Badge>
              </div>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-secondary/70">
              <div
                className={`h-full rounded-full transition-all ${accentClass}`}
                style={{ width: `${barWidth}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ProfileStatsView({
  username,
  avatarUrl,
  excludeHentai,
  stats,
}: ProfileStatsViewProps) {
  const { mode: japaneseTitleMode } = useJapaneseTitleMode();
  const personaTheme = PERSONA_STYLE[stats.persona.accent];

  return (
    <div className="space-y-8" data-testid="profile-page">
      {/* Hero Profile Banner + Dynamic Taste Persona */}
      <section
        className={`relative overflow-hidden rounded-3xl border ${personaTheme.border} bg-gradient-to-br ${personaTheme.glow} p-6 shadow-xl sm:p-8`}
      >
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-5">
            <div className="card-frame-sovereign rounded-full p-[3px]">
              <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary">
                {avatarUrl ? (
                  <Image
                    src={avatarUrl}
                    alt={username}
                    fill
                    unoptimized
                    sizes="80px"
                    className="object-cover"
                  />
                ) : (
                  <User className="h-8 w-8 text-muted-foreground" />
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  {username}
                </h1>
                <Badge
                  variant="outline"
                  className={`gap-1.5 text-xs font-semibold ${personaTheme.pill}`}
                  data-testid="profile-persona"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {stats.persona.title}
                </Badge>
                {excludeHentai ? (
                  <Badge variant="secondary" className="text-[11px]">
                    Hentai Filtered
                  </Badge>
                ) : null}
              </div>
              <p className="max-w-xl text-sm text-muted-foreground">{stats.persona.tagline}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button asChild size="sm">
              <Link href="/">
                <InfinityIcon className="h-4 w-4" />
                Keep Sorting
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/rankings">
                <Trophy className="h-4 w-4" />
                Global Rankings
              </Link>
            </Button>
          </div>
        </div>

        {/* 4 Headline KPI Tiles */}
        <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-border/70 bg-background/60 p-4 backdrop-blur-sm">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Unique Entries Compared</span>
              <Users className="h-4 w-4 text-cyan-300" />
            </div>
            <p className="mt-1.5 font-mono text-2xl font-bold text-foreground">
              {stats.uniqueComparedPercent}%
            </p>
            <p className="text-xs text-muted-foreground">
              {stats.uniqueComparedEntries} of {stats.totalEntries} anime
            </p>
            <Progress value={stats.uniqueComparedPercent} className="mt-2 h-1.5" />
          </div>

          <div className="rounded-2xl border border-border/70 bg-background/60 p-4 backdrop-blur-sm">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Pairwise Decisions Made</span>
              <Swords className="h-4 w-4 text-primary" />
            </div>
            <p className="mt-1.5 font-mono text-2xl font-bold text-foreground">
              {stats.totalComparisons.toLocaleString()}
            </p>
            <p className="text-xs text-muted-foreground">
              {stats.overallCompletionPercent}% of {stats.totalPossiblePairs.toLocaleString()} tier
              pairs
            </p>
            <Progress value={stats.overallCompletionPercent} className="mt-2 h-1.5" />
          </div>

          <div className="rounded-2xl border border-border/70 bg-background/60 p-4 backdrop-blur-sm">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>MAL Consensus vs Hot Takes</span>
              <Scale className="h-4 w-4 text-fuchsia-300" />
            </div>
            <p className="mt-1.5 font-mono text-2xl font-bold text-foreground">
              {stats.contrarian.evaluatedComparisons > 0
                ? `${stats.contrarian.contrarianPercent}%`
                : "—"}
            </p>
            <p className="text-xs text-muted-foreground">
              {stats.contrarian.evaluatedComparisons > 0
                ? `${stats.contrarian.contrarianWins} upsets • ${stats.contrarian.consensusPercent}% consensus`
                : "Pick matchups to measure hot takes"}
            </p>
          </div>

          <div className="rounded-2xl border border-border/70 bg-background/60 p-4 backdrop-blur-sm">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Library Watch Volume</span>
              <Clock className="h-4 w-4 text-amber-300" />
            </div>
            <p className="mt-1.5 font-mono text-2xl font-bold text-foreground">
              {stats.totalLibraryHours.toLocaleString()}h
            </p>
            <p className="text-xs text-muted-foreground">
              {stats.totalComparedHours.toLocaleString()}h compared so far
            </p>
          </div>
        </div>
      </section>

      {/* Hall of Fame: Top Chosen Cards + Undefeated Champions */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Crown className="h-5 w-5 text-amber-300" />
              Most Chosen Cards (Hall of Fame)
            </CardTitle>
            <CardDescription>
              Your highest-winning anime cards across all pairwise battles.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {stats.topChosenCards.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                No comparisons recorded yet. Jump into Endless Mode to crown your top cards!
              </div>
            ) : (
              <div className="space-y-2.5">
                {stats.topChosenCards.map((entry, index) => (
                  <div
                    key={entry.anime.id}
                    className="flex items-center gap-3 rounded-xl border border-border/70 bg-background/50 p-2.5 transition-colors hover:border-primary/40"
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                        index === 0
                          ? "bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/50"
                          : index === 1
                            ? "bg-slate-300/20 text-slate-200"
                            : index === 2
                              ? "bg-orange-400/20 text-orange-200"
                              : "bg-secondary text-muted-foreground"
                      }`}
                    >
                      #{index + 1}
                    </span>

                    <div className="relative h-12 w-9 shrink-0 overflow-hidden rounded border border-border bg-secondary">
                      {entry.anime.posterUrl ? (
                        <Image
                          src={entry.anime.posterUrl}
                          alt={entry.anime.titleEn}
                          fill
                          unoptimized
                          sizes="36px"
                          className="object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Film className="h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {entry.anime.titleEn}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {getJapaneseSubtitle(entry.anime, japaneseTitleMode)} • Rated{" "}
                        {entry.anime.malScore}
                        {formatTotalRuntime(
                          entry.anime.averageEpisodeDuration,
                          entry.anime.numEpisodes
                        )
                          ? ` • ${formatTotalRuntime(entry.anime.averageEpisodeDuration, entry.anime.numEpisodes)}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant="secondary" className="font-mono text-xs">
                        {entry.wins}W–{entry.losses}L
                      </Badge>
                      <Badge
                        variant="outline"
                        className="border-emerald-400/40 bg-emerald-400/10 font-mono text-xs text-emerald-200"
                      >
                        {entry.winRate}%
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Giant Slayers (Biggest Upsets) & Undefeated Streak */}
        <div className="space-y-6 lg:col-span-5">
          <Card className="border-rose-400/30">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Flame className="h-4 w-4 text-rose-400" />
                Biggest Giant Slayers (Hot Takes)
              </CardTitle>
              <CardDescription>
                Matchups where you picked a lower MAL-rated underdog over a higher-rated heavyweight.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {stats.contrarian.biggestUpsets.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No MAL score upsets recorded yet — your picks have matched community ratings so
                  far.
                </p>
              ) : (
                stats.contrarian.biggestUpsets.map((upset, idx) => (
                  <div
                    key={`${upset.winner.id}-${upset.loser.id}-${idx}`}
                    className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-foreground">
                        {upset.winner.titleEn}
                      </span>
                      <Badge
                        variant="outline"
                        className="shrink-0 border-rose-400/50 bg-rose-500/15 font-mono text-[10px] text-rose-200"
                      >
                        +{upset.upsetMargin.toFixed(2)} upset
                      </Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      MAL <span className="text-amber-200">{upset.winnerMeanScore.toFixed(2)}</span>{" "}
                      beat <span className="text-foreground">{upset.loser.titleEn}</span> (MAL{" "}
                      <span className="text-amber-200">{upset.loserMeanScore.toFixed(2)}</span>)
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="border-emerald-400/30">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Zap className="h-4 w-4 text-emerald-300" />
                Undefeated Champions (2+ Wins, 0 Losses)
              </CardTitle>
            </CardHeader>
            <CardContent>
              {stats.undefeatedCards.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No anime has achieved an undefeated 2+ win streak yet.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {stats.undefeatedCards.map((card) => (
                    <Badge
                      key={card.anime.id}
                      variant="outline"
                      className="gap-1.5 border-emerald-400/40 bg-emerald-400/10 py-1 text-xs text-emerald-200"
                    >
                      <Award className="h-3.5 w-3.5" />
                      <span>{card.anime.titleEn}</span>
                      <span className="font-mono opacity-80">({card.wins}–0)</span>
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Years, Eras, & Seasons */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Calendar className="h-4 w-4 text-primary" />
              Top Favorite Years
            </CardTitle>
            <CardDescription>Release years winning the most head-to-head picks.</CardDescription>
          </CardHeader>
          <CardContent>
            <CategoryBarList items={stats.topYears} accentClass="bg-amber-400" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4 text-primary" />
              Release Era Affinity
            </CardTitle>
            <CardDescription>Win rate across anime decades from Pre-2000s to 2020s.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <CategoryBarList items={stats.eraBreakdown} accentClass="bg-cyan-400" />

            <div className="border-t border-border/60 pt-4">
              <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Seasonal Bias
              </p>
              <div className="grid grid-cols-2 gap-2">
                {stats.seasonAffinity.map((season) => (
                  <div
                    key={season.key}
                    className="rounded-xl border border-border/70 bg-background/50 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-foreground">{season.key}</span>
                      <span className="font-mono text-primary">{season.winRate}%</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {season.wins}W–{season.losses}L ({season.entryCount} titles)
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock className="h-4 w-4 text-primary" />
              Runtime & Length Taste
            </CardTitle>
            <CardDescription>
              Do you favor quick movies and 1-cour sprints or sprawling multi-cour epics?
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {stats.lengthProfile.avgWinnerRuntimeMinutes != null &&
            stats.lengthProfile.avgLoserRuntimeMinutes != null ? (
              <div className="rounded-xl border border-primary/30 bg-primary/10 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Avg Winning Runtime</span>
                  <span className="font-mono font-bold text-foreground">
                    {formatMinutesShort(stats.lengthProfile.avgWinnerRuntimeMinutes)}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-muted-foreground">Avg Losing Runtime</span>
                  <span className="font-mono text-muted-foreground">
                    {formatMinutesShort(stats.lengthProfile.avgLoserRuntimeMinutes)}
                  </span>
                </div>
                {stats.lengthProfile.runtimeDiffMinutes != null ? (
                  <p className="mt-2 border-t border-primary/20 pt-2 text-[11px] text-primary-foreground/90">
                    {stats.lengthProfile.runtimeDiffMinutes > 15
                      ? `Winners run ~${formatMinutesShort(stats.lengthProfile.runtimeDiffMinutes)} longer on average.`
                      : stats.lengthProfile.runtimeDiffMinutes < -15
                        ? `Winners run ~${formatMinutesShort(Math.abs(stats.lengthProfile.runtimeDiffMinutes))} shorter on average.`
                        : "Balanced taste — runtime doesn't heavily sway your picks."}
                  </p>
                ) : null}
              </div>
            ) : null}

            <CategoryBarList items={stats.lengthProfile.buckets} accentClass="bg-fuchsia-400" />
          </CardContent>
        </Card>
      </div>

      {/* Media Types, Adapted Sources, Studios, Genres */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Tv className="h-4 w-4 text-primary" />
              Most Chosen Media Types
            </CardTitle>
            <CardDescription>TV series, movies, OVAs, ONAs, and specials ranked by wins.</CardDescription>
          </CardHeader>
          <CardContent>
            <CategoryBarList
              items={stats.mediaTypeStats}
              formatLabel={(k) => formatMediaType(k)}
              accentClass="bg-blue-400"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BookOpen className="h-4 w-4 text-primary" />
              Most Chosen Adapted Sources
            </CardTitle>
            <CardDescription>Original anime vs Manga, Light Novels, Visual Novels & more.</CardDescription>
          </CardHeader>
          <CardContent>
            <CategoryBarList
              items={stats.sourceStats}
              formatLabel={(k) => formatSource(k)}
              accentClass="bg-emerald-400"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Layers className="h-4 w-4 text-primary" />
              Top Favorite Studios
            </CardTitle>
            <CardDescription>Animation studios with the most pairwise victories.</CardDescription>
          </CardHeader>
          <CardContent>
            <CategoryBarList items={stats.topStudios} accentClass="bg-indigo-400" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Tag className="h-4 w-4 text-primary" />
              Top Favorite Genres & Themes
            </CardTitle>
            <CardDescription>Genres that dominate your pairwise wins.</CardDescription>
          </CardHeader>
          <CardContent>
            <CategoryBarList items={stats.topGenres} accentClass="bg-rose-400" />
          </CardContent>
        </Card>
      </div>

      {/* Rating Tier Coverage Matrix */}
      {stats.tierSummaries.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-4 w-4 text-primary" />
              Rating Tier Coverage Matrix
            </CardTitle>
            <CardDescription>
              Unique entries compared and total pairwise completion across every Rated N tier.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {stats.tierSummaries.map((tier) => (
              <Link
                key={tier.collectionId}
                href={`/collections/${tier.collectionId}/sort`}
                className="group rounded-xl border border-border/70 bg-background/50 p-3.5 transition-colors hover:border-primary/60 hover:bg-secondary/40"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-sm font-bold text-foreground">
                    {tier.score === 10 ? (
                      <Crown className="h-3.5 w-3.5 text-amber-300" />
                    ) : (
                      <Star className="h-3.5 w-3.5 fill-amber-300 text-amber-300" />
                    )}
                    {tier.collectionName}
                  </span>
                  <span className="font-mono text-xs text-cyan-300">
                    {tier.comparedEntryPercent}%
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {tier.comparedEntryCount}/{tier.itemCount} unique entries
                </p>
                <Progress value={tier.comparedEntryPercent} className="mt-2 h-1.5" />
                <p className="mt-1.5 font-mono text-[10px] text-muted-foreground">
                  {tier.completedPairs}/{tier.totalPairs} pairs ({tier.pairsPercent}%)
                </p>
              </Link>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
