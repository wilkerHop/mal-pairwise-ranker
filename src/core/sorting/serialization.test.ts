import { describe, expect, it } from "vitest";
import {
  createSortingSession,
  deserializeSessionState,
  getCurrentPair,
  recordChoice,
  serializeSessionState,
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
});
