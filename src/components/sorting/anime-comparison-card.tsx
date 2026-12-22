"use client";

import Image from "next/image";
import { Calendar, Film, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { AnimeCardDTO } from "@/server/collections/service";

interface AnimeComparisonCardProps {
  anime: AnimeCardDTO;
  side: "left" | "right";
  disabled: boolean;
  onSelect: (animeEntryId: string) => void;
}

export function formatReleasedSeason(season: string | null, year: number | null): string {
  if (season && year) {
    return `${season} ${year}`;
  }
  if (year) {
    return String(year);
  }
  if (season) {
    return season;
  }
  return "Season TBA";
}

export function AnimeComparisonCard({
  anime,
  side,
  disabled,
  onSelect,
}: AnimeComparisonCardProps) {
  const keyHint = side === "left" ? "←" : "→";
  const seasonLabel = formatReleasedSeason(anime.season, anime.seasonYear);
  const malCommunityScore = anime.meanScore != null ? anime.meanScore.toFixed(2) : "N/A";

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onSelect(anime.id)}
      data-testid={`card-${side}`}
      data-anime-id={anime.id}
      data-anime-title={anime.titleEn}
      className="group relative flex h-full w-full flex-col overflow-hidden rounded-2xl border border-border bg-card text-left shadow-lg transition-all duration-200 hover:-translate-y-1 hover:border-primary hover:shadow-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60 cursor-pointer"
    >
      {/* Top shortcut pill */}
      <div className="absolute left-3 top-3 z-10 flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/70 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-sm">
        <kbd className="font-mono text-primary">{keyHint}</kbd>
        <span>Pick {side === "left" ? "Left" : "Right"}</span>
      </div>

      {/* MAL Community Score badge */}
      <div
        className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-lg border border-amber-400/30 bg-black/70 px-2.5 py-1 text-xs font-semibold text-amber-300 backdrop-blur-sm"
        data-testid={`card-${side}-mal-score`}
      >
        <Star className="h-3.5 w-3.5 fill-amber-300 text-amber-300" />
        <span>MAL {malCommunityScore}</span>
      </div>

      {/* Poster */}
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-gradient-to-br from-slate-800 via-indigo-950 to-slate-900">
        {anime.posterUrl ? (
          <Image
            key={anime.posterUrl}
            src={anime.posterUrl}
            alt={anime.titleEn}
            fill
            unoptimized
            sizes="(max-width: 768px) 100vw, 420px"
            className="object-cover transition-transform duration-300 group-hover:scale-105"
            priority
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
            <Film className="h-12 w-12 text-primary/60" />
            <p className="text-lg font-bold text-slate-200">{anime.titleEn}</p>
            <p className="text-sm text-slate-400">{anime.titleJa}</p>
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-card via-card/60 to-transparent" />
      </div>

      {/* Anime Details */}
      <div className="flex flex-1 flex-col justify-between gap-4 p-5">
        <div className="space-y-1.5">
          <h2
            className="line-clamp-2 text-xl font-bold tracking-tight text-foreground group-hover:text-primary transition-colors"
            data-testid={`card-${side}-title-en`}
          >
            {anime.titleEn}
          </h2>
          <p
            className="line-clamp-1 text-sm font-medium text-muted-foreground"
            data-testid={`card-${side}-title-ja`}
          >
            {anime.titleJa}
          </p>
        </div>

        <div className="space-y-3 border-t border-border/60 pt-3">
          <div
            className="flex items-center gap-2 text-sm font-medium text-secondary-foreground"
            data-testid={`card-${side}-season`}
          >
            <Calendar className="h-4 w-4 text-primary" />
            <span>{seasonLabel}</span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {anime.studios.slice(0, 2).map((studio) => (
              <Badge key={studio} variant="secondary" className="text-xs">
                {studio}
              </Badge>
            ))}
            {anime.genres.slice(0, 3).map((genre) => (
              <Badge key={genre} variant="outline" className="text-xs font-normal">
                {genre}
              </Badge>
            ))}
          </div>
        </div>
      </div>
    </button>
  );
}
