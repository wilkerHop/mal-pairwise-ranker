"use client";

import Image from "next/image";
import { BookOpen, Calendar, Film, Star, Tv } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getJapaneseSubtitle, type JapaneseTitleMode } from "@/hooks/use-japanese-title-mode";
import {
  DEFAULT_USER_PREFERENCES,
  type CardDisplayPreferences,
} from "@/hooks/use-user-preferences";
import type { AnimeCardDTO } from "@/server/collections/service";

export type StrengthComparisonTier = "strong-favorite" | "slight-favorite" | "even" | "underdog" | "none";

interface AnimeComparisonCardProps {
  anime: AnimeCardDTO;
  side: "left" | "right";
  disabled: boolean;
  japaneseTitleMode?: JapaneseTitleMode;
  displayFields?: CardDisplayPreferences;
  strengthTier?: StrengthComparisonTier;
  onSelect: (animeEntryId: string) => void;
}

export function getStrengthBorderClass(tier: StrengthComparisonTier): string {
  switch (tier) {
    case "strong-favorite":
      return "border-2 border-amber-400/90 shadow-amber-400/25 ring-1 ring-amber-300/40";
    case "slight-favorite":
      return "border-2 border-emerald-400/75 shadow-emerald-400/20";
    case "even":
      return "border-2 border-dashed border-indigo-400/60";
    case "underdog":
      return "border border-rose-400/45 opacity-95";
    case "none":
    default:
      return "border border-border";
  }
}

