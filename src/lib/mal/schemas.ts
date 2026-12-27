import { z } from "zod";

export const ANIME_SEASONS = ["Winter", "Spring", "Summer", "Fall"] as const;
export type AnimeSeason = (typeof ANIME_SEASONS)[number];

export interface MalRelatedAnimeRef {
  readonly malAnimeId: number;
  readonly title: string;
  readonly relationType: string;
}

export const malTokenResponseSchema = z.object({
  token_type: z.string(),
  expires_in: z.number().int().positive(),
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
});

export type MalTokenResponse = z.infer<typeof malTokenResponseSchema>;

export const malUserProfileSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  picture: z.string().url().optional().nullable(),
});

export type MalUserProfile = z.infer<typeof malUserProfileSchema>;

const malNamedEntitySchema = z.object({
  id: z.number().int(),
  name: z.string().min(1),
});

export const malRelatedAnimeSchema = z.object({
  node: z.object({
    id: z.number().int().positive(),
    title: z.string().min(1),
  }),
  relation_type: z.string().min(1),
  relation_type_formatted: z.string().optional(),
});

export const malAnimeRelationsResponseSchema = z.object({
  id: z.number().int().positive().optional(),
  title: z.string().min(1).optional(),
  alternative_titles: z
    .object({
      synonyms: z.array(z.string()).optional(),
      en: z.string().optional(),
      ja: z.string().optional(),
    })
    .optional(),
  start_season: z
    .object({
      year: z.number().int(),
      season: z.enum(["winter", "spring", "summer", "fall"]),
    })
    .optional()
    .nullable(),
  start_date: z.string().optional().nullable(),
  media_type: z.string().optional().nullable(),
  related_anime: z.array(malRelatedAnimeSchema).optional(),
});

const malAnimeNodeSchema = z.object({
  id: z.number().int().positive(),
  title: z.string().min(1),
  main_picture: z
    .object({
      medium: z.string().url().optional(),
      large: z.string().url().optional(),
    })
    .optional(),
  alternative_titles: z
    .object({
      synonyms: z.array(z.string()).optional(),
      en: z.string().optional(),
      ja: z.string().optional(),
    })
    .optional(),
  start_season: z
    .object({
      year: z.number().int(),
      season: z.enum(["winter", "spring", "summer", "fall"]),
    })
    .optional(),
  start_date: z.string().optional().nullable(),
  studios: z.array(malNamedEntitySchema).optional(),
  genres: z.array(malNamedEntitySchema).optional(),
  mean: z.number().optional().nullable(),
  num_episodes: z.number().int().optional().nullable(),
  average_episode_duration: z.number().int().nonnegative().optional().nullable(),
  media_type: z.string().optional().nullable(),
  source: z.string().optional().nullable(),
  rating: z.string().optional().nullable(),
  related_anime: z.array(malRelatedAnimeSchema).optional(),
});

const malListStatusSchema = z.object({
  status: z.string().optional(),
  score: z.number().int().min(0).max(10),
  updated_at: z.string().optional(),
});

export const malAnimeListItemSchema = z.object({
  node: malAnimeNodeSchema,
  list_status: malListStatusSchema,
});

export const malAnimeListPageSchema = z.object({
  data: z.array(malAnimeListItemSchema),
  paging: z
    .object({
      previous: z.string().url().optional(),
      next: z.string().url().optional(),
    })
    .optional(),
});

export type MalAnimeListItem = z.infer<typeof malAnimeListItemSchema>;
export type MalAnimeListPage = z.infer<typeof malAnimeListPageSchema>;

export interface NormalizedAnimeEntry {
  malAnimeId: number;
  titleMain: string;
  titleEn: string;
  titleJa: string;
  posterUrl: string | null;
  season: AnimeSeason | null;
  seasonYear: number | null;
  startDate?: string | null;
  studios: string[];
  genres: string[];
  malScore: number;
  malStatus: string | null;
  meanScore: number | null;
  numEpisodes: number | null;
  averageEpisodeDuration: number | null;
  mediaType: string | null;
  source: string | null;
  rating: string | null;
  relatedAnime: MalRelatedAnimeRef[];
  relationSummary: string | null;
}

export const SEASON_MAP: Record<"winter" | "spring" | "summer" | "fall", AnimeSeason> = {
  winter: "Winter",
  spring: "Spring",
  summer: "Summer",
  fall: "Fall",
};

const START_DATE_PARTS = /^(\d{4})(?:-(\d{2}))?/;

export function parseStartDateYear(startDate: string | null | undefined): number | null {
  if (!startDate) return null;
  const match = START_DATE_PARTS.exec(startDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  return Number.isInteger(year) && year > 0 ? year : null;
}

export function parseStartDateSeason(startDate: string | null | undefined): AnimeSeason | null {
  if (!startDate) return null;
  const match = START_DATE_PARTS.exec(startDate.trim());
  if (!match || !match[2]) return null;
  const month = Number(match[2]);
  if (month >= 1 && month <= 3) return "Winter";
  if (month >= 4 && month <= 6) return "Spring";
  if (month >= 7 && month <= 9) return "Summer";
  if (month >= 10 && month <= 12) return "Fall";
  return null;
}

function dedupeSorted(values: readonly string[]): string[] {
  return Array.from(new Set(values.map((v) => v.trim()).filter((v) => v.length > 0))).sort((a, b) =>
    a.localeCompare(b)
  );
}

export function normalizeScoredMalEntries(
  items: readonly MalAnimeListItem[]
): NormalizedAnimeEntry[] {
  const results: NormalizedAnimeEntry[] = [];

  for (const item of items) {
    if (item.list_status.score <= 0) {
      continue;
    }

    const { node, list_status } = item;
    const enCandidate = node.alternative_titles?.en?.trim();
    const jaCandidate = node.alternative_titles?.ja?.trim();

    results.push({
      malAnimeId: node.id,
      titleMain: node.title,
      titleEn: enCandidate && enCandidate.length > 0 ? enCandidate : node.title,
      titleJa: jaCandidate && jaCandidate.length > 0 ? jaCandidate : node.title,
      posterUrl: node.main_picture?.large ?? node.main_picture?.medium ?? null,
      season: node.start_season
        ? SEASON_MAP[node.start_season.season]
        : parseStartDateSeason(node.start_date),
      seasonYear: node.start_season?.year ?? parseStartDateYear(node.start_date),
      startDate: node.start_date ?? null,
      studios: dedupeSorted((node.studios ?? []).map((s) => s.name)),
      genres: dedupeSorted((node.genres ?? []).map((g) => g.name)),
      malScore: list_status.score,
      malStatus: list_status.status ?? null,
      meanScore: node.mean ?? null,
      numEpisodes: node.num_episodes ?? null,
      averageEpisodeDuration: node.average_episode_duration ?? null,
      mediaType: node.media_type ?? null,
      source: node.source ?? null,
      rating: node.rating ?? null,
      relatedAnime: (node.related_anime ?? []).map((rel) => ({
        malAnimeId: rel.node.id,
        title: rel.node.title,
        relationType: rel.relation_type,
      })),
      relationSummary: null,
    });
  }

  return results;
}
