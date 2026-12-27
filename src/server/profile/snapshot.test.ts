import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeProfileStats, computeProfileStatsHash, PROFILE_MANUAL_COOLDOWN_MS } from "@/core/sorting";

const {
  userFindUniqueMock,
  userFindFirstMock,
  snapshotFindUniqueMock,
  snapshotCreateMock,
  snapshotUpdateMock,
  snapshotUpdateManyMock,
  snapshotUpsertMock,
  snapshotDeleteManyMock,
  computeFreshStatsMock,
  invalidateUserCacheMock,
  invalidatePublicProfileCacheMock,
  bumpProfileCacheVersionMock,
} = vi.hoisted(() => ({
  userFindUniqueMock: vi.fn(),
  userFindFirstMock: vi.fn(),
  snapshotFindUniqueMock: vi.fn(),
  snapshotCreateMock: vi.fn(),
  snapshotUpdateMock: vi.fn(),
  snapshotUpdateManyMock: vi.fn(),
  snapshotUpsertMock: vi.fn(),
  snapshotDeleteManyMock: vi.fn(),
  computeFreshStatsMock: vi.fn(),
  invalidateUserCacheMock: vi.fn(),
  invalidatePublicProfileCacheMock: vi.fn(),
  bumpProfileCacheVersionMock: vi.fn(),
}));

vi.mock("@/server/db", () => ({
  db: {
    user: {
      findUnique: userFindUniqueMock,
      findFirst: userFindFirstMock,
    },
    profileSnapshot: {
      findUnique: snapshotFindUniqueMock,
      create: snapshotCreateMock,
      update: snapshotUpdateMock,
      updateMany: snapshotUpdateManyMock,
      upsert: snapshotUpsertMock,
      deleteMany: snapshotDeleteManyMock,
    },
  },
}));

vi.mock("@/server/collections/service", () => ({
  computeFreshUserProfileStats: computeFreshStatsMock,
}));

vi.mock("@/server/cache", () => ({
  cachedQuery: (_keys: readonly string[], _tags: readonly string[], fn: () => Promise<unknown>) =>
    fn(),
  publicProfileCacheTag: (username: string) => `public-profile:${username.toLowerCase()}`,
  invalidateUserCache: invalidateUserCacheMock,
  invalidatePublicProfileCache: invalidatePublicProfileCacheMock,
  bumpProfileCacheVersionInMemory: bumpProfileCacheVersionMock,
}));

import {
  getOrAutoRefreshProfileSnapshot,
  getPublicProfileSnapshotByUsername,
  refreshUserProfileSnapshotManual,
} from "./snapshot";

function makeValidStats() {
  return computeProfileStats(
    [
      {
        id: "a1",
        titleEn: "Cowboy Bebop",
        titleJa: "カウボーイビバップ",
        titleMain: "Cowboy Bebop",
        posterUrl: null,
        season: "Spring",
        seasonYear: 1998,
        studios: ["Sunrise"],
        genres: ["Action", "Sci-Fi"],
        malScore: 10,
        meanScore: 8.75,
        numEpisodes: 26,
        averageEpisodeDuration: 1440,
        mediaType: "tv",
        source: "original",
      },
      {
        id: "a2",
        titleEn: "Trigun",
        titleJa: "トライガン",
        titleMain: "Trigun",
        posterUrl: null,
        season: "Spring",
        seasonYear: 1998,
        studios: ["Madhouse"],
        genres: ["Action"],
        malScore: 9,
        meanScore: 8.22,
        numEpisodes: 26,
        averageEpisodeDuration: 1440,
        mediaType: "tv",
        source: "manga",
      },
    ],
    [{ winnerId: "a1", loserId: "a2" }],
    [
      {
        score: 10,
        collectionId: "c1",
        collectionName: "Score 10",
        itemCount: 1,
        comparedEntryCount: 1,
        completedPairs: 0,
        totalPairs: 0,
      },
    ]
  );
}

