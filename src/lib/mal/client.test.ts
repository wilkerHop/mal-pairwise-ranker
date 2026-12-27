import { describe, expect, it, vi } from "vitest";
import {
  enrichMissingAnimeRelations,
  exchangeCodeForTokens,
  fetchAllScoredAnime,
  fetchMalUserProfile,
  MalApiError,
  refreshMalAccessToken,
} from "./client";

function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("MAL API v2 client", () => {
  it("exchanges authorization code for validated tokens", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      mockJsonResponse({
        token_type: "Bearer",
        expires_in: 3600,
        access_token: "acc_123",
        refresh_token: "ref_456",
      })
    );

    const tokens = await exchangeCodeForTokens(
      {
        code: "auth_code",
        codeVerifier: "verifier_value",
        clientId: "cid",
        clientSecret: "csec",
        redirectUri: "http://localhost:3000/api/auth/callback/mal",
      },
      fetchMock
    );

    expect(tokens.access_token).toBe("acc_123");
    expect(tokens.refresh_token).toBe("ref_456");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0]!;
    expect(String(init?.body)).toContain("grant_type=authorization_code");
    expect(String(init?.body)).toContain("code_verifier=verifier_value");
  });

  it("refreshes access token and throws MalApiError on HTTP failure", async () => {
    const okFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      mockJsonResponse({
        token_type: "Bearer",
        expires_in: 7200,
        access_token: "new_acc",
        refresh_token: "new_ref",
      })
    );

    const refreshed = await refreshMalAccessToken(
      { refreshToken: "old_ref", clientId: "cid" },
      okFetch
    );
    expect(refreshed.access_token).toBe("new_acc");

    const failFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response("Unauthorized", { status: 401 })
    );
    await expect(
      refreshMalAccessToken({ refreshToken: "bad_ref", clientId: "cid" }, failFetch)
    ).rejects.toBeInstanceOf(MalApiError);
  });

  it("fetches and validates user profile", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      mockJsonResponse({
        id: 4242,
        name: "spike_spiegel",
        picture: "https://cdn.myanimelist.net/images/userimages/4242.jpg",
      })
    );

    const profile = await fetchMalUserProfile("token-xyz", fetchMock);
    expect(profile).toEqual({
      id: 4242,
      name: "spike_spiegel",
      picture: "https://cdn.myanimelist.net/images/userimages/4242.jpg",
    });
  });

  it("paginates through paging.next, keeps only score > 0, and normalizes titles and seasons", async () => {
    const page1 = {
      data: [
        {
          node: {
            id: 9253,
            title: "Steins;Gate",
            main_picture: {
              medium: "https://cdn.myanimelist.net/medium.jpg",
              large: "https://cdn.myanimelist.net/large.jpg",
            },
            alternative_titles: {
              en: "",
              ja: "シュタインズ・ゲート",
            },
            start_season: { year: 2011, season: "spring" },
            studios: [{ id: 314, name: "White Fox" }],
            genres: [
              { id: 24, name: "Sci-Fi" },
              { id: 8, name: "Drama" },
            ],
            mean: 9.07,
            num_episodes: 24,
            average_episode_duration: 1460,
            media_type: "tv",
          },
          list_status: { score: 9, status: "completed" },
        },
        {
          node: {
            id: 100,
            title: "Unscored Entry",
          },
          list_status: { score: 0, status: "plan_to_watch" },
        },
      ],
      paging: {
        next: "https://api.myanimelist.net/v2/users/@me/animelist?offset=2",
      },
    };

    const page2 = {
      data: [
        {
          node: {
            id: 52991,
            title: "Sousou no Frieren",
            main_picture: {
              medium: "https://cdn.myanimelist.net/frieren.jpg",
            },
            alternative_titles: {
              en: "Frieren: Beyond Journey's End",
              ja: "葬送のフリーレン",
            },
            start_season: { year: 2023, season: "fall" },
            studios: [{ id: 11, name: "Madhouse" }],
            genres: [{ id: 10, name: "Fantasy" }],
          },
          list_status: { score: 10, status: "completed" },
        },
      ],
      paging: {},
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(mockJsonResponse(page1))
      .mockResolvedValueOnce(mockJsonResponse(page2));

    const entries = await fetchAllScoredAnime("bearer-token", {}, fetchMock);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(entries).toHaveLength(2);

    const sg = entries.find((e) => e.malAnimeId === 9253)!;
    expect(sg.titleEn).toBe("Steins;Gate"); // empty alternative_titles.en falls back to main title
    expect(sg.titleJa).toBe("シュタインズ・ゲート");
    expect(sg.posterUrl).toBe("https://cdn.myanimelist.net/large.jpg");
    expect(sg.season).toBe("Spring");
    expect(sg.seasonYear).toBe(2011);
    expect(sg.numEpisodes).toBe(24);
    expect(sg.averageEpisodeDuration).toBe(1460);
    expect(sg.genres).toEqual(["Drama", "Sci-Fi"]);

    const frieren = entries.find((e) => e.malAnimeId === 52991)!;
    expect(frieren.titleEn).toBe("Frieren: Beyond Journey's End");
    expect(frieren.posterUrl).toBe("https://cdn.myanimelist.net/frieren.jpg");
    expect(frieren.season).toBe("Fall");
    expect(frieren.seasonYear).toBe(2023);
  });

  it("falls back to GET /anime/{id}?fields=related_anime when animelist omits related_anime and respects skipMalIds and 429 limits", async () => {
    const entries = [
      {
        malAnimeId: 1,
        titleMain: "Mob Psycho 100",
        titleEn: "Mob Psycho 100",
        titleJa: "モブサイコ100",
        posterUrl: null,
        season: "Summer" as const,
        seasonYear: 2016,
        studios: ["Bones"],
        genres: ["Action"],
        malScore: 9,
        malStatus: "completed",
        meanScore: 8.5,
        numEpisodes: 12,
        averageEpisodeDuration: 1440,
        mediaType: "tv",
        source: "web_manga",
        rating: "pg_13",
        relatedAnime: [],
        relationSummary: null,
      },
      {
        malAnimeId: 2,
        titleMain: "Mob Psycho 100 II",
        titleEn: "Mob Psycho 100 II",
        titleJa: "モブサイコ100 II",
        posterUrl: null,
        season: "Winter" as const,
        seasonYear: 2019,
        studios: ["Bones"],
        genres: ["Action"],
        malScore: 9,
        malStatus: "completed",
        meanScore: 8.8,
        numEpisodes: 13,
        averageEpisodeDuration: 1440,
        mediaType: "tv",
        source: "web_manga",
        rating: "pg_13",
        relatedAnime: [],
        relationSummary: null,
      },
      {
        malAnimeId: 3,
        titleMain: "Already Cached",
        titleEn: "Already Cached",
        titleJa: "Already Cached",
        posterUrl: null,
        season: null,
        seasonYear: null,
        studios: [],
        genres: [],
        malScore: 8,
        malStatus: "completed",
        meanScore: 8.0,
        numEpisodes: 12,
        averageEpisodeDuration: 1440,
        mediaType: "tv",
        source: "manga",
        rating: "pg_13",
        relatedAnime: [],
        relationSummary: "Side story of Cached Root",
      },
    ];

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/anime/1?")) {
        return mockJsonResponse({
          id: 1,
          related_anime: [
            { node: { id: 2, title: "Mob Psycho 100 II" }, relation_type: "sequel" },
          ],
        });
      }
      if (url.includes("/anime/2?")) {
        return mockJsonResponse({
          id: 2,
          related_anime: [
            { node: { id: 1, title: "Mob Psycho 100" }, relation_type: "prequel" },
          ],
        });
      }
      return new Response("Too Many Requests", { status: 429 });
    });

    const stats = await enrichMissingAnimeRelations(
      "bearer-token",
      entries,
      { skipMalIds: new Set([3]), concurrency: 2, delayMs: 0 },
      fetchMock
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(stats.inlineCount).toBe(0);
    expect(stats.fetchedCount).toBe(2);
    expect(stats.resolvedCount).toBe(3);
    expect(stats.rateLimited).toBe(false);
    expect(entries[0]!.relationSummary).toBe("Prequel of Mob Psycho 100 II (2019)");
    expect(entries[1]!.relationSummary).toBe("2nd entry of Mob Psycho 100 (2016)");
    expect(entries[2]!.relationSummary).toBe("Side story of Cached Root");

    // Verify 429 rate-limit stops cleanly without throwing
    const rateLimitedEntry = { ...entries[0]!, malAnimeId: 99, relatedAnime: [], relationSummary: null };
    const rateLimitMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("Rate Limited", { status: 429 }));
    const rlStats = await enrichMissingAnimeRelations(
      "bearer-token",
      [rateLimitedEntry],
      { concurrency: 1, delayMs: 0 },
      rateLimitMock
    );
    expect(rlStats.rateLimited).toBe(true);
    expect(rlStats.fetchedCount).toBe(0);
  });

  it("follows external prequel hops with start_season/start_date so retroactive prequels like JJK 0 do not shift sequel numbering", async () => {
    const entries = [
      {
        malAnimeId: 57658,
        titleMain: "Jujutsu Kaisen: Shimetsu Kaiyuu - Zenpen",
        titleEn: "Jujutsu Kaisen: The Culling Game Part 1",
        titleJa: "呪術廻戦 死滅回游 前編",
        posterUrl: null,
        season: "Winter" as const,
        seasonYear: 2026,
        studios: ["MAPPA"],
        genres: ["Action"],
        malScore: 9,
        malStatus: "completed",
        meanScore: 8.6,
        numEpisodes: 12,
        averageEpisodeDuration: 1440,
        mediaType: "tv",
        source: "manga",
        rating: "r",
        relatedAnime: [],
        relationSummary: null,
      },
    ];

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      expect(url).toContain("start_season");
      expect(url).toContain("start_date");
      if (url.includes("/anime/57658?")) {
        return mockJsonResponse({
          id: 57658,
          title: "Jujutsu Kaisen: Shimetsu Kaiyuu - Zenpen",
          alternative_titles: { en: "Jujutsu Kaisen: The Culling Game Part 1" },
          start_season: { year: 2026, season: "winter" },
          media_type: "tv",
          related_anime: [
            { node: { id: 51009, title: "Jujutsu Kaisen 2nd Season" }, relation_type: "prequel" },
          ],
        });
      }
      if (url.includes("/anime/51009?")) {
        return mockJsonResponse({
          id: 51009,
          title: "Jujutsu Kaisen 2nd Season",
          alternative_titles: { en: "Jujutsu Kaisen Season 2" },
          start_season: { year: 2023, season: "summer" },
          media_type: "tv",
          related_anime: [
            { node: { id: 40748, title: "Jujutsu Kaisen" }, relation_type: "prequel" },
          ],
        });
      }
      if (url.includes("/anime/40748?")) {
        return mockJsonResponse({
          id: 40748,
          title: "Jujutsu Kaisen",
          alternative_titles: { en: "Jujutsu Kaisen" },
          start_season: { year: 2020, season: "fall" },
          media_type: "tv",
          related_anime: [
            { node: { id: 48561, title: "Jujutsu Kaisen 0 Movie" }, relation_type: "prequel" },
          ],
        });
      }
      if (url.includes("/anime/48561?")) {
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

    const stats = await enrichMissingAnimeRelations(
      "bearer-token",
      entries,
      { concurrency: 2, delayMs: 0, maxFetches: 10 },
      fetchMock
    );

    expect(stats.fetchedCount).toBe(4);
    expect(entries[0]!.relationSummary).toBe("3rd entry of Jujutsu Kaisen (2020)");
  });

  it("reserves part of maxFetches for prequel hops so large uncached libraries still resolve external prequels", async () => {
    const entries = Array.from({ length: 8 }, (_, idx) => ({
      malAnimeId: 100 + idx,
      titleMain: idx === 0 ? "Jujutsu Kaisen" : `Standalone ${idx}`,
      titleEn: idx === 0 ? "Jujutsu Kaisen" : `Standalone ${idx}`,
      titleJa: idx === 0 ? "呪術廻戦" : `作品${idx}`,
      posterUrl: null,
      season: "Fall" as const,
      seasonYear: 2020,
      studios: ["MAPPA"],
      genres: ["Action"],
      malScore: 8,
      malStatus: "completed",
      meanScore: 8.0,
      numEpisodes: 12,
      averageEpisodeDuration: 1440,
      mediaType: "tv",
      source: "manga",
      rating: "pg_13",
      relatedAnime: [],
      relationSummary: null,
    }));

    const fetchedIds: number[] = [];
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      const match = /\/anime\/(\d+)\?/.exec(url);
      const id = Number(match?.[1]);
      fetchedIds.push(id);

      if (id === 100) {
        return mockJsonResponse({
          id: 100,
          title: "Jujutsu Kaisen",
          start_season: { year: 2020, season: "fall" },
          media_type: "tv",
          related_anime: [
            { node: { id: 999, title: "External Earlier Prequel" }, relation_type: "prequel" },
          ],
        });
      }
      if (id === 999) {
        return mockJsonResponse({
          id: 999,
          title: "External Earlier Prequel",
          start_date: "2018-04-01",
          media_type: "movie",
          related_anime: [
            { node: { id: 100, title: "Jujutsu Kaisen" }, relation_type: "sequel" },
          ],
        });
      }
      return mockJsonResponse({
        id,
        title: `Standalone ${id}`,
        start_season: { year: 2020, season: "fall" },
        media_type: "tv",
        related_anime: [],
      });
    });

    const stats = await enrichMissingAnimeRelations(
      "bearer-token",
      entries,
      { concurrency: 4, delayMs: 0, maxFetches: 8 },
      fetchMock
    );

    expect(fetchedIds).toContain(999);
    expect(stats.fetchedCount).toBeLessThanOrEqual(8);
    expect(entries[0]!.relationSummary).toBe("2nd entry of External Earlier Prequel (2018)");
  });

  it("version-marks genuinely undated sequel/prequel summaries only when not rate-limited", async () => {
    const makeUndated = (id: number) => ({
      malAnimeId: id,
      titleMain: `Show ${id}`,
      titleEn: `Show ${id}`,
      titleJa: `Show ${id}`,
      posterUrl: null,
      season: null,
      seasonYear: null,
      studios: [],
      genres: [],
      malScore: 8,
      malStatus: "completed",
      meanScore: 7.5,
      numEpisodes: 12,
      averageEpisodeDuration: 1440,
      mediaType: "tv",
      source: "manga",
      rating: "pg_13",
      relatedAnime: [],
      relationSummary: null,
    });

    const undatedEntries = [makeUndated(201)];
    const okMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/anime/201?")) {
        return mockJsonResponse({
          id: 201,
          title: "Show 201",
          media_type: "tv",
          related_anime: [{ node: { id: 202, title: "Undated Sequel" }, relation_type: "sequel" }],
        });
      }
      return new Response("Not Found", { status: 404 });
    });

    await enrichMissingAnimeRelations("bearer-token", undatedEntries, { delayMs: 0 }, okMock);
    expect(undatedEntries[0]!.relationSummary).toBe("[v2] Prequel of Undated Sequel");

    const rlEntries = [makeUndated(301), makeUndated(302)];
    const rlMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/anime/301?")) {
        return mockJsonResponse({
          id: 301,
          title: "Show 301",
          media_type: "tv",
          related_anime: [{ node: { id: 303, title: "Undated Prequel" }, relation_type: "prequel" }],
        });
      }
      return new Response("Rate Limited", { status: 429 });
    });

    const rlStats = await enrichMissingAnimeRelations(
      "bearer-token",
      rlEntries,
      { concurrency: 1, delayMs: 0 },
      rlMock
    );
    expect(rlStats.rateLimited).toBe(true);
    expect(rlEntries[0]!.relationSummary).toBe("Sequel of Undated Prequel");
  });
});
