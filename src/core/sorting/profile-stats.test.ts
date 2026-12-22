import { describe, expect, it } from "vitest";
import {
  computeProfileStats,
  type ProfileAnimeInput,
  type ProfileComparisonInput,
  type ProfileTierInput,
} from "./profile-stats";

const SAMPLE_ENTRIES: ProfileAnimeInput[] = [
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
    titleEn: "Frieren",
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
  {
    id: "a4",
    titleEn: "Steins;Gate",
    titleJa: "シュタインズ・ゲート",
    titleMain: "Steins;Gate",
    posterUrl: null,
    season: "Spring",
    seasonYear: 2011,
    studios: ["White Fox"],
    genres: ["Drama", "Sci-Fi"],
    malScore: 9,
    meanScore: 9.07,
    numEpisodes: 12,
    averageEpisodeDuration: 1440,
    mediaType: "tv",
    source: "visual_novel",
  },
  {
    id: "a5",
    titleEn: "Mystery OVA",
    titleJa: "ミステリー",
    titleMain: "Mystery OVA",
    posterUrl: null,
    season: null,
    seasonYear: null,
    studios: [],
    genres: [],
    malScore: 8,
    meanScore: null,
    numEpisodes: null,
    averageEpisodeDuration: null,
    mediaType: null,
    source: null,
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
  {
    score: 9,
    collectionId: "c9",
    collectionName: "Rated 9",
    itemCount: 2,
    comparedEntryCount: 2,
    completedPairs: 1,
    totalPairs: 1,
  },
  {
    score: 8,
    collectionId: "c8",
    collectionName: "Rated 8",
    itemCount: 0,
    comparedEntryCount: 0,
    completedPairs: 0,
    totalPairs: 0,
  },
];

describe("computeProfileStats", () => {
  it("computes empty/fresh challenger state cleanly with zero comparisons", () => {
    const stats = computeProfileStats(SAMPLE_ENTRIES, [], TIERS);
    expect(stats.totalEntries).toBe(5);
    expect(stats.uniqueComparedEntries).toBe(0);
    expect(stats.uniqueComparedPercent).toBe(0);
    expect(stats.totalComparisons).toBe(0);
    expect(stats.persona.title).toBe("Fresh Challenger");
    expect(stats.topChosenCards).toEqual([]);
    expect(stats.contrarian.evaluatedComparisons).toBe(0);
    expect(stats.lengthProfile.avgWinnerRuntimeMinutes).toBeNull();
    expect(stats.lengthProfile.runtimeDiffMinutes).toBeNull();
  });

  it("handles empty library gracefully", () => {
    const stats = computeProfileStats([], [], []);
    expect(stats.totalEntries).toBe(0);
    expect(stats.uniqueComparedPercent).toBe(0);
    expect(stats.overallCompletionPercent).toBe(0);
  });

  it("aggregates top chosen cards, giant slayers, years, eras, seasons, media types, sources, studios, genres, and runtime", () => {
    const comparisons: ProfileComparisonInput[] = [
      // Bebop (8.75) beats Frieren (9.30) -> upset (+0.55)
      { winnerId: "a1", loserId: "a2" },
      // Redline (8.31) beats Steins;Gate (9.07) -> upset (+0.76)
      { winnerId: "a3", loserId: "a4" },
      // Redline beats Frieren -> upset (+0.99)
      { winnerId: "a3", loserId: "a2" },
      // Bebop beats Steins;Gate -> upset (+0.32)
      { winnerId: "a1", loserId: "a4" },
      // Frieren (9.30) beats Steins;Gate (9.07) -> consensus
      { winnerId: "a2", loserId: "a4" },
      // Invalid ID is safely ignored
      { winnerId: "missing", loserId: "a1" },
    ];

    const stats = computeProfileStats(SAMPLE_ENTRIES, comparisons, TIERS);

    expect(stats.totalComparisons).toBe(5);
    expect(stats.uniqueComparedEntries).toBe(4);
    expect(stats.uniqueComparedPercent).toBe(80);
    expect(stats.totalLibraryHours).toBeGreaterThan(0);
    expect(stats.totalComparedHours).toBeGreaterThan(0);

    // Contrarian index: 4 upsets out of 5 -> 80% contrarian -> Fearless Hot-Take Maverick
    expect(stats.contrarian.evaluatedComparisons).toBe(5);
    expect(stats.contrarian.contrarianWins).toBe(4);
    expect(stats.contrarian.consensusWins).toBe(1);
    expect(stats.contrarian.contrarianPercent).toBe(80);
    expect(stats.contrarian.consensusPercent).toBe(20);
    expect(stats.contrarian.biggestUpsets[0]?.winner.id).toBe("a3");
    expect(stats.contrarian.biggestUpsets[0]?.upsetMargin).toBe(0.99);
    expect(stats.persona.title).toBe("Fearless Hot-Take Maverick");

    // Top chosen cards & undefeated
    expect(stats.topChosenCards[0]?.wins).toBe(2);
    expect(stats.undefeatedCards.map((c) => c.anime.id)).toEqual(["a1", "a3"]);

    // Categories
    expect(stats.mediaTypeStats.some((m) => m.key === "movie" && m.wins === 2)).toBe(true);
    expect(stats.sourceStats[0]?.key).toBe("original");
    expect(stats.topStudios[0]?.key).toBe("Madhouse");
    expect(stats.topGenres[0]?.key).toBe("Action");
    expect(stats.topGenres[0]?.winRate).toBe(100);
    expect(stats.topGenres[1]?.key).toBe("Sci-Fi");
    expect(stats.eraBreakdown.map((e) => e.key)).toEqual(["Pre-2000s", "2000s", "2010s", "2020s"]);
    expect(stats.seasonAffinity.some((s) => s.key === "Spring" && s.wins === 2)).toBe(true);
    expect(stats.lengthProfile.avgWinnerRuntimeMinutes).not.toBeNull();
    expect(stats.lengthProfile.avgLoserRuntimeMinutes).not.toBeNull();
    expect(stats.lengthProfile.runtimeDiffMinutes).not.toBeNull();
  });

  it("selects distinct personas for Silver Screen, Original Story, Golden-Age, Genre Devotee, and Discerning Ranker", () => {
    const movieConsensus: ProfileComparisonInput[] = [
      { winnerId: "a3", loserId: "a5" },
      { winnerId: "a3", loserId: "a5" },
      { winnerId: "a3", loserId: "a5" },
      { winnerId: "a3", loserId: "a5" },
      { winnerId: "a3", loserId: "a5" },
    ];
    expect(computeProfileStats(SAMPLE_ENTRIES, movieConsensus, TIERS).persona.title).toBe(
      "Silver Screen Connoisseur"
    );

    const originalTv: ProfileComparisonInput[] = [
      { winnerId: "a1", loserId: "a5" },
      { winnerId: "a1", loserId: "a5" },
      { winnerId: "a1", loserId: "a5" },
      { winnerId: "a1", loserId: "a5" },
      { winnerId: "a1", loserId: "a5" },
    ];
    expect(computeProfileStats(SAMPLE_ENTRIES, originalTv, TIERS).persona.title).toBe(
      "Original Story Pioneer"
    );

    const oldMangaEntry: ProfileAnimeInput = {
      ...SAMPLE_ENTRIES[0]!,
      id: "old_manga",
      source: "manga",
      seasonYear: 1995,
    };
    const eraComps: ProfileComparisonInput[] = Array.from({ length: 5 }, () => ({
      winnerId: "old_manga",
      loserId: "a5",
    }));
    expect(
      computeProfileStats([...SAMPLE_ENTRIES, oldMangaEntry], eraComps, TIERS).persona.title
    ).toBe("Golden-Age Archivist");

    const modernMangaComps: ProfileComparisonInput[] = Array.from({ length: 5 }, () => ({
      winnerId: "a2",
      loserId: "a4",
    }));
    expect(computeProfileStats(SAMPLE_ENTRIES, modernMangaComps, TIERS).persona.title).toBe(
      "Adventure Devotee"
    );

    const noGenreEntry: ProfileAnimeInput = {
      ...SAMPLE_ENTRIES[4]!,
      id: "blank2",
    };
    const blankComps: ProfileComparisonInput[] = Array.from({ length: 5 }, () => ({
      winnerId: "a5",
      loserId: "blank2",
    }));
    expect(
      computeProfileStats([SAMPLE_ENTRIES[4]!, noGenreEntry], blankComps, TIERS).persona.title
    ).toBe("Discerning Ranker");
  });
});
