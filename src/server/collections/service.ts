import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  computeProfileStats,
  computeRankings,
  computeTierDecimalScore,
  countTotalPairs,
  createSortingSession,
  decodePersistedRelationSummary,
  deserializeSessionState,
  editComparison,
  formatTierDecimalScore,
  getCurrentPair,
  getProgress,
  isLegacyUnanchoredRelationSummary,
  reconcileSessionItems,
  recordChoice,
  resetSession,
  skipCurrentPair,
  toCompactSessionState,
  undoLastChoice,
  type CompactSortingSessionState,
  type ComparisonRecord,
  type ProfileComparisonInput,
  type ProfileStatsSummary,
  type ProfileTierInput,
  type SortingItemMetadata,
  type SortingProgress,
  type SortingSessionState,
} from "@/core/sorting";
import {
  COLLECTION_RANKED_BOTTOM_COUNT,
  COLLECTION_RANKED_TOP_COUNT,
  computeCollectionCollapseWindow,
} from "@/lib/collections/pagination";
import { ANIME_SEASONS, type AnimeSeason } from "@/lib/mal/schemas";
import {
  cachedQuery,
  collectionCacheTag,
  invalidateCollectionCache,
  invalidateUserCache,
  userCacheTag,
} from "@/server/cache";
import { db } from "@/server/db";
import {
  buildAnimeEntryWhereClause,
  collectionCreateFiltersSchema,
  formatFilterBadges,
  generateCollectionName,
  isBasicRatingFilters,
  parseCollectionFilters,
  type CollectionFilters,
} from "./filters";

export const createCollectionSchema = z.object({
  filters: collectionCreateFiltersSchema,
});

export type CreateCollectionInput = z.infer<typeof createCollectionSchema>;

export interface UserFilterFacets {
  scores: number[];
  studios: string[];
  genres: string[];
  seasons: AnimeSeason[];
  yearMin: number | null;
  yearMax: number | null;
  totalAnimeCount: number;
}

export interface AnimeCardDTO {
  id: string;
  malAnimeId: number;
  titleMain: string;
  titleEn: string;
  titleJa: string;
  posterUrl: string | null;
  season: string | null;
  seasonYear: number | null;
  studios: string[];
  genres: string[];
  malScore: number;
  meanScore: number | null;
  numEpisodes: number | null;
  averageEpisodeDuration: number | null;
  mediaType: string | null;
  source: string | null;
  rating: string | null;
  relationSummary: string | null;
  relationChecked?: boolean;
}

export interface RankedCollectionItemDTO {
  collectionItemId: string;
  animeEntryId: string;
  rankScore: number;
  rankPosition: number | null;
  wins: number;
  losses: number;
  comparisonCount: number;
  anime: AnimeCardDTO;
}

export interface CollectionPosterPreviewDTO {
  id: string;
  titleEn: string;
  posterUrl: string | null;
}

export interface CollectionSummaryDTO {
  id: string;
  name: string;
  description: string | null;
  filters: CollectionFilters;
  filterBadges: string[];
  isBasicRating: boolean;
  itemCount: number;
  topPosters: CollectionPosterPreviewDTO[];
  progress: SortingProgress;
  updatedAt: string;
}

export interface CollectionDetailDTO {
  id: string;
  name: string;
  description: string | null;
  filters: CollectionFilters;
  filterBadges: string[];
  isBasicRating: boolean;
  progress: SortingProgress;
  canUndo: boolean;
  compactSession: CompactSortingSessionState;
  currentPair: {
    left: AnimeCardDTO;
    right: AnimeCardDTO;
  } | null;
  items: RankedCollectionItemDTO[];
}

export interface CollectionHistoryDetailDTO {
  id: string;
  name: string;
  description: string | null;
  filters: CollectionFilters;
  filterBadges: string[];
  isBasicRating: boolean;
  progress: SortingProgress;
  history: ComparisonRecord[];
  items: RankedCollectionItemDTO[];
}

export interface IndexedComparisonRecord extends ComparisonRecord {
  historyIndex: number;
}

export interface OpponentSummaryDTO {
  id: string;
  titleEn: string;
  meanScore: number | null;
}

export interface CollectionRankedPageDTO {
  id: string;
  name: string;
  description: string | null;
  filters: CollectionFilters;
  filterBadges: string[];
  isBasicRating: boolean;
  progress: SortingProgress;
  totalItems: number;
  comparedEntryCount: number;
  topItems: RankedCollectionItemDTO[];
  bottomItems: RankedCollectionItemDTO[];
  hiddenMiddleCount: number;
  history: IndexedComparisonRecord[];
  opponentSummaryById: Record<string, OpponentSummaryDTO>;
  totalHistoryCount: number;
}

export interface CollectionRankedSliceDTO {
  items: RankedCollectionItemDTO[];
  history: IndexedComparisonRecord[];
  opponentSummaryById: Record<string, OpponentSummaryDTO>;
}

export type SortingOperation =
  | {
      type: "pick";
      winnerAnimeEntryId: string;
      timestamp?: number;
    }
  | {
      type: "undo";
    }
  | {
      type: "skip";
    }
  | {
      type: "edit";
      historyIndex: number;
      winnerAnimeEntryId: string;
      timestamp?: number;
    };

export interface BatchSyncReceiptDTO {
  progress: SortingProgress;
  canUndo: boolean;
}

export interface GlobalRankedItemDTO {
  collectionItemId: string;
  animeEntryId: string;
  tierRank: number;
  decimalScore: number;
  decimalScoreFormatted: string;
  isSorted: boolean;
  wins: number;
  losses: number;
  comparisonCount: number;
  rankScore: number;
  anime: AnimeCardDTO;
}

export interface GlobalRatingTierDTO {
  score: number;
  collectionId: string;
  collectionName: string;
  progress: SortingProgress;
  comparedEntryCount: number;
  comparedEntryPercent: number;
  history: ComparisonRecord[];
  items: GlobalRankedItemDTO[];
}

export interface EndlessCollectionDTO {
  id: string;
  name: string;
  score: number | null;
  isBasicRating: boolean;
  filterBadges: string[];
  compactSession: CompactSortingSessionState;
}

export interface EndlessSortingDataDTO {
  animeEntries: AnimeCardDTO[];
  collections: EndlessCollectionDTO[];
}

export class CollectionNotFoundError extends Error {
  constructor(collectionId: string) {
    super(`Collection "${collectionId}" not found`);
    this.name = "CollectionNotFoundError";
  }
}

export class ProtectedCollectionError extends Error {
  constructor(collectionName: string) {
    super(`Built-in rating collection "${collectionName}" cannot be deleted`);
    this.name = "ProtectedCollectionError";
  }
}

const TRANSACTION_OPTIONS = {
  maxWait: 10_000,
  timeout: 20_000,
} as const;

function toPrismaJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function sessionStateToPrismaJson(state: SortingSessionState): Prisma.InputJsonValue {
  return toCompactSessionState(state) as unknown as Prisma.InputJsonValue;
}

function deriveSeedFromString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function buildMetadataById(
  entries: ReadonlyArray<{
    id: string;
    studios: readonly string[];
    genres: readonly string[];
    season: string | null;
    seasonYear: number | null;
    mediaType: string | null;
    source: string | null;
    rating: string | null;
    meanScore: number | null;
  }>
): Record<string, SortingItemMetadata> {
  const map: Record<string, SortingItemMetadata> = {};
  for (const entry of entries) {
    map[entry.id] = {
      studios: entry.studios,
      genres: entry.genres,
      season: entry.season,
      seasonYear: entry.seasonYear,
      mediaType: entry.mediaType,
      source: entry.source,
      rating: entry.rating,
      meanScore: entry.meanScore,
    };
  }
  return map;
}

const ANIME_METADATA_SELECT = {
  id: true,
  studios: true,
  genres: true,
  season: true,
  seasonYear: true,
  mediaType: true,
  source: true,
  rating: true,
  meanScore: true,
} as const;

const ANIME_CARD_SELECT = {
  id: true,
  malAnimeId: true,
  titleMain: true,
  titleEn: true,
  titleJa: true,
  posterUrl: true,
  season: true,
  seasonYear: true,
  studios: true,
  genres: true,
  malScore: true,
  meanScore: true,
  numEpisodes: true,
  averageEpisodeDuration: true,
  mediaType: true,
  source: true,
  rating: true,
  relationSummary: true,
} as const;

type RawAnimeCardRow = Omit<AnimeCardDTO, "relationChecked">;

function toAnimeCardDTO(row: RawAnimeCardRow): AnimeCardDTO {
  return {
    ...row,
    relationSummary: decodePersistedRelationSummary(row.relationSummary),
    relationChecked:
      row.relationSummary !== null && !isLegacyUnanchoredRelationSummary(row.relationSummary),
  };
}

/**
 * Canonical ordering for ranked collection items shared across dashboard previews,
 * collection detail queries, server-side pagination, and global tier rankings so
 * optimistic and server-rendered topPosters always agree.
 */
const RANKED_ITEM_ORDER_BY: Prisma.CollectionItemOrderByWithRelationInput[] = [
  { rankPosition: { sort: "asc", nulls: "last" } },
  { rankScore: "desc" },
  { animeEntry: { meanScore: { sort: "desc", nulls: "last" } } },
  { animeEntry: { titleEn: "asc" } },
];

async function getUserExcludeHentai(
  userId: string,
  override?: boolean
): Promise<boolean> {
  if (override !== undefined) {
    return override;
  }
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { excludeHentai: true },
  });
  return user?.excludeHentai ?? true;
}

interface RawSessionHistoryRow {
  collectionId: string;
  version: string | null;
  item_ids: unknown;
  history: unknown;
}

/**
 * Projects ONLY the version, itemIds, and completed comparison history from PostgreSQL JSONB,
 * skipping the potentially huge `customPairs` / `pairs` arrays for 95-99% smaller DB & RSC payloads.
 */
async function fetchSessionHistoriesForCollections(
  collectionIds: readonly string[]
): Promise<Map<string, ComparisonRecord[]>> {
  const result = new Map<string, ComparisonRecord[]>();
  if (collectionIds.length === 0) {
    return result;
  }

  const rows = await db.$queryRaw<RawSessionHistoryRow[]>(
    Prisma.sql`
      SELECT
        "collectionId",
        ("stateJson"->>'version') AS version,
        "stateJson"->'itemIds' AS item_ids,
        "stateJson"->'history' AS history
      FROM "SortingSession"
      WHERE "collectionId" = ANY(${[...collectionIds]}::text[])
    `
  );

  for (const row of rows) {
    const records: ComparisonRecord[] = [];
    if (row.version === "2" && Array.isArray(row.item_ids) && Array.isArray(row.history)) {
      const itemIds = row.item_ids as string[];
      for (const tuple of row.history) {
        if (!Array.isArray(tuple) || tuple.length < 4) continue;
        const leftId = itemIds[Number(tuple[0])];
        const rightId = itemIds[Number(tuple[1])];
        const winnerSide = Number(tuple[2]);
        const timestamp = Number(tuple[3]);
        if (!leftId || !rightId) continue;
        const winnerId = winnerSide === 0 ? leftId : rightId;
        const loserId = winnerSide === 0 ? rightId : leftId;
        records.push({ leftId, rightId, winnerId, loserId, timestamp });
      }
    } else if (Array.isArray(row.history)) {
      for (const item of row.history) {
        if (
          item &&
          typeof item === "object" &&
          typeof (item as ComparisonRecord).leftId === "string" &&
          typeof (item as ComparisonRecord).rightId === "string" &&
          typeof (item as ComparisonRecord).winnerId === "string" &&
          typeof (item as ComparisonRecord).loserId === "string"
        ) {
          const rec = item as ComparisonRecord;
          records.push({
            leftId: rec.leftId,
            rightId: rec.rightId,
            winnerId: rec.winnerId,
            loserId: rec.loserId,
            timestamp: Number(rec.timestamp ?? 0),
          });
        }
      }
    }
    result.set(row.collectionId, records);
  }

  return result;
}

export async function getUserFilterFacets(
  userId: string,
  excludeHentaiOverride?: boolean
): Promise<UserFilterFacets> {
  const excludeHentai = await getUserExcludeHentai(userId, excludeHentaiOverride);
  return cachedQuery(
    ["user-filter-facets", userId, String(excludeHentai)],
    [userCacheTag(userId)],
    async () => {
      const entries = await db.animeEntry.findMany({
        where: buildAnimeEntryWhereClause(userId, parseCollectionFilters({}), { excludeHentai }),
        select: {
          malScore: true,
          studios: true,
          genres: true,
          season: true,
          seasonYear: true,
        },
      });

      const scoreSet = new Set<number>();
      const studioSet = new Set<string>();
      const genreSet = new Set<string>();
      const seasonSet = new Set<AnimeSeason>();
      let yearMin: number | null = null;
      let yearMax: number | null = null;

      for (const entry of entries) {
        scoreSet.add(entry.malScore);
        for (const studio of entry.studios) {
          studioSet.add(studio);
        }
        for (const genre of entry.genres) {
          genreSet.add(genre);
        }
        if (entry.season && (ANIME_SEASONS as readonly string[]).includes(entry.season)) {
          seasonSet.add(entry.season as AnimeSeason);
        }
        if (entry.seasonYear != null) {
          yearMin = yearMin == null ? entry.seasonYear : Math.min(yearMin, entry.seasonYear);
          yearMax = yearMax == null ? entry.seasonYear : Math.max(yearMax, entry.seasonYear);
        }
      }

      return {
        scores: Array.from(scoreSet).sort((a, b) => b - a),
        studios: Array.from(studioSet).sort((a, b) => a.localeCompare(b)),
        genres: Array.from(genreSet).sort((a, b) => a.localeCompare(b)),
        seasons: ANIME_SEASONS.filter((s) => seasonSet.has(s)),
        yearMin,
        yearMax,
        totalAnimeCount: entries.length,
      };
    }
  );
}

