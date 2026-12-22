import { describe, expect, it } from "vitest";
import { computeTierDecimalScore, formatTierDecimalScore } from "./index";

describe("computeTierDecimalScore", () => {
  it("maps first place to S.999 and last place to S.000 for tiers 1 through 9", () => {
    expect(formatTierDecimalScore(computeTierDecimalScore(6, 1, 10))).toBe("6.999");
    expect(formatTierDecimalScore(computeTierDecimalScore(6, 10, 10))).toBe("6.000");

    // Midpoint of 3 items -> 6.500
    expect(formatTierDecimalScore(computeTierDecimalScore(6, 2, 3))).toBe("6.500");

    // Solo item in a tier -> S.999
    expect(formatTierDecimalScore(computeTierDecimalScore(8, 1, 1))).toBe("8.999");
  });

  it("maps Rated 10 from 10.000 (last) up to 100.000 (first) above Rated 9", () => {
    const topNine = computeTierDecimalScore(9, 1, 5);
    const bottomTen = computeTierDecimalScore(10, 5, 5);
    const midTen = computeTierDecimalScore(10, 3, 5);
    const topTen = computeTierDecimalScore(10, 1, 5);
    const soloTen = computeTierDecimalScore(10, 1, 1);

    expect(formatTierDecimalScore(topNine)).toBe("9.999");
    expect(formatTierDecimalScore(bottomTen)).toBe("10.000");
    expect(formatTierDecimalScore(midTen)).toBe("55.000");
    expect(formatTierDecimalScore(topTen)).toBe("100.000");
    expect(formatTierDecimalScore(soloTen)).toBe("100.000");
    expect(bottomTen).toBeGreaterThan(topNine);
    expect(topTen).toBeGreaterThan(bottomTen);
  });

  it("rejects out-of-range ratings, totals, or rank positions", () => {
    expect(() => computeTierDecimalScore(0, 1, 5)).toThrow(RangeError);
    expect(() => computeTierDecimalScore(11, 1, 5)).toThrow(RangeError);
    expect(() => computeTierDecimalScore(7, 1, 0)).toThrow(RangeError);
    expect(() => computeTierDecimalScore(7, 0, 5)).toThrow(RangeError);
    expect(() => computeTierDecimalScore(7, 6, 5)).toThrow(RangeError);
  });
});
