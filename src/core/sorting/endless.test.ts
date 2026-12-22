import { describe, expect, it } from "vitest";
import { pickNextEndlessCollection, type EndlessCollectionCandidate } from "./index";

describe("pickNextEndlessCollection", () => {
  const sample: EndlessCollectionCandidate[] = [
    { id: "col-10", completedPairs: 5, totalPairs: 10, score: 10 },
    { id: "col-8", completedPairs: 2, totalPairs: 20, score: 8 },
    { id: "col-7", completedPairs: 2, totalPairs: 40, score: 7 },
    { id: "col-done", completedPairs: 6, totalPairs: 6, score: 9 },
  ];

  it("prioritizes incomplete collections with the least activity (fewest completed pairs)", () => {
    // col-8 and col-7 both have 2 completed pairs; col-7 has lower completion ratio (2/40 < 2/20)
    const next = pickNextEndlessCollection(sample);
    expect(next?.id).toBe("col-7");

    // If col-6 has 0 completed pairs, it immediately takes priority
    const withUnstarted = pickNextEndlessCollection([
      ...sample,
      { id: "col-6", completedPairs: 0, totalPairs: 15, score: 6 },
    ]);
    expect(withUnstarted?.id).toBe("col-6");
  });

  it("breaks equal activity and ratio ties by higher rating score then id", () => {
    const tied: EndlessCollectionCandidate[] = [
      { id: "b", completedPairs: 0, totalPairs: 10, score: 7 },
      { id: "a", completedPairs: 0, totalPairs: 10, score: 9 },
    ];
    expect(pickNextEndlessCollection(tied)?.id).toBe("a");

    const sameScore: EndlessCollectionCandidate[] = [
      { id: "col-b", completedPairs: 0, totalPairs: 10, score: 8 },
      { id: "col-a", completedPairs: 0, totalPairs: 10, score: 8 },
    ];
    expect(pickNextEndlessCollection(sameScore)?.id).toBe("col-a");
  });

  it("respects lockedCollectionId and returns null when complete", () => {
    expect(pickNextEndlessCollection(sample, "col-10")?.id).toBe("col-10");
    expect(pickNextEndlessCollection(sample, "col-done")).toBeNull();
    expect(pickNextEndlessCollection(sample, "missing")).toBeNull();
    expect(pickNextEndlessCollection([{ id: "done", completedPairs: 3, totalPairs: 3 }])).toBeNull();
  });
});
