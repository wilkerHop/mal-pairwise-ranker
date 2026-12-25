import { beforeEach, describe, expect, it, vi } from "vitest";

const { findManyMock, updateMock, getValidMalAccessTokenMock, invalidateUserCacheMock } =
  vi.hoisted(() => ({
    findManyMock: vi.fn(),
    updateMock: vi.fn(),
    getValidMalAccessTokenMock: vi.fn(),
    invalidateUserCacheMock: vi.fn(),
  }));

vi.mock("@/server/db", () => ({
  db: {
    animeEntry: {
      findMany: findManyMock,
      update: updateMock,
    },
  },
}));

vi.mock("@/server/cache", () => ({
  invalidateUserCache: invalidateUserCacheMock,
}));

vi.mock("./sync", () => ({
  getValidMalAccessToken: getValidMalAccessTokenMock,
}));

import { resolveAnimeRelationsForEntries } from "./relations";

function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("resolveAnimeRelationsForEntries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getValidMalAccessTokenMock.mockResolvedValue("valid-access-token");
    updateMock.mockResolvedValue({});
  });

  it("refreshes stale legacy relationSummary using stored seasonYear/season and external MAL prequel metadata", async () => {
    const libraryRows = [
      {
        id: "entry-jjk-s1",
        malAnimeId: 40748,
        titleEn: "Jujutsu Kaisen",
        titleMain: "Jujutsu Kaisen",
        mediaType: "tv",
        season: "Fall",
        seasonYear: 2020,
        relationSummary: "2nd entry of Jujutsu Kaisen 0",
      },
      {
        id: "entry-jjk-s2",
        malAnimeId: 51009,
        titleEn: "Jujutsu Kaisen Season 2",
        titleMain: "Jujutsu Kaisen 2nd Season",
        mediaType: "tv",
        season: "Summer",
        seasonYear: 2023,
        relationSummary: "3rd entry of Jujutsu Kaisen 0",
      },
      {
        id: "entry-jjk-s3",
        malAnimeId: 57658,
        titleEn: "Jujutsu Kaisen: The Culling Game Part 1",
        titleMain: "Jujutsu Kaisen: Shimetsu Kaiyuu - Zenpen",
        mediaType: "tv",
        season: "Winter",
        seasonYear: 2026,
        relationSummary: "4th entry of Jujutsu Kaisen 0",
      },
    ];

    // 1st findMany: targetEntries; 2nd findMany: full user libraryRows
    findManyMock
      .mockResolvedValueOnce([libraryRows[2]])
      .mockResolvedValueOnce(libraryRows);

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/anime/57658?")) {
        return mockJsonResponse({
          id: 57658,
          related_anime: [
            { node: { id: 51009, title: "Jujutsu Kaisen 2nd Season" }, relation_type: "prequel" },
          ],
        });
      }
      if (url.includes("/anime/51009?")) {
        return mockJsonResponse({
          id: 51009,
          related_anime: [
            { node: { id: 40748, title: "Jujutsu Kaisen" }, relation_type: "prequel" },
            {
              node: { id: 57658, title: "Jujutsu Kaisen: Shimetsu Kaiyuu - Zenpen" },
              relation_type: "sequel",
            },
          ],
        });
      }
      if (url.includes("/anime/40748?")) {
        return mockJsonResponse({
          id: 40748,
          related_anime: [
            { node: { id: 48561, title: "Jujutsu Kaisen 0 Movie" }, relation_type: "prequel" },
            { node: { id: 51009, title: "Jujutsu Kaisen 2nd Season" }, relation_type: "sequel" },
          ],
        });
      }
      if (url.includes("/anime/48561?")) {
        // JJK 0 is NOT in user's scored library — fetched on demand with start_date
        return mockJsonResponse({
          id: 48561,
          title: "Jujutsu Kaisen 0 Movie",
          alternative_titles: { en: "Jujutsu Kaisen 0" },
          start_date: "2021-12-24",
          media_type: "movie",
          related_anime: [
            { node: { id: 40748, title: "Jujutsu Kaisen" }, relation_type: "sequel" },
          ],
        });
      }
      return new Response("Not Found", { status: 404 });
    });

    const result = await resolveAnimeRelationsForEntries("user-1", ["entry-jjk-s3"], fetchMock);

    expect(result.fetchedCount).toBe(4);
    expect(result.relations["entry-jjk-s3"]).toBe("3rd entry of Jujutsu Kaisen (2020)");
    expect(updateMock).toHaveBeenCalledWith({
      where: { id: "entry-jjk-s3" },
      data: { relationSummary: "3rd entry of Jujutsu Kaisen (2020)" },
    });
    expect(updateMock).toHaveBeenCalledWith({
      where: { id: "entry-jjk-s2" },
      data: { relationSummary: "2nd entry of Jujutsu Kaisen (2020)" },
    });
    expect(updateMock).toHaveBeenCalledWith({
      where: { id: "entry-jjk-s1" },
      data: { relationSummary: "Prequel of Jujutsu Kaisen Season 2 (2023)" },
    });
    expect(invalidateUserCacheMock).toHaveBeenCalledWith("user-1");
  });

  it("skips already-anchored summaries without calling MAL when forceRefresh is false", async () => {
    findManyMock.mockResolvedValueOnce([
      {
        id: "entry-jjk-s3",
        malAnimeId: 57658,
        titleEn: "Jujutsu Kaisen: The Culling Game Part 1",
        titleMain: "Jujutsu Kaisen: Shimetsu Kaiyuu - Zenpen",
        mediaType: "tv",
        season: "Winter",
        seasonYear: 2026,
        relationSummary: "3rd entry of Jujutsu Kaisen (2020)",
      },
    ]);

    const fetchMock = vi.fn<typeof fetch>();
    const result = await resolveAnimeRelationsForEntries("user-1", ["entry-jjk-s3"], fetchMock);

    expect(result.fetchedCount).toBe(0);
    expect(result.relations["entry-jjk-s3"]).toBe("3rd entry of Jujutsu Kaisen (2020)");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getValidMalAccessTokenMock).not.toHaveBeenCalled();
  });

  it("does not overwrite verified summaries on step-3 sequel lookup nodes or incomplete boundary hops", async () => {
    const libraryRows = [
      {
        id: "entry-origin",
        malAnimeId: 1001,
        titleEn: "Origin OVA",
        titleMain: "Origin OVA",
        mediaType: "ova",
        season: "Spring",
        seasonYear: 2022,
        relationSummary: null,
      },
      {
        id: "entry-sequel",
        malAnimeId: 1002,
        titleEn: "Main Series S2",
        titleMain: "Main Series S2",
        mediaType: "tv",
        season: null,
        seasonYear: null,
        relationSummary: "2nd entry of Main Series (2018)",
      },
    ];

    findManyMock
      .mockResolvedValueOnce([libraryRows[0]])
      .mockResolvedValueOnce(libraryRows);

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/anime/1001?")) {
        return mockJsonResponse({
          id: 1001,
          title: "Origin OVA",
          media_type: "ova",
          start_season: { year: 2022, season: "spring" },
          related_anime: [
            { node: { id: 1002, title: "Main Series S2" }, relation_type: "sequel" },
          ],
        });
      }
      if (url.includes("/anime/1002?")) {
        // Step-3 sequel lookup node whose own prequel (1000) is NOT traversed
        return mockJsonResponse({
          id: 1002,
          title: "Main Series S2",
          media_type: "tv",
          start_season: { year: 2020, season: "fall" },
          related_anime: [
            { node: { id: 1000, title: "Main Series" }, relation_type: "prequel" },
          ],
        });
      }
      return new Response("Not Found", { status: 404 });
    });

    const result = await resolveAnimeRelationsForEntries("user-1", ["entry-origin"], fetchMock);

    expect(result.relations["entry-origin"]).toBe("Prequel of Main Series S2 (2020)");
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(updateMock).toHaveBeenCalledWith({
      where: { id: "entry-origin" },
      data: { relationSummary: "Prequel of Main Series S2 (2020)" },
    });

    // Incomplete hop node must also keep its existing verified ordinal summary
    vi.clearAllMocks();
    getValidMalAccessTokenMock.mockResolvedValue("valid-access-token");
    updateMock.mockResolvedValue({});

    const hopRows = [
      {
        id: "entry-s3",
        malAnimeId: 2003,
        titleEn: "Saga S3",
        titleMain: "Saga S3",
        mediaType: "tv",
        season: "Winter",
        seasonYear: 2024,
        relationSummary: null,
      },
      {
        id: "entry-s2",
        malAnimeId: 2002,
        titleEn: "Saga S2",
        titleMain: "Saga S2",
        mediaType: "tv",
        season: "Summer",
        seasonYear: 2022,
        relationSummary: "2nd entry of Saga S1 (2020)",
      },
    ];

    findManyMock.mockResolvedValueOnce([hopRows[0]]).mockResolvedValueOnce(hopRows);

    const hopFetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/anime/2003?")) {
        return mockJsonResponse({
          id: 2003,
          title: "Saga S3",
          start_season: { year: 2024, season: "winter" },
          related_anime: [{ node: { id: 2002, title: "Saga S2" }, relation_type: "prequel" }],
        });
      }
      if (url.includes("/anime/2002?")) {
        return mockJsonResponse({
          id: 2002,
          title: "Saga S2",
          start_season: { year: 2022, season: "summer" },
          related_anime: [{ node: { id: 2001, title: "Saga S1" }, relation_type: "prequel" }],
        });
      }
      return new Response("Not Found", { status: 404 });
    });

    const hopResult = await resolveAnimeRelationsForEntries("user-1", ["entry-s3"], hopFetchMock);
    expect(hopResult.relations["entry-s3"]).toBe("Sequel of Saga S2 (2022)");
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(updateMock).toHaveBeenCalledWith({
      where: { id: "entry-s3" },
      data: { relationSummary: "Sequel of Saga S2 (2022)" },
    });
  });

  it("persists checked undated summaries with version marker and returns clean text without re-fetching", async () => {
    const undatedRow = {
      id: "entry-undated",
      malAnimeId: 3001,
      titleEn: "Mystery Entry",
      titleMain: "Mystery Entry",
      mediaType: "tv",
      season: null,
      seasonYear: null,
      relationSummary: "Prequel of Mystery Sequel",
    };

    findManyMock
      .mockResolvedValueOnce([undatedRow])
      .mockResolvedValueOnce([undatedRow]);

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/anime/3001?")) {
        return mockJsonResponse({
          id: 3001,
          title: "Mystery Entry",
          media_type: "tv",
          related_anime: [
            { node: { id: 3002, title: "Mystery Sequel" }, relation_type: "sequel" },
          ],
        });
      }
      return new Response("Not Found", { status: 404 });
    });

    const first = await resolveAnimeRelationsForEntries("user-1", ["entry-undated"], fetchMock);
    expect(first.relations["entry-undated"]).toBe("Prequel of Mystery Sequel");
    expect(updateMock).toHaveBeenCalledWith({
      where: { id: "entry-undated" },
      data: { relationSummary: "[v2] Prequel of Mystery Sequel" },
    });

    // Subsequent call sees the [v2] marker, skips MAL, and strips the marker in the response
    vi.clearAllMocks();
    findManyMock.mockResolvedValueOnce([
      { ...undatedRow, relationSummary: "[v2] Prequel of Mystery Sequel" },
    ]);
    const secondFetch = vi.fn<typeof fetch>();
    const second = await resolveAnimeRelationsForEntries("user-1", ["entry-undated"], secondFetch);
    expect(second.fetchedCount).toBe(0);
    expect(second.relations["entry-undated"]).toBe("Prequel of Mystery Sequel");
    expect(secondFetch).not.toHaveBeenCalled();
  });

  it("preserves existing verified summary on forceRefresh when traversal is incomplete", async () => {
    const verifiedRow = {
      id: "entry-verified",
      malAnimeId: 4003,
      titleEn: "Verified S3",
      titleMain: "Verified S3",
      mediaType: "tv",
      season: "Winter",
      seasonYear: 2024,
      relationSummary: "3rd entry of Verified S1 (2020)",
    };

    findManyMock
      .mockResolvedValueOnce([verifiedRow])
      .mockResolvedValueOnce([verifiedRow]);

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/anime/4003?")) {
        return mockJsonResponse({
          id: 4003,
          title: "Verified S3",
          start_season: { year: 2024, season: "winter" },
          related_anime: [{ node: { id: 4002, title: "Verified S2" }, relation_type: "prequel" }],
        });
      }
      return new Response("Rate Limited", { status: 429 });
    });

    const result = await resolveAnimeRelationsForEntries("user-1", ["entry-verified"], fetchMock, {
      forceRefresh: true,
    });
    expect(result.relations["entry-verified"]).toBe("3rd entry of Verified S1 (2020)");
    expect(updateMock).not.toHaveBeenCalled();
  });
});