export function computeStrengthComparisonTiers(
  leftScore: number,
  rightScore: number,
  leftComparisons: number,
  rightComparisons: number
): { left: StrengthComparisonTier; right: StrengthComparisonTier } {
  if (leftComparisons === 0 && rightComparisons === 0) {
    return { left: "even", right: "even" };
  }
  const effectiveLeft = leftComparisons > 0 ? leftScore : 500;
  const effectiveRight = rightComparisons > 0 ? rightScore : 500;
  const diff = effectiveLeft - effectiveRight;

  if (Math.abs(diff) < 25) {
    return { left: "even", right: "even" };
  }
  if (diff >= 120) {
    return { left: "strong-favorite", right: "underdog" };
  }
  if (diff <= -120) {
    return { left: "underdog", right: "strong-favorite" };
  }
  if (diff > 0) {
    return { left: "slight-favorite", right: "underdog" };
  }
  return { left: "underdog", right: "slight-favorite" };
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

const MEDIA_TYPE_LABELS: Record<string, string> = {
  tv: "TV",
  movie: "Movie",
  ova: "OVA",
  ona: "ONA",
  special: "Special",
  tv_special: "TV Special",
  music: "Music",
  cm: "CM",
  pv: "PV",
  unknown: "Unknown",
};

const SOURCE_LABELS: Record<string, string> = {
  original: "Original",
  manga: "Manga",
  "4_koma_manga": "4-koma Manga",
  web_manga: "Web Manga",
  digital_manga: "Digital Manga",
  novel: "Novel",
  light_novel: "Light Novel",
  web_novel: "Web Novel",
  visual_novel: "Visual Novel",
  game: "Game",
  card_game: "Card Game",
  book: "Book",
  picture_book: "Picture Book",
  radio: "Radio",
  music: "Music",
  mixed_media: "Mixed Media",
  other: "Other",
};

function toTitleCase(raw: string): string {
  return raw
    .split(/[_\s-]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

export function formatMediaType(mediaType: string | null): string {
  if (!mediaType) {
    return "Unknown";
  }
  const normalized = mediaType.trim().toLowerCase();
  return MEDIA_TYPE_LABELS[normalized] ?? toTitleCase(normalized);
}

export function formatSource(source: string | null): string {
  if (!source) {
    return "Unknown";
  }
  const normalized = source.trim().toLowerCase();
  return SOURCE_LABELS[normalized] ?? toTitleCase(normalized);
}

export function AnimeComparisonCard({
  anime,
  side,
  disabled,
  japaneseTitleMode = "kanji",
  displayFields = DEFAULT_USER_PREFERENCES.cardFields,
  strengthTier = "none",
  onSelect,
}: AnimeComparisonCardProps) {
  const keyHint = side === "left" ? "←" : "→";
  const seasonLabel = formatReleasedSeason(anime.season, anime.seasonYear);
  const mediaTypeLabel = formatMediaType(anime.mediaType);
  const sourceLabel = formatSource(anime.source);
  const japaneseTitle = getJapaneseSubtitle(anime, japaneseTitleMode);
  const malCommunityScore = anime.meanScore != null ? anime.meanScore.toFixed(2) : "N/A";
  const borderStyleClass = getStrengthBorderClass(strengthTier);
  const showMetaRow =
    displayFields.showSeason || displayFields.showMediaType || displayFields.showSource;
  const showBadgesRow =
    (displayFields.showStudios && anime.studios.length > 0) ||
    (displayFields.showGenres && anime.genres.length > 0);

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onSelect(anime.id)}
      data-testid={`card-${side}`}
      data-anime-id={anime.id}
      data-anime-title={anime.titleEn}
      data-strength-tier={strengthTier}
      className={`group relative flex h-full w-full flex-col overflow-hidden rounded-2xl bg-card text-left shadow-lg transition-all duration-200 hover:-translate-y-1 hover:border-primary hover:shadow-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60 cursor-pointer ${borderStyleClass}`}
    >
      {/* Top shortcut pill */}
      <div className="absolute left-3 top-3 z-10 flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/70 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-sm">
        <kbd className="font-mono text-primary">{keyHint}</kbd>
        <span>Pick {side === "left" ? "Left" : "Right"}</span>
      </div>

      {/* MAL Community Score badge */}
      {displayFields.showMalScore ? (
        <div
          className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-lg border border-amber-400/30 bg-black/70 px-2.5 py-1 text-xs font-semibold text-amber-300 backdrop-blur-sm"
          data-testid={`card-${side}-mal-score`}
        >
          <Star className="h-3.5 w-3.5 fill-amber-300 text-amber-300" />
          <span>MAL {malCommunityScore}</span>
        </div>
      ) : null}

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
            {displayFields.showJapaneseTitle ? (
              <p className="text-sm text-slate-400">{japaneseTitle}</p>
            ) : null}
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
          {displayFields.showJapaneseTitle ? (
            <p
              className="line-clamp-1 text-sm font-medium text-muted-foreground"
              data-testid={`card-${side}-title-ja`}
            >
              {japaneseTitle}
            </p>
          ) : null}
        </div>

        {showMetaRow || showBadgesRow ? (
          <div className="space-y-3 border-t border-border/60 pt-3">
            {showMetaRow ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm font-medium text-secondary-foreground">
                {displayFields.showSeason ? (
                  <span
                    className="inline-flex items-center gap-1.5"
                    data-testid={`card-${side}-season`}
                  >
                    <Calendar className="h-4 w-4 text-primary" />
                    <span>{seasonLabel}</span>
                  </span>
                ) : null}
                {displayFields.showMediaType ? (
                  <span
                    className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
                    data-testid={`card-${side}-media-type`}
                  >
                    <Tv className="h-3.5 w-3.5 text-primary/80" />
                    <span>{mediaTypeLabel}</span>
                  </span>
                ) : null}
                {displayFields.showSource ? (
                  <span
                    className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
                    data-testid={`card-${side}-source`}
                  >
                    <BookOpen className="h-3.5 w-3.5 text-primary/80" />
                    <span>{sourceLabel}</span>
                  </span>
                ) : null}
              </div>
            ) : null}

            {showBadgesRow ? (
              <div className="flex flex-wrap gap-1.5">
                {displayFields.showStudios
                  ? anime.studios.slice(0, 2).map((studio) => (
                      <Badge key={studio} variant="secondary" className="text-xs">
                        {studio}
                      </Badge>
                    ))
                  : null}
                {displayFields.showGenres
                  ? anime.genres.slice(0, 3).map((genre) => (
                      <Badge key={genre} variant="outline" className="text-xs font-normal">
                        {genre}
                      </Badge>
                    ))
                  : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </button>
  );
}
