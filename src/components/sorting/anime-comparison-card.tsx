"use client";

import { useSyncExternalStore } from "react";
import Image from "next/image";
import { motion } from "framer-motion";
import { BookOpen, Calendar, Clock, Film, GitBranch, Info, Layers, Star, Tv } from "lucide-react";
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
  isSwipeTarget?: boolean;
  isFocused?: boolean;
  floatAnimation?: boolean;
  onSelect: (animeEntryId: string) => void;
  onInspect?: (anime: AnimeCardDTO, side: "left" | "right") => void;
  shouldSuppressClick?: () => boolean;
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
          <span className="absolute left-1 top-1 h-2 w-2 rotate-45 border-2 border-black bg-[#FFE600] md:h-2.5 md:w-2.5" />
          <span className="absolute right-1 top-1 h-2 w-2 rotate-45 border-2 border-black bg-[#FFE600] md:h-2.5 md:w-2.5" />
          <span className="absolute bottom-1 left-1 h-2 w-2 rotate-45 border-2 border-black bg-[#FFE600] md:h-2.5 md:w-2.5" />
          <span className="absolute bottom-1 right-1 h-2 w-2 rotate-45 border-2 border-black bg-[#FFE600] md:h-2.5 md:w-2.5" />
        </div>
      );
    case "ascendant":
      return (
        <div className="pointer-events-none absolute inset-0 z-20">
          <span className="absolute left-1 top-1 h-3 w-3 border-l-[3px] border-t-[3px] border-black" />
          <span className="absolute right-1 top-1 h-3 w-3 border-r-[3px] border-t-[3px] border-black" />
          <span className="absolute bottom-1 left-1 h-3 w-3 border-b-[3px] border-l-[3px] border-black" />
          <span className="absolute bottom-1 right-1 h-3 w-3 border-b-[3px] border-r-[3px] border-black" />
        </div>
      );
    case "contender":
      return (
        <div className="pointer-events-none absolute inset-0 z-20">
          <span className="absolute left-1 top-1 h-2 w-2 border-2 border-black bg-[#FF2E93] md:h-2.5 md:w-2.5" />
          <span className="absolute right-1 top-1 h-2 w-2 border-2 border-black bg-[#00F0FF] md:h-2.5 md:w-2.5" />
          <span className="absolute bottom-1 left-1 h-2 w-2 border-2 border-black bg-[#00F0FF] md:h-2.5 md:w-2.5" />
          <span className="absolute bottom-1 right-1 h-2 w-2 border-2 border-black bg-[#FF2E93] md:h-2.5 md:w-2.5" />
        </div>
      );
    case "eclipse":
      return (
        <div className="pointer-events-none absolute inset-0 z-20">
          <span className="absolute left-1.5 top-1.5 h-1.5 w-3.5 border border-black bg-[#00F0FF] md:h-2 md:w-4 md:border-2" />
          <span className="absolute bottom-1.5 right-1.5 h-1.5 w-3.5 border border-black bg-[#00F0FF] md:h-2 md:w-4 md:border-2" />
        </div>
      );
    case "underdog":
      return (
        <div className="pointer-events-none absolute inset-0 z-20">
          <svg className="absolute left-0 top-0 h-3.5 w-3.5 text-black md:h-4 md:w-4" viewBox="0 0 16 16" fill="currentColor">
            <polygon points="0,0 14,0 0,14" />
          </svg>
          <svg className="absolute bottom-0 right-0 h-3.5 w-3.5 rotate-180 text-black md:h-4 md:w-4" viewBox="0 0 16 16" fill="currentColor">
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
          <span className="absolute right-1 top-1 h-2 w-2 rotate-45 border-2 border-black bg-white" />
          <span className="absolute bottom-1 left-1 h-2 w-2 rotate-45 border-2 border-black bg-white" />
        </div>
      );
  }
}

const MOBILE_MEDIA_QUERY = "(max-width: 767px)";

