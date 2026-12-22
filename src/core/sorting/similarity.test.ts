import { describe, expect, it } from "vitest";
import {
  computeItemSimilarity,
  createSortingSession,
  makePairKey,
  reconcileSessionItems,
  resetSession,
  type SortingItemMetadata,
} from "./index";

describe("similarity scoring and coverage-first pair scheduling", () => {
  const metadataById: Record<string, SortingItemMetadata> = {
    "scifi-a": {
      studios: ["Madhouse"],
      genres: ["Sci-Fi", "Psychological", "Thriller"],
      season: "Fall",
      seasonYear: 2012,
      mediaType: "tv",
      source: "original",
      rating: "r",
      meanScore: 8.4,
    },
    "scifi-b": {
      studios: ["Madhouse"],
      genres: ["Sci-Fi", "Psychological", "Thriller"],
      season: "Fall",
      seasonYear: 2013,
      mediaType: "tv",
      source: "original",
      rating: "r",
      meanScore: 8.5,
    },
    "sol-a": {
      studios: ["Kyoto Animation"],
      genres: ["Slice of Life", "Comedy"],
      season: "Spring",
      seasonYear: 2021,
      mediaType: "movie",
      source: "manga",
      rating: "pg_13",
      meanScore: 7.2,
    },
    "sol-b": {
      studios: ["Kyoto Animation"],
      genres: ["Slice of Life", "Comedy"],
      season: "Spring",
      seasonYear: 2022,
      mediaType: "movie",
      source: "manga",
      rating: "pg_13",
      meanScore: 7.3,
    },
    "odd-entry": {
      studios: ["Bones"],
      genres: ["Action"],
      season: "Winter",
      seasonYear: 2005,
      mediaType: "ova",
      source: "light_novel",
      rating: "pg",
      meanScore: 6.5,
    },
  };

  it("scores similar anime significantly higher than dissimilar ones", () => {
    const similar = computeItemSimilarity(metadataById["scifi-a"], metadataById["scifi-b"]);
    const dissimilar = computeItemSimilarity(metadataById["scifi-a"], metadataById["sol-a"]);

    expect(similar).toBeGreaterThan(dissimilar);
    expect(computeItemSimilarity(undefined, metadataById["scifi-a"])).toBe(0);
    expect(computeItemSimilarity({}, {})).toBe(0);
    expect(computeItemSimilarity({ genres: ["  "], studios: [] }, { genres: ["Action"] })).toBe(0);
  });

  it("shows every unseen entry within the first ceil(N/2) matchups while prioritizing similar pairs", () => {
    const ids = Object.keys(metadataById);
    const session = createSortingSession(ids, 42, metadataById);

    // Exhaustive: C(5, 2) = 10 unique pairs
    expect(session.pairs).toHaveLength(10);
    const uniqueKeys = new Set(session.pairs.map((p) => makePairKey(p.leftId, p.rightId)));
    expect(uniqueKeys.size).toBe(10);

    // First 2 matchups should pair the two most similar clusters (scifi-a vs scifi-b and sol-a vs sol-b)
    const firstTwoKeys = new Set(
      session.pairs.slice(0, 2).map((p) => makePairKey(p.leftId, p.rightId))
    );
    expect(firstTwoKeys.has(makePairKey("scifi-a", "scifi-b"))).toBe(true);
    expect(firstTwoKeys.has(makePairKey("sol-a", "sol-b"))).toBe(true);

    // Every single entry (including the 5th odd entry) must be shown within the first ceil(5/2) = 3 pairs!
    const seenInFirstThree = new Set<string>();
    for (const pair of session.pairs.slice(0, 3)) {
      seenInFirstThree.add(pair.leftId);
      seenInFirstThree.add(pair.rightId);
    }
    expect(seenInFirstThree.size).toBe(5);
  });

  it("supports metadata-aware reset and reconciliation", () => {
    const base = createSortingSession(["scifi-a", "scifi-b", "sol-a"], 10, metadataById);
    const reset = resetSession(base, 11, metadataById);
    expect(reset.pairs).toHaveLength(3);
    expect(makePairKey(reset.pairs[0]!.leftId, reset.pairs[0]!.rightId)).toBe(
      makePairKey("scifi-a", "scifi-b")
    );

    const reconciled = reconcileSessionItems(
      base,
      ["scifi-a", "scifi-b", "sol-a", "sol-b"],
      12,
      metadataById
    );
    expect(reconciled.pairs).toHaveLength(6);
    const allKeys = new Set(reconciled.pairs.map((p) => makePairKey(p.leftId, p.rightId)));
    expect(allKeys.size).toBe(6);
  });
});
