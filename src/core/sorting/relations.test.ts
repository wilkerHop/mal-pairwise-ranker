import { describe, expect, it } from "vitest";
import {
  computeAllRelationSummaries,
  computeRelationSummary,
  formatOrdinal,
  type RelationGraphEntry,
} from "./relations";

function makeEntry(
  malAnimeId: number,
  titleEn: string,
  relatedAnime: RelationGraphEntry["relatedAnime"] = [],
  mediaType: string | null = "tv"
): RelationGraphEntry {
  return {
    malAnimeId,
    titleEn,
    titleMain: titleEn,
    mediaType,
    relatedAnime,
  };
}

describe("relations description formatter", () => {
  it("formats English ordinals including teens and 20s+", () => {
    expect(formatOrdinal(1)).toBe("1st");
    expect(formatOrdinal(2)).toBe("2nd");
    expect(formatOrdinal(3)).toBe("3rd");
    expect(formatOrdinal(4)).toBe("4th");
    expect(formatOrdinal(11)).toBe("11th");
    expect(formatOrdinal(12)).toBe("12th");
    expect(formatOrdinal(13)).toBe("13th");
    expect(formatOrdinal(21)).toBe("21st");
    expect(formatOrdinal(22)).toBe("22nd");
    expect(formatOrdinal(23)).toBe("23rd");
  });

  it("traces multi-step sequel chains back to the root franchise entry", () => {
    const s1 = makeEntry(1, "Mob Psycho 100", [
      { malAnimeId: 2, title: "Mob Psycho 100 II", relationType: "sequel" },
    ]);
    const s2 = makeEntry(2, "Mob Psycho 100 II", [
      { malAnimeId: 1, title: "Mob Psycho 100", relationType: "prequel" },
      { malAnimeId: 3, title: "Mob Psycho 100 III", relationType: "sequel" },
    ]);
    const s3 = makeEntry(3, "Mob Psycho 100 III", [
      { malAnimeId: 2, title: "Mob Psycho 100 II", relationType: "prequel" },
    ]);

    const summaries = computeAllRelationSummaries([s1, s2, s3]);
    expect(summaries.get(1)).toBe("Prequel of Mob Psycho 100 II");
    expect(summaries.get(2)).toBe("2nd entry of Mob Psycho 100");
    expect(summaries.get(3)).toBe("3rd entry of Mob Psycho 100");
  });

  it("formats Music, Side story, Spin-off, Summary, Alternative, and Spawn relations", () => {
    const emptyMap = new Map<number, RelationGraphEntry>();

    expect(
      computeRelationSummary(
        makeEntry(
          10,
          "Idol MV",
          [{ malAnimeId: 11, title: "Oshi no Ko", relationType: "other" }],
          "music"
        ),
        emptyMap
      )
    ).toBe("Music from Oshi no Ko");

    expect(
      computeRelationSummary(
        makeEntry(12, "Railgun", [
          { malAnimeId: 13, title: "Index", relationType: "parent_story" },
        ]),
        emptyMap
      )
    ).toBe("Side story of Index");

    expect(
      computeRelationSummary(
        makeEntry(14, "GGO Alternative", [
          { malAnimeId: 15, title: "Sword Art Online", relationType: "spin_off" },
        ]),
        emptyMap
      )
    ).toBe("Spin-off from Sword Art Online");

    expect(
      computeRelationSummary(
        makeEntry(16, "Recap Movie", [
          { malAnimeId: 17, title: "Gurren Lagann", relationType: "full_story" },
        ]),
        emptyMap
      )
    ).toBe("Summary of Gurren Lagann");

    expect(
      computeRelationSummary(
        makeEntry(18, "FMA Brotherhood", [
          { malAnimeId: 19, title: "Fullmetal Alchemist", relationType: "alternative_version" },
        ]),
        emptyMap
      )
    ).toBe("Alt version of Fullmetal Alchemist");

    expect(
      computeRelationSummary(
        makeEntry(20, "Fate/Grand Carnival", [
          { malAnimeId: 21, title: "Fate/stay night", relationType: "character" },
        ]),
        emptyMap
      )
    ).toBe("Fate/stay night's spawn");

    expect(computeRelationSummary(makeEntry(99, "Standalone"), emptyMap)).toBeNull();
  });

  it("handles prequel cycles and truncates overly long related titles safely", () => {
    const a = makeEntry(100, "Cycle A", [
      { malAnimeId: 101, title: "Cycle B", relationType: "prequel" },
    ]);
    const b = makeEntry(101, "Cycle B", [
      { malAnimeId: 100, title: "Cycle A", relationType: "prequel" },
    ]);
    const summaries = computeAllRelationSummaries([a, b]);
    expect(summaries.get(100)).toContain("entry of");

    const longRel = computeRelationSummary(
      makeEntry(200, "OVA", [
        {
          malAnimeId: 201,
          title: "WorldEnd: What Do You Do at the End of the World? Are You Busy? Will You Save Us?",
          relationType: "parent_story",
        },
      ]),
      new Map()
    );
    expect(longRel).toMatch(/^Side story of .+…$/);
    expect(longRel!.length).toBeLessThanOrEqual(52);
  });
});