export async function previewMatchingAnime(userId: string, filters: CollectionFilters) {
  const excludeHentai = await getUserExcludeHentai(userId);
  const where = buildAnimeEntryWhereClause(userId, filters, { excludeHentai });
  const [count, sample] = await Promise.all([
    db.animeEntry.count({ where }),
    db.animeEntry.findMany({
      where,
      orderBy: [{ malScore: "desc" }, { titleEn: "asc" }],
      take: 12,
      select: ANIME_CARD_SELECT,
    }),
  ]);

  return {
    count,
    totalPairs: countTotalPairs(count),
    sample: sample.map(toAnimeCardDTO),
  };
}

export async function listUserCollections(userId: string): Promise<CollectionSummaryDTO[]> {
  return cachedQuery(["user-collections", userId], [userCacheTag(userId)], async () => {
    const collections = await db.collection.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      include: {
        sortingSession: {
          select: {
            totalPairs: true,
            completedPairs: true,
            isCompleted: true,
          },
        },
        items: {
          take: 3,
          orderBy: RANKED_ITEM_ORDER_BY,
          select: {
            animeEntry: {
              select: {
                id: true,
                titleEn: true,
                posterUrl: true,
              },
            },
          },
        },
        _count: { select: { items: true } },
      },
    });

    return collections.map((collection) => {
      const filters = parseCollectionFilters(collection.filtersJson);
      const total = collection.sortingSession?.totalPairs ?? 0;
      const completed = collection.sortingSession?.completedPairs ?? 0;
      const remaining = Math.max(0, total - completed);
      const percent = total === 0 ? 100 : Math.round((completed / total) * 100);

      return {
        id: collection.id,
        name: collection.name,
        description: collection.description,
        filters,
        filterBadges: formatFilterBadges(filters),
        isBasicRating: isBasicRatingFilters(filters),
        itemCount: collection._count.items,
        topPosters: collection.items.map((item) => item.animeEntry),
        progress: {
          completed,
          total,
          remaining,
          percent,
          isCompleted: collection.sortingSession?.isCompleted ?? remaining === 0,
        },
        updatedAt: collection.updatedAt.toISOString(),
      };
    });
  });
}

async function persistRankingsForCollection(
  tx: Prisma.TransactionClient,
  collectionId: string,
  nextState: SortingSessionState
): Promise<void> {
  const progress = getProgress(nextState);
  const stateJson = sessionStateToPrismaJson(nextState);

  await tx.sortingSession.upsert({
    where: { collectionId },
    create: {
      collectionId,
      stateJson,
      totalPairs: progress.total,
      completedPairs: progress.completed,
      isCompleted: progress.isCompleted,
    },
    update: {
      stateJson,
      totalPairs: progress.total,
      completedPairs: progress.completed,
      isCompleted: progress.isCompleted,
    },
  });

  if (nextState.itemIds.length === 0) {
    return;
  }

  if (nextState.history.length === 0) {
    await tx.collectionItem.updateMany({
      where: { collectionId },
      data: {
        rankScore: 0,
        rankPosition: null,
        wins: 0,
        losses: 0,
        comparisonCount: 0,
      },
    });
    return;
  }

  const rankings = computeRankings(nextState.itemIds, nextState.history);
  if (rankings.length === 0) {
    return;
  }

  const animeEntryIds = rankings.map((r) => r.itemId);
  const rankScores = rankings.map((r) => r.rankScore);
  const rankPositions = rankings.map((r) => r.rankPosition);
  const wins = rankings.map((r) => r.wins);
  const losses = rankings.map((r) => r.losses);
  const comparisonCounts = rankings.map((r) => r.comparisonCount);

  await tx.$executeRaw(
    Prisma.sql`
      UPDATE "CollectionItem" AS ci
      SET
        "rankScore" = v.rank_score,
        "rankPosition" = v.rank_position,
        "wins" = v.wins,
        "losses" = v.losses,
        "comparisonCount" = v.comparison_count,
        "updatedAt" = NOW()
      FROM unnest(
        ${animeEntryIds}::text[],
        ${rankScores}::double precision[],
        ${rankPositions}::integer[],
        ${wins}::integer[],
        ${losses}::integer[],
        ${comparisonCounts}::integer[]
      ) AS v(anime_entry_id, rank_score, rank_position, wins, losses, comparison_count)
      WHERE ci."collectionId" = ${collectionId}
        AND ci."animeEntryId" = v.anime_entry_id
    `
  );
}

export async function createCollection(
  userId: string,
  input: CreateCollectionInput
): Promise<CollectionDetailDTO> {
  const excludeHentai = await getUserExcludeHentai(userId);
  const where = buildAnimeEntryWhereClause(userId, input.filters, { excludeHentai });
  const matchingEntries = await db.animeEntry.findMany({
    where,
    orderBy: [{ malScore: "desc" }, { titleEn: "asc" }],
    select: ANIME_METADATA_SELECT,
  });

  const name = generateCollectionName(input.filters);
  const entryIds = matchingEntries.map((entry) => entry.id);
  const metadataById = buildMetadataById(matchingEntries);
  const seed = deriveSeedFromString(`${userId}:${name}:${entryIds.length}:${Date.now()}`);
  const initialState = createSortingSession(entryIds, seed, metadataById);
  const progress = getProgress(initialState);

  const created = await db.collection.create({
    data: {
      userId,
      name,
      description: null,
      filtersJson: toPrismaJson(input.filters),
      items:
        entryIds.length > 0
          ? {
              createMany: {
                data: entryIds.map((animeEntryId) => ({
                  animeEntryId,
                  rankScore: 0,
                  rankPosition: null,
                  wins: 0,
                  losses: 0,
                  comparisonCount: 0,
                })),
              },
            }
          : undefined,
      sortingSession: {
        create: {
          stateJson: sessionStateToPrismaJson(initialState),
          totalPairs: progress.total,
          completedPairs: progress.completed,
          isCompleted: progress.isCompleted,
        },
      },
    },
    select: { id: true },
  });

  invalidateCollectionCache(userId, created.id);
  return fetchCollectionWithDetails(userId, created.id);
}

