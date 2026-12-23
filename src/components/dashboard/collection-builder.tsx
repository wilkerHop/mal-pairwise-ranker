"use client";

import { useEffect, useState } from "react";
import { Filter, Plus, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ANIME_SEASONS, type AnimeSeason } from "@/lib/mal/schemas";
import {
  generateCollectionName,
  type CollectionFilters,
} from "@/server/collections/filters";
import type {
  AnimeCardDTO,
  CollectionDetailDTO,
  UserFilterFacets,
} from "@/server/collections/service";

interface CollectionBuilderProps {
  facets: UserFilterFacets;
  onCreated: (collection: CollectionDetailDTO) => void;
  onCancel?: () => void;
}

interface PreviewResponse {
  count: number;
  totalPairs: number;
  sample: AnimeCardDTO[];
}

export function CollectionBuilder({ facets, onCreated, onCancel }: CollectionBuilderProps) {
  const defaultScore = facets.scores[0] ?? null;
  const [selectedScore, setSelectedScore] = useState<number | null>(defaultScore);
  const activeScore = selectedScore ?? defaultScore;
  const [studios, setStudios] = useState<string[]>([]);
  const [studioQuery, setStudioQuery] = useState("");
  const [genres, setGenres] = useState<string[]>([]);
  const [genreMode, setGenreMode] = useState<"all" | "any">("all");
  const [seasons, setSeasons] = useState<AnimeSeason[]>([]);
  const [yearMin, setYearMin] = useState("");
  const [yearMax, setYearMax] = useState("");
  const [search, setSearch] = useState("");

  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedYearMin = yearMin.trim() ? Number(yearMin) : null;
  const parsedYearMax = yearMax.trim() ? Number(yearMax) : null;

  const currentFilters: CollectionFilters = {
    scores: activeScore != null ? [activeScore] : [],
    studios,
    studioMode: "any",
    genres,
    genreMode,
    seasons,
    yearMin: Number.isInteger(parsedYearMin) ? parsedYearMin : null,
    yearMax: Number.isInteger(parsedYearMax) ? parsedYearMax : null,
    search: search.trim(),
  };

  const generatedName = activeScore != null ? generateCollectionName(currentFilters) : null;
  const filtersKey = JSON.stringify(currentFilters);

  useEffect(() => {
    if (activeScore == null) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setPreviewLoading(true);
      try {
        const res = await fetch("/api/collections/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: filtersKey,
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as PreviewResponse;
          setPreview(data);
        }
      } catch {
        // Ignore aborted requests
      } finally {
        setPreviewLoading(false);
      }
    }, 120);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [filtersKey, activeScore]);

  function toggleValue<T>(list: T[], value: T, setter: (next: T[]) => void) {
    if (list.includes(value)) {
      setter(list.filter((item) => item !== value));
    } else {
      setter([...list, value]);
    }
  }

  function clearOptionalFilters() {
    setStudios([]);
    setGenres([]);
    setSeasons([]);
    setYearMin("");
    setYearMax("");
    setSearch("");
    setStudioQuery("");
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (activeScore == null) {
      setError("Please select a MAL score.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filters: currentFilters,
        }),
      });
      const data = (await res.json()) as CollectionDetailDTO & { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not create collection.");
        return;
      }
      setSelectedScore(defaultScore);
      clearOptionalFilters();
      onCreated(data);
    } catch {
      setError("Network error while creating collection.");
    } finally {
      setSubmitting(false);
    }
  }

  const effectivePreview: PreviewResponse | null =
    activeScore == null ? { count: 0, totalPairs: 0, sample: [] } : preview;

  const visibleStudios = facets.studios.filter((studio) =>
    studio.toLowerCase().includes(studioQuery.trim().toLowerCase())
  );

  return (
    <Card className="bg-white" data-testid="collection-builder">
      <CardHeader className="flex flex-row items-start justify-between gap-4 border-b-2 border-black bg-[#FFE600]">
        <div>
          <CardTitle className="flex items-center gap-2 text-black">
            <Filter className="h-5 w-5 text-black" />
            Create Dynamic Collection
          </CardTitle>
          <CardDescription className="font-medium text-black/80">
            Combine MAL score, studio, genre, and release season filters. Each collection tracks its
            own completely isolated rankings.
          </CardDescription>
        </div>
        {onCancel ? (
          <Button variant="outline" size="icon" onClick={onCancel} aria-label="Close builder">
            <X className="h-4 w-4" />
          </Button>
        ) : null}
      </CardHeader>

      <CardContent className="pt-6">
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* MAL Score */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold uppercase text-black">
                MAL Score <span className="text-[#3F3F46]">(required)</span>
              </span>
              {generatedName ? (
                <Badge variant="default" data-testid="generated-collection-name">
                  {generatedName}
                </Badge>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="MAL Score">
              {(facets.scores.length > 0 ? facets.scores : [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]).map(
                (score) => {
                  const active = activeScore === score;
                  return (
                    <button
                      key={score}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`filter-score-${score}`}
                      onClick={() => setSelectedScore(score)}
                      className={`rounded-[2px] border-2 border-black px-3 py-1.5 font-mono text-xs font-bold transition-all duration-100 cursor-pointer ${
                        active
                          ? "bg-[#FFE600] text-black shadow-[3px_3px_0px_#000000]"
                          : "bg-white text-black hover:bg-[#00F0FF]"
                      }`}
                    >
                      ★ {score}
                    </button>
                  );
                }
              )}
            </div>
          </div>

          {/* Studios */}
          {facets.studios.length > 0 ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold uppercase text-black">
                  Studios {studios.length > 0 ? `(${studios.length} selected)` : ""}
                </span>
                {facets.studios.length > 10 ? (
                  <Input
                    value={studioQuery}
                    onChange={(e) => setStudioQuery(e.target.value)}
                    placeholder="Filter studios..."
                    className="h-8 w-48 text-xs"
                  />
                ) : null}
              </div>
              <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto rounded-[2px] border-2 border-black bg-[#F4F0EA] p-3">
                {visibleStudios.map((studio) => {
                  const active = studios.includes(studio);
                  return (
                    <button
                      key={studio}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleValue(studios, studio, setStudios)}
                      className={`rounded-[2px] border-2 border-black px-2.5 py-1 font-mono text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? "bg-[#00F0FF] text-black shadow-[2px_2px_0px_#000000]"
                          : "bg-white text-black hover:bg-[#FFE600]"
                      }`}
                    >
                      {studio}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Genres / Tags */}
          {facets.genres.length > 0 ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold uppercase text-black">
                  Genres & Tags {genres.length > 0 ? `(${genres.length} selected)` : ""}
                </span>
                <div className="flex items-center gap-1 rounded-[2px] border-2 border-black bg-[#F4F0EA] p-0.5 font-mono text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setGenreMode("all")}
                    className={`rounded-[1px] px-2 py-1 uppercase cursor-pointer ${
                      genreMode === "all"
                        ? "border border-black bg-[#FFE600] text-black"
                        : "text-[#3F3F46] hover:text-black"
                    }`}
                  >
                    Match ALL
                  </button>
                  <button
                    type="button"
                    onClick={() => setGenreMode("any")}
                    className={`rounded-[1px] px-2 py-1 uppercase cursor-pointer ${
                      genreMode === "any"
                        ? "border border-black bg-[#FFE600] text-black"
                        : "text-[#3F3F46] hover:text-black"
                    }`}
                  >
                    Match ANY
                  </button>
                </div>
              </div>
              <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto rounded-[2px] border-2 border-black bg-[#F4F0EA] p-3">
                {facets.genres.map((genre) => {
                  const active = genres.includes(genre);
                  return (
                    <button
                      key={genre}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleValue(genres, genre, setGenres)}
                      className={`rounded-[2px] border-2 border-black px-2.5 py-1 font-mono text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? "bg-[#FF2E93] text-white shadow-[2px_2px_0px_#000000]"
                          : "bg-white text-black hover:bg-[#FFE600]"
                      }`}
                    >
                      {genre}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Seasons, Years & Search */}
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="space-y-2">
              <span className="font-mono text-xs font-bold uppercase text-black">
                Release Season
              </span>
              <div className="flex flex-wrap gap-2">
                {ANIME_SEASONS.map((season) => {
                  const active = seasons.includes(season);
                  return (
                    <button
                      key={season}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleValue(seasons, season, setSeasons)}
                      className={`rounded-[2px] border-2 border-black px-2.5 py-1 font-mono text-xs font-bold uppercase transition-all cursor-pointer ${
                        active
                          ? "bg-[#A3E635] text-black shadow-[2px_2px_0px_#000000]"
                          : "bg-white text-black hover:bg-[#00F0FF]"
                      }`}
                    >
                      {season}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <span className="font-mono text-xs font-bold uppercase text-black">Year Range</span>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  placeholder={facets.yearMin ? String(facets.yearMin) : "From"}
                  value={yearMin}
                  onChange={(e) => setYearMin(e.target.value)}
                  aria-label="Minimum year"
                  className="min-w-0 flex-1"
                />
                <span className="shrink-0 font-mono text-xs font-bold text-black">to</span>
                <Input
                  type="number"
                  placeholder={facets.yearMax ? String(facets.yearMax) : "To"}
                  value={yearMax}
                  onChange={(e) => setYearMax(e.target.value)}
                  aria-label="Maximum year"
                  className="min-w-0 flex-1"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="collection-search"
                className="font-mono text-xs font-bold uppercase text-black"
              >
                Title Keyword
              </label>
              <Input
                id="collection-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search EN / JP / main title..."
              />
            </div>
          </div>

          {/* Live Preview */}
          <div
            className="rounded-[2px] border-2 border-black bg-[#F4F0EA] p-4 shadow-[3px_3px_0px_#000000]"
            data-testid="collection-preview"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="h-4 w-4 text-black" />
                <span
                  className="font-mono text-sm font-bold uppercase text-black"
                  data-testid="preview-count"
                >
                  {activeScore != null && previewLoading
                    ? "Calculating matches..."
                    : `${effectivePreview?.count ?? 0} matching anime`}
                </span>
                {effectivePreview ? (
                  <Badge variant="secondary" data-testid="preview-pairs">
                    {effectivePreview.totalPairs} pairwise matchups
                  </Badge>
                ) : null}
              </div>
              <button
                type="button"
                onClick={clearOptionalFilters}
                className="font-mono text-xs font-bold uppercase text-black underline hover:text-[#FF2E93] cursor-pointer"
              >
                Reset optional filters
              </button>
            </div>

            {effectivePreview && effectivePreview.sample.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {effectivePreview.sample.map((anime) => (
                  <Badge key={anime.id} variant="outline" className="text-[10px]">
                    {anime.titleEn} ({anime.malScore})
                  </Badge>
                ))}
                {effectivePreview.count > effectivePreview.sample.length ? (
                  <Badge variant="default">
                    +{effectivePreview.count - effectivePreview.sample.length} more
                  </Badge>
                ) : null}
              </div>
            ) : effectivePreview && effectivePreview.count === 0 ? (
              <p className="mt-2 font-mono text-xs text-[#3F3F46]">
                No synced anime match these filters yet. Adjust your criteria to include at least 2
                anime for pairwise sorting.
              </p>
            ) : null}
          </div>

          {error ? (
            <p
              role="alert"
              className="rounded-[2px] border-2 border-black bg-[#FF2E93] px-3 py-2 font-mono text-xs font-bold text-white"
            >
              {error}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-3">
            {onCancel ? (
              <Button type="button" variant="outline" onClick={onCancel}>
                Cancel
              </Button>
            ) : null}
            <Button
              type="submit"
              disabled={
                submitting ||
                activeScore == null ||
                (effectivePreview != null && effectivePreview.count === 0)
              }
            >
              <Plus className="h-4 w-4" />
              {submitting ? "Creating..." : "Create Collection"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
