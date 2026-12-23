import { computeAllRelationSummaries } from "@/core/sorting/relations";
import { MAL_OAUTH_TOKEN_URL } from "./pkce";
import {
  malAnimeListPageSchema,
  malAnimeRelationsResponseSchema,
  malTokenResponseSchema,
  malUserProfileSchema,
  normalizeScoredMalEntries,
  type MalRelatedAnimeRef,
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

export async function fetchAnimeRelatedEntries(
  accessToken: string,
  malAnimeId: number,
  fetchImpl: FetchLike = fetch
): Promise<MalRelatedAnimeRef[]> {
  const url = `${MAL_API_BASE}/anime/${malAnimeId}?fields=related_anime`;
  const response = await fetchImpl(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    throw new MalApiError(
      `MAL anime details fetch failed for ${malAnimeId} (${response.status})`,
      response.status
    );
  }

  const json: unknown = await response.json();
  const parsed = malAnimeRelationsResponseSchema.parse(json);
  return (parsed.related_anime ?? []).map((rel) => ({
    malAnimeId: rel.node.id,
    title: rel.node.title,
    relationType: rel.relation_type,
  }));
}

export interface EnrichRelationsOptions {
  /** MAL anime IDs that already have a cached relationSummary in the DB and can be skipped */
  skipMalIds?: ReadonlySet<number>;
  /** Maximum concurrent requests to GET /v2/anime/{id}?fields=related_anime */
  concurrency?: number;
  /** Polite delay in milliseconds between batches */
  delayMs?: number;
  /** Upper bound on per-anime detail fetches per sync so serverless requests never time out */
  maxFetches?: number;
}

export interface EnrichRelationsStats {
  inlineCount: number;
  fetchedCount: number;
  resolvedCount: number;
  missingCount: number;
  rateLimited: boolean;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * MAL's `/users/@me/animelist` endpoint may omit `related_anime` (documented only on
 * `GET /anime/{id}`). When inline relations are absent across the synced library,
 * this helper falls back to throttled `GET /anime/{id}?fields=related_anime` calls
 * for uncached entries and then recomputes full-library relation summaries once.
 */
export async function enrichMissingAnimeRelations(
  accessToken: string,
  entries: NormalizedAnimeEntry[],
  options: EnrichRelationsOptions = {},
  fetchImpl: FetchLike = fetch
): Promise<EnrichRelationsStats> {
  const inlineCount = entries.filter((e) => e.relatedAnime.length > 0).length;
  const fetchedMalIds = new Set<number>();
  let fetchedCount = 0;
  let rateLimited = false;

  if (inlineCount === 0 && entries.length > 0) {
    const skipMalIds = options.skipMalIds ?? new Set<number>();
    const concurrency = Math.max(1, Math.min(8, options.concurrency ?? 6));
    const delayMs = options.delayMs ?? 40;
    const maxFetches = Math.max(0, options.maxFetches ?? 100);

    const targets = entries
      .filter((entry) => !skipMalIds.has(entry.malAnimeId))
      .slice(0, maxFetches);

    for (let i = 0; i < targets.length; i += concurrency) {
      if (rateLimited) {
        break;
      }
      const batch = targets.slice(i, i + concurrency);
      const results = await Promise.all(
        batch.map(async (entry) => {
          try {
            const rels = await fetchAnimeRelatedEntries(accessToken, entry.malAnimeId, fetchImpl);
            return { entry, rels, rateLimited: false };
          } catch (err) {
            if (err instanceof MalApiError && err.status === 429) {
              return { entry, rels: null, rateLimited: true };
            }
            return { entry, rels: null, rateLimited: false };
          }
        })
      );

      for (const item of results) {
        if (item.rateLimited) {
          rateLimited = true;
        } else if (item.rels !== null) {
          item.entry.relatedAnime = item.rels;
          fetchedMalIds.add(item.entry.malAnimeId);
          fetchedCount += 1;
        }
      }

      if (!rateLimited && delayMs > 0 && i + concurrency < targets.length) {
        await sleep(delayMs);
      }
    }
  }

  // Only include entries whose related_anime was actually retrieved in the relation graph
  // so un-fetched intermediates aren't falsely treated as franchise roots, while passing
  // full-library title/mediaType metadata for English title resolution and music/PV filtering.
  const libraryMetaByMalId = new Map(entries.map((entry) => [entry.malAnimeId, entry]));
  const graphInputs =
    inlineCount > 0 ? entries : entries.filter((entry) => fetchedMalIds.has(entry.malAnimeId));
  const summaries = computeAllRelationSummaries(graphInputs, libraryMetaByMalId);
  let resolvedCount = 0;
  for (const entry of entries) {
    const wasChecked = inlineCount > 0 || fetchedMalIds.has(entry.malAnimeId);
    if (wasChecked) {
      const computed = summaries.get(entry.malAnimeId) ?? null;
      // Persist "" sentinel for confirmed-standalone entries so future syncs skip them
      entry.relationSummary = computed ?? "";
    }
    if (entry.relationSummary && entry.relationSummary.length > 0) {
      resolvedCount += 1;
    }
  }

  const missingCount = entries.length - resolvedCount;
  return {
    inlineCount,
    fetchedCount,
    resolvedCount,
    missingCount,
    rateLimited,
  };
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