async function fetchCollectionWithDetails(
  userId: string,
  collectionId: string
): Promise<CollectionDetailDTO> {
  const collection = await db.collection.findFirst({
    where: { id: collectionId, userId },
    include: {
      sortingSession: true,
      items: {
        include: {
          animeEntry: {
            select: ANIME_CARD_SELECT,
          },
        },
        orderBy: RANKED_ITEM_ORDER_BY,
      },
    },
  });

  if (!collection) {
    throw new CollectionNotFoundError(collectionId);
  }

  const filters = parseCollectionFilters(collection.filtersJson);
  const itemIds = collection.items.map((item) => item.animeEntryId);
  const sessionState: SortingSessionState = collection.sortingSession
    ? deserializeSessionState(collection.sortingSession.stateJson)
    : createSortingSession(itemIds, deriveSeedFromString(collection.id));

  const animeById = new Map<string, AnimeCardDTO>();
  for (const item of collection.items) {
    animeById.set(item.animeEntryId, toAnimeCardDTO(item.animeEntry));
  }

  const pair = getCurrentPair(sessionState);
  const leftAnime = pair ? animeById.get(pair.leftId) : undefined;
  const rightAnime = pair ? animeById.get(pair.rightId) : undefined;

  return {
    id: collection.id,
    name: collection.name,
    description: collection.description,
    filters,
    filterBadges: formatFilterBadges(filters),
    isBasicRating: isBasicRatingFilters(filters),
    progress: getProgress(sessionState),
    canUndo: sessionState.history.length > 0,
    compactSession: toCompactSessionState(sessionState),
    currentPair: leftAnime && rightAnime ? { left: leftAnime, right: rightAnime } : null,
    items: collection.items.map((item) => ({
      collectionItemId: item.id,
      animeEntryId: item.animeEntryId,
      rankScore: item.rankScore,
      rankPosition: item.rankPosition,
      wins: item.wins,
      losses: item.losses,
      comparisonCount: item.comparisonCount,
      anime: animeById.get(item.animeEntryId) ?? toAnimeCardDTO(item.animeEntry),
    })),
  };
}

export async function getCollectionWithDetails(
  userId: string,
  collectionId: string
): Promise<CollectionDetailDTO> {
  return cachedQuery(
    ["collection-details", userId, collectionId],
    [userCacheTag(userId), collectionCacheTag(userId, collectionId)],
    () => fetchCollectionWithDetails(userId, collectionId)
  );
}

/**
 * Lightweight collection details for /collections/[id] and /collections/[id]/constellation.
 * Projects ONLY completed history from PostgreSQL JSONB, omitting unplayed pairs.
 */
export async function getCollectionHistoryDetails(
  userId: string,
  collectionId: string
): Promise<CollectionHistoryDetailDTO> {
  return cachedQuery(
    ["collection-history-details", userId, collectionId],
    [userCacheTag(userId), collectionCacheTag(userId, collectionId)],
    async () => {
      const [collection, historiesMap] = await Promise.all([
        db.collection.findFirst({
          where: { id: collectionId, userId },
          include: {
            sortingSession: {
              select: {
                totalPairs: true,
                completedPairs: true,
                isCompleted: true,
              },
            },
            items: {
              include: {
                animeEntry: {
                  select: ANIME_CARD_SELECT,
                },
              },
              orderBy: RANKED_ITEM_ORDER_BY,
            },
          },
        }),
        fetchSessionHistoriesForCollections([collectionId]),
      ]);

      if (!collection) {
        throw new CollectionNotFoundError(collectionId);
      }

      const filters = parseCollectionFilters(collection.filtersJson);
      const total = collection.sortingSession?.totalPairs ?? 0;
      const completed = collection.sortingSession?.completedPairs ?? 0;
      const remaining = Math.max(0, total - completed);
      const percent = total === 0 ? 100 : Math.round((completed / total) * 100);

      return {
        id: collection.id,
        name: collection.name,
        description: collection.description,
        filters,
        filterBadges: formatFilterBadges(filters),
        isBasicRating: isBasicRatingFilters(filters),
        progress: {
          completed,
          total,
          remaining,
          percent,
          isCompleted: collection.sortingSession?.isCompleted ?? remaining === 0,
        },
        history: historiesMap.get(collection.id) ?? [],
        items: collection.items.map((item) => ({
          collectionItemId: item.id,
          animeEntryId: item.animeEntryId,
          rankScore: item.rankScore,
          rankPosition: item.rankPosition,
          wins: item.wins,
          losses: item.losses,
          comparisonCount: item.comparisonCount,
          anime: toAnimeCardDTO(item.animeEntry),
        })),
      };
    }
  );
}

async function buildScopedHistoryAndOpponents(
  allHistory: readonly ComparisonRecord[],
  loadedItems: readonly RankedCollectionItemDTO[]
): Promise<{
  history: IndexedComparisonRecord[];
  opponentSummaryById: Record<string, OpponentSummaryDTO>;
}> {
  const loadedIds = new Set(loadedItems.map((item) => item.animeEntryId));
  const opponentSummaryById: Record<string, OpponentSummaryDTO> = {};
  for (const item of loadedItems) {
    opponentSummaryById[item.animeEntryId] = {
      id: item.anime.id,
      titleEn: item.anime.titleEn,
      meanScore: item.anime.meanScore,
    };
  }

  const scopedHistory: IndexedComparisonRecord[] = [];
  const missingOpponentIds = new Set<string>();

  for (let i = 0; i < allHistory.length; i += 1) {
    const rec = allHistory[i]!;
    if (loadedIds.has(rec.leftId) || loadedIds.has(rec.rightId)) {
      scopedHistory.push({ ...rec, historyIndex: i });
      if (!loadedIds.has(rec.leftId)) missingOpponentIds.add(rec.leftId);
      if (!loadedIds.has(rec.rightId)) missingOpponentIds.add(rec.rightId);
    }
  }

  if (missingOpponentIds.size > 0) {
    const missingEntries = await db.animeEntry.findMany({
      where: { id: { in: [...missingOpponentIds] } },
      select: { id: true, titleEn: true, meanScore: true },
    });
    for (const entry of missingEntries) {
      opponentSummaryById[entry.id] = entry;
    }
  }

  return { history: scopedHistory, opponentSummaryById };
}

/**
 * Server-side paginated collection ranking page: fetches ONLY Top 5 + Bottom 5 entries
 * and scoped history on initial SSR render, minimizing PostgreSQL & RSC payloads even for
 * collections with hundreds of entries.
 */
