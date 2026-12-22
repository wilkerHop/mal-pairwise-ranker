import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createSessionToken,
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { getServerEnv } from "@/lib/env";
import { encryptToken } from "@/lib/mal/crypto";
import { isSecureCookieEnv } from "@/server/auth";
import { db } from "@/server/db";

const seedRequestSchema = z.object({
  malUserId: z.number().int().positive().default(999001),
  malUsername: z.string().min(1).default("e2e_otaku"),
});

const SAMPLE_ANIME = [
  {
    malAnimeId: 9253,
    titleMain: "Steins;Gate",
    titleEn: "Steins;Gate",
    titleJa: "シュタインズ・ゲート",
    posterUrl: null,
    season: "Spring",
    seasonYear: 2011,
    studios: ["White Fox"],
    genres: ["Drama", "Sci-Fi", "Suspense"],
    malScore: 8,
    malStatus: "completed",
    meanScore: 9.07,
    numEpisodes: 24,
    averageEpisodeDuration: 1460,
    mediaType: "tv",
    source: "visual_novel",
    rating: "pg_13",
  },
  {
    malAnimeId: 1,
    titleMain: "Cowboy Bebop",
    titleEn: "Cowboy Bebop",
    titleJa: "カウボーイビバップ",
    posterUrl: null,
    season: "Spring",
    seasonYear: 1998,
    studios: ["Sunrise"],
    genres: ["Action", "Award Winning", "Sci-Fi"],
    malScore: 8,
    malStatus: "completed",
    meanScore: 8.75,
    numEpisodes: 26,
    averageEpisodeDuration: 1440,
    mediaType: "tv",
    source: "original",
    rating: "r",
  },
  {
    malAnimeId: 13601,
    titleMain: "Psycho-Pass",
    titleEn: "Psycho-Pass",
    titleJa: "サイコパス",
    posterUrl: null,
    season: "Fall",
    seasonYear: 2012,
    studios: ["Production I.G"],
    genres: ["Action", "Mystery", "Sci-Fi"],
    malScore: 8,
    malStatus: "completed",
    meanScore: 8.33,
    numEpisodes: 22,
    averageEpisodeDuration: 1380,
    mediaType: "tv",
    source: "original",
    rating: "r",
  },
  {
    malAnimeId: 1535,
    titleMain: "Death Note",
    titleEn: "Death Note",
    titleJa: "デスノート",
    posterUrl: null,
    season: "Fall",
    seasonYear: 2006,
    studios: ["Madhouse"],
    genres: ["Supernatural", "Suspense"],
    malScore: 7,
    malStatus: "completed",
    meanScore: 8.62,
    numEpisodes: 37,
    averageEpisodeDuration: 1380,
    mediaType: "tv",
    source: "manga",
    rating: "r",
  },
  {
    malAnimeId: 30276,
    titleMain: "One Punch Man",
    titleEn: "One Punch Man",
    titleJa: "ワンパンマン",
    posterUrl: null,
    season: "Fall",
    seasonYear: 2015,
    studios: ["Madhouse"],
    genres: ["Action", "Comedy", "Sci-Fi"],
    malScore: 7,
    malStatus: "completed",
    meanScore: 8.5,
    numEpisodes: 12,
    averageEpisodeDuration: 1440,
    mediaType: "tv",
    source: "web_manga",
    rating: "r",
  },
  {
    malAnimeId: 52991,
    titleMain: "Sousou no Frieren",
    titleEn: "Frieren: Beyond Journey's End",
    titleJa: "葬送のフリーレン",
    posterUrl: null,
    season: "Fall",
    seasonYear: 2023,
    studios: ["Madhouse"],
    genres: ["Adventure", "Drama", "Fantasy"],
    malScore: 7,
    malStatus: "completed",
    meanScore: 9.3,
    numEpisodes: 28,
    averageEpisodeDuration: 1440,
    mediaType: "tv",
    source: "manga",
    rating: "pg_13",
  },
] as const;

export async function POST(request: NextRequest) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  const isCloudOrHttps =
    Boolean(process.env.VERCEL) ||
    Boolean(process.env.RAILWAY_ENVIRONMENT) ||
    Boolean(process.env.RENDER) ||
    Boolean(process.env.FLY_APP_NAME) ||
    appUrl.startsWith("https://");

  if (process.env.ENABLE_TEST_AUTH !== "true" || isCloudOrHttps) {
    return NextResponse.json({ error: "Not Found" }, { status: 404 });
  }

  const rawBody: unknown = await request.json().catch(() => ({}));
  const parsed = seedRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid seed payload" }, { status: 400 });
  }

  const env = getServerEnv();
  const { malUserId, malUsername } = parsed.data;
  const now = new Date();

  const user = await db.user.upsert({
    where: { malUserId },
    create: {
      malUserId,
      malUsername,
      lastSyncedAt: now,
    },
    update: {
      malUsername,
      lastSyncedAt: now,
    },
  });

  await db.malToken.upsert({
    where: { userId: user.id },
    create: {
      userId: user.id,
      accessTokenEncrypted: encryptToken("test-access-token", env.TOKEN_ENCRYPTION_KEY),
      refreshTokenEncrypted: encryptToken("test-refresh-token", env.TOKEN_ENCRYPTION_KEY),
      expiresAt: new Date(Date.now() + 3600_000),
    },
    update: {
      accessTokenEncrypted: encryptToken("test-access-token", env.TOKEN_ENCRYPTION_KEY),
      refreshTokenEncrypted: encryptToken("test-refresh-token", env.TOKEN_ENCRYPTION_KEY),
      expiresAt: new Date(Date.now() + 3600_000),
    },
  });

  // Reset test collections for clean E2E runs
  await db.collection.deleteMany({ where: { userId: user.id } });

  for (const anime of SAMPLE_ANIME) {
    await db.animeEntry.upsert({
      where: {
        userId_malAnimeId: {
          userId: user.id,
          malAnimeId: anime.malAnimeId,
        },
      },
      create: {
        userId: user.id,
        malAnimeId: anime.malAnimeId,
        titleMain: anime.titleMain,
        titleEn: anime.titleEn,
        titleJa: anime.titleJa,
        posterUrl: anime.posterUrl,
        season: anime.season,
        seasonYear: anime.seasonYear,
        studios: [...anime.studios],
        genres: [...anime.genres],
        malScore: anime.malScore,
        malStatus: anime.malStatus,
        meanScore: anime.meanScore,
        numEpisodes: anime.numEpisodes,
        averageEpisodeDuration: anime.averageEpisodeDuration,
        mediaType: anime.mediaType,
        source: anime.source,
        rating: anime.rating,
        syncedAt: now,
      },
      update: {
        titleMain: anime.titleMain,
        titleEn: anime.titleEn,
        titleJa: anime.titleJa,
        season: anime.season,
        seasonYear: anime.seasonYear,
        studios: [...anime.studios],
        genres: [...anime.genres],
        malScore: anime.malScore,
        meanScore: anime.meanScore,
        numEpisodes: anime.numEpisodes,
        averageEpisodeDuration: anime.averageEpisodeDuration,
        mediaType: anime.mediaType,
        source: anime.source,
        rating: anime.rating,
        syncedAt: now,
      },
    });
  }

  const sessionToken = createSessionToken(user.id, env.SESSION_SECRET);
  const response = NextResponse.json({
    userId: user.id,
    malUsername: user.malUsername,
    animeCount: SAMPLE_ANIME.length,
  });

  response.cookies.set(
    SESSION_COOKIE_NAME,
    sessionToken,
    getSessionCookieOptions(isSecureCookieEnv())
  );
  return response;
}
