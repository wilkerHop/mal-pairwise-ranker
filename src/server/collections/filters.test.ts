import { describe, expect, it } from "vitest";
import {
  buildAnimeEntryWhereClause,
  formatFilterBadges,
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
});
