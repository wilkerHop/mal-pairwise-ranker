import { describe, expect, it } from "vitest";
import {
  CHECKED_UNDATED_RELATION_PREFIX,
  compareReleaseOrder,
  computeAllRelationSummaries,
  computeRelationSummary,
  decodePersistedRelationSummary,
  encodePersistedRelationSummary,
  formatOrdinal,
  isLegacyUnanchoredRelationSummary,
  MAX_RELATION_CHAIN_DEPTH,
  type RelationGraphEntry,
  type RelationTargetMetadata,
} from "./relations";

interface MakeEntryOptions {
  mediaType?: string | null;
  seasonYear?: number | null;
  season?: string | null;
  startDate?: string | null;
  titleMain?: string;
}

function makeEntry(
  malAnimeId: number,
  titleEn: string,
  relatedAnime: RelationGraphEntry["relatedAnime"] = [],
  mediaTypeOrOptions: string | null | MakeEntryOptions = "tv"
): RelationGraphEntry {
  const opts: MakeEntryOptions =
    typeof mediaTypeOrOptions === "object" && mediaTypeOrOptions !== null
      ? mediaTypeOrOptions
      : { mediaType: mediaTypeOrOptions };

  return {
    malAnimeId,
    titleEn,
    titleMain: opts.titleMain ?? titleEn,
    mediaType: opts.mediaType === undefined ? "tv" : opts.mediaType,
    seasonYear: opts.seasonYear ?? null,
    season: opts.season ?? null,
    startDate: opts.startDate ?? null,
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

  it("compares chronological release order by year, season, and startDate", () => {
    const meta = (
      seasonYear?: number | null,
      season?: string | null,
      startDate?: string | null
    ): RelationTargetMetadata => ({
      titleEn: "Test",
      titleMain: "Test",
      mediaType: "tv",
      seasonYear,
      season,
      startDate,
    });

    // Different years
    expect(compareReleaseOrder(meta(2020, "Fall"), meta(2021, "Winter"))).toBeLessThan(0);
    expect(compareReleaseOrder(meta(2021, "Winter"), meta(2020, "Fall"))).toBeGreaterThan(0);

    // Same year tie-breaking by season: winter < spring < summer < fall
    expect(compareReleaseOrder(meta(2020, "Winter"), meta(2020, "Spring"))).toBeLessThan(0);
    expect(compareReleaseOrder(meta(2020, "Spring"), meta(2020, "Summer"))).toBeLessThan(0);
    expect(compareReleaseOrder(meta(2020, "Summer"), meta(2020, "Fall"))).toBeLessThan(0);
    expect(compareReleaseOrder(meta(2020, "Fall"), meta(2020, "Winter"))).toBeGreaterThan(0);

    // Same year & season tie-breaking by exact startDate
    expect(
      compareReleaseOrder(meta(2020, "Fall", "2020-10-03"), meta(2020, "Fall", "2020-12-24"))
    ).toBeLessThan(0);
    expect(
      compareReleaseOrder(meta(2020, "Fall", "2020-10-03"), meta(2020, "Fall", "2020-10-18"))
    ).toBeLessThan(0);

    // Cross-fallback: explicit season vs startDate month
    expect(compareReleaseOrder(meta(2020, "Spring"), meta(null, null, "2020-10-01"))).toBeLessThan(
      0
    );
    expect(compareReleaseOrder(meta(null, null, "2020-02-14"), meta(2020, "Summer"))).toBeLessThan(
      0
    );
    expect(compareReleaseOrder(meta(null, null, "2020-05-01"), meta(null, null, "2020-08-01"))).toBeLessThan(
      0
    );

    // Identical or indistinguishable within same year
    expect(compareReleaseOrder(meta(2020, "Fall"), meta(2020, "Fall"))).toBe(0);
    expect(compareReleaseOrder(meta(2020), meta(2020))).toBe(0);

    // Missing release info returns null
    expect(compareReleaseOrder(undefined, meta(2020))).toBeNull();
    expect(compareReleaseOrder(meta(null, null, null), meta(2020))).toBeNull();
    expect(compareReleaseOrder(meta(null, null, "invalid"), meta(2020))).toBeNull();

    // Mismatched startDate year vs seasonYear must not attach stale month/day to seasonYear
    // (e.g., Dec 28, 2020 assigned to Winter 2021 vs Jan 5, 2021 Winter 2021)
    expect(
      compareReleaseOrder(
        meta(2021, "Winter", "2020-12-28"),
        meta(2021, "Winter", "2021-01-05")
      )
    ).toBe(0);
    expect(
      compareReleaseOrder(
        meta(2021, "Winter", "2020-12-28"),
        meta(2021, "Spring", "2021-04-01")
      )
    ).toBeLessThan(0);
  });

  it("anchors Jujutsu Kaisen sequel chain to earliest chronological release (Fall 2020) rather than later-released JJK 0 movie (Winter 2021)", () => {
    const jjkS1 = makeEntry(
      40748,
      "Jujutsu Kaisen",
      [
        { malAnimeId: 48561, title: "Jujutsu Kaisen 0 Movie", relationType: "prequel" },
        { malAnimeId: 51009, title: "Jujutsu Kaisen Season 2", relationType: "sequel" },
      ],
      { mediaType: "tv", seasonYear: 2020, season: "Fall" }
    );
    const jjk0 = makeEntry(
      48561,
      "Jujutsu Kaisen 0",
      [{ malAnimeId: 40748, title: "Jujutsu Kaisen", relationType: "sequel" }],
      { mediaType: "movie", seasonYear: 2021, season: "Winter" }
    );
    const jjkS2 = makeEntry(
      51009,
      "Jujutsu Kaisen Season 2",
      [
        { malAnimeId: 40748, title: "Jujutsu Kaisen", relationType: "prequel" },
        {
          malAnimeId: 57658,
          title: "Jujutsu Kaisen: The Culling Game Part 1",
          relationType: "sequel",
        },
      ],
      { mediaType: "tv", seasonYear: 2023, season: "Summer" }
    );
    const jjkCullingGame = makeEntry(
      57658,
      "Jujutsu Kaisen: The Culling Game Part 1",
      [{ malAnimeId: 51009, title: "Jujutsu Kaisen Season 2", relationType: "prequel" }],
      { mediaType: "tv", seasonYear: 2026, season: "Winter" }
    );

    const summaries = computeAllRelationSummaries([jjkS1, jjk0, jjkS2, jjkCullingGame]);

    expect(summaries.get(48561)).toBe("Prequel of Jujutsu Kaisen (2020)");
    expect(summaries.get(40748)).toBe("Prequel of Jujutsu Kaisen Season 2 (2023)");
    expect(summaries.get(51009)).toBe("2nd entry of Jujutsu Kaisen (2020)");
    expect(summaries.get(57658)).toBe("3rd entry of Jujutsu Kaisen (2020)");
  });

  it("handles Jujutsu Kaisen chain even when JJK 0 is unfetched in graph and only its release date metadata is known", () => {
    const jjkS1 = makeEntry(
      40748,
      "Jujutsu Kaisen",
      [
        { malAnimeId: 48561, title: "Jujutsu Kaisen 0 Movie", relationType: "prequel" },
        { malAnimeId: 51009, title: "Jujutsu Kaisen Season 2", relationType: "sequel" },
      ],
      { mediaType: "tv", seasonYear: 2020, season: "Fall" }
    );
    const jjkS2 = makeEntry(
      51009,
      "Jujutsu Kaisen Season 2",
      [
        { malAnimeId: 40748, title: "Jujutsu Kaisen", relationType: "prequel" },
        {
          malAnimeId: 57658,
          title: "Jujutsu Kaisen: The Culling Game Part 1",
          relationType: "sequel",
        },
      ],
      { mediaType: "tv", seasonYear: 2023, season: "Summer" }
    );
    const jjkCullingGame = makeEntry(
      57658,
      "Jujutsu Kaisen: The Culling Game Part 1",
      [{ malAnimeId: 51009, title: "Jujutsu Kaisen Season 2", relationType: "prequel" }],
      { mediaType: "tv", seasonYear: 2026, season: "Winter" }
    );

    const knownMeta = new Map<number, RelationTargetMetadata>([
      [
        48561,
        {
          titleEn: "Jujutsu Kaisen 0",
          titleMain: "Jujutsu Kaisen 0 Movie",
          mediaType: "movie",
          startDate: "2021-12-24",
        },
      ],
    ]);

    const summaries = computeAllRelationSummaries([jjkS1, jjkS2, jjkCullingGame], knownMeta);
    expect(summaries.get(40748)).toBe("Prequel of Jujutsu Kaisen Season 2 (2023)");
    expect(summaries.get(51009)).toBe("2nd entry of Jujutsu Kaisen (2020)");
    expect(summaries.get(57658)).toBe("3rd entry of Jujutsu Kaisen (2020)");
  });

  it("does not falsely label original root as sequel when its only link is a later-released retroactive prequel", () => {
    const original = makeEntry(
      1001,
      "Original Show",
      [{ malAnimeId: 1002, title: "Origin Movie", relationType: "prequel" }],
      { mediaType: "tv", seasonYear: 2020, season: "Fall" }
    );
    const retroPrequel = makeEntry(
      1002,
      "Origin Movie",
      [{ malAnimeId: 1001, title: "Original Show", relationType: "sequel" }],
      { mediaType: "movie", seasonYear: 2022, season: "Spring" }
    );

    const summaries = computeAllRelationSummaries([original, retroPrequel]);
    expect(summaries.get(1001)).toBeNull();
    expect(summaries.get(1002)).toBe("Prequel of Original Show (2020)");
  });

  it("handles multi-part retroactive prequels (Kizumonogatari 2016-2017 before Bakemonogatari 2009) and mid-chain retroactive interquels", () => {
    const bake = makeEntry(
      5081,
      "Bakemonogatari",
      [
        { malAnimeId: 31758, title: "Kizumonogatari III", relationType: "prequel" },
        { malAnimeId: 11597, title: "Nisemonogatari", relationType: "sequel" },
      ],
      { seasonYear: 2009, season: "Summer" }
    );
    const nise = makeEntry(
      11597,
      "Nisemonogatari",
      [{ malAnimeId: 5081, title: "Bakemonogatari", relationType: "prequel" }],
      { seasonYear: 2012, season: "Winter" }
    );
    const kizu1 = makeEntry(
      9260,
      "Kizumonogatari I",
      [{ malAnimeId: 31757, title: "Kizumonogatari II", relationType: "sequel" }],
      { mediaType: "movie", seasonYear: 2016, season: "Winter" }
    );
    const kizu2 = makeEntry(
      31757,
      "Kizumonogatari II",
      [
        { malAnimeId: 9260, title: "Kizumonogatari I", relationType: "prequel" },
        { malAnimeId: 31758, title: "Kizumonogatari III", relationType: "sequel" },
      ],
      { mediaType: "movie", seasonYear: 2016, season: "Summer" }
    );
    const kizu3 = makeEntry(
      31758,
      "Kizumonogatari III",
      [
        { malAnimeId: 31757, title: "Kizumonogatari II", relationType: "prequel" },
        { malAnimeId: 5081, title: "Bakemonogatari", relationType: "sequel" },
      ],
      { mediaType: "movie", seasonYear: 2017, season: "Winter" }
    );

    const monoSummaries = computeAllRelationSummaries([bake, nise, kizu1, kizu2, kizu3]);
    expect(monoSummaries.get(11597)).toBe("2nd entry of Bakemonogatari (2009)");
    expect(monoSummaries.get(5081)).toBe("Prequel of Nisemonogatari (2012)");
    expect(monoSummaries.get(31758)).toBe("3rd entry of Kizumonogatari I (2016)");

    // Mid-chain retroactive interquel: S1 (2015) <- OVA (2021) <- S2 (2018) <- S3 (2020)
    const s1 = makeEntry(1, "Chronicle", [], { seasonYear: 2015, season: "Spring" });
    const ova = makeEntry(2, "Chronicle Interquel", [{ malAnimeId: 1, title: "Chronicle", relationType: "prequel" }], {
      mediaType: "ova",
      seasonYear: 2021,
      season: "Fall",
    });
    const s2 = makeEntry(3, "Chronicle S2", [{ malAnimeId: 2, title: "Chronicle Interquel", relationType: "prequel" }], {
      seasonYear: 2018,
      season: "Spring",
    });
    const s3 = makeEntry(4, "Chronicle S3", [{ malAnimeId: 3, title: "Chronicle S2", relationType: "prequel" }], {
      seasonYear: 2020,
      season: "Spring",
    });

    const interquelSummaries = computeAllRelationSummaries([s1, ova, s2, s3]);
    expect(interquelSummaries.get(3)).toBe("2nd entry of Chronicle (2015)");
    expect(interquelSummaries.get(4)).toBe("3rd entry of Chronicle (2015)");
  });

  it("keeps true earlier-released prequels anchored naturally with (YYYY) and avoids duplicating trailing years", () => {
    const a = makeEntry(
      10,
      "Alpha Saga",
      [{ malAnimeId: 11, title: "Alpha Saga II", relationType: "sequel" }],
      { seasonYear: 2015, season: "Spring" }
    );
    const b = makeEntry(
      11,
      "Alpha Saga II",
      [{ malAnimeId: 10, title: "Alpha Saga", relationType: "prequel" }],
      { seasonYear: 2018, season: "Fall" }
    );

    const abSummaries = computeAllRelationSummaries([a, b]);
    expect(abSummaries.get(10)).toBe("Prequel of Alpha Saga II (2018)");
    expect(abSummaries.get(11)).toBe("2nd entry of Alpha Saga (2015)");

    // Root title already ends with (YYYY) -> do NOT duplicate year
    const hxh = makeEntry(
      11061,
      "Hunter x Hunter (2011)",
      [{ malAnimeId: 11062, title: "Hunter x Hunter Sequel", relationType: "sequel" }],
      { seasonYear: 2011, season: "Fall" }
    );
    const hxh2 = makeEntry(
      11062,
      "Hunter x Hunter Sequel",
      [{ malAnimeId: 11061, title: "Hunter x Hunter (2011)", relationType: "prequel" }],
      { seasonYear: 2014, season: "Winter" }
    );
    const hxhSummaries = computeAllRelationSummaries([hxh, hxh2]);
    expect(hxhSummaries.get(11062)).toBe("2nd entry of Hunter x Hunter (2011)");

    // Long root title already ending with (YYYY) preserves the year when truncated
    const longRoot = makeEntry(
      12000,
      "A Very Very Long Anime Franchise Title That Needs Truncation (2003)",
      [],
      { seasonYear: 2003, season: "Fall" }
    );
    const longSeq = makeEntry(
      12001,
      "Long Sequel",
      [
        {
          malAnimeId: 12000,
          title: "A Very Very Long Anime Franchise Title That Needs Truncation (2003)",
          relationType: "prequel",
        },
      ],
      { seasonYear: 2005, season: "Spring" }
    );
    const longRootSummary = computeAllRelationSummaries([longRoot, longSeq]).get(12001);
    expect(longRootSummary).toMatch(/^2nd entry of .+… \(2003\)$/);
    expect(longRootSummary).not.toContain("(2003) (2003)");
  });

  it("tie-breaks same-year entries by season (winter < spring < summer < fall) and selects earliest among multiple prequels/sequels", () => {
    const part1 = makeEntry(
      301,
      "Split Cour",
      [
        { malAnimeId: 300, title: "Split Cour Zero", relationType: "prequel" },
        { malAnimeId: 302, title: "Split Cour Part 2", relationType: "sequel" },
      ],
      { seasonYear: 2022, season: "Spring" }
    );
    const zero = makeEntry(
      300,
      "Split Cour Zero",
      [{ malAnimeId: 301, title: "Split Cour", relationType: "sequel" }],
      { mediaType: "movie", seasonYear: 2022, season: "Summer" }
    );
    const part2 = makeEntry(
      302,
      "Split Cour Part 2",
      [{ malAnimeId: 301, title: "Split Cour", relationType: "prequel" }],
      { seasonYear: 2022, season: "Fall" }
    );

    const summaries = computeAllRelationSummaries([part1, zero, part2]);
    expect(summaries.get(300)).toBe("Prequel of Split Cour (2022)");
    expect(summaries.get(302)).toBe("2nd entry of Split Cour (2022)");

    // Multiple prequels & sequels: prefers non-later earliest prequel and earliest sequel
    const multiSeqRoot = makeEntry(
      401,
      "Multi Root",
      [
        { malAnimeId: 403, title: "Later Sequel", relationType: "sequel" },
        { malAnimeId: 402, title: "First Sequel", relationType: "sequel" },
      ],
      { seasonYear: 2019, season: "Winter" }
    );
    const firstSeq = makeEntry(
      402,
      "First Sequel",
      [
        { malAnimeId: 404, title: "Retroactive Special", relationType: "prequel" },
        { malAnimeId: 401, title: "Multi Root", relationType: "prequel" },
      ],
      { seasonYear: 2020, season: "Spring" }
    );
    const laterSeq = makeEntry(403, "Later Sequel", [], { seasonYear: 2022, season: "Fall" });
    const retroSpecial = makeEntry(404, "Retroactive Special", [], {
      seasonYear: 2023,
      season: "Winter",
    });

    const multiSummaries = computeAllRelationSummaries([
      multiSeqRoot,
      firstSeq,
      laterSeq,
      retroSpecial,
    ]);
    expect(multiSummaries.get(401)).toBe("Prequel of First Sequel (2020)");
    expect(multiSummaries.get(402)).toBe("2nd entry of Multi Root (2019)");

    // Prefers dated candidates over undated ones when selecting earliest sequel or prequel
    const undatedFirstRoot = makeEntry(
      410,
      "Undated First Root",
      [
        { malAnimeId: 411, title: "TBA Sequel", relationType: "sequel" },
        { malAnimeId: 412, title: "Dated Earlier Sequel", relationType: "sequel" },
      ],
      { seasonYear: 2019, season: "Winter" }
    );
    const tbaSequel = makeEntry(411, "TBA Sequel", []);
    const datedEarlierSequel = makeEntry(
      412,
      "Dated Earlier Sequel",
      [
        { malAnimeId: 413, title: "Undated Prequel", relationType: "prequel" },
        { malAnimeId: 410, title: "Undated First Root", relationType: "prequel" },
      ],
      { seasonYear: 2020, season: "Spring" }
    );
    const undatedPrequel = makeEntry(413, "Undated Prequel", []);

    const datedPreferenceSummaries = computeAllRelationSummaries([
      undatedFirstRoot,
      tbaSequel,
      datedEarlierSequel,
      undatedPrequel,
    ]);
    expect(datedPreferenceSummaries.get(410)).toBe("Prequel of Dated Earlier Sequel (2020)");
    expect(datedPreferenceSummaries.get(412)).toBe("2nd entry of Undated First Root (2019)");
  });

  it("traces verified multi-step sequel chains gracefully when release years are missing", () => {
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

  it("detects legacy unanchored sequel/prequel summaries for cache refresh", () => {
    expect(isLegacyUnanchoredRelationSummary("4th entry of Jujutsu Kaisen 0")).toBe(true);
    expect(isLegacyUnanchoredRelationSummary("2nd entry of Mob Psycho 100")).toBe(true);
    expect(isLegacyUnanchoredRelationSummary("Prequel of Jujutsu Kaisen")).toBe(true);
    expect(isLegacyUnanchoredRelationSummary("Sequel of Mob Psycho 100 II")).toBe(true);

    expect(isLegacyUnanchoredRelationSummary("3rd entry of Jujutsu Kaisen (2020)")).toBe(false);
    expect(isLegacyUnanchoredRelationSummary("Prequel of Jujutsu Kaisen (2020)")).toBe(false);
    expect(isLegacyUnanchoredRelationSummary("Sequel of Mob Psycho 100 II (2019)")).toBe(false);
    expect(isLegacyUnanchoredRelationSummary("Music from Orb: On the Movements of the Earth")).toBe(
      false
    );
    expect(isLegacyUnanchoredRelationSummary("Side story of Index")).toBe(false);
    expect(isLegacyUnanchoredRelationSummary("")).toBe(false);
    expect(isLegacyUnanchoredRelationSummary(null)).toBe(false);

    // Version-marked already-checked undated summaries are NOT flagged as legacy
    const encodedUndated = encodePersistedRelationSummary("Sequel of Undated Show");
    expect(encodedUndated).toBe(`${CHECKED_UNDATED_RELATION_PREFIX}Sequel of Undated Show`);
    expect(isLegacyUnanchoredRelationSummary(encodedUndated)).toBe(false);
    expect(decodePersistedRelationSummary(encodedUndated)).toBe("Sequel of Undated Show");

    // Dated summaries, non-sequel summaries, and empty sentinels remain unmarked
    expect(encodePersistedRelationSummary("3rd entry of Jujutsu Kaisen (2020)")).toBe(
      "3rd entry of Jujutsu Kaisen (2020)"
    );
    expect(encodePersistedRelationSummary("Side story of Index")).toBe("Side story of Index");
    expect(encodePersistedRelationSummary(null)).toBe("");
    expect(encodePersistedRelationSummary("   ")).toBe("");
    expect(encodePersistedRelationSummary(encodedUndated)).toBe(encodedUndated);
    expect(decodePersistedRelationSummary("")).toBeNull();
    expect(decodePersistedRelationSummary(null)).toBeNull();
    expect(decodePersistedRelationSummary(CHECKED_UNDATED_RELATION_PREFIX)).toBeNull();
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
          seasonYear: 2024,
          season: "Fall",
        },
      ],
      [
        60068,
        {
          titleEn: "Aporia",
          titleMain: "Aporia",
          mediaType: "music",
          seasonYear: 2024,
          season: "Fall",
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
      { mediaType: "tv", seasonYear: 2024, season: "Fall" }
    );

    const aporia = makeEntry(
      60068,
      "Aporia",
      [{ malAnimeId: 52215, title: "Chi. Chikyuu no Undou ni Tsuite", relationType: "other" }],
      { mediaType: "music", seasonYear: 2024, season: "Fall" }
    );

    // Main TV anime must NOT show "Related to Aporia" (its ED music video) or unknown "Hebi"
    expect(computeRelationSummary(orb, new Map(), libraryMeta)).toBeNull();

    // Music video MUST show "Music from Orb: On the Movements of the Earth" using English title
    expect(computeRelationSummary(aporia, new Map(), libraryMeta)).toBe(
      "Music from Orb: On the Movements of the Earth"
    );
  });

  it("truncates overly long related titles safely while preserving appended release years", () => {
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

    const longSequelRoot = makeEntry(
      202,
      "WorldEnd: What Do You Do at the End of the World? Are You Busy?",
      [],
      { seasonYear: 2017, season: "Spring" }
    );
    const longSequel = makeEntry(
      203,
      "WorldEnd Season 2",
      [
        {
          malAnimeId: 202,
          title: "WorldEnd: What Do You Do at the End of the World? Are You Busy?",
          relationType: "prequel",
        },
      ],
      { seasonYear: 2020, season: "Spring" }
    );
    const longSequelSummary = computeAllRelationSummaries([longSequelRoot, longSequel]).get(203);
    expect(longSequelSummary).toMatch(/^2nd entry of .+… \(2017\)$/);
  });
});
