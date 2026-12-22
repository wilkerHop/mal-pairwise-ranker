import { describe, expect, it } from "vitest";
import {
  countTotalPairs,
  createSortingSession,
  getCurrentPair,
  getProgress,
  isSessionComplete,
  makePairKey,
  reconcileSessionItems,
  recordChoice,
  resetSession,
  undoLastChoice,
} from "./index";

describe("countTotalPairs", () => {
  it("returns 0 for 0 or 1 items", () => {
    expect(countTotalPairs(0)).toBe(0);
    expect(countTotalPairs(1)).toBe(0);
  });

  it("computes N*(N-1)/2 for 2+ items", () => {
    expect(countTotalPairs(2)).toBe(1);
    expect(countTotalPairs(4)).toBe(6);
    expect(countTotalPairs(6)).toBe(15);
    expect(countTotalPairs(10)).toBe(45);
  });

  it("throws on invalid inputs", () => {
    expect(() => countTotalPairs(-2)).toThrow(RangeError);
    expect(() => countTotalPairs(3.14)).toThrow(RangeError);
  });
});

describe("makePairKey", () => {
  it("produces an identical canonical key regardless of argument order", () => {
    expect(makePairKey("anime-a", "anime-b")).toBe(makePairKey("anime-b", "anime-a"));
    expect(makePairKey("z", "a")).not.toBe(makePairKey("z", "b"));
  });
});

describe("createSortingSession & exhaustive all-pairs loop", () => {
  it("completes immediately for 0 or 1 items", () => {
    const empty = createSortingSession([]);
    expect(empty.pairs).toHaveLength(0);
    expect(isSessionComplete(empty)).toBe(true);
    expect(getCurrentPair(empty)).toBeNull();
    expect(getProgress(empty)).toEqual({
      completed: 0,
      total: 0,
      remaining: 0,
      percent: 100,
      isCompleted: true,
    });

    const single = createSortingSession(["a"]);
    expect(single.pairs).toHaveLength(0);
    expect(isSessionComplete(single)).toBe(true);
    expect(getProgress(single).percent).toBe(100);
  });

  it("deduplicates item IDs and generates every unique pair exactly once", () => {
    const items = ["a", "b", "c", "d", "a", "c"];
    const session = createSortingSession(items, 42);
    expect(session.itemIds).toEqual(["a", "b", "c", "d"]);
    expect(session.pairs).toHaveLength(6);

    const uniqueKeys = new Set(session.pairs.map((p) => makePairKey(p.leftId, p.rightId)));
    expect(uniqueKeys.size).toBe(6);
    for (const pair of session.pairs) {
      expect(pair.leftId).not.toBe(pair.rightId);
    }
  });

  it("is deterministic for the same seed and varies across different seeds", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const s1 = createSortingSession(ids, 123);
    const s2 = createSortingSession(ids, 123);
    const s3 = createSortingSession(ids, 999);

    expect(s1.pairs).toEqual(s2.pairs);
    expect(s1.pairs).not.toEqual(s3.pairs);
  });

  it("walks through all pairs immutably and supports undo back to start", () => {
    let state = createSortingSession(["a", "b", "c"], 7);
    const snapshots = [state];

    for (let step = 0; step < 3; step += 1) {
      const pair = getCurrentPair(state);
      expect(pair).not.toBeNull();
      const winner = step % 2 === 0 ? pair!.leftId : pair!.rightId;
      const next = recordChoice(state, winner, 1000 + step);
      expect(next).not.toBe(state);
      expect(state.history).toHaveLength(step);
      expect(next.history).toHaveLength(step + 1);
      state = next;
      snapshots.push(state);
    }

    expect(isSessionComplete(state)).toBe(true);
    expect(getCurrentPair(state)).toBeNull();
    expect(getProgress(state)).toEqual({
      completed: 3,
      total: 3,
      remaining: 0,
      percent: 100,
      isCompleted: true,
    });

    // Cannot record once completed
    expect(() => recordChoice(state, "a")).toThrow(/already complete/);

    // Undo every choice cleanly
    state = undoLastChoice(state);
    expect(state.currentIndex).toBe(2);
    expect(state.history).toHaveLength(2);
    expect(isSessionComplete(state)).toBe(false);

    state = undoLastChoice(undoLastChoice(state));
    expect(state.currentIndex).toBe(0);
    expect(state.history).toHaveLength(0);

    // Undoing at step 0 is a safe no-op returning the same state
    expect(undoLastChoice(state)).toBe(state);
    expect(snapshots[0]?.currentIndex).toBe(0);
  });

  it("rejects recording a winner that is not part of the current matchup", () => {
    const state = createSortingSession(["a", "b", "c"], 10);
    expect(() => recordChoice(state, "unknown-id")).toThrow(/Invalid winnerId/);
  });

  it("resets session with a new seed while preserving itemIds", () => {
    let state = createSortingSession(["a", "b", "c", "d"], 11);
    const pair = getCurrentPair(state)!;
    state = recordChoice(state, pair.leftId, 5000);

    const reset = resetSession(state);
    expect(reset.itemIds).toEqual(state.itemIds);
    expect(reset.currentIndex).toBe(0);
    expect(reset.history).toHaveLength(0);
    expect(reset.seed).toBe(12);
    expect(reset.pairs).toHaveLength(6);
  });
});

describe("reconcileSessionItems", () => {
  it("preserves completed comparisons when adding new items and generates only missing pairs", () => {
    let state = createSortingSession(["a", "b", "c"], 5);
    // Complete 2 of 3 pairs
    for (let i = 0; i < 2; i += 1) {
      const pair = getCurrentPair(state)!;
      state = recordChoice(state, pair.leftId, 100 + i);
    }

    const reconciled = reconcileSessionItems(state, ["a", "b", "c", "d"], 99);
    expect(reconciled.itemIds).toEqual(["a", "b", "c", "d"]);
    expect(reconciled.history).toEqual(state.history);
    expect(reconciled.currentIndex).toBe(2);
    // 4 items -> 6 total pairs: 2 already completed + 1 surviving remaining + 3 new pairs with "d"
    expect(reconciled.pairs).toHaveLength(6);

    const keys = new Set(reconciled.pairs.map((p) => makePairKey(p.leftId, p.rightId)));
    expect(keys.size).toBe(6);
  });

  it("removes comparisons and pairs involving removed items while preserving surviving history", () => {
    let state = createSortingSession(["a", "b", "c", "d"], 17);
    // Complete all 6 pairs
    for (let i = 0; i < 6; i += 1) {
      const pair = getCurrentPair(state)!;
      state = recordChoice(state, pair.leftId, 200 + i);
    }

    // Remove "d" -> only pairs among a, b, c (3 pairs) should survive, all already completed
    const reconciled = reconcileSessionItems(state, ["a", "b", "c"], 20);
    expect(reconciled.itemIds).toEqual(["a", "b", "c"]);
    expect(reconciled.history).toHaveLength(3);
    expect(reconciled.pairs).toHaveLength(3);
    expect(reconciled.currentIndex).toBe(3);
    expect(isSessionComplete(reconciled)).toBe(true);
    for (const record of reconciled.history) {
      expect(record.leftId).not.toBe("d");
      expect(record.rightId).not.toBe("d");
    }
  });
});
