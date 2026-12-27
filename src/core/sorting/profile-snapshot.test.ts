import { describe, expect, it } from "vitest";
import {
  computeProfileStatsHash,
  diffProfileSnapshots,
  formatCategoryKeyLabel,
  formatCooldownDuration,
  formatShareCardText,
  formatSnapshotDateShort,
  getManualRefreshState,
  isShareUpdateUnacknowledged,
  makeShareUpdateToken,
  orderShareCards,
  PROFILE_AUTO_RELOAD_MS,
  PROFILE_MANUAL_COOLDOWN_MS,
  shouldAutoReloadSnapshot,
} from "./profile-snapshot";
import {
  computeProfileStats,
  type ProfileAnimeInput,
  type ProfileComparisonInput,
  type ProfileTierInput,
} from "./profile-stats";

const ENTRIES: ProfileAnimeInput[] = [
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
    titleEn: "Frieren: Beyond Journey's End",
    titleJa: "葬送のフリーレン",
    titleMain: "Sousou no Frieren",
    posterUrl: null,
    season: "Fall",
    seasonYear: 2023,
    studios: ["Madhouse"],
    genres: ["Adventure", "Drama", "Fantasy"],
    malScore: 10,
    meanScore: 9.3,
    numEpisodes: 28,
    averageEpisodeDuration: 1440,
    mediaType: "tv",
    source: "manga",
  },
  {
    id: "a3",
    titleEn: "Redline",
    titleJa: "REDLINE",
    titleMain: "Redline",
    posterUrl: null,
    season: "Summer",
    seasonYear: 2009,
    studios: ["Madhouse"],
    genres: ["Action", "Sci-Fi"],
    malScore: 9,
    meanScore: 8.31,
    numEpisodes: 1,
    averageEpisodeDuration: 6120,
    mediaType: "movie",
    source: "original",
  },
];

const TIERS: ProfileTierInput[] = [
  {
    score: 10,
    collectionId: "c10",
    collectionName: "Rated 10",
    itemCount: 2,
    comparedEntryCount: 2,
    completedPairs: 1,
    totalPairs: 1,
  },
];

