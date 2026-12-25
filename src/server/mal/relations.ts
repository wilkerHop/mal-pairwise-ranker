import {
  compareReleaseOrder,
  computeAllRelationSummaries,
  decodePersistedRelationSummary,
  encodePersistedRelationSummary,
  isLegacyUnanchoredRelationSummary,
  MAX_RELATION_CHAIN_DEPTH,
  type RelationGraphEntry,
  type RelationTargetMetadata,
} from "@/core/sorting/relations";
import {
  fetchAnimeRelationDetails,
  MalApiError,
  type FetchLike,
  type MalAnimeRelationDetails,
} from "@/lib/mal/client";
import { invalidateUserCache } from "@/server/cache";
import { db } from "@/server/db";
import { getValidMalAccessToken } from "./sync";

const MAX_REQUEST_IDS = 12;
const MAX_PREQUEL_HOPS = 8;
const MAX_EXTRA_HOP_FETCHES = 18;

export interface ResolveRelationsResult {
  relations: Record<string, string | null>;
  fetchedCount: number;
}

export interface ResolveRelationsOptions {
  forceRefresh?: boolean;
}

/**
 * Resolves MAL `related_anime` descriptions on demand for a small batch of visible/upcoming
 * anime entries whose `relationSummary` is `null` (unchecked) or uses a legacy pre-chronological
 * format, following up to `MAX_PREQUEL_HOPS` prequel hops (including external/unscored franchise
 * entries) so chronological root anchoring and release years resolve accurately.
 *
 * Persists `""` as the confirmed-standalone sentinel when an entry has no related anime so
 * it is never re-fetched on future renders or syncs.
 */
