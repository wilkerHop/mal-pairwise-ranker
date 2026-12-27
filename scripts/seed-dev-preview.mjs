#!/usr/bin/env node
/**
 * Seeds clean, deterministic demo data into an isolated Preview or Development database
 * so Preview Developer Mode works completely independently of Production data.
 *
 * SAFETY INVARIANT: Refuses to run in production or against any database stamped "production".
 */

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function loadLocalEnvFilesIfNeeded() {
  if (process.env.SKIP_DOTENV_LOAD === "1" || process.env.VERCEL === "1" || process.env.CI === "true") {
    return;
  }
  const root = process.cwd();
  for (const filename of [".env.local", ".env"]) {
    const filePath = path.join(root, filename);
    if (!fs.existsSync(filePath)) continue;
    const content = fs.readFileSync(filePath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      if (process.env[key] !== undefined) continue;
      let val = line.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
  }
}

const DEMO_ANIME = [
  {
    malAnimeId: 9253,
    titleMain: "Steins;Gate",
    titleEn: "Steins;Gate",
    titleJa: "シュタインズ・ゲート",
    season: "Spring",
    seasonYear: 2011,
    studios: ["White Fox"],
    genres: ["Drama", "Sci-Fi", "Suspense"],
    malScore: 9,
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
    season: "Spring",
    seasonYear: 1998,
    studios: ["Sunrise"],
    genres: ["Action", "Award Winning", "Sci-Fi"],
    malScore: 9,
    malStatus: "completed",
    meanScore: 8.75,
    numEpisodes: 26,
    averageEpisodeDuration: 1440,
    mediaType: "tv",
    source: "original",
    rating: "r",
  },
  {
    malAnimeId: 52991,
    titleMain: "Sousou no Frieren",
    titleEn: "Frieren: Beyond Journey's End",
    titleJa: "葬送のフリーレン",
    season: "Fall",
    seasonYear: 2023,
    studios: ["Madhouse"],
    genres: ["Adventure", "Drama", "Fantasy"],
    malScore: 9,
    malStatus: "completed",
    meanScore: 9.3,
    numEpisodes: 28,
    averageEpisodeDuration: 1470,
    mediaType: "tv",
    source: "manga",
    rating: "pg_13",
  },
  {
    malAnimeId: 13601,
    titleMain: "Psycho-Pass",
    titleEn: "Psycho-Pass",
    titleJa: "サイコパス",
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
    malAnimeId: 37521,
    titleMain: "Vinland Saga",
    titleEn: "Vinland Saga",
    titleJa: "ヴィンランド・サガ",
    season: "Summer",
    seasonYear: 2019,
    studios: ["Wit Studio"],
    genres: ["Action", "Adventure", "Drama"],
    malScore: 8,
    malStatus: "completed",
    meanScore: 8.75,
    numEpisodes: 24,
    averageEpisodeDuration: 1440,
    mediaType: "tv",
    source: "manga",
    rating: "r",
  },
  {
    malAnimeId: 28851,
    titleMain: "Koe no Katachi",
    titleEn: "A Silent Voice",
    titleJa: "聲の形",
    season: "Fall",
    seasonYear: 2016,
    studios: ["Kyoto Animation"],
    genres: ["Award Winning", "Drama"],
    malScore: 8,
    malStatus: "completed",
    meanScore: 8.93,
    numEpisodes: 1,
    averageEpisodeDuration: 7800,
    mediaType: "movie",
    source: "manga",
    rating: "pg_13",
  },
];

function encryptPlaceholderToken(plainText, hexKey) {
  const key = Buffer.from(hexKey, "hex");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

async function main() {
  loadLocalEnvFilesIfNeeded();

  // Hard block on production before touching anything.
  if (
    process.env.VERCEL_ENV === "production" ||
    process.env.APP_ENV?.trim().toLowerCase() === "production"
  ) {
    console.error("ERROR: db:seed:dev MUST NEVER run in production.");
    process.exit(1);
  }

  // Enforce Layer 1 + Layer 2 guard before writing any rows.
  execFileSync("node", ["scripts/db-env-guard.mjs", "guard", "--strict"], {
    stdio: "inherit",
    env: process.env,
  });

  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient({
    datasources: {
      db: {
        url: process.env.DATABASE_URL?.trim() || process.env.DIRECT_URL,
      },
    },
  });

  try {
    const guard = await prisma.environmentGuard.findUnique({ where: { id: "singleton" } });
    if (!guard || (guard.environment !== "preview" && guard.environment !== "development")) {
      console.error(
        `ERROR: db:seed:dev only seeds databases stamped "preview" or "development" (found "${guard?.environment ?? "none"}").`
      );
      process.exit(1);
    }

    const demoUsername =
      process.env.PREVIEW_DEV_MAL_USERS?.split(",")[0]?.trim() || "vilcotaku";
    const existing = await prisma.user.findFirst({
      where: { malUsername: { equals: demoUsername, mode: "insensitive" } },
      select: {
        id: true,
        malUserId: true,
        malUsername: true,
        _count: { select: { animeEntries: true } },
      },
    });

    const isSyntheticSeedOnly = existing && existing.malUserId === 900001;

    if (
      process.env.PREVIEW_SNAPSHOT_FROM_PROD === "true" &&
      (!existing || existing._count.animeEntries === 0 || isSyntheticSeedOnly)
    ) {
      console.log(
        `PREVIEW_SNAPSHOT_FROM_PROD=true: hydrating isolated ${guard.environment} schema ("${guard.schemaName}") with sanitized production snapshot...`
      );
      try {
        execFileSync(
          "node",
          [
            "scripts/snapshot-prod-to-preview.mjs",
            `--target-schema=${guard.schemaName}`,
            ...(isSyntheticSeedOnly ? ["--force"] : []),
          ],
          {
            stdio: "inherit",
            env: process.env,
          }
        );
        return;
      } catch (err) {
        console.warn(
          `WARN: Production snapshot into "${guard.schemaName}" did not complete (${err instanceof Error ? err.message : String(err)}). Falling back to synthetic demo seed.`
        );
      }
    }

    if (existing && existing._count.animeEntries > 0) {
      console.log(
        `OK: Isolated ${guard.environment} DB already has demo user "${existing.malUsername}" (${existing._count.animeEntries} anime). Skipping seed.`
      );
      return;
    }

    const now = new Date();
    const user = await prisma.user.upsert({
      where: { malUserId: 900001 },
      create: {
        malUserId: 900001,
        malUsername: demoUsername,
        excludeHentai: true,
        lastSyncedAt: now,
      },
      update: {
        malUsername: demoUsername,
        lastSyncedAt: now,
      },
    });

    const encKey = process.env.TOKEN_ENCRYPTION_KEY;
    if (encKey && /^[0-9a-fA-F]{64}$/.test(encKey)) {
      await prisma.malToken.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          accessTokenEncrypted: encryptPlaceholderToken("preview-demo-token", encKey),
          refreshTokenEncrypted: encryptPlaceholderToken("preview-demo-refresh", encKey),
          expiresAt: new Date(Date.now() + 3600_000),
        },
        update: {},
      });
    }

    for (const entry of DEMO_ANIME) {
      await prisma.animeEntry.upsert({
        where: { userId_malAnimeId: { userId: user.id, malAnimeId: entry.malAnimeId } },
        create: {
          userId: user.id,
          ...entry,
          posterUrl: null,
          syncedAt: now,
        },
        update: {},
      });
    }

    console.log(
      `OK: Seeded isolated ${guard.environment} DB with demo user "${demoUsername}" (${DEMO_ANIME.length} sample anime).`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("ERROR in seed-dev-preview:", err instanceof Error ? err.message : err);
  process.exit(1);
});