describe("profile snapshot validation and atomic cooldown", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects partial stored statsJson on public profile reads", async () => {
    const valid = makeValidStats();
    const incompleteStats = {
      totalEntries: valid.totalEntries,
      totalComparisons: valid.totalComparisons,
      persona: valid.persona,
      topChosenCards: valid.topChosenCards,
      topStudios: valid.topStudios,
      topGenres: valid.topGenres,
      contrarian: { evaluatedComparisons: 1 },
      lengthProfile: valid.lengthProfile,
    };

    userFindFirstMock.mockResolvedValue({
      malUsername: "Spike",
      avatarUrl: null,
      excludeHentai: true,
      profileSnapshot: {
        statsJson: incompleteStats,
        statsHash: "old-hash",
        changedAreas: [],
        previousSummary: null,
        refreshedAt: new Date(),
        statsUpdatedAt: new Date(),
      },
    });

    const result = await getPublicProfileSnapshotByUsername("Spike");
    expect(result).toEqual({
      userExists: true,
      canonicalUsername: "Spike",
      snapshot: null,
    });
  });

  it("self-heals incomplete stored statsJson during auto-refresh", async () => {
    const freshStats = makeValidStats();
    const freshHash = computeProfileStatsHash(freshStats);
    const recent = new Date();

    userFindUniqueMock.mockResolvedValue({
      id: "u1",
      malUsername: "Spike",
      avatarUrl: null,
      excludeHentai: true,
      profileSnapshot: {
        statsJson: {
          totalEntries: 2,
          totalComparisons: 1,
          persona: freshStats.persona,
          topChosenCards: [],
          topStudios: [],
          topGenres: [],
          contrarian: freshStats.contrarian,
          lengthProfile: freshStats.lengthProfile,
          // intentionally missing eraBreakdown, seasonAffinity, undefeatedCards, etc.
        },
        statsHash: "stale-partial-hash",
        changedAreas: [],
        previousSummary: null,
        refreshedAt: recent,
        statsUpdatedAt: recent,
      },
    });

    computeFreshStatsMock.mockResolvedValue(freshStats);
    snapshotUpsertMock.mockResolvedValue({
      statsHash: freshHash,
      changedAreas: ["champions", "taste-dna", "arena-milestone", "overview"],
      refreshedAt: recent,
      statsUpdatedAt: recent,
    });

    const dto = await getOrAutoRefreshProfileSnapshot("u1", { devModeBypass: false });

    expect(computeFreshStatsMock).toHaveBeenCalledTimes(1);
    expect(snapshotUpsertMock).toHaveBeenCalledTimes(1);
    expect(dto?.wasAutoRefreshed).toBe(true);
    expect(dto?.statsHash).toBe(freshHash);
  });

  it("atomically claims cooldown slot and blocks concurrent refresh callers", async () => {
    const stats = makeValidStats();
    const hash = computeProfileStatsHash(stats);
    const staleDate = new Date(Date.now() - PROFILE_MANUAL_COOLDOWN_MS - 60_000);

    userFindUniqueMock.mockResolvedValue({
      id: "u1",
      malUsername: "Spike",
      avatarUrl: null,
      excludeHentai: true,
      profileSnapshot: {
        statsJson: stats,
        statsHash: hash,
        changedAreas: [],
        previousSummary: null,
        refreshedAt: staleDate,
        statsUpdatedAt: staleDate,
      },
    });

    let claimedOnce = false;
    let claimedAt: Date | null = null;
    snapshotUpdateManyMock.mockImplementation(async (args: { data: { refreshedAt: Date } }) => {
      if (!claimedOnce) {
        claimedOnce = true;
        claimedAt = args.data.refreshedAt;
        return { count: 1 };
      }
      return { count: 0 };
    });

    snapshotFindUniqueMock.mockImplementation(async () => ({
      refreshedAt: claimedAt ?? new Date(),
    }));

    computeFreshStatsMock.mockResolvedValue(stats);
    snapshotUpdateMock.mockImplementation(async (args: { data: { refreshedAt: Date } }) => ({
      statsHash: hash,
      changedAreas: [],
      previousSummary: null,
      refreshedAt: args.data.refreshedAt,
      statsUpdatedAt: staleDate,
    }));

    const [first, second] = await Promise.all([
      refreshUserProfileSnapshotManual("u1", { devModeBypass: false }),
      refreshUserProfileSnapshotManual("u1", { devModeBypass: false }),
    ]);

    const successes = [first, second].filter((r) => r.ok);
    const cooldowns = [first, second].filter((r) => !r.ok && r.reason === "cooldown");

    expect(successes).toHaveLength(1);
    expect(cooldowns).toHaveLength(1);
    expect(computeFreshStatsMock).toHaveBeenCalledTimes(1);
    expect(snapshotUpdateManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: "u1",
          refreshedAt: { lte: expect.any(Date) },
        }),
      })
    );
  });

  it("rolls back refreshedAt if recomputation throws after claiming cooldown", async () => {
    const stats = makeValidStats();
    const staleDate = new Date(Date.now() - PROFILE_MANUAL_COOLDOWN_MS - 60_000);

    userFindUniqueMock.mockResolvedValue({
      id: "u1",
      malUsername: "Spike",
      avatarUrl: null,
      excludeHentai: true,
      profileSnapshot: {
        statsJson: stats,
        statsHash: computeProfileStatsHash(stats),
        changedAreas: [],
        previousSummary: null,
        refreshedAt: staleDate,
        statsUpdatedAt: staleDate,
      },
    });

    snapshotUpdateManyMock
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 });
    computeFreshStatsMock.mockRejectedValue(new Error("DB timeout"));

    await expect(
      refreshUserProfileSnapshotManual("u1", { devModeBypass: false })
    ).rejects.toThrow("DB timeout");

    expect(snapshotUpdateManyMock).toHaveBeenCalledTimes(2);
    expect(snapshotUpdateManyMock).toHaveBeenLastCalledWith({
      where: { userId: "u1", refreshedAt: expect.any(Date) },
      data: { refreshedAt: staleDate },
    });
  });

  it("handles concurrent first-time snapshot creation via P2002 and cleans up placeholder on error", async () => {
    userFindUniqueMock.mockResolvedValue({
      id: "u2",
      malUsername: "Faye",
      avatarUrl: null,
      excludeHentai: true,
      profileSnapshot: null,
    });

    const p2002 = new Prisma.PrismaClientKnownRequestError("Unique constraint", {
      code: "P2002",
      clientVersion: "6.19.3",
    });

    snapshotCreateMock.mockResolvedValueOnce({}).mockRejectedValueOnce(p2002);
    snapshotFindUniqueMock.mockResolvedValue({ refreshedAt: new Date() });
    computeFreshStatsMock.mockRejectedValueOnce(new Error("Compute failed"));
    snapshotDeleteManyMock.mockResolvedValue({ count: 1 });

    const [first, second] = await Promise.allSettled([
      refreshUserProfileSnapshotManual("u2", { devModeBypass: false }),
      refreshUserProfileSnapshotManual("u2", { devModeBypass: false }),
    ]);

    expect(first.status).toBe("rejected");
    expect(second.status).toBe("fulfilled");
    if (second.status === "fulfilled") {
      expect(second.value.ok).toBe(false);
      if (!second.value.ok) {
        expect(second.value.reason).toBe("cooldown");
      }
    }
    expect(snapshotDeleteManyMock).toHaveBeenCalledWith({
      where: { userId: "u2", statsHash: "", refreshedAt: expect.any(Date) },
    });
  });
});
