import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  computeProfileStatsHash,
  diffProfileSnapshots,
  getManualRefreshState,
  SHARE_CARD_KINDS,
  shouldAutoReloadSnapshot,
  type ProfileSnapshotDiff,
  type ProfileStatsSummary,
  type ShareCardKind,
} from "@/core/sorting";
import {
  bumpProfileCacheVersionInMemory,
  cachedQuery,
  invalidatePublicProfileCache,
  invalidateUserCache,
  publicProfileCacheTag,
} from "@/server/cache";
import { computeFreshUserProfileStats } from "@/server/collections/service";
import { db } from "@/server/db";

const shareCardKindSchema = z.enum(SHARE_CARD_KINDS);

const profileSnapshotDiffSchema: z.ZodType<ProfileSnapshotDiff> = z.object({
  hasChanges: z.boolean(),
  comparisonsDelta: z.number(),
  uniqueComparedDelta: z.number(),
  upsetDelta: z.number(),
  personaChanged: z.boolean(),
  topChampionChanged: z.boolean(),
  newTopChampionTitle: z.string().nullable(),
  topStudioChanged: z.boolean(),
  newTopStudio: z.string().nullable(),
  topGenreChanged: z.boolean(),
  newTopGenre: z.string().nullable(),
  topEraChanged: z.boolean(),
  newTopEra: z.string().nullable(),
  freshAreas: z.array(shareCardKindSchema),
  highlights: z.array(z.string()),
});

export interface PublicProfileSnapshotDTO {
  username: string;
  avatarUrl: string | null;
  excludeHentai: boolean;
  stats: ProfileStatsSummary;
  statsHash: string;
  refreshedAt: string;
  statsUpdatedAt: string;
  diff: ProfileSnapshotDiff | null;
  changedAreas: ShareCardKind[];
  publicPath: string;
}

export interface ProfileSnapshotDTO extends PublicProfileSnapshotDTO {
  wasAutoRefreshed: boolean;
  devModeBypass: boolean;
}

export type ManualRefreshResult =
  | {
      ok: true;
      updated: boolean;
      snapshot: ProfileSnapshotDTO;
    }
  | {
      ok: false;
      reason: "cooldown";
      remainingMs: number;
      nextAvailableAt: string;
    }
  | {
      ok: false;
      reason: "not_found";
    };

function toPrismaJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function parseStoredStats(raw: unknown): ProfileStatsSummary | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const candidate = raw as Partial<ProfileStatsSummary>;
  if (
    typeof candidate.totalEntries !== "number" ||
    typeof candidate.totalComparisons !== "number" ||
    !candidate.persona ||
    typeof candidate.persona.title !== "string" ||
    !Array.isArray(candidate.topChosenCards) ||
    !Array.isArray(candidate.topStudios) ||
    !Array.isArray(candidate.topGenres) ||
    !candidate.contrarian ||
    !candidate.lengthProfile
  ) {
    return null;
  }
  return candidate as ProfileStatsSummary;
}