export async function resolveAnimeRelationsForEntries(
  userId: string,
  animeEntryIds: readonly string[],
  fetchImpl: FetchLike = fetch,
  options: ResolveRelationsOptions = {}
): Promise<ResolveRelationsResult> {
  const uniqueIds = Array.from(new Set(animeEntryIds)).slice(0, MAX_REQUEST_IDS);
  if (uniqueIds.length === 0) {
    return { relations: {}, fetchedCount: 0 };
  }

  const targetEntries = await db.animeEntry.findMany({
    where: {
      userId,
      id: { in: uniqueIds },
    },
    select: {
      id: true,
      malAnimeId: true,
      titleEn: true,
      titleMain: true,
      mediaType: true,
      season: true,
      seasonYear: true,
      relationSummary: true,
    },
  });

  const forceRefresh = options.forceRefresh ?? false;
  const relations: Record<string, string | null> = {};
  const targetsToResolve = targetEntries.filter((entry) => {
    if (
      !forceRefresh &&
      entry.relationSummary !== null &&
      !isLegacyUnanchoredRelationSummary(entry.relationSummary)
    ) {
      relations[entry.id] = decodePersistedRelationSummary(entry.relationSummary);
      return false;
    }
    return true;
  });

  if (targetsToResolve.length === 0) {
    return { relations, fetchedCount: 0 };
  }

  // Pre-seed fallback cached summaries for legacy targets in case MAL is unavailable/rate-limited
  for (const entry of targetsToResolve) {
    if (entry.relationSummary !== null) {
      relations[entry.id] = decodePersistedRelationSummary(entry.relationSummary);
    }
  }

  let accessToken: string;
  try {
    accessToken = await getValidMalAccessToken(userId, fetchImpl);
  } catch {
    return { relations, fetchedCount: 0 };
  }

  // Load lightweight library index so relation labels prefer English titles and use stored
  // season/seasonYear release metadata for chronological anchoring.
  const libraryRows = await db.animeEntry.findMany({
    where: { userId },
    select: {
      id: true,
      malAnimeId: true,
      titleEn: true,
      titleMain: true,
      mediaType: true,
      season: true,
      seasonYear: true,
      relationSummary: true,
    },
  });

  const libraryByMalId = new Map(libraryRows.map((row) => [row.malAnimeId, row]));
  const fetchedDetailsByMalId = new Map<number, MalAnimeRelationDetails>();
  const refTitleByMalId = new Map<number, string>();
  let fetchedCount = 0;
  let rateLimited = false;

  async function fetchBatch(malIds: readonly number[]): Promise<void> {
    if (rateLimited || malIds.length === 0) {
      return;
    }
    const results = await Promise.all(
      malIds.map(async (malAnimeId) => {
        try {
          const details = await fetchAnimeRelationDetails(accessToken, malAnimeId, fetchImpl);
          return { malAnimeId, details, rateLimited: false };
        } catch (err) {
          if (err instanceof MalApiError && (err.status === 429 || err.status === 401)) {
            return { malAnimeId, details: null, rateLimited: true };
          }
          return { malAnimeId, details: null, rateLimited: false };
        }
      })
    );

    for (const item of results) {
      if (item.rateLimited) {
        rateLimited = true;
      } else if (item.details !== null) {
        fetchedDetailsByMalId.set(item.malAnimeId, item.details);
        fetchedCount += 1;
        for (const rel of item.details.relatedAnime) {
          if (!refTitleByMalId.has(rel.malAnimeId)) {
            refTitleByMalId.set(rel.malAnimeId, rel.title);
          }
        }
      }
    }
  }

  // 1. Fetch relation details for all requested target entries in parallel
  const targetMalIds = new Set(targetsToResolve.map((entry) => entry.malAnimeId));
  await fetchBatch(targetsToResolve.map((entry) => entry.malAnimeId));

  // 2. Follow up to MAX_PREQUEL_HOPS prequel links — including external/unscored franchise nodes
  // (e.g. Jujutsu Kaisen 0 or an unscored Season 1) — so we obtain release dates and full chains.
  const hopMalIds = new Set<number>();
  let extraFetchesRemaining = MAX_EXTRA_HOP_FETCHES;
  let frontier = Array.from(fetchedDetailsByMalId.keys());

  for (let hop = 0; hop < MAX_PREQUEL_HOPS && !rateLimited && extraFetchesRemaining > 0; hop += 1) {
    const nextMalIds: number[] = [];
    const seenNext = new Set<number>();

    for (const malId of frontier) {
      const details = fetchedDetailsByMalId.get(malId);
      if (!details) continue;
      for (const rel of details.relatedAnime) {
        if (rel.relationType.trim().toLowerCase() !== "prequel") continue;
        if (!fetchedDetailsByMalId.has(rel.malAnimeId) && !seenNext.has(rel.malAnimeId)) {
          seenNext.add(rel.malAnimeId);
          nextMalIds.push(rel.malAnimeId);
        }
      }
    }

    if (nextMalIds.length === 0) {
      break;
    }

    const batch = nextMalIds.slice(0, extraFetchesRemaining);
    extraFetchesRemaining -= batch.length;
    await fetchBatch(batch);
    for (const malId of batch) {
      if (fetchedDetailsByMalId.has(malId)) {
        hopMalIds.add(malId);
      }
    }
    frontier = batch;
  }

  // 3. Also fetch 1-hop metadata for sequel targets of requested entries when missing release year
  // (e.g. an isolated Jujutsu Kaisen 0 Movie pointing via `sequel` to an unscored Jujutsu Kaisen (2020)).
  if (!rateLimited && extraFetchesRemaining > 0) {
    const sequelLookupIds: number[] = [];
    const seenSequel = new Set<number>();
    for (const target of targetsToResolve) {
      const details = fetchedDetailsByMalId.get(target.malAnimeId);
      if (!details) continue;
      for (const rel of details.relatedAnime) {
        if (rel.relationType.trim().toLowerCase() !== "sequel") continue;
        if (fetchedDetailsByMalId.has(rel.malAnimeId) || seenSequel.has(rel.malAnimeId)) {
          continue;
        }
        const libRow = libraryByMalId.get(rel.malAnimeId);
        if (libRow && libRow.seasonYear !== null) {
          continue;
        }
        seenSequel.add(rel.malAnimeId);
        sequelLookupIds.push(rel.malAnimeId);
      }
    }
    if (sequelLookupIds.length > 0) {
      const batch = sequelLookupIds.slice(0, extraFetchesRemaining);
      extraFetchesRemaining -= batch.length;
      await fetchBatch(batch);
    }
  }

  if (fetchedDetailsByMalId.size === 0) {
    return { relations, fetchedCount: 0 };
  }

  // Merge library metadata with MAL detail responses (giving priority to library English titles
  // while enriching missing season/seasonYear/startDate/mediaType from live MAL detail payloads).
  const knownMetaByMalId = new Map<number, RelationTargetMetadata>();
  for (const row of libraryRows) {
    knownMetaByMalId.set(row.malAnimeId, {
      titleEn: row.titleEn,
      titleMain: row.titleMain,
      mediaType: row.mediaType,
      seasonYear: row.seasonYear,
      season: row.season,
    });
  }

  for (const [malAnimeId, details] of fetchedDetailsByMalId.entries()) {
    const existing = knownMetaByMalId.get(malAnimeId);
    const fallbackTitle = refTitleByMalId.get(malAnimeId) ?? "";
    if (!existing) {
      knownMetaByMalId.set(malAnimeId, {
        titleEn: details.titleEn || details.titleMain || fallbackTitle,
        titleMain: details.titleMain || details.titleEn || fallbackTitle,
        mediaType: details.mediaType,
        seasonYear: details.seasonYear,
        season: details.season,
        startDate: details.startDate,
      });
    } else {
      knownMetaByMalId.set(malAnimeId, {
        titleEn: existing.titleEn || details.titleEn || details.titleMain || fallbackTitle,
        titleMain: existing.titleMain || details.titleMain || fallbackTitle,
        mediaType: existing.mediaType ?? details.mediaType,
        seasonYear: existing.seasonYear ?? details.seasonYear,
        season: existing.season ?? details.season,
        startDate: existing.startDate ?? details.startDate,
      });
    }
  }

  // Build relation graph over all fetched nodes (including external prequel hops so chains verify).
  const graphEntries: RelationGraphEntry[] = [];
  for (const [malAnimeId, details] of fetchedDetailsByMalId.entries()) {
    const meta = knownMetaByMalId.get(malAnimeId);
    const fallbackTitle = refTitleByMalId.get(malAnimeId) ?? "";
    graphEntries.push({
      malAnimeId,
      titleEn: meta?.titleEn || details.titleEn || details.titleMain || fallbackTitle,
      titleMain: meta?.titleMain || details.titleMain || fallbackTitle,
      mediaType: meta?.mediaType ?? details.mediaType,
      seasonYear: meta?.seasonYear ?? details.seasonYear,
      season: meta?.season ?? details.season,
      startDate: meta?.startDate ?? details.startDate,
      relatedAnime: details.relatedAnime,
    });
  }

  const summaries = computeAllRelationSummaries(graphEntries, knownMetaByMalId);
  const updates: Array<{ id: string; summary: string }> = [];
  const traversalHeightCache = new Map<number, number>();
  const visitingTraversal = new Set<number>();

  function getCompletedPrequelDepth(malAnimeId: number): number | null {
    const cached = traversalHeightCache.get(malAnimeId);
    if (cached !== undefined) {
      return cached;
    }
    if (visitingTraversal.has(malAnimeId)) {
      return null;
    }
    const details = fetchedDetailsByMalId.get(malAnimeId);
    if (!details) {
      return null;
    }

    const ownerMeta = knownMetaByMalId.get(malAnimeId);
    visitingTraversal.add(malAnimeId);
    let maxHeight = 0;

    for (const rel of details.relatedAnime) {
      if (rel.relationType.trim().toLowerCase() !== "prequel") continue;
      const relMeta = knownMetaByMalId.get(rel.malAnimeId);
      const cmp = compareReleaseOrder(relMeta, ownerMeta);
      if (cmp !== null && cmp > 0) {
        // Later-released retroactive prequels terminate anchor traversal without needing deeper hops.
        continue;
      }
      if (!fetchedDetailsByMalId.has(rel.malAnimeId)) {
        visitingTraversal.delete(malAnimeId);
        return null;
      }
      const childHeight = getCompletedPrequelDepth(rel.malAnimeId);
      if (childHeight === null || childHeight + 1 > MAX_RELATION_CHAIN_DEPTH) {
        visitingTraversal.delete(malAnimeId);
        return null;
      }
      maxHeight = Math.max(maxHeight, childHeight + 1);
    }

    visitingTraversal.delete(malAnimeId);
    traversalHeightCache.set(malAnimeId, maxHeight);
    return maxHeight;
  }

  for (const [malAnimeId] of fetchedDetailsByMalId.entries()) {
    const row = libraryByMalId.get(malAnimeId);
    if (!row) continue;

    const isTarget = targetMalIds.has(malAnimeId);
    const isHop = hopMalIds.has(malAnimeId);
    if (!isTarget && !isHop) {
      // Never persist summaries for step-3 sequel release-year lookup nodes whose prequel chains were not traversed.
      continue;
    }

    const summary = summaries.get(malAnimeId) ?? null;
    const traversalComplete = getCompletedPrequelDepth(malAnimeId) !== null;
    const hasVerifiedExisting =
      row.relationSummary !== null && !isLegacyUnanchoredRelationSummary(row.relationSummary);

    if (!traversalComplete && (!isTarget || hasVerifiedExisting || rateLimited)) {
      if (uniqueIds.includes(row.id)) {
        relations[row.id] = hasVerifiedExisting
          ? decodePersistedRelationSummary(row.relationSummary)
          : (summary ?? relations[row.id] ?? null);
      }
      continue;
    }

    const persistedValue = encodePersistedRelationSummary(summary);
    if (row.relationSummary !== persistedValue) {
      updates.push({ id: row.id, summary: persistedValue });
    }
    if (uniqueIds.includes(row.id)) {
      relations[row.id] = summary;
    }
  }

  if (updates.length > 0) {
    try {
      await Promise.allSettled(
        updates.map(({ id, summary }) =>
          db.animeEntry.update({
            where: { id },
            data: { relationSummary: summary },
          })
        )
      );
    } finally {
      invalidateUserCache(userId);
    }
  }

  return { relations, fetchedCount };
}
