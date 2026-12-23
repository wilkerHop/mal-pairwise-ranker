import { describe, expect, it } from "vitest";
import {
  computeAllRelationSummaries,
  computeRelationSummary,
  formatOrdinal,
  MAX_RELATION_CHAIN_DEPTH,
  type RelationGraphEntry,
  type RelationTargetMetadata,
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

  it("traces verified multi-step sequel chains back to the root franchise entry", () => {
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

  it("falls back to non-ordinal Sequel description when chain has unscored intermediate, cycle, or exceeds depth cap", () => {
    const s3Only = makeEntry(3, "Mob Psycho 100 III", [
      { malAnimeId: 2, title: "Mob Psycho 100 II", relationType: "prequel" },
    ]);
    expect(computeAllRelationSummaries([s3Only]).get(3)).toBe("Sequel of Mob Psycho 100 II");

    const cycleA = makeEntry(100, "Cycle A", [
      { malAnimeId: 101, title: "Cycle B", relationType: "prequel" },
    ]);
    const cycleB = makeEntry(101, "Cycle B", [
      { malAnimeId: 100, title: "Cycle A", relationType: "prequel" },
    ]);
    const cycleSummaries = computeAllRelationSummaries([cycleA, cycleB]);
    expect(cycleSummaries.get(100)).toBe("Sequel of Cycle B");
    expect(cycleSummaries.get(101)).toBe("Sequel of Cycle A");

    const deepEntries: RelationGraphEntry[] = [];
    const totalNodes = MAX_RELATION_CHAIN_DEPTH + 3;
    for (let i = 1; i <= totalNodes; i += 1) {
      deepEntries.push(
        makeEntry(
          500 + i,
          `Saga Part ${i}`,
          i > 1
            ? [{ malAnimeId: 500 + i - 1, title: `Saga Part ${i - 1}`, relationType: "prequel" }]
            : []
        )
      );
    }
    const deepSummaries = computeAllRelationSummaries(deepEntries);
    expect(deepSummaries.get(500 + totalNodes)).toBe(`Sequel of Saga Part ${totalNodes - 1}`);
  });

  it("formats Music, PV, CM, Side story, Spin-off, Summary/Full story, Alternative, Character, and Other relations accurately", () => {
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
        makeEntry(
          101,
          "Season Promo",
          [{ malAnimeId: 11, title: "Oshi no Ko", relationType: "other" }],
          "pv"
        ),
        emptyMap
      )
    ).toBe("PV for Oshi no Ko");

    expect(
      computeRelationSummary(
        makeEntry(
          102,
          "Cup Noodle Ad",
          [{ malAnimeId: 11, title: "One Piece", relationType: "other" }],
          "cm"
        ),
        emptyMap
      )
    ).toBe("CM for One Piece");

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
        makeEntry(13, "Index", [
          { malAnimeId: 12, title: "Railgun", relationType: "side_story" },
        ]),
        emptyMap
      )
    ).toBe("Main story of Railgun");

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
        makeEntry(17, "Gurren Lagann", [
          { malAnimeId: 16, title: "Recap Movie", relationType: "summary" },
        ]),
        emptyMap
      )
    ).toBe("Full story of Recap Movie");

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
        makeEntry(22, "Fate/Apocrypha", [
          { malAnimeId: 21, title: "Fate/stay night", relationType: "alternative_setting" },
        ]),
        emptyMap
      )
    ).toBe("Alt setting of Fate/stay night");

    expect(
      computeRelationSummary(
        makeEntry(20, "Fate/Grand Carnival", [
          { malAnimeId: 21, title: "Fate/stay night", relationType: "character" },
        ]),
        emptyMap
      )
    ).toBe("Shares characters with Fate/stay night");

    // OVA/Special "other" relation to a TV anime stays visible
    expect(
      computeRelationSummary(
        makeEntry(
          23,
          "Naruto x UT",
          [{ malAnimeId: 24, title: "Naruto: Shippuuden", relationType: "other" }],
          "ova"
        ),
        emptyMap
      )
    ).toBe("Related to Naruto: Shippuuden");

    expect(computeRelationSummary(makeEntry(99, "Standalone"), emptyMap)).toBeNull();
  });

  it("omits noisy music/MV 'other' links on main TV/Movie anime while labeling the music video with the English show title", () => {
    const libraryMeta = new Map<number, RelationTargetMetadata>([
      [
        52215,
        {
          titleEn: "Orb: On the Movements of the Earth",
          titleMain: "Chi. Chikyuu no Undou ni Tsuite",
          mediaType: "tv",
        },
      ],
      [
        60068,
        {
          titleEn: "Aporia",
          titleMain: "Aporia",
          mediaType: "music",
        },
      ],
    ]);

    const orb = makeEntry(
      52215,
      "Orb: On the Movements of the Earth",
      [
        { malAnimeId: 60068, title: "Aporia", relationType: "other" },
        { malAnimeId: 61080, title: "Hebi", relationType: "other" },
      ],
      "tv"
    );

    const aporia = makeEntry(
      60068,
      "Aporia",
      [{ malAnimeId: 52215, title: "Chi. Chikyuu no Undou ni Tsuite", relationType: "other" }],
      "music"
    );

    // Main TV anime must NOT show "Related to Aporia" (its ED music video) or unknown "Hebi"
    expect(computeRelationSummary(orb, new Map(), libraryMeta)).toBeNull();

    // Music video MUST show "Music from Orb: On the Movements of the Earth" using English title
    expect(computeRelationSummary(aporia, new Map(), libraryMeta)).toBe(
      "Music from Orb: On the Movements of the Earth"
    );
  });

  it("truncates overly long related titles safely", () => {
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