function parseStoredDiff(raw: unknown): ProfileSnapshotDiff | null {
  if (!raw) {
    return null;
  }
  const parsed = profileSnapshotDiffSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function parseChangedAreas(raw: readonly string[]): ShareCardKind[] {
  const valid: ShareCardKind[] = [];
  for (const item of raw) {
    const parsed = shareCardKindSchema.safeParse(item);
    if (parsed.success && !valid.includes(parsed.data)) {
      valid.push(parsed.data);
    }
  }
  return valid;
}

export function buildPublicProfilePath(username: string): string {
  return `/u/${encodeURIComponent(username)}`;
}

async function recomputeAndPersistSnapshot(params: {
  userId: string;
  username: string;
  excludeHentai: boolean;
  existing: {
    statsJson: Prisma.JsonValue;
    statsHash: string;
    changedAreas: string[];
    previousSummary: Prisma.JsonValue | null;
    statsUpdatedAt: Date;
  } | null;
  now: Date;
  allowRevalidateTag: boolean;
}): Promise<{
  stats: ProfileStatsSummary;
  statsHash: string;
  changedAreas: ShareCardKind[];
  diff: ProfileSnapshotDiff | null;
  refreshedAt: Date;
  statsUpdatedAt: Date;
  updated: boolean;
}> {
  const nextStats = await computeFreshUserProfileStats(params.userId, params.excludeHentai);
  const nextHash = computeProfileStatsHash(nextStats);
  const previousStats = params.existing ? parseStoredStats(params.existing.statsJson) : null;

  const isFirstOrChanged = !params.existing || !previousStats || params.existing.statsHash !== nextHash;

  if (isFirstOrChanged) {
    const diff = diffProfileSnapshots(previousStats, nextStats);
    const saved = await db.profileSnapshot.upsert({
      where: { userId: params.userId },
      create: {
        userId: params.userId,
        statsJson: toPrismaJson(nextStats),
        statsHash: nextHash,
        changedAreas: diff.freshAreas,
        previousSummary: toPrismaJson(diff),
        refreshedAt: params.now,
        statsUpdatedAt: params.now,
      },
      update: {
        statsJson: toPrismaJson(nextStats),
        statsHash: nextHash,
        changedAreas: diff.freshAreas,
        previousSummary: toPrismaJson(diff),
        refreshedAt: params.now,
        statsUpdatedAt: params.now,
      },
    });

    if (params.allowRevalidateTag) {
      invalidateUserCache(params.userId);
      invalidatePublicProfileCache(params.username);
    } else {
      bumpProfileCacheVersionInMemory(params.userId, params.username);
    }

    return {
      stats: nextStats,
      statsHash: saved.statsHash,
      changedAreas: parseChangedAreas(saved.changedAreas),
      diff,
      refreshedAt: saved.refreshedAt,
      statsUpdatedAt: saved.statsUpdatedAt,
      updated: true,
    };
  }

  // Stats did not change: update refreshedAt for cooldown tracking ONLY,
  // preserving statsUpdatedAt and previous diff/changedAreas so the timid Share button stays calm.
  const touched = await db.profileSnapshot.update({
    where: { userId: params.userId },
    data: {
      refreshedAt: params.now,
    },
  });

  if (params.allowRevalidateTag) {
    invalidatePublicProfileCache(params.username);
  } else {
    bumpProfileCacheVersionInMemory(params.userId, params.username);
  }

  return {
    stats: previousStats,
    statsHash: touched.statsHash,
    changedAreas: parseChangedAreas(touched.changedAreas),
    diff: parseStoredDiff(touched.previousSummary),
    refreshedAt: touched.refreshedAt,
    statsUpdatedAt: touched.statsUpdatedAt,
    updated: false,
  };
}

/**
 * Loads the signed-in owner's static ProfileSnapshot.
 * Automatically regenerates if no snapshot exists yet or if it is older than 24 hours.
 */
export async function getOrAutoRefreshProfileSnapshot(
  userId: string,
  options: { devModeBypass: boolean }
): Promise<ProfileSnapshotDTO | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      malUsername: true,
      avatarUrl: true,
      excludeHentai: true,
      profileSnapshot: true,
    },
  });

  if (!user) {
    return null;
  }

  const now = new Date();
  const existing = user.profileSnapshot;
  const parsedExistingStats = existing ? parseStoredStats(existing.statsJson) : null;
  const needsAutoReload =
    !existing ||
    !parsedExistingStats ||
    shouldAutoReloadSnapshot(existing.refreshedAt.getTime(), now.getTime());

  if (needsAutoReload) {
    const persisted = await recomputeAndPersistSnapshot({
      userId: user.id,
      username: user.malUsername,
      excludeHentai: user.excludeHentai,
      existing,
      now,
      allowRevalidateTag: false,
    });

    return {
      username: user.malUsername,
      avatarUrl: user.avatarUrl,
      excludeHentai: user.excludeHentai,
      stats: persisted.stats,
      statsHash: persisted.statsHash,
      refreshedAt: persisted.refreshedAt.toISOString(),
      statsUpdatedAt: persisted.statsUpdatedAt.toISOString(),
      diff: persisted.diff,
      changedAreas: persisted.changedAreas,
      wasAutoRefreshed: true,
      publicPath: buildPublicProfilePath(user.malUsername),
      devModeBypass: options.devModeBypass,
    };
  }

  return {
    username: user.malUsername,
    avatarUrl: user.avatarUrl,
    excludeHentai: user.excludeHentai,
    stats: parsedExistingStats,
    statsHash: existing.statsHash,
    refreshedAt: existing.refreshedAt.toISOString(),
    statsUpdatedAt: existing.statsUpdatedAt.toISOString(),
    diff: parseStoredDiff(existing.previousSummary),
    changedAreas: parseChangedAreas(existing.changedAreas),
    wasAutoRefreshed: false,
    publicPath: buildPublicProfilePath(user.malUsername),
    devModeBypass: options.devModeBypass,
  };
}

