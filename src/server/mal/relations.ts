import { computeAllRelationSummaries, type RelationGraphEntry } from "@/core/sorting/relations";
import { fetchAnimeRelatedEntries, MalApiError, type FetchLike } from "@/lib/mal/client";
import type { MalRelatedAnimeRef } from "@/lib/mal/schemas";
import { invalidateUserCache } from "@/server/cache";
import { db } from "@/server/db";
import { getValidMalAccessToken } from "./sync";

const MAX_REQUEST_IDS = 12;
const MAX_PREQUEL_HOPS = 8;
const MAX_EXTRA_HOP_FETCHES = 16;

export interface ResolveRelationsResult {
  relations: Record<string, string | null>;
  fetchedCount: number;
}

/**
 * Resolves MAL `related_anime` descriptions on demand for a small batch of visible/upcoming
 * anime entries whose `relationSummary` is still `null` (unchecked), following up to 4 prequel
 * hops within the user's library so sequel ordinals ("2nd/3rd entry of X") resolve accurately.
 *
 * Persists `""` as the confirmed-standalone sentinel when an entry has no related anime so
 * it is never re-fetched on future renders or syncs.
 */
export async function resolveAnimeRelationsForEntries(
  userId: string,
  animeEntryIds: readonly string[],
  fetchImpl: FetchLike = fetch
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
      relationSummary: true,
    },
  });

  const relations: Record<string, string | null> = {};
  const uncheckedTargets = targetEntries.filter((entry) => {
    if (entry.relationSummary !== null) {
      relations[entry.id] = entry.relationSummary || null;
      return false;
    }
    return true;
  });

  if (uncheckedTargets.length === 0) {
    return { relations, fetchedCount: 0 };
  }

  let accessToken: string;
  try {
    accessToken = await getValidMalAccessToken(userId, fetchImpl);
  } catch {
    return { relations, fetchedCount: 0 };
  }

  // Load lightweight library title index so relation labels prefer English titles
  // and prequel hops can be verified against the user's scored library.
  const libraryRows = await db.animeEntry.findMany({
    where: { userId },
    select: {
      id: true,
      malAnimeId: true,
      titleEn: true,
      titleMain: true,
      mediaType: true,
      relationSummary: true,
    },
  });

  const libraryByMalId = new Map(libraryRows.map((row) => [row.malAnimeId, row]));
  const fetchedRelatedByMalId = new Map<number, MalRelatedAnimeRef[]>();
  let fetchedCount = 0;
  let rateLimited = false;

  async function fetchBatch(malIds: readonly number[]): Promise<void> {
    if (rateLimited || malIds.length === 0) {
      return;
    }
    const results = await Promise.all(
      malIds.map(async (malAnimeId) => {
        try {
          const rels = await fetchAnimeRelatedEntries(accessToken, malAnimeId, fetchImpl);
          return { malAnimeId, rels, rateLimited: false };
        } catch (err) {
          if (err instanceof MalApiError && (err.status === 429 || err.status === 401)) {
            return { malAnimeId, rels: null, rateLimited: true };
          }
          return { malAnimeId, rels: null, rateLimited: false };
        }
      })
    );

    for (const item of results) {
      if (item.rateLimited) {
        rateLimited = true;
      } else if (item.rels !== null) {
        fetchedRelatedByMalId.set(item.malAnimeId, item.rels);
        fetchedCount += 1;
      }
    }
  }

  // 1. Fetch relations for all requested unchecked entries in parallel
  await fetchBatch(uncheckedTargets.map((entry) => entry.malAnimeId));

  // 2. Follow up to MAX_PREQUEL_HOPS prequel links inside the user's library so
  // multi-season chains resolve to verified ordinals ("2nd/3rd entry of X") immediately.
  let extraFetchesRemaining = MAX_EXTRA_HOP_FETCHES;
  let frontier = Array.from(fetchedRelatedByMalId.keys());

  for (let hop = 0; hop < MAX_PREQUEL_HOPS && !rateLimited && extraFetchesRemaining > 0; hop += 1) {
    const nextMalIds: number[] = [];
    const seenNext = new Set<number>();

    for (const malId of frontier) {
      const rels = fetchedRelatedByMalId.get(malId);
      if (!rels) continue;
      for (const rel of rels) {
        if (rel.relationType.trim().toLowerCase() !== "prequel") continue;
        if (
          !fetchedRelatedByMalId.has(rel.malAnimeId) &&
          !seenNext.has(rel.malAnimeId) &&
          libraryByMalId.has(rel.malAnimeId)
        ) {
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
    frontier = batch;
  }

  if (fetchedRelatedByMalId.size === 0) {
    return { relations, fetchedCount: 0 };
  }

  // Build relation graph over fetched nodes (only nodes with confirmed related_anime
  // belong in the graph so un-fetched intermediates are never falsely treated as roots).
  const graphEntries: RelationGraphEntry[] = [];
  for (const [malAnimeId, relatedAnime] of fetchedRelatedByMalId.entries()) {
    const row = libraryByMalId.get(malAnimeId);
    if (!row) continue;
    graphEntries.push({
      malAnimeId,
      titleEn: row.titleEn,
      titleMain: row.titleMain,
      mediaType: row.mediaType,
      relatedAnime,
    });
  }

  const summaries = computeAllRelationSummaries(graphEntries, libraryByMalId);
  const updates: Array<{ id: string; summary: string }> = [];

  for (const [malAnimeId] of fetchedRelatedByMalId.entries()) {
    const row = libraryByMalId.get(malAnimeId);
    if (!row) continue;
    const summary = summaries.get(malAnimeId) ?? null;
    const persistedValue = summary ?? "";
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
