import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { ANIME_SEASONS } from "@/lib/mal/schemas";

const baseCollectionFiltersFields = {
  studios: z.array(z.string().trim().min(1)).optional().default([]),
  studioMode: z.enum(["any", "all"]).optional().default("any"),
  genres: z.array(z.string().trim().min(1)).optional().default([]),
  genreMode: z.enum(["any", "all"]).optional().default("all"),
  seasons: z.array(z.enum(ANIME_SEASONS)).optional().default([]),
  yearMin: z.number().int().min(1900).max(2100).optional().nullable(),
  yearMax: z.number().int().min(1900).max(2100).optional().nullable(),
  search: z.string().trim().max(120).optional().default(""),
};

export const collectionFiltersSchema = z
  .object({
    scores: z.array(z.number().int().min(1).max(10)).optional().default([]),
    ...baseCollectionFiltersFields,
  })
  .refine(
    (f) => f.yearMin == null || f.yearMax == null || f.yearMin <= f.yearMax,
    {
      message: "yearMin must be less than or equal to yearMax",
      path: ["yearMin"],
    }
  );

export const collectionCreateFiltersSchema = z
  .object({
    scores: z
      .array(z.number().int().min(1).max(10))
      .length(1, "Select exactly one MAL score for the collection"),
    ...baseCollectionFiltersFields,
  })
  .refine(
    (f) => f.yearMin == null || f.yearMax == null || f.yearMin <= f.yearMax,
    {
      message: "yearMin must be less than or equal to yearMax",
      path: ["yearMin"],
    }
  );

export type CollectionFilters = z.infer<typeof collectionFiltersSchema>;
export type CollectionFiltersInput = z.input<typeof collectionFiltersSchema>;

export function parseCollectionFilters(input: unknown): CollectionFilters {
  return collectionFiltersSchema.parse(input ?? {});
}

export interface CollectionFilterOptions {
  excludeHentai?: boolean;
}

export const ADULT_FILTERED_GENRES = ["Hentai", "Erotica"] as const;

const ADULT_FILTERED_GENRES_LOWER = new Set<string>(
  ADULT_FILTERED_GENRES.map((genre) => genre.toLowerCase())
);

export function isHentaiEntry(entry: {
  rating?: string | null;
  genres: readonly string[];
}): boolean {
  if (entry.rating?.trim().toLowerCase() === "rx") {
    return true;
  }
  return entry.genres.some((genre) =>
    ADULT_FILTERED_GENRES_LOWER.has(genre.trim().toLowerCase())
  );
}

export const isFilteredAdultEntry = isHentaiEntry;

export function buildExcludeHentaiWhereClause(): Prisma.AnimeEntryWhereInput {
  return {
    AND: [
      {
        OR: [
          { rating: null },
          { NOT: { rating: { equals: "rx", mode: "insensitive" } } },
        ],
      },
      ...ADULT_FILTERED_GENRES.map((genre) => ({
        NOT: { genres: { has: genre } },
      })),
    ],
  };
}

export function buildAnimeEntryWhereClause(
  userId: string,
  filters: CollectionFilters,
  options?: CollectionFilterOptions
): Prisma.AnimeEntryWhereInput {
  const conditions: Prisma.AnimeEntryWhereInput[] = [{ userId }];

  if (options?.excludeHentai) {
    conditions.push(buildExcludeHentaiWhereClause());
  }

  if (filters.scores.length > 0) {
    conditions.push({ malScore: { in: filters.scores } });
  }

  if (filters.studios.length > 0) {
    conditions.push(
      filters.studioMode === "all"
        ? { studios: { hasEvery: filters.studios } }
        : { studios: { hasSome: filters.studios } }
    );
  }

  if (filters.genres.length > 0) {
    conditions.push(
      filters.genreMode === "all"
        ? { genres: { hasEvery: filters.genres } }
        : { genres: { hasSome: filters.genres } }
    );
  }

  if (filters.seasons.length > 0) {
    conditions.push({ season: { in: filters.seasons } });
  }

  if (filters.yearMin != null || filters.yearMax != null) {
    conditions.push({
      seasonYear: {
        ...(filters.yearMin != null ? { gte: filters.yearMin } : {}),
        ...(filters.yearMax != null ? { lte: filters.yearMax } : {}),
      },
    });
  }

  if (filters.search.length > 0) {
    conditions.push({
      OR: [
        { titleMain: { contains: filters.search, mode: "insensitive" } },
        { titleEn: { contains: filters.search, mode: "insensitive" } },
        { titleJa: { contains: filters.search, mode: "insensitive" } },
      ],
    });
  }

  return conditions.length === 1 ? conditions[0]! : { AND: conditions };
}

