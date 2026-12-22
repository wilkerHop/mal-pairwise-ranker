import { describe, expect, it } from "vitest";
import { countTotalPairs } from "./index";

describe("countTotalPairs", () => {
  it("returns 0 for fewer than 2 items", () => {
    expect(countTotalPairs(0)).toBe(0);
    expect(countTotalPairs(1)).toBe(0);
  });

  it("computes N*(N-1)/2 for 2 or more items", () => {
    expect(countTotalPairs(2)).toBe(1);
    expect(countTotalPairs(3)).toBe(3);
    expect(countTotalPairs(5)).toBe(10);
    expect(countTotalPairs(10)).toBe(45);
  });

  it("throws on negative or non-integer inputs", () => {
    expect(() => countTotalPairs(-1)).toThrow(RangeError);
    expect(() => countTotalPairs(2.5)).toThrow(RangeError);
  });
});