describe("profile-snapshot pure helpers", () => {
  it("evaluates 24-hour auto-reload and 6-hour manual cooldown with dev bypass", () => {
    const now = 1_700_000_000_000;

    expect(shouldAutoReloadSnapshot(null, now)).toBe(true);
    expect(shouldAutoReloadSnapshot(now - PROFILE_AUTO_RELOAD_MS + 1000, now)).toBe(false);
    expect(shouldAutoReloadSnapshot(now - PROFILE_AUTO_RELOAD_MS, now)).toBe(true);

    const noPrev = getManualRefreshState(null, now, false);
    expect(noPrev.canRefresh).toBe(true);
    expect(noPrev.remainingMs).toBe(0);
    expect(noPrev.bypassedByDevMode).toBe(false);

    const locked = getManualRefreshState(now - 60 * 60 * 1000, now, false);
    expect(locked.canRefresh).toBe(false);
    expect(locked.remainingMs).toBe(5 * 60 * 60 * 1000);
    expect(locked.nextAvailableAtMs).toBe(now - 60 * 60 * 1000 + PROFILE_MANUAL_COOLDOWN_MS);
    expect(locked.bypassedByDevMode).toBe(false);

    const expired = getManualRefreshState(now - PROFILE_MANUAL_COOLDOWN_MS, now, false);
    expect(expired.canRefresh).toBe(true);
    expect(expired.remainingMs).toBe(0);

    const devBypass = getManualRefreshState(now - 10_000, now, true);
    expect(devBypass.canRefresh).toBe(true);
    expect(devBypass.remainingMs).toBe(0);
    expect(devBypass.bypassedByDevMode).toBe(true);
  });

  it("formats cooldown durations and category labels cleanly", () => {
    expect(formatCooldownDuration(0)).toBe("Ready");
    expect(formatCooldownDuration(-500)).toBe("Ready");
    expect(formatCooldownDuration(15_000)).toBe("1m");
    expect(formatCooldownDuration(45 * 60_000)).toBe("45m");
    expect(formatCooldownDuration(2 * 60 * 60_000)).toBe("2h");
    expect(formatCooldownDuration((5 * 60 + 18) * 60_000)).toBe("5h 18m");

    expect(formatCategoryKeyLabel("tv")).toBe("TV");
    expect(formatCategoryKeyLabel("visual_novel")).toBe("Visual Novel");
    expect(formatCategoryKeyLabel("custom_tag")).toBe("Custom Tag");
    expect(formatSnapshotDateShort("2026-05-12T18:30:00.000Z")).toBe("2026-05-12");
    expect(formatSnapshotDateShort("invalid-date-string")).toBe("invalid-da");
  });

  it("computes deterministic hashes and detects snapshot diffs and card prioritization", () => {
    const emptyStats = computeProfileStats(ENTRIES, [], TIERS);
    const initialStats = computeProfileStats(
      ENTRIES,
      [{ winnerId: "a2", loserId: "a1" }],
      TIERS
    );
    const updatedStats = computeProfileStats(
      ENTRIES,
      [
        { winnerId: "a1", loserId: "a2" },
        { winnerId: "a1", loserId: "a3" },
        { winnerId: "a3", loserId: "a2" },
        { winnerId: "a1", loserId: "a2" },
        { winnerId: "a3", loserId: "a2" },
      ] satisfies ProfileComparisonInput[],
      TIERS
    );

    const hashA = computeProfileStatsHash(initialStats);
    const hashA2 = computeProfileStatsHash(initialStats);
    const hashB = computeProfileStatsHash(updatedStats);
    expect(hashA).toHaveLength(16);
    expect(hashA).toBe(hashA2);
    expect(hashA).not.toBe(hashB);

    // First snapshot creation diff
    const firstDiff = diffProfileSnapshots(null, initialStats);
    expect(firstDiff.hasChanges).toBe(true);
    expect(firstDiff.freshAreas).toContain("champions");
    expect(firstDiff.highlights.length).toBeGreaterThan(0);

    // Identical snapshot produces no changes
    const noDiff = diffProfileSnapshots(initialStats, initialStats);
    expect(noDiff.hasChanges).toBe(false);
    expect(noDiff.freshAreas).toEqual([]);
    expect(orderShareCards(noDiff).every((c) => !c.isFresh)).toBe(true);

    // Real update diff detects new champion, persona change, studio/genre shifts, and prioritizes cards
    const realDiff = diffProfileSnapshots(initialStats, updatedStats);
    expect(realDiff.hasChanges).toBe(true);
    expect(realDiff.comparisonsDelta).toBe(4);
    expect(realDiff.topChampionChanged).toBe(true);
    expect(realDiff.newTopChampionTitle).toBe("Cowboy Bebop");
    expect(realDiff.personaChanged).toBe(true);
    expect(realDiff.upsetDelta).toBeGreaterThan(0);

    const cards = orderShareCards(realDiff);
    expect(cards).toHaveLength(4);
    expect(cards[0]?.kind).toBe("champions");
    expect(cards[0]?.freshBadge).toBe("NEW #1");
    expect(cards.find((c) => c.kind === "overview")?.freshBadge).toBe("NEW PERSONA");
    expect(cards.find((c) => c.kind === "arena-milestone")?.freshBadge).toBe("+4 PICKS");

    // Empty library edge case
    const emptyDiff = diffProfileSnapshots(null, emptyStats);
    expect(emptyDiff.hasChanges).toBe(true);

    // Non-champion minor diff falls back cleanly
    const minorStats = { ...initialStats, totalLibraryHours: initialStats.totalLibraryHours + 5 };
    const minorDiff = diffProfileSnapshots(initialStats, minorStats);
    expect(minorDiff.hasChanges).toBe(true);
    expect(minorDiff.freshAreas).toContain("arena-milestone");
    expect(minorDiff.highlights[0]).toContain("refreshed");
    const minorCards = orderShareCards(minorDiff);
    expect(minorCards[0]?.kind).toBe("arena-milestone");
    expect(minorCards[0]?.freshBadge).toBe("UPDATED");

    // Verify all remaining fresh badge variants (upset, studio, genre, generic updated)
    const upsetOnlyCards = orderShareCards({
      ...realDiff,
      topChampionChanged: false,
      upsetDelta: 2,
      topStudioChanged: false,
      topGenreChanged: true,
      personaChanged: false,
      freshAreas: ["champions", "taste-dna", "overview"],
    });
    expect(upsetOnlyCards.find((c) => c.kind === "champions")?.freshBadge).toBe("+2 UPSET");
    expect(upsetOnlyCards.find((c) => c.kind === "taste-dna")?.freshBadge).toBe("NEW GENRE");
    expect(upsetOnlyCards.find((c) => c.kind === "overview")?.freshBadge).toBe("UPDATED");

    const studioCards = orderShareCards({
      ...realDiff,
      topChampionChanged: false,
      upsetDelta: 0,
      topStudioChanged: true,
      topGenreChanged: false,
      freshAreas: ["champions", "taste-dna"],
    });
    expect(studioCards.find((c) => c.kind === "champions")?.freshBadge).toBe("UPDATED");
    expect(studioCards.find((c) => c.kind === "taste-dna")?.freshBadge).toBe("NEW STUDIO");

    const tasteFallbackCards = orderShareCards({
      ...realDiff,
      topStudioChanged: false,
      topGenreChanged: false,
      freshAreas: ["taste-dna"],
    });
    expect(tasteFallbackCards.find((c) => c.kind === "taste-dna")?.freshBadge).toBe("UPDATED");
  });

  it("tracks share button update acknowledgment tokens accurately", () => {
    const token1 = makeShareUpdateToken("aaaa1111bbbb2222", "2026-05-12T10:00:00.000Z");
    const token2 = makeShareUpdateToken("cccc3333dddd4444", "2026-05-13T10:00:00.000Z");

    expect(isShareUpdateUnacknowledged("", null)).toBe(false);
    expect(isShareUpdateUnacknowledged(token1, null)).toBe(true);
    expect(isShareUpdateUnacknowledged(token1, token1)).toBe(false);
    expect(isShareUpdateUnacknowledged(token2, token1)).toBe(true);
  });

  it("formats concise share text for all four curated cards (populated and empty)", () => {
    const emptyStats = computeProfileStats(ENTRIES, [], TIERS);
    const richStats = computeProfileStats(
      ENTRIES,
      [
        { winnerId: "a1", loserId: "a2" },
        { winnerId: "a3", loserId: "a2" },
        { winnerId: "a1", loserId: "a3" },
        { winnerId: "a1", loserId: "a2" },
        { winnerId: "a3", loserId: "a2" },
      ],
      TIERS
    );
    const diff = diffProfileSnapshots(emptyStats, richStats);

    for (const kind of ["champions", "taste-dna", "arena-milestone", "overview"] as const) {
      const richText = formatShareCardText(kind, {
        username: "vilcotaku",
        stats: richStats,
        snapshotDateIso: "2026-05-12T12:00:00.000Z",
        publicProfileUrl: "https://example.com/u/vilcotaku",
        diff,
      });
      expect(richText).toContain("vilcotaku");
      expect(richText).toContain("2026-05-12");
      expect(richText).toContain("https://example.com/u/vilcotaku");

      const emptyText = formatShareCardText(kind, {
        username: "freshuser",
        stats: emptyStats,
        snapshotDateIso: "2026-05-12T12:00:00.000Z",
        publicProfileUrl: "https://example.com/u/freshuser",
        diff: null,
      });
      expect(emptyText).toContain("freshuser");
      expect(emptyText).toContain("https://example.com/u/freshuser");
    }
  });
});
