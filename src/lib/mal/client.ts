import { computeAllRelationSummaries } from "@/core/sorting/relations";
import { MAL_OAUTH_TOKEN_URL } from "./pkce";
import {
  malAnimeListPageSchema,
  malTokenResponseSchema,
  malUserProfileSchema,
  normalizeScoredMalEntries,
  type MalTokenResponse,
  type MalUserProfile,
  type NormalizedAnimeEntry,
} from "./schemas";

const MAL_API_BASE = "https://api.myanimelist.net/v2";
const ANIME_LIST_FIELDS =
  "list_status{score,status,updated_at},alternative_titles,start_season,studios,genres,mean,media_type,source,rating,num_episodes,average_episode_duration,related_anime";

export type FetchLike = typeof fetch;

export class MalApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "MalApiError";
    this.status = status;
  }
}

export interface ExchangeCodeParams {
  code: string;
  codeVerifier: string;
  clientId: string;
  clientSecret?: string;
  redirectUri: string;
}

export async function exchangeCodeForTokens(
  params: ExchangeCodeParams,
  fetchImpl: FetchLike = fetch
): Promise<MalTokenResponse> {
  const body = new URLSearchParams({
    client_id: params.clientId,
    code: params.code,
    code_verifier: params.codeVerifier,
    grant_type: "authorization_code",
    redirect_uri: params.redirectUri,
  });

  if (params.clientSecret) {
    body.set("client_secret", params.clientSecret);
  }

  const response = await fetchImpl(MAL_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new MalApiError(
      `MAL token exchange failed (${response.status}): ${text.slice(0, 200)}`,
      response.status
    );
  }

  const json: unknown = await response.json();
  return malTokenResponseSchema.parse(json);
}

export interface RefreshTokenParams {
  refreshToken: string;
  clientId: string;
  clientSecret?: string;
}

export async function refreshMalAccessToken(
  params: RefreshTokenParams,
  fetchImpl: FetchLike = fetch
): Promise<MalTokenResponse> {
  const body = new URLSearchParams({
    client_id: params.clientId,
    grant_type: "refresh_token",
    refresh_token: params.refreshToken,
  });

  if (params.clientSecret) {
    body.set("client_secret", params.clientSecret);
  }

  const response = await fetchImpl(MAL_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new MalApiError(
      `MAL token refresh failed (${response.status}): ${text.slice(0, 200)}`,
      response.status
    );
  }

  const json: unknown = await response.json();
  return malTokenResponseSchema.parse(json);
}

export async function fetchMalUserProfile(
  accessToken: string,
  fetchImpl: FetchLike = fetch
): Promise<MalUserProfile> {
  const response = await fetchImpl(`${MAL_API_BASE}/users/@me`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    throw new MalApiError(`MAL user profile fetch failed (${response.status})`, response.status);
  }

  const json: unknown = await response.json();
  return malUserProfileSchema.parse(json);
}

export interface FetchAnimeListOptions {
  maxPages?: number;
  limit?: number;
  includeNsfw?: boolean;
}

export async function fetchAllScoredAnime(
  accessToken: string,
  options: FetchAnimeListOptions = {},
  fetchImpl: FetchLike = fetch
): Promise<NormalizedAnimeEntry[]> {
  const maxPages = options.maxPages ?? 50;
  const limit = Math.min(1000, Math.max(1, options.limit ?? 1000));
  const includeNsfw = options.includeNsfw ?? true;

  const initialUrl = new URL(`${MAL_API_BASE}/users/@me/animelist`);
  initialUrl.searchParams.set("fields", ANIME_LIST_FIELDS);
  initialUrl.searchParams.set("limit", String(limit));
  if (includeNsfw) {
    initialUrl.searchParams.set("nsfw", "true");
  }

  const entriesByMalId = new Map<number, NormalizedAnimeEntry>();
  let nextUrl: string | undefined = initialUrl.toString();
  let pageCount = 0;

  while (nextUrl && pageCount < maxPages) {
    pageCount += 1;
    const response = await fetchImpl(nextUrl, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!response.ok) {
      throw new MalApiError(
        `MAL anime list fetch failed on page ${pageCount} (${response.status})`,
        response.status
      );
    }

    const json: unknown = await response.json();
    const page = malAnimeListPageSchema.parse(json);
    const normalized = normalizeScoredMalEntries(page.data);

    for (const entry of normalized) {
      entriesByMalId.set(entry.malAnimeId, entry);
    }

    nextUrl = page.paging?.next;
  }

  const allEntries = Array.from(entriesByMalId.values());
  const summaries = computeAllRelationSummaries(allEntries);
  for (const entry of allEntries) {
    entry.relationSummary = summaries.get(entry.malAnimeId) ?? null;
  }

  return allEntries;
}
