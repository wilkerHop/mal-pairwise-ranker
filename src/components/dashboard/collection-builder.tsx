"use client";

import { useEffect, useState } from "react";
import { Filter, Plus, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ANIME_SEASONS, type AnimeSeason } from "@/lib/mal/schemas";
import type { CollectionFilters } from "@/server/collections/filters";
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
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [scores, setScores] = useState<number[]>([]);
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
    scores,
    studios,
    studioMode: "any",
    genres,
    genreMode,
    seasons,
    yearMin: Number.isInteger(parsedYearMin) ? parsedYearMin : null,
    yearMax: Number.isInteger(parsedYearMax) ? parsedYearMax : null,
    search: search.trim(),
  };

  const filtersKey = JSON.stringify(currentFilters);

  useEffect(() => {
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
  }, [filtersKey]);

  function toggleValue<T>(list: T[], value: T, setter: (next: T[]) => void) {
    if (list.includes(value)) {
      setter(list.filter((item) => item !== value));
    } else {
      setter([...list, value]);
    }
  }

  function clearFilters() {
    setScores([]);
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
    if (!name.trim()) {
      setError("Please enter a collection name.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          filters: currentFilters,
        }),
      });
      const data = (await res.json()) as CollectionDetailDTO & { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not create collection.");
        return;
      }
      setName("");
      setDescription("");
      clearFilters();
      onCreated(data);
    } catch {
      setError("Network error while creating collection.");
    } finally {
      setSubmitting(false);
    }
  }

  const visibleStudios = facets.studios.filter((studio) =>
    studio.toLowerCase().includes(studioQuery.trim().toLowerCase())
  );

  return (
    <Card className="border-primary/30 bg-card/95" data-testid="collection-builder">
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Filter className="h-5 w-5 text-primary" />
            Create Dynamic Collection
          </CardTitle>
          <CardDescription>
            Combine MAL score, studio, genre, and release season filters. Each collection tracks its
            own completely isolated rankings.
          </CardDescription>
        </div>
        {onCancel ? (
          <Button variant="ghost" size="icon" onClick={onCancel} aria-label="Close builder">
            <X className="h-4 w-4" />
          </Button>
        ) : null}
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="collection-name" className="text-sm font-medium text-foreground">
                Collection Name
              </label>
              <Input
                id="collection-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder='e.g. "Score 8 Sci-Fi" or "Madhouse 7s"'
                required
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="collection-description"
                className="text-sm font-medium text-foreground"
              >
                Description (optional)
              </label>
              <Input
                id="collection-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Notes about how you're ranking this slice"
              />
            </div>
          </div>

          {/* MAL Scores */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-foreground">MAL Score</span>
              {scores.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setScores([])}
                  className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  Clear scores
                </button>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {(facets.scores.length > 0 ? facets.scores : [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]).map(
                (score) => {
                  const active = scores.includes(score);
                  return (
                    <button
                      key={score}
                      type="button"
                      aria-pressed={active}
                      data-testid={`filter-score-${score}`}
                      onClick={() => toggleValue(scores, score, setScores)}
                      className={`rounded-lg border px-3 py-1.5 text-sm font-semibold transition-colors cursor-pointer ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-secondary/50 text-foreground hover:bg-secondary"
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
                <span className="text-sm font-medium text-foreground">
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
              <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto rounded-xl border border-border/60 bg-background/40 p-3">
                {visibleStudios.map((studio) => {
                  const active = studios.includes(studio);
                  return (
                    <button
                      key={studio}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleValue(studios, studio, setStudios)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-secondary/40 text-secondary-foreground hover:bg-secondary"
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
                <span className="text-sm font-medium text-foreground">
                  Genres & Tags {genres.length > 0 ? `(${genres.length} selected)` : ""}
                </span>
                <div className="flex items-center gap-1 rounded-lg border border-border bg-background/60 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setGenreMode("all")}
                    className={`rounded-md px-2 py-1 cursor-pointer ${
                      genreMode === "all"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Match ALL
                  </button>
                  <button
                    type="button"
                    onClick={() => setGenreMode("any")}
                    className={`rounded-md px-2 py-1 cursor-pointer ${
                      genreMode === "any"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Match ANY
                  </button>
                </div>
              </div>
              <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto rounded-xl border border-border/60 bg-background/40 p-3">
                {facets.genres.map((genre) => {
                  const active = genres.includes(genre);
                  return (
                    <button
                      key={genre}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleValue(genres, genre, setGenres)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-secondary/40 text-secondary-foreground hover:bg-secondary"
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
              <span className="text-sm font-medium text-foreground">Release Season</span>
              <div className="flex flex-wrap gap-2">
                {ANIME_SEASONS.map((season) => {
                  const active = seasons.includes(season);
                  return (
                    <button
                      key={season}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleValue(seasons, season, setSeasons)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-secondary/40 text-secondary-foreground hover:bg-secondary"
                      }`}
                    >
                      {season}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-sm font-medium text-foreground">Year Range</span>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  placeholder={facets.yearMin ? String(facets.yearMin) : "From"}
                  value={yearMin}
                  onChange={(e) => setYearMin(e.target.value)}
                  aria-label="Minimum year"
                />
                <span className="text-xs text-muted-foreground">to</span>
                <Input
                  type="number"
                  placeholder={facets.yearMax ? String(facets.yearMax) : "To"}
                  value={yearMax}
                  onChange={(e) => setYearMax(e.target.value)}
                  aria-label="Maximum year"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="collection-search" className="text-sm font-medium text-foreground">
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
            className="rounded-xl border border-border bg-background/60 p-4"
            data-testid="collection-preview"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                <span className="text-sm font-semibold text-foreground" data-testid="preview-count">
                  {previewLoading
                    ? "Calculating matches..."
                    : `${preview?.count ?? facets.totalAnimeCount} matching anime`}
                </span>
                {preview ? (
                  <Badge variant="secondary" data-testid="preview-pairs">
                    {preview.totalPairs} pairwise matchups
                  </Badge>
                ) : null}
              </div>
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                Reset filters
              </button>
            </div>

            {preview && preview.sample.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {preview.sample.map((anime) => (
                  <Badge key={anime.id} variant="outline" className="text-xs font-normal">
                    {anime.titleEn} ({anime.malScore})
                  </Badge>
                ))}
                {preview.count > preview.sample.length ? (
                  <Badge variant="secondary">+{preview.count - preview.sample.length} more</Badge>
                ) : null}
              </div>
            ) : preview && preview.count === 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">
                No synced anime match these filters yet. Adjust your criteria to include at least 2
                anime for pairwise sorting.
              </p>
            ) : null}
          </div>

          {error ? (
            <p role="alert" className="text-sm text-red-300">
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
              disabled={submitting || !name.trim() || (preview != null && preview.count === 0)}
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
