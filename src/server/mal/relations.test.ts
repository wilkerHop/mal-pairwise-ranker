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
});
