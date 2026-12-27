"use client";

import { useEffect } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, Calendar, Check, Clock, Film, GitBranch, Layers, Star, Tv, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getJapaneseSubtitle, type JapaneseTitleMode } from "@/hooks/use-japanese-title-mode";
import type { AnimeCardDTO } from "@/server/collections/service";
import {
  formatEpisodeCount,
  formatMediaType,
  formatReleasedSeason,
  formatSource,
  formatTotalRuntime,
} from "./anime-comparison-card";

interface AnimeDetailSheetProps {
  anime: AnimeCardDTO | null;
  side: "left" | "right" | null;
  japaneseTitleMode: JapaneseTitleMode;
  showRelation?: boolean;
  onClose: () => void;
  onPickWinner: (animeEntryId: string) => void;
}

/**
 * Centered Hovering Spotlight Focus Card:
 * When a user selects a card to focus/inspect, it glides from its side to the center
 * hovering over the other card with a slightly blurred backdrop, enlarges to display full
 * entry details, and can be picked immediately via a second tap on the card or the thumb-friendly
 * Pick Winner CTA button right underneath.
 */
export function AnimeDetailSheet({
  anime,
  side,
  japaneseTitleMode,
  showRelation = true,
  onClose,
  onPickWinner,
}: AnimeDetailSheetProps) {
  useEffect(() => {
    if (!anime) {
      return;
    }
    const animeId = anime.id;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "Enter") {
        event.preventDefault();
        onPickWinner(animeId);
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [anime, onClose, onPickWinner]);

  const runtimeLabel = anime
    ? formatTotalRuntime(anime.averageEpisodeDuration, anime.numEpisodes)
    : null;
  const episodeLabel = anime ? formatEpisodeCount(anime.numEpisodes) : null;
  const initialX = side === "left" ? -56 : side === "right" ? 56 : 0;

  return (
    <AnimatePresence>
      {anime ? (
        <motion.div
          key="anime-spotlight-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          data-testid="anime-detail-sheet"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/35 p-3 backdrop-blur-[3px] sm:p-5"
        >
          <motion.div
            key={anime.id}
            initial={{ x: initialX, scale: 0.82, opacity: 0.6 }}
            animate={{ x: 0, scale: 1, opacity: 1 }}
            exit={{ x: initialX * 0.6, scale: 0.86, opacity: 0 }}
            transition={{ type: "spring", stiffness: 360, damping: 28, mass: 0.7 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Spotlight details for ${anime.titleEn}`}
            className="flex max-h-[86dvh] w-full max-w-[336px] flex-col overflow-hidden rounded-[2px] border-[3px] border-black bg-white shadow-[8px_8px_0px_#000000] sm:max-w-[410px]"
          >
            {/* Header Strip */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b-[3px] border-black bg-[#FFE600] px-3 py-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <Badge variant={side === "left" ? "outline" : "secondary"} className="text-[10px]">
                  {side === "left" ? "LEFT" : "RIGHT"}
                </Badge>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-black">
                  <Star className="h-3 w-3 fill-black" />
                  MAL {anime.meanScore != null ? anime.meanScore.toFixed(2) : "N/A"}
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={onClose}
                aria-label="Close entry details"
                data-testid="detail-sheet-close"
                className="h-7 w-7 shrink-0"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            {/* Interactive Card Body — Second Tap Picks Immediately! */}
            <div
              role="button"
              tabIndex={0}
              data-testid="spotlight-card-tap-to-pick"
              onClick={() => {
                onPickWinner(anime.id);
                onClose();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onPickWinner(anime.id);
                  onClose();
                }
              }}
              className="group min-h-0 flex-1 cursor-pointer overflow-y-auto p-3.5 text-left transition-colors hover:bg-[#F4F0EA]/60 focus-visible:outline-none sm:p-4"
            >
              {/* Tap-Again-To-Pick Callout Ribbon */}
              <div className="mb-3 flex items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-[#A3E635] px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-black">
                <span>Tap card again to pick winner</span>
                <Check className="h-3.5 w-3.5 shrink-0 stroke-[3]" />
              </div>

              <div className="flex items-start gap-3">
                <div className="relative aspect-[2/3] w-24 shrink-0 overflow-hidden rounded-[2px] border-[3px] border-black bg-[#F4F0EA] shadow-[3px_3px_0px_#000000] sm:w-28">
                  {anime.posterUrl ? (
                    <Image
                      src={anime.posterUrl}
                      alt={anime.titleEn}
                      fill
                      unoptimized
                      sizes="112px"
                      className="object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center p-2 text-center">
                      <Film className="h-6 w-6 text-black" />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <h2
                    data-testid="detail-sheet-title-en"
                    className="break-words font-sans text-base font-extrabold leading-snug text-black sm:text-lg"
                  >
                    {anime.titleEn}
                  </h2>
                  <p
                    data-testid="detail-sheet-title-ja"
                    className="break-words text-xs font-medium text-[#3F3F46]"
                  >
                    {getJapaneseSubtitle(anime, japaneseTitleMode)}
                  </p>
                  {showRelation && anime.relationSummary ? (
                    <p
                      className="inline-flex max-w-full items-center gap-1 rounded-[2px] border-2 border-black bg-[#FFE600] px-1.5 py-0.5 font-mono text-[10px] font-bold text-black"
                      data-testid="detail-sheet-relation"
                    >
                      <GitBranch className="h-3 w-3 shrink-0" />
                      <span className="break-words">{anime.relationSummary}</span>
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    <span className="inline-flex items-center gap-1 rounded-[2px] border-2 border-black bg-[#00F0FF] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-black">
                      <Calendar className="h-3 w-3" />
                      {formatReleasedSeason(anime.season, anime.seasonYear)}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#F4F0EA] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-black">
                      <Tv className="h-3 w-3" />
                      {formatMediaType(anime.mediaType)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Metadata Pills */}
              <div
                data-testid="detail-sheet-metadata"
                className="mt-3 flex flex-wrap gap-1.5 border-t-2 border-black pt-3 font-mono text-[10px] font-bold sm:text-[11px]"
              >
                <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-white px-2 py-0.5 text-black">
                  <BookOpen className="h-3 w-3" />
                  {formatSource(anime.source)}
                </span>
                {episodeLabel ? (
                  <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#FFE600] px-2 py-0.5 text-black">
                    <Layers className="h-3 w-3" />
                    {episodeLabel}
                  </span>
                ) : null}
                {runtimeLabel ? (
                  <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#A3E635] px-2 py-0.5 text-black">
                    <Clock className="h-3 w-3" />
                    {runtimeLabel}
                  </span>
                ) : null}
              </div>

              {/* Studios & Genres */}
              {anime.studios.length > 0 || anime.genres.length > 0 ? (
                <div className="mt-3 space-y-2 border-t-2 border-black pt-3">
                  {anime.studios.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1">
                      <span
                        data-testid="detail-sheet-studios-label"
                        className="font-mono text-[10px] font-bold uppercase text-[#3F3F46]"
                      >
                        Studios:
                      </span>
                      {anime.studios.map((studio) => (
                        <Badge key={studio} variant="secondary" className="text-[10px]">
                          {studio}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                  {anime.genres.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1">
                      <span
                        data-testid="detail-sheet-genres-label"
                        className="font-mono text-[10px] font-bold uppercase text-[#3F3F46]"
                      >
                        Genres:
                      </span>
                      {anime.genres.map((genre) => (
                        <Badge key={genre} variant="outline" className="text-[10px]">
                          {genre}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* Easy-to-Reach Action Footer */}
            <div className="grid shrink-0 grid-cols-[1fr_auto] gap-2 border-t-[3px] border-black bg-[#F4F0EA] p-2.5 sm:p-3">
              <Button
                type="button"
                variant="success"
                size="lg"
                data-testid="detail-sheet-pick"
                onClick={() => {
                  onPickWinner(anime.id);
                  onClose();
                }}
                className="min-h-[46px] text-xs sm:text-sm"
              >
                <Check className="h-4 w-4 stroke-[3]" />
                Pick This Winner
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={onClose}
                className="min-h-[46px] px-3.5 text-xs sm:text-sm"
              >
                Close
              </Button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
