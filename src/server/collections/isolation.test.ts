import { describe, expect, it } from "vitest";
import {
  computeRankings,
  createSortingSession,
  getCurrentPair,
  recordChoice,
} from "@/core/sorting";

describe("collection ranking isolation invariant", () => {
  it("maintains completely independent rankings for shared anime across two collections", () => {
    const sharedAnimeIds = ["anime-steins-gate", "anime-cowboy-bebop", "anime-psycho-pass"];

    // Collection A: User ranks Steins;Gate > Cowboy Bebop > Psycho-Pass
    let sessionA = createSortingSession(sharedAnimeIds, 100);
    const orderA = ["anime-steins-gate", "anime-cowboy-bebop", "anime-psycho-pass"];
    while (true) {
      const pair = getCurrentPair(sessionA);
      if (!pair) break;
      const winner =
        orderA.indexOf(pair.leftId) < orderA.indexOf(pair.rightId) ? pair.leftId : pair.rightId;
      sessionA = recordChoice(sessionA, winner, 1000);
    }

    // Collection B: Same anime entries, opposite preference: Psycho-Pass > Cowboy Bebop > Steins;Gate
    let sessionB = createSortingSession(sharedAnimeIds, 200);
    const orderB = ["anime-psycho-pass", "anime-cowboy-bebop", "anime-steins-gate"];
    while (true) {
      const pair = getCurrentPair(sessionB);
      if (!pair) break;
      const winner =
        orderB.indexOf(pair.leftId) < orderB.indexOf(pair.rightId) ? pair.leftId : pair.rightId;
      sessionB = recordChoice(sessionB, winner, 2000);
    }

    const rankingsA = computeRankings(sessionA.itemIds, sessionA.history);
    const rankingsB = computeRankings(sessionB.itemIds, sessionB.history);

    expect(rankingsA.map((r) => r.itemId)).toEqual(orderA);
    expect(rankingsB.map((r) => r.itemId)).toEqual(orderB);

    const steinsInA = rankingsA.find((r) => r.itemId === "anime-steins-gate")!;
    const steinsInB = rankingsB.find((r) => r.itemId === "anime-steins-gate")!;

    expect(steinsInA.rankPosition).toBe(1);
    expect(steinsInA.wins).toBe(2);
    expect(steinsInB.rankPosition).toBe(3);
    expect(steinsInB.wins).toBe(0);
  });
});
