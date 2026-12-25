import { Prisma } from "@prisma/client";
import {
  encodePersistedRelationSummary,
  isLegacyUnanchoredRelationSummary,
} from "@/core/sorting/relations";
import { getServerEnv } from "@/lib/env";
import {
  enrichMissingAnimeRelations,
  fetchAllScoredAnime,
  refreshMalAccessToken,
  type FetchLike,
} from "@/lib/mal/client";
import { decryptToken, encryptToken } from "@/lib/mal/crypto";
import type {
  MalTokenResponse,
  MalUserProfile,
  NormalizedAnimeEntry,
} from "@/lib/mal/schemas";
import { invalidateUserCache } from "@/server/cache";
import { ensureBasicRatingCollections } from "@/server/collections/service";
import { db } from "@/server/db";

const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;
const CREATE_BATCH_SIZE = 250;
const UPDATE_BATCH_SIZE = 100;
const ID_CHUNK_SIZE = 500;
const DEFAULT_SYNC_RELATION_FETCH_LIMIT = 25;

interface ExistingAnimeSnapshot {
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
  malStatus: string | null;
  meanScore: number | null;
  numEpisodes: number | null;
  averageEpisodeDuration: number | null;
  mediaType: string | null;
  source: string | null;
  rating: string | null;
  relationSummary: string | null;
}

function stringArraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

function hasAnimeEntryChanged(
  existing: ExistingAnimeSnapshot,
  incoming: NormalizedAnimeEntry
): boolean {
  return (
    existing.titleMain !== incoming.titleMain ||
    existing.titleEn !== incoming.titleEn ||
    existing.titleJa !== incoming.titleJa ||
    existing.posterUrl !== incoming.posterUrl ||
    existing.season !== incoming.season ||
    existing.seasonYear !== incoming.seasonYear ||
    existing.malScore !== incoming.malScore ||
    existing.malStatus !== incoming.malStatus ||
    existing.meanScore !== incoming.meanScore ||
    existing.numEpisodes !== incoming.numEpisodes ||
    existing.averageEpisodeDuration !== incoming.averageEpisodeDuration ||
    existing.mediaType !== incoming.mediaType ||
    existing.source !== incoming.source ||
    existing.rating !== incoming.rating ||
    existing.relationSummary !== incoming.relationSummary ||
    !stringArraysEqual(existing.studios, incoming.studios) ||
    !stringArraysEqual(existing.genres, incoming.genres)
  );
}

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export async function upsertMalUserAndTokens(
  profile: MalUserProfile,
  tokens: MalTokenResponse
): Promise<{ userId: string }> {
  const env = getServerEnv();
  const accessTokenEncrypted = encryptToken(tokens.access_token, env.TOKEN_ENCRYPTION_KEY);
  const refreshTokenEncrypted = encryptToken(tokens.refresh_token, env.TOKEN_ENCRYPTION_KEY);
  const expiresAt = new Date(Date.now() + tokens.expires_in * 1000);

  const user = await db.user.upsert({
    where: { malUserId: profile.id },
    create: {
      malUserId: profile.id,
      malUsername: profile.name,
      avatarUrl: profile.picture ?? null,
    },
    update: {
      malUsername: profile.name,
      avatarUrl: profile.picture ?? null,
    },
    select: { id: true },
  });

  await db.malToken.upsert({
    where: { userId: user.id },
    create: {
      userId: user.id,
      accessTokenEncrypted,
      refreshTokenEncrypted,
      expiresAt,
    },
    update: {
      accessTokenEncrypted,
      refreshTokenEncrypted,
      expiresAt,
    },
  });

  return { userId: user.id };
}

export async function getValidMalAccessToken(
  userId: string,
  fetchImpl: FetchLike = fetch
): Promise<string> {
  const env = getServerEnv();
  const tokenRecord = await db.malToken.findUnique({
    where: { userId },
  });

  if (!tokenRecord) {
    throw new Error("No MAL OAuth token stored for this user. Please reconnect to MAL.");
  }

  const now = Date.now();
  if (tokenRecord.expiresAt.getTime() - now > TOKEN_REFRESH_BUFFER_MS) {
    return decryptToken(tokenRecord.accessTokenEncrypted, env.TOKEN_ENCRYPTION_KEY);
  }

  const refreshToken = decryptToken(tokenRecord.refreshTokenEncrypted, env.TOKEN_ENCRYPTION_KEY);
  const refreshed = await refreshMalAccessToken(
    {
      refreshToken,
      clientId: env.MAL_CLIENT_ID,
      clientSecret: env.MAL_CLIENT_SECRET,
    },
    fetchImpl
  );

  await db.malToken.update({
    where: { userId },
    data: {
      accessTokenEncrypted: encryptToken(refreshed.access_token, env.TOKEN_ENCRYPTION_KEY),
      refreshTokenEncrypted: encryptToken(refreshed.refresh_token, env.TOKEN_ENCRYPTION_KEY),
      expiresAt: new Date(Date.now() + refreshed.expires_in * 1000),
    },
  });

  return refreshed.access_token;
}

