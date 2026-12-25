import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  computeProfileStatsHash,
  diffProfileSnapshots,
  getManualRefreshState,
  PROFILE_MANUAL_COOLDOWN_MS,
  SHARE_CARD_KINDS,
  shouldAutoReloadSnapshot,
  type CategoryStat,
  type GiantSlayerUpset,
  type ProfileAnimeInput,
  type ProfileSnapshotDiff,
  type ProfileStatsSummary,
  type ProfileTierStat,
  type ShareCardKind,
  type TastePersona,
  type TopChosenCardStat,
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

const profileAnimeInputSchema: z.ZodType<ProfileAnimeInput> = z.object({
  id: z.string(),
  titleEn: z.string(),
  titleJa: z.string(),
  titleMain: z.string(),
  posterUrl: z.string().nullable(),
  season: z.string().nullable(),
  seasonYear: z.number().nullable(),
  studios: z.array(z.string()),
  genres: z.array(z.string()),
  malScore: z.number(),
  meanScore: z.number().nullable(),
  numEpisodes: z.number().nullable(),
  averageEpisodeDuration: z.number().nullable(),
  mediaType: z.string().nullable(),
  source: z.string().nullable(),
});

const categoryStatSchema: z.ZodType<CategoryStat> = z.object({
  key: z.string(),
  wins: z.number(),
  losses: z.number(),
  totalAppearances: z.number(),
  winRate: z.number(),
  pickShare: z.number(),
  entryCount: z.number(),
});

const topChosenCardStatSchema: z.ZodType<TopChosenCardStat> = z.object({
  anime: profileAnimeInputSchema,
  wins: z.number(),
  losses: z.number(),
  comparisons: z.number(),
  winRate: z.number(),
});

const giantSlayerUpsetSchema: z.ZodType<GiantSlayerUpset> = z.object({
  winner: profileAnimeInputSchema,
  loser: profileAnimeInputSchema,
  winnerMeanScore: z.number(),
  loserMeanScore: z.number(),
  upsetMargin: z.number(),
});

const tastePersonaSchema: z.ZodType<TastePersona> = z.object({
  title: z.string(),
  tagline: z.string(),
  accent: z.enum(["amber", "cyan", "fuchsia", "emerald", "rose"]),
});

const profileTierStatSchema: z.ZodType<ProfileTierStat> = z.object({
  score: z.number(),
  collectionId: z.string(),
  collectionName: z.string(),
  itemCount: z.number(),
  comparedEntryCount: z.number(),
  completedPairs: z.number(),
  totalPairs: z.number(),
  comparedEntryPercent: z.number(),
  pairsPercent: z.number(),
});

const profileStatsSummarySchema: z.ZodType<ProfileStatsSummary> = z.object({
  totalEntries: z.number(),
  uniqueComparedEntries: z.number(),
  uniqueComparedPercent: z.number(),
  totalComparisons: z.number(),
  totalPossiblePairs: z.number(),
  overallCompletionPercent: z.number(),
  totalLibraryHours: z.number(),
  totalComparedHours: z.number(),
  persona: tastePersonaSchema,
  topChosenCards: z.array(topChosenCardStatSchema),
  undefeatedCards: z.array(topChosenCardStatSchema),
  contrarian: z.object({
    evaluatedComparisons: z.number(),
    consensusWins: z.number(),
    contrarianWins: z.number(),
    consensusPercent: z.number(),
    contrarianPercent: z.number(),
    biggestUpsets: z.array(giantSlayerUpsetSchema),
  }),
  topYears: z.array(categoryStatSchema),
  eraBreakdown: z.array(categoryStatSchema),
  seasonAffinity: z.array(categoryStatSchema),
  mediaTypeStats: z.array(categoryStatSchema),
  sourceStats: z.array(categoryStatSchema),
  topStudios: z.array(categoryStatSchema),
  topGenres: z.array(categoryStatSchema),
  lengthProfile: z.object({
    buckets: z.array(categoryStatSchema),
    avgWinnerRuntimeMinutes: z.number().nullable(),
    avgLoserRuntimeMinutes: z.number().nullable(),
    runtimeDiffMinutes: z.number().nullable(),
  }),
  tierSummaries: z.array(profileTierStatSchema),
});