export async function getCollectionRankedPage(
  userId: string,
  collectionId: string,
  topCount = COLLECTION_RANKED_TOP_COUNT,
  bottomCount = COLLECTION_RANKED_BOTTOM_COUNT
): Promise<CollectionRankedPageDTO> {
  return cachedQuery(
    ["collection-ranked-page", userId, collectionId, String(topCount), String(bottomCount)],
    [userCacheTag(userId), collectionCacheTag(userId, collectionId)],
    async () => {
      const [collection, totalItems, comparedEntryCount, historiesMap] = await Promise.all([
        db.collection.findFirst({
          where: { id: collectionId, userId },
          include: {
            sortingSession: {
              select: {
                totalPairs: true,
                completedPairs: true,
                isCompleted: true,
              },
            },
          },
        }),
        db.collectionItem.count({ where: { collectionId } }),
        db.collectionItem.count({ where: { collectionId, comparisonCount: { gt: 0 } } }),
        fetchSessionHistoriesForCollections([collectionId]),
      ]);

      if (!collection) {
        throw new CollectionNotFoundError(collectionId);
      }

      const {
        isCollapsed,
        topCount: safeTopCount,
        bottomCount: safeBottomCount,
        bottomSkip,
        hiddenMiddleCount,
      } = computeCollectionCollapseWindow(totalItems, topCount, bottomCount);
      const [topRaw, bottomRaw] = isCollapsed
        ? await Promise.all([
            db.collectionItem.findMany({
              where: { collectionId },
              include: { animeEntry: { select: ANIME_CARD_SELECT } },
              orderBy: RANKED_ITEM_ORDER_BY,
              take: safeTopCount,
            }),
            db.collectionItem.findMany({
              where: { collectionId },
              include: { animeEntry: { select: ANIME_CARD_SELECT } },
              orderBy: RANKED_ITEM_ORDER_BY,
              skip: bottomSkip,
              take: safeBottomCount,
            }),
          ])
        : [
            await db.collectionItem.findMany({
              where: { collectionId },
              include: { animeEntry: { select: ANIME_CARD_SELECT } },
              orderBy: RANKED_ITEM_ORDER_BY,
            }),
            [],
          ];

      const mapItem = (item: (typeof topRaw)[number]): RankedCollectionItemDTO => ({
        collectionItemId: item.id,
        animeEntryId: item.animeEntryId,
        rankScore: item.rankScore,
        rankPosition: item.rankPosition,
        wins: item.wins,
        losses: item.losses,
        comparisonCount: item.comparisonCount,
        anime: toAnimeCardDTO(item.animeEntry),
      });

      const topItems = topRaw.map(mapItem);
      const bottomItems = bottomRaw.map(mapItem);

      const allHistory = historiesMap.get(collection.id) ?? [];
      const { history, opponentSummaryById } = await buildScopedHistoryAndOpponents(allHistory, [
        ...topItems,
        ...bottomItems,
      ]);

      const filters = parseCollectionFilters(collection.filtersJson);
      const total = collection.sortingSession?.totalPairs ?? 0;
      const completed = collection.sortingSession?.completedPairs ?? 0;
      const remaining = Math.max(0, total - completed);
      const percent = total === 0 ? 100 : Math.round((completed / total) * 100);

      return {
        id: collection.id,
        name: collection.name,
        description: collection.description,
        filters,
        filterBadges: formatFilterBadges(filters),
        isBasicRating: isBasicRatingFilters(filters),
        progress: {
          completed,
          total,
          remaining,
          percent,
          isCompleted: collection.sortingSession?.isCompleted ?? remaining === 0,
        },
        totalItems,
        comparedEntryCount,
        topItems,
        bottomItems,
        hiddenMiddleCount,
        history,
        opponentSummaryById,
        totalHistoryCount: allHistory.length,
      };
    }
  );
}

/**
 * Fetches a bounded server-side slice of middle ranked items (e.g., next 20 entries)
 * along with only the comparison history touching those items.
 */
export async function getCollectionRankedItemsSlice(
  userId: string,
  collectionId: string,
  offset: number,
  limit: number
): Promise<CollectionRankedSliceDTO> {
  const safeOffset = Math.max(0, Math.floor(offset));
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));

  return cachedQuery(
    ["collection-ranked-slice", userId, collectionId, String(safeOffset), String(safeLimit)],
    [userCacheTag(userId), collectionCacheTag(userId, collectionId)],
    async () => {
      const [owned, rawItems, historiesMap] = await Promise.all([
        db.collection.findFirst({
          where: { id: collectionId, userId },
          select: { id: true },
        }),
        db.collectionItem.findMany({
          where: { collectionId },
          include: { animeEntry: { select: ANIME_CARD_SELECT } },
          orderBy: RANKED_ITEM_ORDER_BY,
          skip: safeOffset,
          take: safeLimit,
        }),
        fetchSessionHistoriesForCollections([collectionId]),
      ]);

      if (!owned) {
        throw new CollectionNotFoundError(collectionId);
      }

      const items: RankedCollectionItemDTO[] = rawItems.map((item) => ({
        collectionItemId: item.id,
        animeEntryId: item.animeEntryId,
        rankScore: item.rankScore,
        rankPosition: item.rankPosition,
        wins: item.wins,
        losses: item.losses,
        comparisonCount: item.comparisonCount,
        anime: toAnimeCardDTO(item.animeEntry),
      }));

      const allHistory = historiesMap.get(collectionId) ?? [];
      const { history, opponentSummaryById } = await buildScopedHistoryAndOpponents(
        allHistory,
        items
      );

      return { items, history, opponentSummaryById };
    }
  );
}

/**
 * Lazy-loads full comparison history + lightweight anime title map when the user opens
 * the "Edit Past Comparisons" drawer on a paginated collection ranking page.
 */
export async function getCollectionFullHistory(
  userId: string,
  collectionId: string
): Promise<{
  history: IndexedComparisonRecord[];
  opponentSummaryById: Record<string, OpponentSummaryDTO>;
}> {
  return cachedQuery(
    ["collection-full-history", userId, collectionId],
    [userCacheTag(userId), collectionCacheTag(userId, collectionId)],
    async () => {
      const [owned, historiesMap] = await Promise.all([
        db.collection.findFirst({
          where: { id: collectionId, userId },
          select: { id: true },
        }),
        fetchSessionHistoriesForCollections([collectionId]),
      ]);

      if (!owned) {
        throw new CollectionNotFoundError(collectionId);
      }

      const allHistory = historiesMap.get(collectionId) ?? [];
      const entryIds = new Set<string>();
      const indexed: IndexedComparisonRecord[] = allHistory.map((rec, i) => {
        entryIds.add(rec.leftId);
        entryIds.add(rec.rightId);
        return { ...rec, historyIndex: i };
      });

      const entries =
        entryIds.size > 0
          ? await db.animeEntry.findMany({
              where: { id: { in: [...entryIds] } },
              select: { id: true, titleEn: true, meanScore: true },
            })
          : [];

      const opponentSummaryById: Record<string, OpponentSummaryDTO> = {};
      for (const entry of entries) {
        opponentSummaryById[entry.id] = entry;
      }

      return { history: indexed, opponentSummaryById };
    }
  );
}

