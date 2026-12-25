import {
  computeAllRelationSummaries,
  encodePersistedRelationSummary,
  type RelationGraphEntry,
  type RelationTargetMetadata,
} from "@/core/sorting/relations";
import { MAL_OAUTH_TOKEN_URL } from "./pkce";
import {
  malAnimeListPageSchema,
  malAnimeRelationsResponseSchema,
  malTokenResponseSchema,
  malUserProfileSchema,
  normalizeScoredMalEntries,
  parseStartDateSeason,
  parseStartDateYear,
  SEASON_MAP,
  type AnimeSeason,
  type MalRelatedAnimeRef,
  type MalTokenResponse,
  type MalUserProfile,
  type NormalizedAnimeEntry,
} from "./schemas";

const MAL_API_BASE = "https://api.myanimelist.net/v2";
const ANIME_LIST_FIELDS =
  "list_status{score,status,updated_at},alternative_titles,start_season,start_date,studios,genres,mean,media_type,source,rating,num_episodes,average_episode_duration,related_anime";
const ANIME_RELATION_DETAIL_FIELDS =
  "related_anime,start_season,start_date,alternative_titles,media_type";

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

export interface MalAnimeRelationDetails {
  readonly malAnimeId: number;
  readonly titleMain: string | null;
  readonly titleEn: string | null;
  readonly mediaType: string | null;
  readonly season: AnimeSeason | null;
  readonly seasonYear: number | null;
  readonly startDate: string | null;
  readonly relatedAnime: MalRelatedAnimeRef[];
}

export async function fetchAnimeRelationDetails(
  accessToken: string,
  malAnimeId: number,
  fetchImpl: FetchLike = fetch
): Promise<MalAnimeRelationDetails> {
  const url = `${MAL_API_BASE}/anime/${malAnimeId}?fields=${ANIME_RELATION_DETAIL_FIELDS}`;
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
  const enCandidate = parsed.alternative_titles?.en?.trim();
  const titleMain = parsed.title?.trim() ?? null;
  const titleEn = enCandidate && enCandidate.length > 0 ? enCandidate : titleMain;
  const startDate = parsed.start_date?.trim() || null;

  return {
    malAnimeId: parsed.id ?? malAnimeId,
    titleMain,
    titleEn,
    mediaType: parsed.media_type ?? null,
    season: parsed.start_season
      ? SEASON_MAP[parsed.start_season.season]
      : parseStartDateSeason(startDate),
    seasonYear: parsed.start_season?.year ?? parseStartDateYear(startDate),
    startDate,
    relatedAnime: (parsed.related_anime ?? []).map((rel) => ({
      malAnimeId: rel.node.id,
      title: rel.node.title,
      relationType: rel.relation_type,
    })),
  };
}

