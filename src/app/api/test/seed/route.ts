import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createSessionToken,
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { getServerEnv } from "@/lib/env";
import { isTestSeedEnvironmentSafe } from "@/lib/env/isolation";
import { encryptToken } from "@/lib/mal/crypto";
import { isSecureCookieEnv } from "@/server/auth";
import { invalidatePublicProfileCache, invalidateUserCache } from "@/server/cache";
import { ensureBasicRatingCollections } from "@/server/collections/service";
import { db, verifyDbEnvironment } from "@/server/db";

const seedRequestSchema = z.object({
  malUserId: z.number().int().positive().default(999001),
  malUsername: z.string().min(1).default("e2e_otaku"),
  excludeHentai: z.boolean().default(true),
  includeExtended: z.boolean().default(false),
  createBasicCollections: z.boolean().default(false),
  seedManyTiers: z.boolean().default(false),
  extraBulkRated8Count: z.number().int().min(0).max(40).default(0),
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
    relationSummary: "Prequel of Steins;Gate 0 (2018)",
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
    relationSummary: "Main story of Cowboy Bebop: Knockin' on Heaven's Door",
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
    relationSummary: "Prequel of Psycho-Pass 2 (2014)",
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
    relationSummary: "Prequel of One Punch Man Season 2 (2019)",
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

const EXTENDED_SAMPLE_ANIME = [
  {
    malAnimeId: 33502,
    titleMain: "Shuumatsu Nani Shitemasu ka? Isogashii desu ka? Sukutte Moratte Ii desu ka?",
    titleEn: "WorldEnd: What Do You Do at the End of the World? Are You Busy? Will You Save Us?",
    titleJa: "終末なにしてますか？忙しいですか？救ってもらっていいですか？",
    posterUrl: null,
    season: "Spring",
    seasonYear: 2017,
    studios: ["Satelight", "C2C"],
    genres: ["Drama", "Fantasy", "Romance", "Sci-Fi"],
    malScore: 8,
    malStatus: "completed",
    meanScore: 7.71,
    numEpisodes: 12,
    averageEpisodeDuration: 1440,
    mediaType: "tv",
    source: "light_novel",
    rating: "pg_13",
  },
  {
    malAnimeId: 999888,
    titleMain: "Sample Rx Entry",
    titleEn: "Sample Rx Entry For Filter Test",
    titleJa: "サンプルRxエントリー",
    posterUrl: null,
    season: "Winter",
    seasonYear: 2020,
    studios: ["Test Studio"],
    genres: ["Hentai"],
    malScore: 7,
    malStatus: "completed",
    meanScore: 6.5,
    numEpisodes: 2,
    averageEpisodeDuration: 1800,
    mediaType: "ova",
    source: "original",
    rating: "rx",
  },
  {
    malAnimeId: 999889,
    titleMain: "Sample Erotica Entry",
    titleEn: "Sample Erotica Entry For Filter Test",
    titleJa: "サンプルエロティカエントリー",
    posterUrl: null,
    season: "Summer",
    seasonYear: 2021,
    studios: ["Test Studio"],
    genres: ["Erotica", "Romance"],
    malScore: 7,
    malStatus: "completed",
    meanScore: 6.4,
    numEpisodes: 12,
    averageEpisodeDuration: 1440,
    mediaType: "tv",
    source: "manga",
    rating: "r+",
  },
] as const;

export async function POST(request: NextRequest) {
  if (!isTestSeedEnvironmentSafe(process.env)) {
    return NextResponse.json({ error: "Not Found" }, { status: 404 });
  }

  try {
    await verifyDbEnvironment({ allowBootstrap: true, requireInitialized: true });
  } catch {
    return NextResponse.json(
      { error: "Refused: database environment guard blocked test seeding." },
      { status: 403 }
    );
  }

  const rawBody: unknown = await request.json().catch(() => ({}));
  const parsed = seedRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid seed payload" }, { status: 400 });
  }

  const env = getServerEnv();
  const {
    malUserId,
    malUsername,
    excludeHentai,
    includeExtended,
    createBasicCollections,
    seedManyTiers,
    extraBulkRated8Count,
  } = parsed.data;
  const now = new Date();

  const user = await db.user.upsert({
    where: { malUserId },
    create: {
      malUserId,
      malUsername,
      excludeHentai,
      lastSyncedAt: now,
    },
    update: {
      malUsername,
      excludeHentai,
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

  // Reset test collections, entries, and profile snapshot for clean isolated E2E runs
  await db.profileSnapshot.deleteMany({ where: { userId: user.id } });
  await db.collection.deleteMany({ where: { userId: user.id } });
  await db.animeEntry.deleteMany({ where: { userId: user.id } });

  const entriesToSeed: Array<{
    malAnimeId: number;
    titleMain: string;
    titleEn: string;
    titleJa: string;
    posterUrl: string | null;
    season: string;
    seasonYear: number;
    studios: readonly string[];
    genres: readonly string[];
    malScore: number;
    malStatus: string;
    meanScore: number;
    numEpisodes: number;
    averageEpisodeDuration: number;
    mediaType: string;
    source: string;
    rating: string;
    relationSummary?: string | null;
  }> = includeExtended ? [...SAMPLE_ANIME, ...EXTENDED_SAMPLE_ANIME] : [...SAMPLE_ANIME];

  if (seedManyTiers) {
    // Seed 2 entries across every missing score tier (10, 9, 6, 5, 4, 3, 2, 1)
    // so Endless Mode renders 10+ horizontal rate-lock pills on 360px viewports.
    for (const score of [10, 9, 6, 5, 4, 3, 2, 1]) {
      for (let k = 1; k <= 2; k += 1) {
        const malAnimeId = 700000 + score * 10 + k;
        entriesToSeed.push({
          malAnimeId,
          titleMain: `Tier ${score} Entry ${k}`,
          titleEn:
            score === 10 && k === 1
              ? "Extraordinarily Long Title To Stress Test Mobile Cards And Undefeated Profile Badges"
              : `Tier ${score} Anime Showcase #${k}`,
          titleJa: `ティア${score}アニメ第${k}作`,
          posterUrl: null,
          season: k === 1 ? "Spring" : "Fall",
          seasonYear: 2010 + score,
          studios: ["Madhouse"],
          genres: ["Action", "Drama"],
          malScore: score,
          malStatus: "completed",
          meanScore: Number((6 + score * 0.3).toFixed(2)),
          numEpisodes: 12,
          averageEpisodeDuration: 1440,
          mediaType: "tv",
          source: "manga",
          rating: "pg_13",
        });
      }
    }
  }

  for (let i = 1; i <= extraBulkRated8Count; i += 1) {
    entriesToSeed.push({
      malAnimeId: 800000 + i,
      titleMain: `Bulk Rated 8 Entry ${i}`,
      titleEn: `Bulk Pagination Anime #${String(i).padStart(2, "0")}`,
      titleJa: `バルクエントリー${i}`,
      posterUrl: null,
      season: i % 2 === 0 ? "Winter" : "Summer",
      seasonYear: 2015 + (i % 9),
      studios: ["Bones"],
      genres: ["Action", "Sci-Fi"],
      malScore: 8,
      malStatus: "completed",
      meanScore: Number((7.5 + (i % 15) * 0.1).toFixed(2)),
      numEpisodes: 24,
      averageEpisodeDuration: 1440,
      mediaType: "tv",
      source: "manga",
      rating: "pg_13",
    });
  }

  await db.animeEntry.createMany({
    data: entriesToSeed.map((anime) => ({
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
      relationSummary: anime.relationSummary ?? "",
      syncedAt: now,
    })),
  });

  if (createBasicCollections) {
    await ensureBasicRatingCollections(user.id);
  }
  invalidateUserCache(user.id);
  invalidatePublicProfileCache(user.malUsername);

  const sessionToken = createSessionToken(user.id, env.SESSION_SECRET);
  const response = NextResponse.json({
    userId: user.id,
    malUsername: user.malUsername,
    animeCount: entriesToSeed.length,
  });

  response.cookies.set(
    SESSION_COOKIE_NAME,
    sessionToken,
    getSessionCookieOptions(isSecureCookieEnv())
  );
  return response;
}
