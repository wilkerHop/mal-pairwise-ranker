import { describe, expect, it } from "vitest";
import {
  createSortingSession,
  deserializeSessionState,
  getCurrentPair,
  reconcileSessionItems,
  recordChoice,
  serializeSessionState,
  toCompactSessionState,
} from "./index";

describe("sorting session serialization", () => {
  it("round-trips a mid-session state via JSON string and plain object", () => {
    let state = createSortingSession(["anime-1", "anime-2", "anime-3"], 77);
    const firstPair = getCurrentPair(state)!;
    state = recordChoice(state, firstPair.rightId, 1700000000);

    const serialized = serializeSessionState(state);
    expect(typeof serialized).toBe("string");

    const fromString = deserializeSessionState(serialized);
    expect(fromString).toEqual(state);

    const parsedObject: unknown = JSON.parse(serialized);
    const fromObject = deserializeSessionState(parsedObject);
    expect(fromObject).toEqual(state);
  });

  it("rejects malformed JSON strings", () => {
    expect(() => deserializeSessionState("{not-valid-json")).toThrow(/Invalid JSON/);
  });

  it("rejects states violating invariants (mismatched currentIndex, out-of-bounds, invalid winner)", () => {
    const valid = createSortingSession(["a", "b"], 1);

    // Mismatched currentIndex vs history.length
    expect(() =>
      deserializeSessionState({
        ...valid,
        currentIndex: 1,
      })
    ).toThrow();

    // currentIndex > pairs.length
    expect(() =>
      deserializeSessionState({
        ...valid,
        currentIndex: 2,
        history: [
          { leftId: "a", rightId: "b", winnerId: "a", loserId: "b", timestamp: 1 },
          { leftId: "a", rightId: "b", winnerId: "a", loserId: "b", timestamp: 2 },
        ],
      })
    ).toThrow();

    // Pair with identical leftId and rightId
    expect(() =>
      deserializeSessionState({
        ...valid,
        pairs: [{ leftId: "a", rightId: "a" }],
      })
    ).toThrow();

    // History with winnerId not matching pair
    expect(() =>
      deserializeSessionState({
        ...valid,
        currentIndex: 1,
        history: [{ leftId: "a", rightId: "b", winnerId: "c", loserId: "b", timestamp: 1 }],
      })
    ).toThrow();
  });

  it("compacts deterministic sessions without storing pairs and round-trips losslessly", () => {
    let state = createSortingSession(["a", "b", "c", "d"], 42);
    const pair1 = getCurrentPair(state)!;
    state = recordChoice(state, pair1.leftId, 100);
    const pair2 = getCurrentPair(state)!;
    state = recordChoice(state, pair2.rightId, 200);

    const compact = toCompactSessionState(state);
    expect(compact.version).toBe(2);
    expect(compact.customPairs).toBeUndefined();
    expect(compact.history).toHaveLength(2);

    const restored = deserializeSessionState(compact);
    expect(restored).toEqual(state);

    const restoredFromString = deserializeSessionState(JSON.stringify(compact));
    expect(restoredFromString).toEqual(state);
  });

  it("compacts reconciled sessions with customPairs and round-trips losslessly", () => {
    let state = createSortingSession(["a", "b", "c"], 10);
    const pair1 = getCurrentPair(state)!;
    state = recordChoice(state, pair1.leftId, 100);

    const reconciled = reconcileSessionItems(state, ["a", "b", "c", "d"], 99);
    const compact = toCompactSessionState(reconciled);
    expect(compact.version).toBe(2);
    expect(compact.customPairs).toBeDefined();
    expect(compact.customPairs?.length).toBe(reconciled.pairs.length * 2);

    const restored = deserializeSessionState(compact);
    expect(restored).toEqual(reconciled);
  });

  it("rejects invalid compact v2 states and unknown item references", () => {
    // Mismatched currentIndex
    expect(() =>
      deserializeSessionState({
        version: 2,
        seed: 1,
        itemIds: ["a", "b"],
        currentIndex: 1,
        history: [],
      })
    ).toThrow();

    // Odd customPairs length
    expect(() =>
      deserializeSessionState({
        version: 2,
        seed: 1,
        itemIds: ["a", "b"],
        currentIndex: 0,
        history: [],
        customPairs: [0],
      })
    ).toThrow();

    // currentIndex exceeds total pairs
    expect(() =>
      deserializeSessionState({
        version: 2,
        seed: 1,
        itemIds: ["a"],
        currentIndex: 1,
        history: [[0, 0, 0, 1]],
      })
    ).toThrow();

    // Out-of-bounds or identical history indices
    expect(() =>
      deserializeSessionState({
        version: 2,
        seed: 1,
        itemIds: ["a", "b"],
        currentIndex: 1,
        history: [[0, 5, 0, 1]],
      })
    ).toThrow();

    // Invalid customPairs indices
    expect(() =>
      deserializeSessionState({
        version: 2,
        seed: 1,
        itemIds: ["a", "b"],
        currentIndex: 0,
        history: [],
        customPairs: [0, 0],
      })
    ).toThrow();

    // toCompactSessionState with unknown history/pair IDs
    const base = createSortingSession(["a", "b"], 1);
    expect(() =>
      toCompactSessionState({
        ...base,
        currentIndex: 1,
        history: [{ leftId: "a", rightId: "missing", winnerId: "a", loserId: "missing", timestamp: 1 }],
      })
    ).toThrow(/unknown itemId/);
    expect(() =>
      toCompactSessionState({
        ...base,
        pairs: [{ leftId: "a", rightId: "missing" }],
      })
    ).toThrow(/unknown itemId/);
  });
});