export async function applyCollectionOperations(
  userId: string,
  collectionId: string,
  operations: readonly SortingOperation[]
): Promise<BatchSyncReceiptDTO> {
  const receipt = await db.$transaction(async (tx) => {
    const collection = await tx.collection.findFirst({
      where: { id: collectionId, userId },
      include: { sortingSession: true },
    });
    if (!collection || !collection.sortingSession) {
      throw new CollectionNotFoundError(collectionId);
    }

    let nextState = deserializeSessionState(collection.sortingSession.stateJson);
    for (const op of operations) {
      if (op.type === "pick") {
        nextState = recordChoice(nextState, op.winnerAnimeEntryId, op.timestamp ?? Date.now());
      } else if (op.type === "undo") {
        nextState = undoLastChoice(nextState);
      } else if (op.type === "skip") {
        nextState = skipCurrentPair(nextState);
      } else {
        nextState = editComparison(
          nextState,
          op.historyIndex,
          op.winnerAnimeEntryId,
          op.timestamp ?? Date.now()
        );
      }
    }

    await persistRankingsForCollection(tx, collectionId, nextState);
    return {
      progress: getProgress(nextState),
      canUndo: nextState.history.length > 0,
    };
  }, TRANSACTION_OPTIONS);

  invalidateCollectionCache(userId, collectionId);
  return receipt;
}

export async function recordCollectionComparison(
  userId: string,
  collectionId: string,
  winnerAnimeEntryId: string
): Promise<CollectionDetailDTO> {
  await db.$transaction(async (tx) => {
    const collection = await tx.collection.findFirst({
      where: { id: collectionId, userId },
      include: { sortingSession: true },
    });
    if (!collection || !collection.sortingSession) {
      throw new CollectionNotFoundError(collectionId);
    }

    const currentState = deserializeSessionState(collection.sortingSession.stateJson);
    const nextState = recordChoice(currentState, winnerAnimeEntryId);
    await persistRankingsForCollection(tx, collectionId, nextState);
  }, TRANSACTION_OPTIONS);

  invalidateCollectionCache(userId, collectionId);
  return fetchCollectionWithDetails(userId, collectionId);
}

export async function undoCollectionComparison(
  userId: string,
  collectionId: string
): Promise<CollectionDetailDTO> {
  await db.$transaction(async (tx) => {
    const collection = await tx.collection.findFirst({
      where: { id: collectionId, userId },
      include: { sortingSession: true },
    });
    if (!collection || !collection.sortingSession) {
      throw new CollectionNotFoundError(collectionId);
    }

    const currentState = deserializeSessionState(collection.sortingSession.stateJson);
    const nextState = undoLastChoice(currentState);
    await persistRankingsForCollection(tx, collectionId, nextState);
  }, TRANSACTION_OPTIONS);

  invalidateCollectionCache(userId, collectionId);
  return fetchCollectionWithDetails(userId, collectionId);
}

export async function resetCollectionSorting(
  userId: string,
  collectionId: string
): Promise<CollectionDetailDTO> {
  await db.$transaction(async (tx) => {
    const collection = await tx.collection.findFirst({
      where: { id: collectionId, userId },
      include: {
        sortingSession: true,
        items: {
          select: {
            animeEntry: { select: ANIME_METADATA_SELECT },
          },
        },
      },
    });
    if (!collection || !collection.sortingSession) {
      throw new CollectionNotFoundError(collectionId);
    }

    const metadataById = buildMetadataById(collection.items.map((item) => item.animeEntry));
    const currentState = deserializeSessionState(collection.sortingSession.stateJson);
    const nextState = resetSession(currentState, currentState.seed + 1, metadataById);
    await persistRankingsForCollection(tx, collectionId, nextState);
  }, TRANSACTION_OPTIONS);

  invalidateCollectionCache(userId, collectionId);
  return fetchCollectionWithDetails(userId, collectionId);
}

export async function refreshCollectionMembership(
  userId: string,
  collectionId: string
): Promise<CollectionDetailDTO> {
  await db.$transaction(async (tx) => {
    const collection = await tx.collection.findFirst({
      where: { id: collectionId, userId },
      include: {
        sortingSession: true,
        items: { select: { animeEntryId: true } },
      },
    });
    if (!collection) {
      throw new CollectionNotFoundError(collectionId);
    }

    const filters = parseCollectionFilters(collection.filtersJson);
    const userPref = await tx.user.findUnique({
      where: { id: userId },
      select: { excludeHentai: true },
    });
    const matching = await tx.animeEntry.findMany({
      where: buildAnimeEntryWhereClause(userId, filters, {
        excludeHentai: userPref?.excludeHentai ?? true,
      }),
      orderBy: [{ malScore: "desc" }, { titleEn: "asc" }],
      select: ANIME_METADATA_SELECT,
    });

    const nextIds = matching.map((m) => m.id);
    const metadataById = buildMetadataById(matching);
    const nextIdSet = new Set(nextIds);
    const existingIdSet = new Set(collection.items.map((i) => i.animeEntryId));

    const toAdd = nextIds.filter((id) => !existingIdSet.has(id));
    const toRemove = collection.items
      .map((i) => i.animeEntryId)
      .filter((id) => !nextIdSet.has(id));

    if (toRemove.length > 0) {
      await tx.collectionItem.deleteMany({
        where: {
          collectionId,
          animeEntryId: { in: toRemove },
        },
      });
    }

    if (toAdd.length > 0) {
      await tx.collectionItem.createMany({
        data: toAdd.map((animeEntryId) => ({
          collectionId,
          animeEntryId,
          rankScore: 0,
          rankPosition: null,
          wins: 0,
          losses: 0,
          comparisonCount: 0,
        })),
      });
    }

    const currentState = collection.sortingSession
      ? deserializeSessionState(collection.sortingSession.stateJson)
      : createSortingSession(nextIds, deriveSeedFromString(collectionId), metadataById);

    const reconciled = reconcileSessionItems(
      currentState,
      nextIds,
      currentState.seed + 1,
      metadataById
    );
    await persistRankingsForCollection(tx, collectionId, reconciled);
  }, TRANSACTION_OPTIONS);

  invalidateCollectionCache(userId, collectionId);
  return fetchCollectionWithDetails(userId, collectionId);
}

function isBasicRatingCollection(filters: CollectionFilters, score: number): boolean {
  return isBasicRatingFilters(filters) && filters.scores[0] === score;
}

/**
 * Automatically creates (or updates membership of) basic single-score collections
 * ("Rated 10", "Rated 9", ...) for every MAL rating present in the user's synced list.
 */
