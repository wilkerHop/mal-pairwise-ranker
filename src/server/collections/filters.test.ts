import { describe, expect, it } from "vitest";
import {
  ADULT_FILTERED_GENRES,
  buildAnimeEntryWhereClause,
  buildExcludeHentaiWhereClause,
  collectionCreateFiltersSchema,
  formatFilterBadges,
  generateCollectionName,
  isBasicRatingFilters,
  isFilteredAdultEntry,
  isHentaiEntry,
  matchesCollectionFilters,
  parseCollectionFilters,
  type FilterableAnimeEntry,
} from "./filters";

const CATALOG: FilterableAnimeEntry[] = [
  {
    titleMain: "Steins;Gate",
    titleEn: "Steins;Gate",
    titleJa: "シュタインズ・ゲート",
    malScore: 8,
    studios: ["White Fox"],
    genres: ["Drama", "Sci-Fi", "Suspense"],
    season: "Spring",
    seasonYear: 2011,
  },
  {
    titleMain: "Death Note",
    titleEn: "Death Note",
    titleJa: "デスノート",
    malScore: 6,
    studios: ["Madhouse"],
    genres: ["Supernatural", "Suspense"],
    season: "Fall",
    seasonYear: 2006,
  },
  {
    titleMain: "One Punch Man",
    titleEn: "One Punch Man",
    titleJa: "ワンパンマン",
    malScore: 7,
    studios: ["Madhouse"],
    genres: ["Action", "Comedy", "Sci-Fi"],
    season: "Fall",
    seasonYear: 2015,
  },
  {
    titleMain: "Sousou no Frieren",
    titleEn: "Frieren: Beyond Journey's End",
    titleJa: "葬送のフリーレン",
    malScore: 7,
    studios: ["Madhouse"],
    genres: ["Adventure", "Drama", "Fantasy"],
    season: "Fall",
    seasonYear: 2023,
  },
];

