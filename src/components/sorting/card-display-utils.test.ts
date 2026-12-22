import { describe, expect, it } from "vitest";
import {
  computeStrengthComparisonTiers,
  formatEpisodeCount,
  formatTotalRuntime,
} from "./card-display-utils";

describe("card display utils", () => {
  it("calculates total runtime accurately for single-episode and multi-episode anime", () => {
    // 24 episodes × 24m (1440s) = 576m = 9h 36m
    expect(formatTotalRuntime(1440, 24)).toBe("9h 36m");
    // 12 episodes × 25m (1500s) = 300m = 5h
    expect(formatTotalRuntime(1500, 12)).toBe("5h");
    // 1-episode movie: 7200s = 120m = 2h
    expect(formatTotalRuntime(7200, 1)).toBe("2h");
    // 1-episode OVA: 1800s = 30m
    expect(formatTotalRuntime(1800, 1)).toBe("30m");
    // Ongoing/unknown episode count: shows per-episode duration
    expect(formatTotalRuntime(1440, 0)).toBe("24m/ep");
    expect(formatTotalRuntime(1440, null)).toBe("24m/ep");
    // Missing or zero duration
    expect(formatTotalRuntime(null, 24)).toBeNull();
    expect(formatTotalRuntime(0, 24)).toBeNull();
  });

  it("displays episode count only when numEpisodes > 1", () => {
    expect(formatEpisodeCount(24)).toBe("24 eps");
    expect(formatEpisodeCount(2)).toBe("2 eps");
    expect(formatEpisodeCount(1)).toBeNull();
    expect(formatEpisodeCount(0)).toBeNull();
    expect(formatEpisodeCount(null)).toBeNull();
    expect(formatEpisodeCount(undefined)).toBeNull();
  });

  it("strictly guarantees distinct left and right card borders in every matchup scenario", () => {
    const scenarios: Array<[number, number, number, number, boolean]> = [
      [0, 0, 0, 0, true],
      [500, 500, 3, 3, true],
      [510, 500, 3, 3, true],
      [500, 510, 3, 3, true],
      [560, 500, 4, 4, true],
      [500, 560, 4, 4, true],
      [700, 500, 5, 5, true],
      [500, 700, 5, 5, true],
      [650, 0, 4, 0, true],
      [0, 650, 0, 4, true],
      [700, 500, 5, 5, false],
      [0, 0, 0, 0, false],
    ];

    for (const [lScore, rScore, lComp, rComp, showStrength] of scenarios) {
      const tiers = computeStrengthComparisonTiers(lScore, rScore, lComp, rComp, showStrength);
      expect(tiers.left).not.toBe(tiers.right);
    }

    expect(computeStrengthComparisonTiers(700, 500, 5, 5, true)).toEqual({
      left: "sovereign",
      right: "underdog",
    });
    expect(computeStrengthComparisonTiers(560, 500, 4, 4, true)).toEqual({
      left: "ascendant",
      right: "underdog",
    });
    expect(computeStrengthComparisonTiers(505, 500, 4, 4, true)).toEqual({
      left: "contender",
      right: "eclipse",
    });
    expect(computeStrengthComparisonTiers(500, 505, 4, 4, true)).toEqual({
      left: "eclipse",
      right: "contender",
    });
    expect(computeStrengthComparisonTiers(700, 500, 5, 5, false)).toEqual({
      left: "prism-left",
      right: "prism-right",
    });
  });
});
