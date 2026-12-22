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
    // True preference: a > b > c > d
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

  it("breaks 2-way win ties using direct head-to-head winner", () => {
    // 4 items: a, b, c, d.
    // Suppose a & b both have 2 wins and 1 loss, and a beat b directly.
    // Matchups: a>b, a>d, c>a (a: 2-1); b>c, b>d (b: 2-1); c>d (c: 2-1)... wait let's construct clean 2-way tie:
    // d beats everyone? No: c beats everyone (3-0), a & b tied at 1-2? Wait:
    // Let's make d lose to all (0-3), c beat a & d (2-1), b beat c & d (2-1) -> b & c tied at 2-1 and b beat c!
    // Check: a>b (a:1-2, b:2-1), b>c (b:2-1, c:2-1), c>a (c:2-1), a>d? No if d loses to a, b, c then total wins = 6:
    // c(2-1), b(2-1), a(2-1), d(0-3) is 3-way.
    // For exact 2-way tie with 4 items (total wins = 6): 3, 1, 1, 1? No, 3, 2, 1, 0 has no ties.
    // With 5 items (total wins = 10): 4, 2, 2, 1, 1!
    // Let top beat all (4-0); x & y each have 2 wins, 2 losses, and x beat y!
    const history: ComparisonRecord[] = [
      // top beats everyone
      { leftId: "top", rightId: "x", winnerId: "top", loserId: "x", timestamp: 1 },
      { leftId: "top", rightId: "y", winnerId: "top", loserId: "y", timestamp: 2 },
      { leftId: "top", rightId: "m", winnerId: "top", loserId: "m", timestamp: 3 },
      { leftId: "top", rightId: "bot", winnerId: "top", loserId: "bot", timestamp: 4 },
      // x beats y and bot (2-2), loses to m
      { leftId: "x", rightId: "y", winnerId: "x", loserId: "y", timestamp: 5 },
      { leftId: "x", rightId: "bot", winnerId: "x", loserId: "bot", timestamp: 6 },
      { leftId: "m", rightId: "x", winnerId: "m", loserId: "x", timestamp: 7 },
      // y beats m and bot (2-2)
      { leftId: "y", rightId: "m", winnerId: "y", loserId: "m", timestamp: 8 },
      { leftId: "y", rightId: "bot", winnerId: "y", loserId: "bot", timestamp: 9 },
      // m beats bot (2-2) -> wait make bot beat m so m is 1-3 and bot is 1-3!
      { leftId: "bot", rightId: "m", winnerId: "bot", loserId: "m", timestamp: 10 },
    ];

    const rankings = computeRankings(["top", "x", "y", "m", "bot"], history);
    // top: 4-0; x: 2-2; y: 2-2; m: 1-3; bot: 1-3
    // Between x and y (both 2-2), x beat y head-to-head -> x must rank #2, y #3!
    // Between bot and m (both 1-3), bot beat m head-to-head -> bot #4, m #5!
    expect(rankings.map((r) => r.itemId)).toEqual(["top", "x", "y", "bot", "m"]);
  });

  it("handles rock-paper-scissors 3-way cycles deterministically using Sonneborn-Berger and itemId", () => {
    const history: ComparisonRecord[] = [
      { leftId: "a", rightId: "b", winnerId: "a", loserId: "b", timestamp: 1 },
      { leftId: "b", rightId: "c", winnerId: "b", loserId: "c", timestamp: 2 },
      { leftId: "c", rightId: "a", winnerId: "c", loserId: "a", timestamp: 3 },
    ];

    const rankings = computeRankings(["c", "a", "b"], history);
    // All 3 have 1 win, 1 loss, 1 mini-league win, SB=1 -> deterministic itemId asc tiebreak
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

  it("breaks ties by Sonneborn-Berger strength of schedule when peers have not played each other", () => {
    // Mid-session: a and b each have 1 win, 0 losses, haven't played each other.
    // a defeated strong (who has 2 wins), while b defeated weak (who has 0 wins).
    const history: ComparisonRecord[] = [
      { leftId: "a", rightId: "strong", winnerId: "a", loserId: "strong", timestamp: 1 },
      { leftId: "b", rightId: "weak", winnerId: "b", loserId: "weak", timestamp: 2 },
      { leftId: "strong", rightId: "weak", winnerId: "strong", loserId: "weak", timestamp: 3 },
      { leftId: "strong", rightId: "other", winnerId: "strong", loserId: "other", timestamp: 4 },
    ];

    const rankings = computeRankings(["b", "a", "strong", "weak", "other"], history);
    // strong: 2 wins (#1); a & b both 1-0 -> a has SB=2 vs b SB=0 -> a ranks above b!
    expect(rankings[0]?.itemId).toBe("strong");
    expect(rankings[1]?.itemId).toBe("a");
    expect(rankings[2]?.itemId).toBe("b");
  });

  it("orders mid-session tied win-counts by higher winRate and fewer losses", () => {
    // a: 1-0 (100% winRate), b: 1-1 (50% winRate), c: 0-0 (0% winRate, 0 losses), d: 0-1 (0% winRate, 1 loss)
    const history: ComparisonRecord[] = [
      { leftId: "a", rightId: "b", winnerId: "a", loserId: "b", timestamp: 1 },
      { leftId: "b", rightId: "d", winnerId: "b", loserId: "d", timestamp: 2 },
    ];

    const rankings = computeRankings(["d", "c", "b", "a"], history);
    expect(rankings.map((r) => r.itemId)).toEqual(["a", "b", "c", "d"]);
  });
});
