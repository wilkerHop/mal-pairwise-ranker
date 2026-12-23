"use client";

import { useEffect } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, Calendar, Check, Clock, Film, Layers, Star, Tv, X } from "lucide-react";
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
  onClose: () => void;
  onPickWinner: (animeEntryId: string) => void;
}

export function AnimeDetailSheet({
  anime,
  side,
  japaneseTitleMode,
  onClose,
  onPickWinner,
}: AnimeDetailSheetProps) {
  useEffect(() => {
    if (!anime) {
      return;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [anime, onClose]);

  const runtimeLabel = anime
    ? formatTotalRuntime(anime.averageEpisodeDuration, anime.numEpisodes)
    : null;
  const episodeLabel = anime ? formatEpisodeCount(anime.numEpisodes) : null;

  return (
    <AnimatePresence>
      {anime ? (
        <motion.div
          key="anime-detail-sheet-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
          data-testid="anime-detail-sheet"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-2.5 sm:items-center sm:p-4"
        >
          <motion.div
            key={anime.id}
            initial={{ y: 36, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 28, opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Details for ${anime.titleEn}`}
            className="max-h-[86dvh] w-full max-w-md overflow-y-auto rounded-[2px] border-[3px] border-black bg-white shadow-[6px_6px_0px_#000000]"
          >
            {/* Header Strip */}
            <div className="flex items-center justify-between gap-2 border-b-[3px] border-black bg-[#FFE600] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <Badge variant={side === "left" ? "outline" : "secondary"}>
                  {side === "left" ? "LEFT CARD" : "RIGHT CARD"}
                </Badge>
                <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-black">
                  <Star className="h-3.5 w-3.5 fill-black" />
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
                className="h-8 w-8"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            {/* Body */}
            <div className="space-y-4 p-4">
              <div className="flex items-start gap-3.5">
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
                  <h2 className="font-sans text-base font-extrabold leading-snug text-black sm:text-lg">
                    {anime.titleEn}
                  </h2>
                  <p className="text-xs font-medium text-[#3F3F46]">
                    {getJapaneseSubtitle(anime, japaneseTitleMode)}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <span className="inline-flex items-center gap-1 rounded-[2px] border-2 border-black bg-[#00F0FF] px-1.5 py-0.5 font-mono text-[11px] font-bold uppercase text-black">
                      <Calendar className="h-3 w-3" />
                      {formatReleasedSeason(anime.season, anime.seasonYear)}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#F4F0EA] px-1.5 py-0.5 font-mono text-[11px] font-bold uppercase text-black">
                      <Tv className="h-3 w-3" />
                      {formatMediaType(anime.mediaType)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Metadata Pills */}
              <div className="flex flex-wrap gap-1.5 border-t-2 border-black pt-3 font-mono text-[11px] font-bold">
                <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-white px-2 py-0.5 text-black">
                  <BookOpen className="h-3 w-3" />
                  Source: {formatSource(anime.source)}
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
                <div className="space-y-2 border-t-2 border-black pt-3">
                  {anime.studios.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold uppercase text-[#3F3F46]">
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
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold uppercase text-[#3F3F46]">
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

              {/* Action Buttons */}
              <div className="grid grid-cols-[1fr_auto] gap-2.5 border-t-2 border-black pt-3">
                <Button
                  type="button"
                  variant="success"
                  size="lg"
                  data-testid="detail-sheet-pick"
                  onClick={() => {
                    onPickWinner(anime.id);
                    onClose();
                  }}
                  className="min-h-[48px]"
                >
                  <Check className="h-4 w-4 stroke-[3]" />
                  Pick This Anime
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={onClose}
                  className="min-h-[48px] px-4"
                >
                  Back
                </Button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