export async function ensureBasicRatingCollections(
  userId: string
): Promise<{ createdCount: number; refreshedCount: number }> {
  const excludeHentai = await getUserExcludeHentai(userId);
  const [entries, existingCollections] = await Promise.all([
    db.animeEntry.findMany({
      where: buildAnimeEntryWhereClause(userId, parseCollectionFilters({}), { excludeHentai }),
      orderBy: [{ malScore: "desc" }, { titleEn: "asc" }],
      select: {
        ...ANIME_METADATA_SELECT,
        malScore: true,
      },
    }),
    db.collection.findMany({
      where: { userId },
      select: {
        id: true,
        filtersJson: true,
        items: { select: { animeEntryId: true } },
      },
    }),
  ]);

  const entriesByScore = new Map<number, typeof entries>();
  for (const entry of entries) {
    const bucket = entriesByScore.get(entry.malScore);
    if (bucket) {
      bucket.push(entry);
    } else {
      entriesByScore.set(entry.malScore, [entry]);
    }
  }

  const basicByScore = new Map<number, { id: string; itemIds: Set<string> }>();
  for (const col of existingCollections) {
    const parsed = parseCollectionFilters(col.filtersJson);
    const score = parsed.scores[0];
    if (score != null && isBasicRatingCollection(parsed, score) && !basicByScore.has(score)) {
      basicByScore.set(score, {
        id: col.id,
        itemIds: new Set(col.items.map((i) => i.animeEntryId)),
      });
    }
  }

  let createdCount = 0;
  let refreshedCount = 0;
  let attemptedWrite = false;
  const sortedScores = Array.from(entriesByScore.keys()).sort((a, b) => b - a);

  try {
    for (const score of sortedScores) {
      const bucket = entriesByScore.get(score);
      if (!bucket || bucket.length === 0) {
        continue;
      }

      const existing = basicByScore.get(score);
      if (!existing) {
        const filters = parseCollectionFilters({ scores: [score] });
        const name = generateCollectionName(filters);
        const entryIds = bucket.map((e) => e.id);
        const metadataById = buildMetadataById(bucket);
        const seed = deriveSeedFromString(`${userId}:${name}:${entryIds.length}`);
        const initialState = createSortingSession(entryIds, seed, metadataById);
        const progress = getProgress(initialState);

        attemptedWrite = true;
        await db.collection.create({
          data: {
            userId,
            name,
            description: null,
            filtersJson: toPrismaJson(filters),
            items: {
              createMany: {
                data: entryIds.map((animeEntryId) => ({
                  animeEntryId,
                  rankScore: 0,
                  rankPosition: null,
                  wins: 0,
                  losses: 0,
                  comparisonCount: 0,
                })),
              },
            },
            sortingSession: {
              create: {
                stateJson: sessionStateToPrismaJson(initialState),
                totalPairs: progress.total,
                completedPairs: progress.completed,
                isCompleted: progress.isCompleted,
              },
            },
          },
          select: { id: true },
        });
        createdCount += 1;
      } else {
        const needsRefresh =
          existing.itemIds.size !== bucket.length ||
          bucket.some((entry) => !existing.itemIds.has(entry.id));
        if (needsRefresh) {
          attemptedWrite = true;
          await refreshCollectionMembership(userId, existing.id);
          refreshedCount += 1;
        }
      }
    }

    for (const [score, existing] of basicByScore.entries()) {
      if (!entriesByScore.has(score) && existing.itemIds.size > 0) {
        attemptedWrite = true;
        await refreshCollectionMembership(userId, existing.id);
        refreshedCount += 1;
      }
    }

    return { createdCount, refreshedCount };
  } finally {
    if (attemptedWrite || createdCount > 0 || refreshedCount > 0) {
      invalidateUserCache(userId);
    }
  }
}

export async function updateUserContentPreferences(
  userId: string,
  prefs: { excludeHentai: boolean }
): Promise<{
  excludeHentai: boolean;
  refreshedCollections: number;
  createdCollections: number;
}> {
  let wroteToDb = false;
  try {
    wroteToDb = true;
    await db.user.update({
      where: { id: userId },
      data: { excludeHentai: prefs.excludeHentai },
    });

    const collections = await db.collection.findMany({
      where: { userId },
      select: { id: true },
    });

    for (const col of collections) {
      await refreshCollectionMembership(userId, col.id);
    }

    const { createdCount } = await ensureBasicRatingCollections(userId);

    return {
      excludeHentai: prefs.excludeHentai,
      refreshedCollections: collections.length,
      createdCollections: createdCount,
    };
  } finally {
    if (wroteToDb) {
      invalidateUserCache(userId);
    }
  }
}

export async function deleteCollection(userId: string, collectionId: string): Promise<boolean> {
  const collection = await db.collection.findFirst({
    where: { id: collectionId, userId },
    select: { id: true, name: true, filtersJson: true },
  });
  if (!collection) {
    return false;
  }

  const filters = parseCollectionFilters(collection.filtersJson);
  if (isBasicRatingFilters(filters)) {
    throw new ProtectedCollectionError(collection.name);
  }

  await db.collection.delete({
    where: { id: collection.id },
  });
  invalidateCollectionCache(userId, collection.id);
  return true;
}

/**
 * Clears all user sorting sessions, rankings, and collections while preserving the user account,
 * MAL OAuth tokens, and all synced AnimeEntry metadata, then recreates fresh basic Rated N lists.
 */
export async function clearUserSortingData(userId: string): Promise<{
  deletedCollections: number;
  recreatedCollections: number;
  preservedEntries: number;
}> {
  let wroteToDb = false;
  try {
    wroteToDb = true;
    const [deleted, preservedEntries] = await Promise.all([
      db.collection.deleteMany({ where: { userId } }),
      db.animeEntry.count({ where: { userId } }),
    ]);

    const { createdCount } = await ensureBasicRatingCollections(userId);

    return {
      deletedCollections: deleted.count,
      recreatedCollections: createdCount,
      preservedEntries,
    };
  } finally {
    if (wroteToDb) {
      invalidateUserCache(userId);
    }
  }
}