describe("collection filter engine", () => {
  it("filters entries by score only (e.g. all entries rated 7)", () => {
    const filters = parseCollectionFilters({ scores: [7] });
    const matches = CATALOG.filter((e) => matchesCollectionFilters(e, filters));
    expect(matches.map((e) => e.titleMain)).toEqual(["One Punch Man", "Sousou no Frieren"]);
  });

  it("filters entries by score + studio (e.g. rated 6 from Madhouse)", () => {
    const filters = parseCollectionFilters({ scores: [6], studios: ["Madhouse"] });
    const matches = CATALOG.filter((e) => matchesCollectionFilters(e, filters));
    expect(matches.map((e) => e.titleMain)).toEqual(["Death Note"]);
  });

  it("filters entries by score + genre (e.g. rated 8 with Sci-Fi)", () => {
    const filters = parseCollectionFilters({ scores: [8], genres: ["Sci-Fi"] });
    const matches = CATALOG.filter((e) => matchesCollectionFilters(e, filters));
    expect(matches.map((e) => e.titleMain)).toEqual(["Steins;Gate"]);
  });

  it("supports genreMode 'all' vs 'any', season, year range, and multilingual title search", () => {
    const allGenres = parseCollectionFilters({ genres: ["Drama", "Sci-Fi"], genreMode: "all" });
    expect(CATALOG.filter((e) => matchesCollectionFilters(e, allGenres)).map((e) => e.titleMain)).toEqual(
      ["Steins;Gate"]
    );

    const anyGenre = parseCollectionFilters({ genres: ["Comedy", "Fantasy"], genreMode: "any" });
    expect(CATALOG.filter((e) => matchesCollectionFilters(e, anyGenre)).map((e) => e.titleMain)).toEqual(
      ["One Punch Man", "Sousou no Frieren"]
    );

    const seasonAndYear = parseCollectionFilters({
      seasons: ["Fall"],
      yearMin: 2010,
      yearMax: 2020,
    });
    expect(
      CATALOG.filter((e) => matchesCollectionFilters(e, seasonAndYear)).map((e) => e.titleMain)
    ).toEqual(["One Punch Man"]);

    const jaSearch = parseCollectionFilters({ search: "フリーレン" });
    expect(CATALOG.filter((e) => matchesCollectionFilters(e, jaSearch)).map((e) => e.titleMain)).toEqual(
      ["Sousou no Frieren"]
    );
  });

  it("rejects invalid year ranges (yearMin > yearMax)", () => {
    expect(() => parseCollectionFilters({ yearMin: 2024, yearMax: 2010 })).toThrow();
  });

  it("builds valid Prisma where clauses and human-readable badges", () => {
    const filters = parseCollectionFilters({
      scores: [8],
      studios: ["Madhouse"],
      genres: ["Sci-Fi", "Action"],
      seasons: ["Fall"],
      yearMin: 2010,
      yearMax: 2024,
      search: "punch",
    });

    const where = buildAnimeEntryWhereClause("user_1", filters);
    expect(where).toHaveProperty("AND");

    const badges = formatFilterBadges(filters);
    expect(badges).toContain("Score: 8");
    expect(badges).toContain("Studio: Madhouse");
    expect(badges).toContain("Genre: Sci-Fi + Action");
    expect(badges).toContain("Season: Fall");
    expect(badges).toContain("Years: 2010–2024");
    expect(badges).toContain('"punch"');

    expect(formatFilterBadges(parseCollectionFilters({}))).toEqual(["All Scored Anime"]);
  });

  it("auto-generates 'Rated N ...' collection names from filters", () => {
    expect(generateCollectionName(parseCollectionFilters({ scores: [7] }))).toBe("Rated 7");
    expect(
      generateCollectionName(parseCollectionFilters({ scores: [8], genres: ["Sci-Fi"] }))
    ).toBe("Rated 8 Sci-Fi");
    expect(
      generateCollectionName(parseCollectionFilters({ scores: [6], studios: ["Madhouse"] }))
    ).toBe("Rated 6 Madhouse");
    expect(
      generateCollectionName(
        parseCollectionFilters({ scores: [9], yearMin: 2024, yearMax: 2024 })
      )
    ).toBe("Rated 9 2024");
    expect(
      generateCollectionName(
        parseCollectionFilters({
          scores: [8],
          studios: ["Madhouse"],
          genres: ["Sci-Fi", "Action"],
          seasons: ["Fall"],
          yearMin: 2010,
          yearMax: 2024,
          search: "punch",
        })
      )
    ).toBe('Rated 8 Madhouse • Sci-Fi + Action • Fall • 2010–2024 • "punch"');
  });

  it("requires exactly one MAL score for collection creation", () => {
    expect(collectionCreateFiltersSchema.safeParse({ scores: [8] }).success).toBe(true);
    expect(collectionCreateFiltersSchema.safeParse({ scores: [] }).success).toBe(false);
    expect(collectionCreateFiltersSchema.safeParse({}).success).toBe(false);
    expect(collectionCreateFiltersSchema.safeParse({ scores: [7, 8] }).success).toBe(false);
  });

  it("identifies and excludes Hentai (Rx) and Erotica entries when excludeHentai is enabled", () => {
    expect(ADULT_FILTERED_GENRES).toEqual(["Hentai", "Erotica"]);
    expect(isFilteredAdultEntry).toBe(isHentaiEntry);

    const rxEntry: FilterableAnimeEntry = {
      titleMain: "Rx Sample",
      titleEn: "Rx Sample",
      titleJa: "サンプル",
      malScore: 7,
      studios: [],
      genres: ["Romance"],
      season: null,
      seasonYear: null,
      rating: "rx",
    };
    const rxUpperSpacedEntry: FilterableAnimeEntry = {
      titleMain: "RX Upper",
      titleEn: "RX Upper",
      titleJa: "サンプルRX",
      malScore: 7,
      studios: [],
      genres: [],
      season: null,
      seasonYear: null,
      rating: " RX ",
    };
    const hentaiGenreEntry: FilterableAnimeEntry = {
      titleMain: "Hentai Genre Sample",
      titleEn: "Hentai Genre Sample",
      titleJa: "サンプル2",
      malScore: 7,
      studios: [],
      genres: ["Hentai"],
      season: null,
      seasonYear: null,
      rating: null,
    };
    const eroticaGenreEntry: FilterableAnimeEntry = {
      titleMain: "Erotica Genre Sample",
      titleEn: "Erotica Genre Sample",
      titleJa: "サンプル3",
      malScore: 7,
      studios: [],
      genres: ["Erotica", "Romance"],
      season: null,
      seasonYear: null,
      rating: "r+",
    };
    const eroticaLowercaseEntry: FilterableAnimeEntry = {
      titleMain: "Lowercase Erotica Sample",
      titleEn: "Lowercase Erotica Sample",
      titleJa: "サンプル4",
      malScore: 7,
      studios: [],
      genres: [" erotica "],
      season: null,
      seasonYear: null,
      rating: null,
    };
    const safeNullRatingEntry: FilterableAnimeEntry = {
      titleMain: "Safe Null Rating",
      titleEn: "Safe Null Rating",
      titleJa: "セーフ",
      malScore: 7,
      studios: [],
      genres: ["Drama"],
      season: null,
      seasonYear: null,
      rating: null,
    };
    const safeRPlusEntry: FilterableAnimeEntry = {
      titleMain: "Safe R+ Action",
      titleEn: "Safe R+ Action",
      titleJa: "セーフR+",
      malScore: 7,
      studios: [],
      genres: ["Action", "Romance"],
      season: null,
      seasonYear: null,
      rating: "r+",
    };

    expect(isHentaiEntry(rxEntry)).toBe(true);
    expect(isHentaiEntry(rxUpperSpacedEntry)).toBe(true);
    expect(isHentaiEntry(hentaiGenreEntry)).toBe(true);
    expect(isHentaiEntry(eroticaGenreEntry)).toBe(true);
    expect(isFilteredAdultEntry(eroticaLowercaseEntry)).toBe(true);
    expect(isHentaiEntry(safeNullRatingEntry)).toBe(false);
    expect(isFilteredAdultEntry(safeRPlusEntry)).toBe(false);

    const filters = parseCollectionFilters({ scores: [7] });
    expect(matchesCollectionFilters(rxEntry, filters, { excludeHentai: false })).toBe(true);
    expect(matchesCollectionFilters(eroticaGenreEntry, filters, { excludeHentai: false })).toBe(
      true
    );
    expect(matchesCollectionFilters(rxEntry, filters, { excludeHentai: true })).toBe(false);
    expect(matchesCollectionFilters(hentaiGenreEntry, filters, { excludeHentai: true })).toBe(
      false
    );
    expect(matchesCollectionFilters(eroticaGenreEntry, filters, { excludeHentai: true })).toBe(
      false
    );
    expect(matchesCollectionFilters(eroticaLowercaseEntry, filters, { excludeHentai: true })).toBe(
      false
    );
    expect(matchesCollectionFilters(safeNullRatingEntry, filters, { excludeHentai: true })).toBe(
      true
    );
    expect(matchesCollectionFilters(safeRPlusEntry, filters, { excludeHentai: true })).toBe(true);

    const excludeClause = buildExcludeHentaiWhereClause();
    expect(excludeClause).toEqual({
      AND: [
        {
          OR: [
            { rating: null },
            { NOT: { rating: { equals: "rx", mode: "insensitive" } } },
          ],
        },
        { NOT: { genres: { has: "Hentai" } } },
        { NOT: { genres: { has: "Erotica" } } },
      ],
    });

    const where = buildAnimeEntryWhereClause("user_1", filters, { excludeHentai: true });
    expect(JSON.stringify(where)).toContain('"rating":null');
    expect(JSON.stringify(where)).toContain('"Hentai"');
    expect(JSON.stringify(where)).toContain('"Erotica"');
  });

  it("distinguishes protected basic 'Rated N' collections from custom filtered collections", () => {
    expect(isBasicRatingFilters(parseCollectionFilters({ scores: [8] }))).toBe(true);
    expect(isBasicRatingFilters(parseCollectionFilters({ scores: [10] }))).toBe(true);
    expect(
      isBasicRatingFilters(parseCollectionFilters({ scores: [8], genres: ["Sci-Fi"] }))
    ).toBe(false);
    expect(
      isBasicRatingFilters(parseCollectionFilters({ scores: [7], studios: ["Madhouse"] }))
    ).toBe(false);
    expect(
      isBasicRatingFilters(parseCollectionFilters({ scores: [7], yearMin: 2020 }))
    ).toBe(false);
    expect(isBasicRatingFilters(parseCollectionFilters({ scores: [7, 8] }))).toBe(false);
  });
});