function subscribeMobileViewport(onStoreChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mql = window.matchMedia(MOBILE_MEDIA_QUERY);
  mql.addEventListener("change", onStoreChange);
  return () => mql.removeEventListener("change", onStoreChange);
}

function getMobileViewportSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(MOBILE_MEDIA_QUERY).matches;
}

function getServerMobileViewportSnapshot(): boolean {
  return false;
}

export function AnimeComparisonCard({
  anime,
  side,
  disabled,
  japaneseTitleMode = "kanji",
  displayFields = DEFAULT_USER_PREFERENCES.cardFields,
  strengthTier = side === "left" ? "prism-left" : "prism-right",
  isWinnerFlash = false,
  isSwipeTarget = false,
  isFocused = false,
  floatAnimation = true,
  onSelect,
  onInspect,
  shouldSuppressClick,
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
  const showBadgesRow =
    (displayFields.showStudios && anime.studios.length > 0) ||
    (displayFields.showGenres && anime.genres.length > 0);

  const isMobileViewport = useSyncExternalStore(
    subscribeMobileViewport,
    getMobileViewportSnapshot,
    getServerMobileViewportSnapshot
  );

  function handleCardClick() {
    if (shouldSuppressClick?.()) {
      return;
    }
    if (getMobileViewportSnapshot() && onInspect) {
      onInspect(anime, side);
      return;
    }
    onSelect(anime.id);
  }

  const floatClass =
    floatAnimation && !isSwipeTarget && !isWinnerFlash && !isFocused
      ? side === "left"
        ? "zine-card-float-left"
        : "zine-card-float-right"
      : "";

  return (
    <motion.div
      className="group relative w-full min-w-0 max-w-full"
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.16, ease: "easeOut" }}
    >
      {/* Strictly width-constrained stationary hit-target button (valid HTML: no nested buttons) */}
      <button
        type="button"
        disabled={disabled}
        onClick={handleCardClick}
        aria-label={
          isMobileViewport && onInspect
            ? `Inspect details for ${anime.titleEn}`
            : `Pick ${anime.titleEn}`
        }
        data-testid={`card-${side}`}
        data-anime-id={anime.id}
        data-anime-title={anime.titleEn}
        data-strength-tier={strengthTier}
        className="absolute inset-0 z-10 block h-full w-full rounded-[2px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 focus-visible:ring-offset-[#F4F0EA] disabled:pointer-events-none cursor-pointer"
      />

      {/* Floating visual Neo-Brutalist card frame (pointer-events-none so clicks hit stationary button underneath) */}
      <div
        data-testid={`card-${side}-frame`}
        className={`${
          isWinnerFlash || isSwipeTarget
            ? "border-[3px] border-black bg-[#A3E635] shadow-[4px_4px_0px_#000000] md:shadow-[6px_6px_0px_#000000] -translate-y-1.5 scale-[1.02]"
            : isFocused
              ? `${frameClass} -translate-y-1 scale-[1.01]`
              : `${frameClass} ${floatClass}`
        } ${disabled ? "opacity-60" : ""} pointer-events-none relative z-20 flex w-full min-w-0 max-w-full flex-col rounded-[2px] p-[3px] transition-transform duration-100 group-hover:-translate-x-[2px] group-hover:-translate-y-[2px] group-active:translate-x-[3px] group-active:translate-y-[3px] md:p-[5px]`}
      >
        <div className="relative flex w-full min-w-0 max-w-full flex-col overflow-hidden rounded-[1px] border-2 border-black bg-white">
          <CardCornerStamps tier={strengthTier} />

          {/* Swipe / Winner Acid Lime Overlay Stamp */}
          {isWinnerFlash || isSwipeTarget ? (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#A3E635]/35">
              <span className="-rotate-6 border-[3px] border-black bg-[#A3E635] px-2 py-1 font-display text-[11px] uppercase tracking-wider text-black shadow-[3px_3px_0px_#000000] md:px-4 md:py-1.5 md:text-lg">
                {isWinnerFlash ? "PICKED!" : side === "left" ? "← PICK" : "PICK →"}
              </span>
            </div>
          ) : null}

          {/* Poster: capped cleanly to 32dvh on mobile so both cards never eclipse the viewport */}
          <div className="relative aspect-[2/3] max-h-[32dvh] w-full shrink-0 overflow-hidden border-b-2 border-black bg-[#F4F0EA] zine-halftone sm:max-h-[36dvh] md:max-h-[400px] md:border-b-[3px]">
            {/* Desktop Keycap Pill */}
            <div className="hidden md:flex absolute left-2 top-2 z-10 items-center gap-1 rounded-[2px] border-2 border-black bg-[#FFE600] px-2 py-0.5 font-mono text-xs font-bold uppercase text-black shadow-[2px_2px_0px_#000000]">
              <kbd className="font-mono font-bold">[{keyHint}]</kbd>
              <span>Pick</span>
            </div>

            {/* MAL Community Score Pill */}
            {displayFields.showMalScore ? (
              <div
                className="absolute right-1 top-1 z-10 flex items-center gap-0.5 rounded-[2px] border border-black bg-white px-1 py-0.5 font-mono text-[9px] font-bold text-black shadow-[1px_1px_0px_#000000] md:right-2 md:top-2 md:gap-1 md:border-2 md:px-2 md:text-xs md:shadow-[2px_2px_0px_#000000]"
                data-testid={`card-${side}-mal-score`}
              >
                <Star className="h-2.5 w-2.5 fill-[#FFE600] text-black md:h-3.5 md:w-3.5" />
                <span>{malCommunityScore}</span>
              </div>
            ) : null}

            {/* Mobile Tap-to-Focus cue */}
            {onInspect ? (
              <div className="absolute bottom-1 left-1 z-10 inline-flex items-center gap-0.5 rounded-[2px] border border-black bg-white/95 px-1 py-0.5 font-mono text-[8px] font-bold uppercase text-black md:hidden">
                <Info className="h-2.5 w-2.5 shrink-0" />
                <span>Details</span>
              </div>
            ) : null}

            {anime.posterUrl ? (
              <Image
                key={anime.posterUrl}
                src={anime.posterUrl}
                alt={anime.titleEn}
                fill
                unoptimized
                sizes="(max-width: 768px) 44vw, 420px"
                className="object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                priority
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center md:p-4">
                <Film className="h-6 w-6 text-black md:h-10 md:w-10" />
                <p className="line-clamp-3 break-words font-display text-[10px] uppercase leading-tight text-black md:text-sm">
                  {anime.titleEn}
                </p>
              </div>
            )}
          </div>

          {/* Details Block: strictly min-w-0 + break-words so long titles NEVER stretch width */}
          <div className="relative flex w-full min-w-0 max-w-full flex-col justify-between gap-1.5 overflow-hidden p-1.5 sm:p-2 md:gap-3 md:p-4">
            <div className="min-w-0 max-w-full space-y-0.5 md:space-y-1">
              <h2
                className="line-clamp-2 break-words font-sans text-[11px] font-extrabold leading-tight tracking-tight text-black group-hover:underline decoration-2 underline-offset-2 sm:text-xs md:text-xl"
                data-testid={`card-${side}-title-en`}
              >
                {anime.titleEn}
              </h2>
              {displayFields.showJapaneseTitle ? (
                <p
                  className="truncate font-sans text-[9px] font-medium text-[#3F3F46] sm:text-[10px] md:text-sm"
                  data-testid={`card-${side}-title-ja`}
                >
                  {japaneseTitle}
                </p>
              ) : null}
              {displayFields.showRelation && anime.relationSummary ? (
                <p
                  className="inline-flex max-w-full items-center gap-1 truncate rounded-[2px] border border-black bg-[#F4F0EA] px-1 py-0.5 font-mono text-[8px] font-bold text-black sm:text-[9px] md:px-1.5 md:text-[11px]"
                  data-testid={`card-${side}-relation`}
                  title={anime.relationSummary}
                >
                  <GitBranch className="h-2.5 w-2.5 shrink-0 md:h-3 md:w-3" />
                  <span className="truncate">{anime.relationSummary}</span>
                </p>
              ) : null}
            </div>

            {/* Season & Compact Metadata */}
            <div className="min-w-0 max-w-full space-y-1 border-t-2 border-black pt-1 md:space-y-2.5 md:pt-2.5">
              <div className="flex min-w-0 flex-wrap items-center gap-1 md:gap-1.5 md:pr-9">
                {displayFields.showSeason ? (
                  <span
                    className="inline-flex max-w-full items-center gap-0.5 truncate rounded-[2px] border border-black bg-[#00F0FF] px-1 py-0.5 font-mono text-[8px] font-bold uppercase text-black sm:text-[9px] md:border-2 md:px-1.5 md:text-xs"
                    data-testid={`card-${side}-season`}
                  >
                    <Calendar className="h-2.5 w-2.5 shrink-0 md:h-3 md:w-3" />
                    <span className="truncate">{seasonLabel}</span>
                  </span>
                ) : null}

                {showRuntimeItem ? (
                  <span
                    className="inline-flex max-w-full items-center gap-0.5 truncate rounded-[2px] border border-black bg-[#A3E635] px-1 py-0.5 font-mono text-[8px] font-bold uppercase text-black sm:text-[9px] md:px-1.5 md:text-[11px]"
                    data-testid={`card-${side}-runtime`}
                  >
                    <Clock className="h-2.5 w-2.5 shrink-0 md:h-3 md:w-3" />
                    <span className="truncate">{runtimeLabel}</span>
                  </span>
                ) : null}

                {displayFields.showMediaType ? (
                  <span
                    className="hidden md:inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#F4F0EA] px-1.5 py-0.5 font-mono text-[11px] font-bold uppercase text-black"
                    data-testid={`card-${side}-media-type`}
                  >
                    <Tv className="h-3 w-3 shrink-0" />
                    <span>{mediaTypeLabel}</span>
                  </span>
                ) : null}
                {displayFields.showSource ? (
                  <span
                    className="hidden md:inline-flex items-center gap-1 rounded-[2px] border border-black bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold uppercase text-black"
                    data-testid={`card-${side}-source`}
                  >
                    <BookOpen className="h-3 w-3 shrink-0" />
                    <span>{sourceLabel}</span>
                  </span>
                ) : null}
                {showEpisodesItem ? (
                  <span
                    className="hidden md:inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#FFE600] px-1.5 py-0.5 font-mono text-[11px] font-bold uppercase text-black"
                    data-testid={`card-${side}-episodes`}
                  >
                    <Layers className="h-3 w-3 shrink-0" />
                    <span>{episodeCountLabel}</span>
                  </span>
                ) : null}
              </div>

              {showBadgesRow ? (
                <div className="hidden flex-wrap gap-1.5 md:flex md:pr-9">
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

            {/* Desktop Details button lives INSIDE the floating card frame so it moves in lockstep */}
            {onInspect ? (
              <button
                type="button"
                disabled={disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  onInspect(anime, side);
                }}
                aria-label={`Inspect ${anime.titleEn}`}
                data-testid={`card-${side}-inspect`}
                className="pointer-events-auto hidden md:flex absolute bottom-3 right-3 z-30 h-7 w-7 items-center justify-center rounded-[2px] border-2 border-black bg-white text-black shadow-[2px_2px_0px_#000000] hover:bg-[#00F0FF] cursor-pointer disabled:pointer-events-none"
              >
                <Info className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