export interface FilterableAnimeEntry {
  titleMain: string;
  titleEn: string;
  titleJa: string;
  malScore: number;
  studios: readonly string[];
  genres: readonly string[];
  season: string | null;
  seasonYear: number | null;
  rating?: string | null;
}

export function matchesCollectionFilters(
  entry: FilterableAnimeEntry,
  filters: CollectionFilters,
  options?: CollectionFilterOptions
): boolean {
  if (options?.excludeHentai && isHentaiEntry(entry)) {
    return false;
  }
  if (filters.scores.length > 0 && !filters.scores.includes(entry.malScore)) {
    return false;
  }

  if (filters.studios.length > 0) {
    const matched =
      filters.studioMode === "all"
        ? filters.studios.every((s) => entry.studios.includes(s))
        : filters.studios.some((s) => entry.studios.includes(s));
    if (!matched) {
      return false;
    }
  }

  if (filters.genres.length > 0) {
    const matched =
      filters.genreMode === "all"
        ? filters.genres.every((g) => entry.genres.includes(g))
        : filters.genres.some((g) => entry.genres.includes(g));
    if (!matched) {
      return false;
    }
  }

  if (filters.seasons.length > 0) {
    if (!entry.season || !(filters.seasons as readonly string[]).includes(entry.season)) {
      return false;
    }
  }

  if (filters.yearMin != null) {
    if (entry.seasonYear == null || entry.seasonYear < filters.yearMin) {
      return false;
    }
  }

  if (filters.yearMax != null) {
    if (entry.seasonYear == null || entry.seasonYear > filters.yearMax) {
      return false;
    }
  }

  if (filters.search.length > 0) {
    const needle = filters.search.toLowerCase();
    const haystack = `${entry.titleMain}\n${entry.titleEn}\n${entry.titleJa}`.toLowerCase();
    if (!haystack.includes(needle)) {
      return false;
    }
  }

  return true;
}

export function formatFilterBadges(filters: CollectionFilters): string[] {
  const badges: string[] = [];

  if (filters.scores.length > 0) {
    const sorted = [...filters.scores].sort((a, b) => b - a);
    badges.push(`Score: ${sorted.join(", ")}`);
  }

  if (filters.studios.length > 0) {
    badges.push(`Studio: ${filters.studios.join(", ")}`);
  }

  if (filters.genres.length > 0) {
    const joiner = filters.genreMode === "all" ? " + " : " / ";
    badges.push(`Genre: ${filters.genres.join(joiner)}`);
  }

  if (filters.seasons.length > 0) {
    badges.push(`Season: ${filters.seasons.join(", ")}`);
  }

  if (filters.yearMin != null && filters.yearMax != null) {
    badges.push(`Years: ${filters.yearMin}–${filters.yearMax}`);
  } else if (filters.yearMin != null) {
    badges.push(`From ${filters.yearMin}`);
  } else if (filters.yearMax != null) {
    badges.push(`Up to ${filters.yearMax}`);
  }

  if (filters.search.length > 0) {
    badges.push(`"${filters.search}"`);
  }

  return badges.length > 0 ? badges : ["All Scored Anime"];
}

export function isBasicRatingFilters(filters: CollectionFilters): boolean {
  return (
    filters.scores.length === 1 &&
    filters.studios.length === 0 &&
    filters.genres.length === 0 &&
    filters.seasons.length === 0 &&
    filters.yearMin == null &&
    filters.yearMax == null &&
    filters.search.length === 0
  );
}

export function generateCollectionName(filters: CollectionFilters): string {
  const score = filters.scores[0];
  if (score == null || filters.scores.length !== 1) {
    throw new Error("A collection must specify exactly one MAL score");
  }

  const parts: string[] = [];

  if (filters.studios.length > 0) {
    parts.push(filters.studios.join(", "));
  }

  if (filters.genres.length > 0) {
    const joiner = filters.genreMode === "all" ? " + " : " / ";
    parts.push(filters.genres.join(joiner));
  }

  if (filters.seasons.length > 0) {
    parts.push(filters.seasons.join(", "));
  }

  if (filters.yearMin != null && filters.yearMax != null) {
    parts.push(
      filters.yearMin === filters.yearMax
        ? String(filters.yearMin)
        : `${filters.yearMin}–${filters.yearMax}`
    );
  } else if (filters.yearMin != null) {
    parts.push(`${filters.yearMin}+`);
  } else if (filters.yearMax != null) {
    parts.push(`≤${filters.yearMax}`);
  }

  if (filters.search.length > 0) {
    parts.push(`"${filters.search}"`);
  }

  return parts.length > 0 ? `Rated ${score} ${parts.join(" • ")}` : `Rated ${score}`;
}