export async function fetchAnimeRelatedEntries(
  accessToken: string,
  malAnimeId: number,
  fetchImpl: FetchLike = fetch
): Promise<MalRelatedAnimeRef[]> {
  const details = await fetchAnimeRelationDetails(accessToken, malAnimeId, fetchImpl);
  return details.relatedAnime;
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
  const fetchedDetailsByMalId = new Map<number, MalAnimeRelationDetails>();
  const refTitleByMalId = new Map<number, string>();
  const entriesByMalId = new Map(entries.map((entry) => [entry.malAnimeId, entry]));
  let fetchedCount = 0;
  let rateLimited = false;

  if (inlineCount === 0 && entries.length > 0) {
    const skipMalIds = options.skipMalIds ?? new Set<number>();
    const concurrency = Math.max(1, Math.min(8, options.concurrency ?? 6));
    const delayMs = options.delayMs ?? 40;
    const maxFetches = Math.max(0, options.maxFetches ?? 100);
    let fetchesRemaining = maxFetches;

    async function fetchDetailBatch(malIds: readonly number[]): Promise<number[]> {
      const newlyFetched: number[] = [];
      for (let i = 0; i < malIds.length; i += concurrency) {
        if (rateLimited) {
          break;
        }
        const batch = malIds.slice(i, i + concurrency);
        const results = await Promise.all(
          batch.map(async (malAnimeId) => {
            try {
              const details = await fetchAnimeRelationDetails(accessToken, malAnimeId, fetchImpl);
              return { malAnimeId, details, rateLimited: false };
            } catch (err) {
              if (err instanceof MalApiError && err.status === 429) {
                return { malAnimeId, details: null, rateLimited: true };
              }
              return { malAnimeId, details: null, rateLimited: false };
            }
          })
        );

        for (const item of results) {
          if (item.rateLimited) {
            rateLimited = true;
          } else if (item.details !== null) {
            fetchedDetailsByMalId.set(item.malAnimeId, item.details);
            newlyFetched.push(item.malAnimeId);
            fetchedCount += 1;

            for (const rel of item.details.relatedAnime) {
              if (!refTitleByMalId.has(rel.malAnimeId)) {
                refTitleByMalId.set(rel.malAnimeId, rel.title);
              }
            }

            const localEntry = entriesByMalId.get(item.malAnimeId);
            if (localEntry) {
              localEntry.relatedAnime = item.details.relatedAnime;
              if (localEntry.seasonYear === null && item.details.seasonYear !== null) {
                localEntry.seasonYear = item.details.seasonYear;
              }
              if (localEntry.season === null && item.details.season !== null) {
                localEntry.season = item.details.season;
              }
              if (!localEntry.startDate && item.details.startDate) {
                localEntry.startDate = item.details.startDate;
              }
              if (localEntry.mediaType === null && item.details.mediaType !== null) {
                localEntry.mediaType = item.details.mediaType;
              }
            }
          }
        }

        if (!rateLimited && delayMs > 0 && i + concurrency < malIds.length) {
          await sleep(delayMs);
        }
      }
      return newlyFetched;
    }

    const pendingTargets = entries
      .filter((entry) => !skipMalIds.has(entry.malAnimeId))
      .map((entry) => entry.malAnimeId);

    // Reserve part of maxFetches for prequel hops when the target list would otherwise
    // starve external/unscored prequel lookups (e.g., Jujutsu Kaisen 0) on large syncs.
    const reservedHopBudget =
      maxFetches >= 4 ? Math.max(1, Math.floor(maxFetches * 0.25)) : 0;
    const targets = pendingTargets.slice(0, maxFetches - reservedHopBudget);

    fetchesRemaining -= targets.length;
    let frontier = await fetchDetailBatch(targets);

    // Follow prequel hops (including external/unscored prequels like JJK 0) within remaining budget
    // so multi-season chains always resolve their chronological anchor accurately during sync.
    const maxPrequelHops = 6;
    for (let hop = 0; hop < maxPrequelHops && !rateLimited && fetchesRemaining > 0; hop += 1) {
      const nextMalIds: number[] = [];
      const seenNext = new Set<number>();
      for (const malId of frontier) {
        const details = fetchedDetailsByMalId.get(malId);
        if (!details) continue;
        for (const rel of details.relatedAnime) {
          if (rel.relationType.trim().toLowerCase() !== "prequel") continue;
          if (!fetchedDetailsByMalId.has(rel.malAnimeId) && !seenNext.has(rel.malAnimeId)) {
            seenNext.add(rel.malAnimeId);
            nextMalIds.push(rel.malAnimeId);
          }
        }
      }
      if (nextMalIds.length === 0) {
        break;
      }
      const batch = nextMalIds.slice(0, fetchesRemaining);
      fetchesRemaining -= batch.length;
      frontier = await fetchDetailBatch(batch);
    }
  }

  // Only include entries whose related_anime was actually retrieved in the relation graph
  // so un-fetched intermediates aren't falsely treated as franchise roots, while passing
  // full-library + fetched detail metadata for English titles, chronological years, and MV filtering.
  const libraryMetaByMalId = new Map<number, RelationTargetMetadata>();
  for (const entry of entries) {
    libraryMetaByMalId.set(entry.malAnimeId, entry);
  }
  for (const [malAnimeId, details] of fetchedDetailsByMalId.entries()) {
    const existing = libraryMetaByMalId.get(malAnimeId);
    const fallbackTitle = refTitleByMalId.get(malAnimeId) ?? "";
    if (!existing) {
      libraryMetaByMalId.set(malAnimeId, {
        titleEn: details.titleEn || details.titleMain || fallbackTitle,
        titleMain: details.titleMain || details.titleEn || fallbackTitle,
        mediaType: details.mediaType,
        seasonYear: details.seasonYear,
        season: details.season,
        startDate: details.startDate,
      });
    } else {
      libraryMetaByMalId.set(malAnimeId, {
        titleEn: existing.titleEn || details.titleEn || details.titleMain || fallbackTitle,
        titleMain: existing.titleMain || details.titleMain || fallbackTitle,
        mediaType: existing.mediaType ?? details.mediaType,
        seasonYear: existing.seasonYear ?? details.seasonYear,
        season: existing.season ?? details.season,
        startDate: existing.startDate ?? details.startDate,
      });
    }
  }

  const graphInputs: RelationGraphEntry[] = [];
  if (inlineCount > 0) {
    graphInputs.push(...entries);
  } else {
    for (const [malAnimeId, details] of fetchedDetailsByMalId.entries()) {
      const meta = libraryMetaByMalId.get(malAnimeId);
      const fallbackTitle = refTitleByMalId.get(malAnimeId) ?? "";
      graphInputs.push({
        malAnimeId,
        titleEn: meta?.titleEn || details.titleEn || details.titleMain || fallbackTitle,
        titleMain: meta?.titleMain || details.titleMain || fallbackTitle,
        mediaType: meta?.mediaType ?? details.mediaType,
        seasonYear: meta?.seasonYear ?? details.seasonYear,
        season: meta?.season ?? details.season,
        startDate: meta?.startDate ?? details.startDate,
        relatedAnime: details.relatedAnime,
      });
    }
  }

  const summaries = computeAllRelationSummaries(graphInputs, libraryMetaByMalId);
  let resolvedCount = 0;
  for (const entry of entries) {
    const wasChecked = inlineCount > 0 || fetchedDetailsByMalId.has(entry.malAnimeId);
    if (wasChecked) {
      const computed = summaries.get(entry.malAnimeId) ?? null;
      // Persist "" sentinel for confirmed-standalone entries and version-mark undated
      // sequel/prequel summaries so future syncs skip them without looping (skip marking
      // if a 429 interrupted traversal).
      entry.relationSummary = rateLimited
        ? (computed ?? "")
        : encodePersistedRelationSummary(computed);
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