export interface SyncAnimeResult {
  syncedCount: number;
  removedCount: number;
  collectionsCreated: number;
  collectionsRefreshed: number;
  lastSyncedAt: string;
}

export interface SyncAnimeOptions {
  /** Whether to fall back to per-anime `/anime/{id}?fields=related_anime` calls during sync */
  enrichRelations?: boolean;
  /** Cap per-anime relation lookups per sync to stay fast on serverless runtimes */
  maxRelationFetches?: number;
}

export async function syncUserAnimeList(
  userId: string,
  fetchImpl: FetchLike = fetch,
  options: SyncAnimeOptions = {}
): Promise<SyncAnimeResult> {
  const accessToken = await getValidMalAccessToken(userId, fetchImpl);
  const scoredEntries = await fetchAllScoredAnime(accessToken, {}, fetchImpl);
  const syncedAt = new Date();
  const activeMalIds = scoredEntries.map((e) => e.malAnimeId);

  const existingEntries = await db.animeEntry.findMany({
    where: { userId },
    select: {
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
      malStatus: true,
      meanScore: true,
      numEpisodes: true,
      averageEpisodeDuration: true,
      mediaType: true,
      source: true,
      rating: true,
      relationSummary: true,
    },
  });

  const existingByMalId = new Map<number, ExistingAnimeSnapshot>(
    existingEntries.map((entry) => [entry.malAnimeId, entry])
  );

  // Carry forward cached relationSummary (including "" confirmed-standalone sentinel)
  // and fall back to throttled GET /anime/{id}?fields=related_anime,... if /users/@me/animelist omitted related_anime.
  // Legacy pre-chronological sequel/prequel summaries (missing `(YYYY)`) stay as a fallback if skipped/rate-limited
  // but are NOT added to `cachedRelationIds` so sync actively refreshes them.
  const cachedRelationIds = new Set<number>();
  for (const entry of scoredEntries) {
    const existing = existingByMalId.get(entry.malAnimeId);
    if (existing && existing.relationSummary !== null && entry.relatedAnime.length === 0) {
      entry.relationSummary = existing.relationSummary;
      if (!isLegacyUnanchoredRelationSummary(existing.relationSummary)) {
        cachedRelationIds.add(entry.malAnimeId);
      }
    }
  }

  const shouldEnrichRelations = options.enrichRelations ?? true;
  if (shouldEnrichRelations) {
    const relationStats = await enrichMissingAnimeRelations(
      accessToken,
      scoredEntries,
      {
        skipMalIds: cachedRelationIds,
        maxFetches: options.maxRelationFetches ?? DEFAULT_SYNC_RELATION_FETCH_LIMIT,
      },
      fetchImpl
    );
    if (scoredEntries.length > 0 && relationStats.inlineCount === 0) {
      console.info(
        `[mal-sync] /users/@me/animelist omitted related_anime; enriched ${relationStats.fetchedCount} entries via /anime/{id} (resolved=${relationStats.resolvedCount}, missing=${relationStats.missingCount}, rateLimited=${relationStats.rateLimited})`
      );
    }
  } else if (scoredEntries.some((entry) => entry.relatedAnime.length > 0)) {
    for (const entry of scoredEntries) {
      entry.relationSummary = encodePersistedRelationSummary(entry.relationSummary);
    }
  }

  const toCreate: NormalizedAnimeEntry[] = [];
  const toUpdate: Array<{ id: string; entry: NormalizedAnimeEntry }> = [];
  const unchangedIds: string[] = [];

  for (const entry of scoredEntries) {
    const existing = existingByMalId.get(entry.malAnimeId);
    if (!existing) {
      toCreate.push(entry);
    } else if (hasAnimeEntryChanged(existing, entry)) {
      toUpdate.push({ id: existing.id, entry });
    } else {
      unchangedIds.push(existing.id);
    }
  }

  let wroteToDb = false;

  try {
    for (const batch of chunkArray(toCreate, CREATE_BATCH_SIZE)) {
      wroteToDb = true;
      await db.animeEntry.createMany({
        data: batch.map((entry) => ({
          userId,
          malAnimeId: entry.malAnimeId,
          titleMain: entry.titleMain,
          titleEn: entry.titleEn,
          titleJa: entry.titleJa,
          posterUrl: entry.posterUrl,
          season: entry.season,
          seasonYear: entry.seasonYear,
          studios: entry.studios,
          genres: entry.genres,
          malScore: entry.malScore,
          malStatus: entry.malStatus,
          meanScore: entry.meanScore,
          numEpisodes: entry.numEpisodes,
          averageEpisodeDuration: entry.averageEpisodeDuration,
          mediaType: entry.mediaType,
          source: entry.source,
          rating: entry.rating,
          relationSummary: entry.relationSummary,
          syncedAt,
        })),
        skipDuplicates: true,
      });
    }

    for (const batch of chunkArray(toUpdate, UPDATE_BATCH_SIZE)) {
      wroteToDb = true;
      const rows = batch.map(({ id, entry }) => ({
        id,
        titleMain: entry.titleMain,
        titleEn: entry.titleEn,
        titleJa: entry.titleJa,
        posterUrl: entry.posterUrl,
        season: entry.season,
        seasonYear: entry.seasonYear,
        studios: entry.studios,
        genres: entry.genres,
        malScore: entry.malScore,
        malStatus: entry.malStatus,
        meanScore: entry.meanScore,
        numEpisodes: entry.numEpisodes,
        averageEpisodeDuration: entry.averageEpisodeDuration,
        mediaType: entry.mediaType,
        source: entry.source,
        rating: entry.rating,
        relationSummary: entry.relationSummary,
      }));
      const payloadJson = JSON.stringify(rows);

      await db.$executeRaw(
        Prisma.sql`
          UPDATE "AnimeEntry" AS ae
          SET
            "titleMain" = v."titleMain",
            "titleEn" = v."titleEn",
            "titleJa" = v."titleJa",
            "posterUrl" = v."posterUrl",
            "season" = v."season",
            "seasonYear" = v."seasonYear",
            "studios" = v."studios",
            "genres" = v."genres",
            "malScore" = v."malScore",
            "malStatus" = v."malStatus",
            "meanScore" = v."meanScore",
            "numEpisodes" = v."numEpisodes",
            "averageEpisodeDuration" = v."averageEpisodeDuration",
            "mediaType" = v."mediaType",
            "source" = v."source",
            "rating" = v."rating",
            "relationSummary" = v."relationSummary",
            "syncedAt" = ${syncedAt},
            "updatedAt" = NOW()
          FROM jsonb_to_recordset(${payloadJson}::jsonb) AS v(
            "id" text,
            "titleMain" text,
            "titleEn" text,
            "titleJa" text,
            "posterUrl" text,
            "season" text,
            "seasonYear" integer,
            "studios" text[],
            "genres" text[],
            "malScore" integer,
            "malStatus" text,
            "meanScore" double precision,
            "numEpisodes" integer,
            "averageEpisodeDuration" integer,
            "mediaType" text,
            "source" text,
            "rating" text,
            "relationSummary" text
          )
          WHERE ae."id" = v."id"
            AND ae."userId" = ${userId}
        `
      );
    }

    for (const idChunk of chunkArray(unchangedIds, ID_CHUNK_SIZE)) {
      wroteToDb = true;
      await db.animeEntry.updateMany({
        where: { id: { in: idChunk } },
        data: { syncedAt },
      });
    }

    wroteToDb = true;
    const deleted = await db.animeEntry.deleteMany({
      where: {
        userId,
        ...(activeMalIds.length > 0 ? { malAnimeId: { notIn: activeMalIds } } : {}),
      },
    });

    await db.user.update({
      where: { id: userId },
      data: { lastSyncedAt: syncedAt },
    });

    const { createdCount, refreshedCount } = await ensureBasicRatingCollections(userId);

    return {
      syncedCount: scoredEntries.length,
      removedCount: deleted.count,
      collectionsCreated: createdCount,
      collectionsRefreshed: refreshedCount,
      lastSyncedAt: syncedAt.toISOString(),
    };
  } finally {
    if (wroteToDb) {
      invalidateUserCache(userId);
    }
  }
}