export async function getGlobalTierRankings(userId: string): Promise<GlobalRatingTierDTO[]> {
  return cachedQuery(["global-tier-rankings", userId], [userCacheTag(userId)], async () => {
    const collections = await db.collection.findMany({
      where: { userId },
      include: {
        sortingSession: {
          select: {
            totalPairs: true,
            completedPairs: true,
            isCompleted: true,
          },
        },
        items: {
          include: {
            animeEntry: {
              select: ANIME_CARD_SELECT,
            },
          },
          orderBy: RANKED_ITEM_ORDER_BY,
        },
      },
    });

    const basicCollections: Array<{
      score: number;
      collection: (typeof collections)[number];
    }> = [];
    const seenScores = new Set<number>();

    for (const collection of collections) {
      const parsed = parseCollectionFilters(collection.filtersJson);
      const score = parsed.scores[0];
      if (
        score == null ||
        !isBasicRatingCollection(parsed, score) ||
        seenScores.has(score) ||
        collection.items.length === 0
      ) {
        continue;
      }
      seenScores.add(score);
      basicCollections.push({ score, collection });
    }

    const historiesMap = await fetchSessionHistoriesForCollections(
      basicCollections.map((b) => b.collection.id)
    );

    const tiers: GlobalRatingTierDTO[] = basicCollections.map(({ score, collection }) => {
      const totalPairs = collection.sortingSession?.totalPairs ?? 0;
      const completedPairs = collection.sortingSession?.completedPairs ?? 0;
      const remaining = Math.max(0, totalPairs - completedPairs);
      const percent = totalPairs === 0 ? 100 : Math.round((completedPairs / totalPairs) * 100);
      const totalItems = collection.items.length;

      let comparedEntryCount = 0;
      const items: GlobalRankedItemDTO[] = collection.items.map((item, idx) => {
        if (item.comparisonCount > 0) {
          comparedEntryCount += 1;
        }
        const tierRank = idx + 1;
        const decimalScore = computeTierDecimalScore(score, tierRank, totalItems);
        return {
          collectionItemId: item.id,
          animeEntryId: item.animeEntryId,
          tierRank,
          decimalScore,
          decimalScoreFormatted: formatTierDecimalScore(decimalScore),
          isSorted: item.rankPosition != null,
          wins: item.wins,
          losses: item.losses,
          comparisonCount: item.comparisonCount,
          rankScore: item.rankScore,
          anime: toAnimeCardDTO(item.animeEntry),
        };
      });

      const comparedEntryPercent =
        totalItems === 0 ? 0 : Math.round((comparedEntryCount / totalItems) * 100);

      return {
        score,
        collectionId: collection.id,
        collectionName: collection.name,
        progress: {
          completed: completedPairs,
          total: totalPairs,
          remaining,
          percent,
          isCompleted: collection.sortingSession?.isCompleted ?? remaining === 0,
        },
        comparedEntryCount,
        comparedEntryPercent,
        history: historiesMap.get(collection.id) ?? [],
        items,
      };
    });

    return tiers.sort((a, b) => b.score - a.score);
  });
}

export async function getEndlessSortingData(
  userId: string,
  excludeHentaiOverride?: boolean
): Promise<EndlessSortingDataDTO> {
  const excludeHentai = await getUserExcludeHentai(userId, excludeHentaiOverride);
  return cachedQuery(
    ["endless-sorting-data", userId, String(excludeHentai)],
    [userCacheTag(userId)],
    async () => {
      const [animeEntries, collections] = await Promise.all([
        db.animeEntry.findMany({
          where: buildAnimeEntryWhereClause(userId, parseCollectionFilters({}), { excludeHentai }),
          select: ANIME_CARD_SELECT,
        }),
        db.collection.findMany({
          where: { userId },
          include: {
            sortingSession: true,
            items: { select: { animeEntryId: true } },
          },
        }),
      ]);

      const mapped: EndlessCollectionDTO[] = collections.map((collection) => {
        const filters = parseCollectionFilters(collection.filtersJson);
        const score = filters.scores[0] ?? null;
        const isBasic = score != null && isBasicRatingCollection(filters, score);
        const itemIds = collection.items.map((item) => item.animeEntryId);
        const sessionState = collection.sortingSession
          ? deserializeSessionState(collection.sortingSession.stateJson)
          : createSortingSession(itemIds, deriveSeedFromString(collection.id));

        return {
          id: collection.id,
          name: collection.name,
          score,
          isBasicRating: isBasic,
          filterBadges: formatFilterBadges(filters),
          compactSession: toCompactSessionState(sessionState),
        };
      });

      mapped.sort((a, b) => {
        if (a.isBasicRating !== b.isBasicRating) {
          return a.isBasicRating ? -1 : 1;
        }
        const scoreDiff = (b.score ?? 0) - (a.score ?? 0);
        if (scoreDiff !== 0) {
          return scoreDiff;
        }
        return a.name.localeCompare(b.name);
      });

      return {
        animeEntries: animeEntries.map(toAnimeCardDTO),
        collections: mapped,
      };
    }
  );
}

export async function computeFreshUserProfileStats(
  userId: string,
  excludeHentaiOverride?: boolean
): Promise<ProfileStatsSummary> {
  const excludeHentai = await getUserExcludeHentai(userId, excludeHentaiOverride);
  const [animeEntries, collections] = await Promise.all([
    db.animeEntry.findMany({
      where: buildAnimeEntryWhereClause(userId, parseCollectionFilters({}), { excludeHentai }),
      select: ANIME_CARD_SELECT,
    }),
    db.collection.findMany({
      where: { userId },
      include: {
        sortingSession: {
          select: {
            totalPairs: true,
            completedPairs: true,
          },
        },
        items: {
          select: {
            animeEntryId: true,
            comparisonCount: true,
          },
        },
      },
    }),
  ]);

  const historiesMap = await fetchSessionHistoriesForCollections(collections.map((c) => c.id));

  const comparisons: ProfileComparisonInput[] = [];
  const tiers: ProfileTierInput[] = [];

  for (const collection of collections) {
    const parsed = parseCollectionFilters(collection.filtersJson);
    const score = parsed.scores[0];
    const isBasic = score != null && isBasicRatingCollection(parsed, score);

    const history = historiesMap.get(collection.id) ?? [];
    for (const record of history) {
      comparisons.push({
        winnerId: record.winnerId,
        loserId: record.loserId,
      });
    }

    if (isBasic && collection.items.length > 0) {
      const comparedEntryCount = collection.items.filter((i) => i.comparisonCount > 0).length;
      tiers.push({
        score,
        collectionId: collection.id,
        collectionName: collection.name,
        itemCount: collection.items.length,
        comparedEntryCount,
        completedPairs: collection.sortingSession?.completedPairs ?? 0,
        totalPairs: collection.sortingSession?.totalPairs ?? 0,
      });
    }
  }

  return computeProfileStats(animeEntries, comparisons, tiers);
}

export async function getUserProfileStats(
  userId: string,
  excludeHentaiOverride?: boolean
): Promise<ProfileStatsSummary> {
  const excludeHentai = await getUserExcludeHentai(userId, excludeHentaiOverride);
  return cachedQuery(
    ["user-profile-stats", userId, String(excludeHentai)],
    [userCacheTag(userId)],
    () => computeFreshUserProfileStats(userId, excludeHentai)
  );
}
