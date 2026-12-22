"use client";

import Image from "next/image";
import { motion } from "framer-motion";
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
  isWinnerFlash?: boolean;
  compactMobile?: boolean;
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

function CardCornerStamps({ tier }: { tier: StrengthComparisonTier }) {
  if (tier === "none") {
    return null;
  }

  switch (tier) {
    case "sovereign":
      return (
        <div className="pointer-events-none absolute inset-0 z-20">
          <span className="absolute left-1 top-1 h-2.5 w-2.5 rotate-45 border-2 border-black bg-[#FFE600]" />
          <span className="absolute right-1 top-1 h-2.5 w-2.5 rotate-45 border-2 border-black bg-[#FFE600]" />
          <span className="absolute bottom-1 left-1 h-2.5 w-2.5 rotate-45 border-2 border-black bg-[#FFE600]" />
          <span className="absolute bottom-1 right-1 h-2.5 w-2.5 rotate-45 border-2 border-black bg-[#FFE600]" />
        </div>
      );
    case "ascendant":
      return (
        <div className="pointer-events-none absolute inset-0 z-20">
          <span className="absolute left-1 top-1 h-3.5 w-3.5 border-l-[3px] border-t-[3px] border-black" />
          <span className="absolute right-1 top-1 h-3.5 w-3.5 border-r-[3px] border-t-[3px] border-black" />
          <span className="absolute bottom-1 left-1 h-3.5 w-3.5 border-b-[3px] border-l-[3px] border-black" />
          <span className="absolute bottom-1 right-1 h-3.5 w-3.5 border-b-[3px] border-r-[3px] border-black" />
        </div>
      );
    case "contender":
      return (
        <div className="pointer-events-none absolute inset-0 z-20">
          <span className="absolute left-1 top-1 h-2.5 w-2.5 border-2 border-black bg-[#FF2E93]" />
          <span className="absolute right-1 top-1 h-2.5 w-2.5 border-2 border-black bg-[#00F0FF]" />
          <span className="absolute bottom-1 left-1 h-2.5 w-2.5 border-2 border-black bg-[#00F0FF]" />
          <span className="absolute bottom-1 right-1 h-2.5 w-2.5 border-2 border-black bg-[#FF2E93]" />
        </div>
      );
    case "eclipse":
      return (
        <div className="pointer-events-none absolute inset-0 z-20">
          <span className="absolute left-1.5 top-1.5 h-2 w-4 border-2 border-black bg-[#00F0FF]" />
          <span className="absolute bottom-1.5 right-1.5 h-2 w-4 border-2 border-black bg-[#00F0FF]" />
        </div>
      );
    case "underdog":
      return (
        <div className="pointer-events-none absolute inset-0 z-20">
          <svg className="absolute left-0 top-0 h-4 w-4 text-black" viewBox="0 0 16 16" fill="currentColor">
            <polygon points="0,0 14,0 0,14" />
          </svg>
          <svg className="absolute bottom-0 right-0 h-4 w-4 rotate-180 text-black" viewBox="0 0 16 16" fill="currentColor">
            <polygon points="0,0 14,0 0,14" />
          </svg>
        </div>
      );
    case "prism-left":
      return (
        <div className="pointer-events-none absolute inset-0 z-20">
          <span className="absolute left-1 top-1 h-2 w-2 bg-black" />
          <span className="absolute bottom-1 right-1 h-2 w-2 bg-black" />
        </div>
      );
    case "prism-right":
      return (
        <div className="pointer-events-none absolute inset-0 z-20">
          <span className="absolute right-1 top-1 h-2.5 w-2.5 rotate-45 border-2 border-black bg-white" />
          <span className="absolute bottom-1 left-1 h-2.5 w-2.5 rotate-45 border-2 border-black bg-white" />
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
  isWinnerFlash = false,
  compactMobile = true,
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
    <motion.button
      type="button"
      disabled={disabled}
      onClick={() => onSelect(anime.id)}
      data-testid={`card-${side}`}
      data-anime-id={anime.id}
      data-anime-title={anime.titleEn}
      data-strength-tier={strengthTier}
      initial={{ opacity: 0, y: side === "left" ? -10 : 10, scale: 0.98 }}
      animate={
        isWinnerFlash
          ? { opacity: 1, y: 0, scale: 1.025 }
          : { opacity: 1, y: 0, scale: 1 }
      }
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.16, ease: "easeOut" }}
      className={`${
        isWinnerFlash
          ? "border-[3px] border-black bg-[#A3E635] shadow-[8px_8px_0px_#000000]"
          : frameClass
      } zine-press group relative flex h-full min-h-0 w-full rounded-[2px] p-[5px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 focus-visible:ring-offset-[#F4F0EA] disabled:pointer-events-none disabled:opacity-60 cursor-pointer`}
    >
      <div
        className={`relative flex h-full min-h-0 w-full overflow-hidden rounded-[1px] border-2 border-black bg-white ${
          compactMobile ? "flex-row md:flex-col" : "flex-col"
        }`}
      >
        <CardCornerStamps tier={strengthTier} />

        {/* Acid Lime winner flash banner */}
        {isWinnerFlash ? (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#A3E635]/40">
            <span className="-rotate-6 border-[3px] border-black bg-[#A3E635] px-4 py-1.5 font-display text-xl uppercase tracking-wider text-black shadow-[4px_4px_0px_#000000]">
              WINNER!
            </span>
          </div>
        ) : null}

        {/* Poster Panel (2:3 aspect ratio) */}
        <div
          className={`relative shrink-0 overflow-hidden bg-[#F4F0EA] zine-halftone ${
            compactMobile
              ? "h-full aspect-[2/3] border-r-[3px] border-black md:h-auto md:w-full md:aspect-[2/3] md:max-h-[420px] md:border-r-0 md:border-b-[3px]"
              : "w-full aspect-[2/3] max-h-[380px] border-b-[3px] border-black"
          }`}
        >
          {/* Desktop keycap pill */}
          <div
            className={`${
              compactMobile ? "hidden md:flex" : "flex"
            } absolute left-2.5 top-2.5 z-10 items-center gap-1.5 rounded-[2px] border-2 border-black bg-[#FFE600] px-2 py-0.5 font-mono text-xs font-bold uppercase text-black shadow-[2px_2px_0px_#000000]`}
          >
            <kbd className="font-mono font-bold">[{keyHint}]</kbd>
            <span>Pick</span>
          </div>

          {/* Desktop MAL community score badge */}
          {displayFields.showMalScore ? (
            <div
              className={`${
                compactMobile ? "hidden md:flex" : "flex"
              } absolute right-2.5 top-2.5 z-10 items-center gap-1 rounded-[2px] border-2 border-black bg-white px-2 py-0.5 font-mono text-xs font-bold text-black shadow-[2px_2px_0px_#000000]`}
              data-testid={`card-${side}-mal-score`}
            >
              <Star className="h-3.5 w-3.5 fill-[#FFE600] text-black" />
              <span>MAL {malCommunityScore}</span>
            </div>
          ) : null}

          {anime.posterUrl ? (
            <Image
              key={anime.posterUrl}
              src={anime.posterUrl}
              alt={anime.titleEn}
              fill
              unoptimized
              sizes="(max-width: 768px) 160px, 420px"
              className="object-cover transition-transform duration-200 group-hover:scale-[1.03]"
              priority
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-3 text-center">
              <Film className="h-8 w-8 text-black md:h-10 md:w-10" />
              <p className="line-clamp-3 font-display text-xs uppercase leading-tight text-black md:text-sm">
                {anime.titleEn}
              </p>
            </div>
          )}
        </div>

        {/* Details Panel */}
        <div
          className={`flex min-w-0 flex-1 flex-col justify-between overflow-hidden ${
            compactMobile ? "gap-1.5 p-2.5 md:gap-3 md:p-4" : "gap-3 p-4"
          }`}
        >
          <div className="min-w-0 space-y-1">
            {/* Compact mobile score strip */}
            {compactMobile && displayFields.showMalScore ? (
              <div className="flex items-center justify-between gap-1 md:hidden">
                <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#FFE600] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-black">
                  <Star className="h-2.5 w-2.5 fill-black text-black" />
                  MAL {malCommunityScore}
                </span>
                <span className="font-mono text-[10px] font-bold uppercase text-[#3F3F46]">
                  TAP TO PICK
                </span>
              </div>
            ) : null}

            <h2
              className={`font-sans font-extrabold tracking-tight text-black group-hover:underline decoration-2 underline-offset-2 ${
                compactMobile
                  ? "line-clamp-2 text-sm leading-snug md:text-xl md:leading-tight"
                  : "line-clamp-2 text-lg leading-tight"
              }`}
              data-testid={`card-${side}-title-en`}
            >
              {anime.titleEn}
            </h2>

            {displayFields.showJapaneseTitle ? (
              <p
                className={`truncate font-sans font-medium text-[#3F3F46] ${
                  compactMobile ? "text-[11px] md:text-sm" : "text-xs"
                }`}
                data-testid={`card-${side}-title-ja`}
              >
                {japaneseTitle}
              </p>
            ) : null}
          </div>

          {showMetaRow || showBadgesRow ? (
            <div
              className={`border-t-2 border-black ${
                compactMobile ? "space-y-1.5 pt-1.5 md:space-y-2.5 md:pt-2.5" : "space-y-2.5 pt-2.5"
              }`}
            >
              {showMetaRow ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {displayFields.showSeason ? (
                    <span
                      className="inline-flex items-center gap-1 rounded-[2px] border-2 border-black bg-[#00F0FF] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-black md:text-xs"
                      data-testid={`card-${side}-season`}
                    >
                      <Calendar className="h-3 w-3 shrink-0" />
                      <span>{seasonLabel}</span>
                    </span>
                  ) : null}
                  {displayFields.showMediaType ? (
                    <span
                      className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#F4F0EA] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-black md:text-[11px]"
                      data-testid={`card-${side}-media-type`}
                    >
                      <Tv className="h-3 w-3 shrink-0" />
                      <span>{mediaTypeLabel}</span>
                    </span>
                  ) : null}
                  {displayFields.showSource ? (
                    <span
                      className={`${
                        compactMobile ? "hidden sm:inline-flex" : "inline-flex"
                      } items-center gap-1 rounded-[2px] border border-black bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-black md:text-[11px]`}
                      data-testid={`card-${side}-source`}
                    >
                      <BookOpen className="h-3 w-3 shrink-0" />
                      <span>{sourceLabel}</span>
                    </span>
                  ) : null}
                  {showEpisodesItem ? (
                    <span
                      className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#FFE600] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-black md:text-[11px]"
                      data-testid={`card-${side}-episodes`}
                    >
                      <Layers className="h-3 w-3 shrink-0" />
                      <span>{episodeCountLabel}</span>
                    </span>
                  ) : null}
                  {showRuntimeItem ? (
                    <span
                      className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#A3E635] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-black md:text-[11px]"
                      data-testid={`card-${side}-runtime`}
                    >
                      <Clock className="h-3 w-3 shrink-0" />
                      <span>{runtimeLabel}</span>
                    </span>
                  ) : null}
                </div>
              ) : null}

              {showBadgesRow ? (
                <div className={`${compactMobile ? "hidden md:flex" : "flex"} flex-wrap gap-1.5`}>
                  {displayFields.showStudios
                    ? anime.studios.slice(0, 2).map((studio) => (
                        <Badge key={studio} variant="outline" className="text-[10px]">
                          {studio}
                        </Badge>
                      ))
                    : null}
                  {displayFields.showGenres
                    ? anime.genres.slice(0, 3).map((genre) => (
                        <Badge key={genre} variant="default" className="text-[10px]">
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
    </motion.button>
  );
}