function parseStoredStats(raw: unknown): ProfileStatsSummary | null {
  const parsed = profileStatsSummarySchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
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

type RefreshSlotClaim =
  | {
      claimed: true;
      createdPlaceholder: boolean;
      previousRefreshedAt: Date | null;
    }
  | {
      claimed: false;
      remainingMs: number;
      nextAvailableAt: string;
    };

function buildCooldownFailure(
  refreshedAtMs: number,
  nowMs: number
): { claimed: false; remainingMs: number; nextAvailableAt: string } {
  const state = getManualRefreshState(refreshedAtMs, nowMs, false);
  const remainingMs = state.canRefresh ? 1 : state.remainingMs;
  return {
    claimed: false,
    remainingMs,
    nextAvailableAt: new Date(
      state.nextAvailableAtMs ?? nowMs + remainingMs
    ).toISOString(),
  };
}

async function claimManualRefreshSlot(
  userId: string,
  existingRefreshedAt: Date | null,
  now: Date
): Promise<RefreshSlotClaim> {
  const nowMs = now.getTime();
  const cutoff = new Date(nowMs - PROFILE_MANUAL_COOLDOWN_MS);

  if (existingRefreshedAt !== null) {
    const initialState = getManualRefreshState(existingRefreshedAt.getTime(), nowMs, false);
    if (!initialState.canRefresh) {
      return {
        claimed: false,
        remainingMs: initialState.remainingMs,
        nextAvailableAt: new Date(
          initialState.nextAvailableAtMs ?? nowMs + initialState.remainingMs
        ).toISOString(),
      };
    }

    const updated = await db.profileSnapshot.updateMany({
      where: {
        userId,
        refreshedAt: { lte: cutoff },
      },
      data: {
        refreshedAt: now,
      },
    });

    if (updated.count === 1) {
      return {
        claimed: true,
        createdPlaceholder: false,
        previousRefreshedAt: existingRefreshedAt,
      };
    }

    const latest = await db.profileSnapshot.findUnique({
      where: { userId },
      select: { refreshedAt: true },
    });
    return buildCooldownFailure(latest?.refreshedAt.getTime() ?? nowMs, nowMs);
  }

  try {
    await db.profileSnapshot.create({
      data: {
        userId,
        statsJson: {},
        statsHash: "",
        changedAreas: [],
        refreshedAt: now,
        statsUpdatedAt: now,
      },
    });
    return {
      claimed: true,
      createdPlaceholder: true,
      previousRefreshedAt: null,
    };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const latest = await db.profileSnapshot.findUnique({
        where: { userId },
        select: { refreshedAt: true },
      });
      if (latest && latest.refreshedAt.getTime() <= cutoff.getTime()) {
        const retried = await db.profileSnapshot.updateMany({
          where: {
            userId,
            refreshedAt: { lte: cutoff },
          },
          data: {
            refreshedAt: now,
          },
        });
        if (retried.count === 1) {
          return {
            claimed: true,
            createdPlaceholder: false,
            previousRefreshedAt: latest.refreshedAt,
          };
        }
        const afterRetry = await db.profileSnapshot.findUnique({
          where: { userId },
          select: { refreshedAt: true },
        });
        return buildCooldownFailure(afterRetry?.refreshedAt.getTime() ?? nowMs, nowMs);
      }
      return buildCooldownFailure(latest?.refreshedAt.getTime() ?? nowMs, nowMs);
    }
    throw err;
  }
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
  let claim: Extract<RefreshSlotClaim, { claimed: true }> | null = null;

  if (!options.devModeBypass) {
    const slot = await claimManualRefreshSlot(
      user.id,
      user.profileSnapshot?.refreshedAt ?? null,
      now
    );
    if (!slot.claimed) {
      return {
        ok: false,
        reason: "cooldown",
        remainingMs: slot.remainingMs,
        nextAvailableAt: slot.nextAvailableAt,
      };
    }
    claim = slot;
  }

  let persisted: Awaited<ReturnType<typeof recomputeAndPersistSnapshot>>;
  try {
    persisted = await recomputeAndPersistSnapshot({
      userId: user.id,
      username: user.malUsername,
      excludeHentai: user.excludeHentai,
      existing: user.profileSnapshot,
      now,
      allowRevalidateTag: true,
    });
  } catch (err) {
    if (claim) {
      if (claim.createdPlaceholder) {
        await db.profileSnapshot
          .deleteMany({
            where: { userId: user.id, statsHash: "", refreshedAt: now },
          })
          .catch(() => {});
      } else if (claim.previousRefreshedAt) {
        await db.profileSnapshot
          .updateMany({
            where: { userId: user.id, refreshedAt: now },
            data: { refreshedAt: claim.previousRefreshedAt },
          })
          .catch(() => {});
      }
    }
    throw err;
  }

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