/**
 * Manual owner-triggered refresh with 6-hour cooldown (bypassed in Developer Mode).
 */
export async function refreshUserProfileSnapshotManual(
  userId: string,
  options: { devModeBypass: boolean }
): Promise<ManualRefreshResult> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      malUsername: true,
      avatarUrl: true,
      excludeHentai: true,
      profileSnapshot: true,
    },
  });

  if (!user) {
    return { ok: false, reason: "not_found" };
  }

  const now = new Date();
  const refreshState = getManualRefreshState(
    user.profileSnapshot?.refreshedAt.getTime() ?? null,
    now.getTime(),
    options.devModeBypass
  );

  if (!refreshState.canRefresh) {
    return {
      ok: false,
      reason: "cooldown",
      remainingMs: refreshState.remainingMs,
      nextAvailableAt: new Date(
        refreshState.nextAvailableAtMs ?? now.getTime() + refreshState.remainingMs
      ).toISOString(),
    };
  }

  const persisted = await recomputeAndPersistSnapshot({
    userId: user.id,
    username: user.malUsername,
    excludeHentai: user.excludeHentai,
    existing: user.profileSnapshot,
    now,
    allowRevalidateTag: true,
  });

  return {
    ok: true,
    updated: persisted.updated,
    snapshot: {
      username: user.malUsername,
      avatarUrl: user.avatarUrl,
      excludeHentai: user.excludeHentai,
      stats: persisted.stats,
      statsHash: persisted.statsHash,
      refreshedAt: persisted.refreshedAt.toISOString(),
      statsUpdatedAt: persisted.statsUpdatedAt.toISOString(),
      diff: persisted.diff,
      changedAreas: persisted.changedAreas,
      wasAutoRefreshed: false,
      publicPath: buildPublicProfilePath(user.malUsername),
      devModeBypass: options.devModeBypass,
    },
  };
}

/**
 * Public read-only static profile snapshot lookup for `/u/[username]`.
 * Never exposes private IDs/tokens and never triggers expensive recomputation.
 */
export async function getPublicProfileSnapshotByUsername(
  rawUsername: string
): Promise<{ userExists: boolean; canonicalUsername: string | null; snapshot: PublicProfileSnapshotDTO | null }> {
  const username = rawUsername.trim();
  if (!username) {
    return { userExists: false, canonicalUsername: null, snapshot: null };
  }

  return cachedQuery(
    ["public-profile-snapshot", username.toLowerCase()],
    [publicProfileCacheTag(username)],
    async () => {
      const user = await db.user.findFirst({
        where: {
          malUsername: {
            equals: username,
            mode: "insensitive",
          },
        },
        select: {
          malUsername: true,
          avatarUrl: true,
          excludeHentai: true,
          profileSnapshot: {
            select: {
              statsJson: true,
              statsHash: true,
              changedAreas: true,
              previousSummary: true,
              refreshedAt: true,
              statsUpdatedAt: true,
            },
          },
        },
      });

      if (!user) {
        return { userExists: false, canonicalUsername: null, snapshot: null };
      }

      if (!user.profileSnapshot) {
        return { userExists: true, canonicalUsername: user.malUsername, snapshot: null };
      }

      const parsedStats = parseStoredStats(user.profileSnapshot.statsJson);
      if (!parsedStats) {
        return { userExists: true, canonicalUsername: user.malUsername, snapshot: null };
      }

      return {
        userExists: true,
        canonicalUsername: user.malUsername,
        snapshot: {
          username: user.malUsername,
          avatarUrl: user.avatarUrl,
          excludeHentai: user.excludeHentai,
          stats: parsedStats,
          statsHash: user.profileSnapshot.statsHash,
          refreshedAt: user.profileSnapshot.refreshedAt.toISOString(),
          statsUpdatedAt: user.profileSnapshot.statsUpdatedAt.toISOString(),
          diff: parseStoredDiff(user.profileSnapshot.previousSummary),
          changedAreas: parseChangedAreas(user.profileSnapshot.changedAreas),
          publicPath: buildPublicProfilePath(user.malUsername),
        },
      };
    },
    120
  );
}
