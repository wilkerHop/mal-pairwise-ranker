import { describe, expect, it, vi } from "vitest";
import {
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
});
