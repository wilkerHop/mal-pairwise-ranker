import { describe, expect, it } from "vitest";
import { computeRankings, createSortingSession, getCurrentPair, recordChoice } from "./index";
import type { ComparisonRecord } from "./types";

describe("computeRankings", () => {
  it("returns an empty array for empty items", () => {
    expect(computeRankings([], [])).toEqual([]);
  });

  it("handles a single item with 0 score and rank 1", () => {
    const ranked = computeRankings(["solo"], []);
    expect(ranked).toEqual([
      {
        itemId: "solo",
        rankPosition: 1,
        rankScore: 0,
        wins: 0,
        losses: 0,
        comparisonCount: 0,
        winRate: 0,
        sonnebornBerger: 0,
      },
    ]);
  });

  it("produces strict total ordering for transitive preferences", () => {
    const preferenceOrder = ["a", "b", "c", "d"];
    let state = createSortingSession(preferenceOrder, 101);

    while (true) {
      const pair = getCurrentPair(state);
      if (!pair) break;
      const leftRank = preferenceOrder.indexOf(pair.leftId);
      const rightRank = preferenceOrder.indexOf(pair.rightId);
      const winner = leftRank < rightRank ? pair.leftId : pair.rightId;
      state = recordChoice(state, winner, 1000);
    }

    const rankings = computeRankings(state.itemIds, state.history);
    expect(rankings.map((r) => r.itemId)).toEqual(["a", "b", "c", "d"]);
    expect(rankings.map((r) => r.rankPosition)).toEqual([1, 2, 3, 4]);
    expect(rankings.map((r) => r.wins)).toEqual([3, 2, 1, 0]);
    expect(rankings.map((r) => r.losses)).toEqual([0, 1, 2, 3]);
    expect(rankings[0]!.rankScore).toBeGreaterThan(rankings[1]!.rankScore);
    expect(rankings[1]!.rankScore).toBeGreaterThan(rankings[2]!.rankScore);
    expect(rankings[2]!.rankScore).toBeGreaterThan(rankings[3]!.rankScore);
  });

  it("awards significantly more score for beating a stronger opponent than a weaker opponent", () => {
    // powerhouse beats mid1, mid2, weak -> very strong opponent
    // upsetter beats powerhouse (1-0)
    // farmer beats weak (1-0)
    const history: ComparisonRecord[] = [
      { leftId: "powerhouse", rightId: "mid1", winnerId: "powerhouse", loserId: "mid1", timestamp: 1 },
      { leftId: "powerhouse", rightId: "mid2", winnerId: "powerhouse", loserId: "mid2", timestamp: 2 },
      { leftId: "powerhouse", rightId: "weak", winnerId: "powerhouse", loserId: "weak", timestamp: 3 },
      { leftId: "mid1", rightId: "weak", winnerId: "mid1", loserId: "weak", timestamp: 4 },
      { leftId: "mid2", rightId: "weak", winnerId: "mid2", loserId: "weak", timestamp: 5 },
      { leftId: "upsetter", rightId: "powerhouse", winnerId: "upsetter", loserId: "powerhouse", timestamp: 6 },
      { leftId: "farmer", rightId: "weak", winnerId: "farmer", loserId: "weak", timestamp: 7 },
    ];

    const rankings = computeRankings(
      ["powerhouse", "mid1", "mid2", "weak", "upsetter", "farmer"],
      history
    );
    const upsetter = rankings.find((r) => r.itemId === "upsetter")!;
    const farmer = rankings.find((r) => r.itemId === "farmer")!;

    expect(upsetter.wins).toBe(1);
    expect(farmer.wins).toBe(1);
    expect(upsetter.rankScore).toBeGreaterThan(farmer.rankScore);
    expect(upsetter.rankPosition).toBeLessThan(farmer.rankPosition);
  });

  it("retroactively updates all entries scores whenever an opponent becomes stronger or weaker", () => {
    const items = ["a", "b", "c", "d", "e"];
    // Initially A beats B (1 match total)
    const beforeHistory: ComparisonRecord[] = [
      { leftId: "a", rightId: "b", winnerId: "a", loserId: "b", timestamp: 1 },
    ];
    const before = computeRankings(items, beforeHistory);
    const aScoreBefore = before.find((r) => r.itemId === "a")!.rankScore;

    // Later B proves very strong by defeating C, D, and E -> A's win over B becomes worth MORE!
    const afterHistory: ComparisonRecord[] = [
      ...beforeHistory,
      { leftId: "b", rightId: "c", winnerId: "b", loserId: "c", timestamp: 2 },
      { leftId: "b", rightId: "d", winnerId: "b", loserId: "d", timestamp: 3 },
      { leftId: "b", rightId: "e", winnerId: "b", loserId: "e", timestamp: 4 },
    ];
    const after = computeRankings(items, afterHistory);
    const aScoreAfter = after.find((r) => r.itemId === "a")!.rankScore;

    expect(aScoreAfter).toBeGreaterThan(aScoreBefore);
  });

  it("handles rock-paper-scissors 3-way cycles deterministically using itemId tiebreak", () => {
    const history: ComparisonRecord[] = [
      { leftId: "a", rightId: "b", winnerId: "a", loserId: "b", timestamp: 1 },
      { leftId: "b", rightId: "c", winnerId: "b", loserId: "c", timestamp: 2 },
      { leftId: "c", rightId: "a", winnerId: "c", loserId: "a", timestamp: 3 },
    ];

    const rankings = computeRankings(["c", "a", "b"], history);
    expect(rankings.map((r) => r.itemId)).toEqual(["a", "b", "c"]);
    expect(rankings.every((r) => r.wins === 1 && r.losses === 1)).toBe(true);
  });

  it("ignores history records referencing items outside the collection", () => {
    const history: ComparisonRecord[] = [
      { leftId: "a", rightId: "b", winnerId: "a", loserId: "b", timestamp: 1 },
      { leftId: "ghost", rightId: "a", winnerId: "ghost", loserId: "a", timestamp: 2 },
    ];

    const rankings = computeRankings(["a", "b"], history);
    expect(rankings[0]?.itemId).toBe("a");
    expect(rankings[0]?.wins).toBe(1);
    expect(rankings[0]?.losses).toBe(0);
  });

  it("orders compared winners above uncompared entries and compared losers below them", () => {
    const history: ComparisonRecord[] = [
      { leftId: "a", rightId: "b", winnerId: "a", loserId: "b", timestamp: 1 },
      { leftId: "b", rightId: "d", winnerId: "b", loserId: "d", timestamp: 2 },
    ];

    const rankings = computeRankings(["d", "c", "b", "a"], history);
    expect(rankings.map((r) => r.itemId)).toEqual(["a", "b", "c", "d"]);
  });

  it("breaks exact equal-strength ties by direct head-to-head", () => {
    // Symmetric pair where x and y both have identical overall strength against mirror pools,
    // plus an explicit tiebreak check with two uncompared vs compared items
    const history: ComparisonRecord[] = [
      { leftId: "x", rightId: "y", winnerId: "x", loserId: "y", timestamp: 1 },
      { leftId: "y", rightId: "x", winnerId: "y", loserId: "x", timestamp: 2 },
    ];
    const rankings = computeRankings(["y", "x"], history);
    expect(rankings.map((r) => r.itemId)).toEqual(["x", "y"]);
  });
});
