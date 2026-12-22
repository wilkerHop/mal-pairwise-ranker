import { getServerEnv } from "@/lib/env";
import {
  fetchAllScoredAnime,
  refreshMalAccessToken,
  type FetchLike,
} from "@/lib/mal/client";
import { decryptToken, encryptToken } from "@/lib/mal/crypto";
import type { MalTokenResponse, MalUserProfile } from "@/lib/mal/schemas";
import { db } from "@/server/db";

const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;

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
  lastSyncedAt: string;
}

export async function syncUserAnimeList(
  userId: string,
  fetchImpl: FetchLike = fetch
): Promise<SyncAnimeResult> {
  const accessToken = await getValidMalAccessToken(userId, fetchImpl);
  const scoredEntries = await fetchAllScoredAnime(accessToken, {}, fetchImpl);
  const syncedAt = new Date();
  const activeMalIds = scoredEntries.map((e) => e.malAnimeId);

  const removedCount = await db.$transaction(async (tx) => {
    for (const entry of scoredEntries) {
      await tx.animeEntry.upsert({
        where: {
          userId_malAnimeId: {
            userId,
            malAnimeId: entry.malAnimeId,
          },
        },
        create: {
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
          mediaType: entry.mediaType,
          syncedAt,
        },
        update: {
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
          mediaType: entry.mediaType,
          syncedAt,
        },
      });
    }

    const deleted = await tx.animeEntry.deleteMany({
      where: {
        userId,
        ...(activeMalIds.length > 0 ? { malAnimeId: { notIn: activeMalIds } } : {}),
      },
    });

    await tx.user.update({
      where: { id: userId },
      data: { lastSyncedAt: syncedAt },
    });

    return deleted.count;
  });

  return {
    syncedCount: scoredEntries.length,
    removedCount,
    lastSyncedAt: syncedAt.toISOString(),
  };
}
