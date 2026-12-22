"use client";

import Image from "next/image";
import { BookOpen, Calendar, Clock, Film, Layers, Star, Tv } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getJapaneseSubtitle, type JapaneseTitleMode } from "@/hooks/use-japanese-title-mode";
import {
  DEFAULT_USER_PREFERENCES,
  type CardDisplayPreferences,
} from "@/hooks/use-user-preferences";
import type { AnimeCardDTO } from "@/server/collections/service";
import {
  computeStrengthComparisonTiers,
  formatEpisodeCount,
  formatTotalRuntime,
  getStrengthFrameClass,
  STRENGTH_TIER_META,
  type StrengthComparisonTier,
} from "./card-display-utils";

export {
  computeStrengthComparisonTiers,
  formatEpisodeCount,
  formatTotalRuntime,
  getStrengthFrameClass,
  STRENGTH_TIER_META,
  type StrengthComparisonTier,
};

interface AnimeComparisonCardProps {
  anime: AnimeCardDTO;
  side: "left" | "right";
  disabled: boolean;
  japaneseTitleMode?: JapaneseTitleMode;
  displayFields?: CardDisplayPreferences;
  strengthTier?: StrengthComparisonTier;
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

function CardFrameOrnaments({ tier }: { tier: StrengthComparisonTier }) {
  if (tier === "none") {
    return null;
  }

  switch (tier) {
    case "sovereign":
      // Royal molten gold diamond crown gems + gilded crest bar + inner golden hairline
      return (
        <div className="pointer-events-none absolute inset-0 z-20 rounded-[15px]">
          <div className="absolute inset-[5px] rounded-[11px] border border-amber-300/35" />
          <div className="absolute left-1/2 top-0 h-[3px] w-24 -translate-x-1/2 rounded-b-full bg-gradient-to-r from-transparent via-amber-200 to-transparent shadow-[0_0_12px_#fde047]" />
          {(["left-1.5 top-1.5", "right-1.5 top-1.5", "left-1.5 bottom-1.5", "right-1.5 bottom-1.5"] as const).map(
            (pos) => (
              <span
                key={pos}
                className={`absolute ${pos} h-2.5 w-2.5 rotate-45 border border-amber-100 bg-gradient-to-br from-yellow-200 via-amber-400 to-amber-600 shadow-[0_0_8px_rgba(251,191,36,0.9)]`}
              />
            )
          )}
        </div>
      );

    case "ascendant":
      // Aurora cyber-tech L-brackets with glowing cyan nodes in all four corners
      return (
        <div className="pointer-events-none absolute inset-0 z-20 rounded-[15px]">
          <span className="absolute left-2 top-2 h-5 w-5 rounded-tl-md border-l-2 border-t-2 border-cyan-300/90 shadow-[-2px_-2px_8px_rgba(34,211,238,0.65)]" />
          <span className="absolute right-2 top-2 h-5 w-5 rounded-tr-md border-r-2 border-t-2 border-emerald-300/90 shadow-[2px_-2px_8px_rgba(52,211,153,0.65)]" />
          <span className="absolute bottom-2 left-2 h-5 w-5 rounded-bl-md border-b-2 border-l-2 border-emerald-300/90 shadow-[-2px_2px_8px_rgba(52,211,153,0.65)]" />
          <span className="absolute bottom-2 right-2 h-5 w-5 rounded-br-md border-b-2 border-r-2 border-cyan-300/90 shadow-[2px_2px_8px_rgba(34,211,238,0.65)]" />
          <div className="absolute inset-x-10 bottom-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-300/80 to-transparent" />
        </div>
      );

    case "contender":
      // Celestial amethyst curved filigree arcs + dotted inner starlight border
      return (
        <div className="pointer-events-none absolute inset-0 z-20 rounded-[15px]">
          <div className="absolute inset-[6px] rounded-[10px] border border-dotted border-fuchsia-300/45" />
          <svg
            className="absolute left-1.5 top-1.5 h-6 w-6 text-fuchsia-300/90 drop-shadow-[0_0_6px_rgba(232,121,249,0.75)]"
            viewBox="0 0 24 24"
            fill="none"
          >
            <path d="M2 14C2 7.373 7.373 2 14 2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <circle cx="5" cy="5" r="2" fill="currentColor" />
          </svg>
          <svg
            className="absolute right-1.5 top-1.5 h-6 w-6 -scale-x-100 text-purple-300/90 drop-shadow-[0_0_6px_rgba(192,132,252,0.75)]"
            viewBox="0 0 24 24"
            fill="none"
          >
            <path d="M2 14C2 7.373 7.373 2 14 2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <circle cx="5" cy="5" r="2" fill="currentColor" />
          </svg>
          <svg
            className="absolute bottom-1.5 left-1.5 h-6 w-6 -scale-y-100 text-purple-300/90 drop-shadow-[0_0_6px_rgba(192,132,252,0.75)]"
            viewBox="0 0 24 24"
            fill="none"
          >
            <path d="M2 14C2 7.373 7.373 2 14 2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <circle cx="5" cy="5" r="2" fill="currentColor" />
          </svg>
          <svg
            className="absolute bottom-1.5 right-1.5 h-6 w-6 -scale-x-100 -scale-y-100 text-fuchsia-300/90 drop-shadow-[0_0_6px_rgba(232,121,249,0.75)]"
            viewBox="0 0 24 24"
            fill="none"
          >
            <path d="M2 14C2 7.373 7.373 2 14 2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <circle cx="5" cy="5" r="2" fill="currentColor" />
          </svg>
        </div>
      );

    case "eclipse":
      // Crystalline sapphire chamfered double diagonal corner chevrons
      return (
        <div className="pointer-events-none absolute inset-0 z-20 rounded-[15px]">
          <div className="absolute inset-[5px] rounded-[11px] border border-sky-300/25" />
          <svg
            className="absolute left-1.5 top-1.5 h-6 w-6 text-sky-300/90 drop-shadow-[0_0_6px_rgba(56,189,248,0.8)]"
            viewBox="0 0 24 24"
            fill="none"
          >
            <path d="M2 12L12 2M2 18L18 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <svg
            className="absolute right-1.5 top-1.5 h-6 w-6 -scale-x-100 text-sky-300/90 drop-shadow-[0_0_6px_rgba(56,189,248,0.8)]"
            viewBox="0 0 24 24"
            fill="none"
          >
            <path d="M2 12L12 2M2 18L18 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <svg
            className="absolute bottom-1.5 left-1.5 h-6 w-6 -scale-y-100 text-sky-300/90 drop-shadow-[0_0_6px_rgba(56,189,248,0.8)]"
            viewBox="0 0 24 24"
            fill="none"
          >
            <path d="M2 12L12 2M2 18L18 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <svg
            className="absolute bottom-1.5 right-1.5 h-6 w-6 -scale-x-100 -scale-y-100 text-sky-300/90 drop-shadow-[0_0_6px_rgba(56,189,248,0.8)]"
            viewBox="0 0 24 24"
            fill="none"
          >
            <path d="M2 12L12 2M2 18L18 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </div>
      );

    case "underdog":
      // Crimson ember forged fangs + inner dashed ruby trim
      return (
        <div className="pointer-events-none absolute inset-0 z-20 rounded-[15px]">
          <div className="absolute inset-[6px] rounded-[10px] border border-dashed border-rose-400/45" />
          <svg
            className="absolute left-1.5 top-1.5 h-5 w-5 text-orange-300/90 drop-shadow-[0_0_6px_rgba(244,63,94,0.85)]"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <polygon points="1,1 14,1 1,14" />
          </svg>
          <svg
            className="absolute right-1.5 top-1.5 h-5 w-5 -scale-x-100 text-orange-300/90 drop-shadow-[0_0_6px_rgba(244,63,94,0.85)]"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <polygon points="1,1 14,1 1,14" />
          </svg>
          <svg
            className="absolute bottom-1.5 left-1.5 h-5 w-5 -scale-y-100 text-rose-400/90 drop-shadow-[0_0_6px_rgba(244,63,94,0.85)]"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <polygon points="1,1 14,1 1,14" />
          </svg>
          <svg
            className="absolute bottom-1.5 right-1.5 h-5 w-5 -scale-x-100 -scale-y-100 text-rose-400/90 drop-shadow-[0_0_6px_rgba(244,63,94,0.85)]"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <polygon points="1,1 14,1 1,14" />
          </svg>
        </div>
      );

    case "prism-left":
      // Distinct Cobalt Horizon geometric brackets
      return (
        <div className="pointer-events-none absolute inset-0 z-20 rounded-[15px]">
          <span className="absolute left-2 top-2 h-4 w-4 border-l-2 border-t-2 border-blue-300/80" />
          <span className="absolute right-2 top-2 h-4 w-4 border-r-2 border-t-2 border-indigo-300/80" />
          <span className="absolute bottom-2 left-2 h-4 w-4 border-b-2 border-l-2 border-indigo-300/80" />
          <span className="absolute bottom-2 right-2 h-4 w-4 border-b-2 border-r-2 border-blue-300/80" />
        </div>
      );

    case "prism-right":
      // Distinct Jade Mirage angled diamond corner pips + subtle inner double frame
      return (
        <div className="pointer-events-none absolute inset-0 z-20 rounded-[15px]">
          <div className="absolute inset-[5px] rounded-[11px] border border-teal-300/30" />
          {(["left-2 top-2", "right-2 top-2", "left-2 bottom-2", "right-2 bottom-2"] as const).map(
            (pos) => (
              <span
                key={pos}
                className={`absolute ${pos} h-2 w-2 rotate-45 bg-teal-300/90 shadow-[0_0_6px_rgba(45,212,191,0.85)]`}
              />
            )
          )}
        </div>
      );
  }
}

export function AnimeComparisonCard({
  anime,
  side,
  disabled,
  japaneseTitleMode = "kanji",
  displayFields = DEFAULT_USER_PREFERENCES.cardFields,
  strengthTier = side === "left" ? "prism-left" : "prism-right",
  onSelect,
}: AnimeComparisonCardProps) {
  const keyHint = side === "left" ? "←" : "→";
  const seasonLabel = formatReleasedSeason(anime.season, anime.seasonYear);
  const mediaTypeLabel = formatMediaType(anime.mediaType);
  const sourceLabel = formatSource(anime.source);
  const runtimeLabel = formatTotalRuntime(anime.averageEpisodeDuration, anime.numEpisodes);
  const episodeCountLabel = formatEpisodeCount(anime.numEpisodes);
  const japaneseTitle = getJapaneseSubtitle(anime, japaneseTitleMode);
  const malCommunityScore = anime.meanScore != null ? anime.meanScore.toFixed(2) : "N/A";
  const frameClass = getStrengthFrameClass(strengthTier);

  const showRuntimeItem = displayFields.showRuntime && runtimeLabel != null;
  const showEpisodesItem = displayFields.showEpisodes && episodeCountLabel != null;
  const showMetaRow =
    displayFields.showSeason ||
    displayFields.showMediaType ||
    displayFields.showSource ||
    showRuntimeItem ||
    showEpisodesItem;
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
      className={`${frameClass} group relative flex h-full w-full rounded-[18px] p-[3px] text-left transition-all duration-200 hover:-translate-y-1.5 hover:scale-[1.01] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60 cursor-pointer`}
    >
      <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[15px] bg-card">
        <CardFrameOrnaments tier={strengthTier} />

        {/* Top shortcut pill */}
        <div className="absolute left-3.5 top-3.5 z-10 flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/75 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-sm">
          <kbd className="font-mono text-primary">{keyHint}</kbd>
          <span>Pick {side === "left" ? "Left" : "Right"}</span>
        </div>

        {/* MAL Community Score badge */}
        {displayFields.showMalScore ? (
          <div
            className="absolute right-3.5 top-3.5 z-10 flex items-center gap-1 rounded-lg border border-amber-400/35 bg-black/75 px-2.5 py-1 text-xs font-semibold text-amber-300 backdrop-blur-sm"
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
                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-sm font-medium text-secondary-foreground">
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
                  {showEpisodesItem ? (
                    <span
                      className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
                      data-testid={`card-${side}-episodes`}
                    >
                      <Layers className="h-3.5 w-3.5 text-primary/80" />
                      <span>{episodeCountLabel}</span>
                    </span>
                  ) : null}
                  {showRuntimeItem ? (
                    <span
                      className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
                      data-testid={`card-${side}-runtime`}
                    >
                      <Clock className="h-3.5 w-3.5 text-primary/80" />
                      <span>{runtimeLabel}</span>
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
      </div>
    </button>
  );
}
