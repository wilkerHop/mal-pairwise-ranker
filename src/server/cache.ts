import { revalidateTag, unstable_cache } from "next/cache";

export const DEFAULT_CACHE_TTL_SECONDS = 300;

export function userCacheTag(userId: string): string {
  return `user:${userId}`;
}

export function collectionCacheTag(userId: string, collectionId: string): string {
  return `user:${userId}:col:${collectionId}`;
}

export function publicProfileCacheTag(username: string): string {
  return `public-profile:${username.trim().toLowerCase()}`;
}

interface CacheVersionGlobal {
  __malRankerCacheTagVersions?: Map<string, number>;
}

function getTagVersionMap(): Map<string, number> {
  const g = globalThis as unknown as CacheVersionGlobal;
  if (!g.__malRankerCacheTagVersions) {
    g.__malRankerCacheTagVersions = new Map<string, number>();
  }
  return g.__malRankerCacheTagVersions;
}

export function resetCacheVersionsForTests(): void {
  getTagVersionMap().clear();
}

function bumpTagVersion(tag: string): number {
  const map = getTagVersionMap();
  const next = (map.get(tag) ?? 0) + 1;
  map.set(tag, next);
  return next;
}

function computeTagVersionStamp(tags: readonly string[]): string {
  const map = getTagVersionMap();
  return tags.map((tag) => map.get(tag) ?? 0).join(",");
}

class StaleReadAbortError extends Error {
  constructor() {
    super("Stale in-flight cache read aborted after concurrent invalidation");
    this.name = "StaleReadAbortError";
  }
}

function isNextCacheAvailable(): boolean {
  return process.env.VITEST !== "true" && process.env.NODE_ENV !== "test";
}

function isOutsideRequestContextError(err: unknown): boolean {
  if (!(err instanceof Error)) {
    return false;
  }
  const msg = err.message.toLowerCase();
  return (
    msg.includes("static generation store") ||
    msg.includes("incrementalcache") ||
    msg.includes("outside a request") ||
    msg.includes("invariant:")
  );
}

/**
 * Executes a heavy database read behind Next.js 16's persistent Data Cache (`unstable_cache`)
 * scoped strictly by `keyParts`, mutation-versioned tag epochs, and `tags`.
 *
 * - Mutation-versioned keys prevent an in-flight read started before a write from
 *   populating the cache key used by post-write requests.
 * - Domain errors thrown by `fn()` are always re-thrown directly without re-running `fn()`.
 * - Cache infrastructure errors (e.g. >2MB item limit or non-Next runtime) fall back cleanly
 *   without failing the user's request.
 */
export async function cachedQuery<T>(
  keyParts: readonly string[],
  tags: readonly string[],
  fn: () => Promise<T>,
  revalidateSeconds = DEFAULT_CACHE_TTL_SECONDS
): Promise<T> {
  if (!isNextCacheAvailable()) {
    return fn();
  }

  const versionBefore = computeTagVersionStamp(tags);
  const versionedKeyParts = [...keyParts, `v:${versionBefore}`];

  let fnExecuted = false;
  let fnThrown = false;
  let fnError: unknown = null;
  let fnResult: T | undefined;
  let hasResult = false;

  const runner = unstable_cache(
    async () => {
      fnExecuted = true;
      try {
        const value = await fn();
        fnResult = value;
        hasResult = true;
        // If a concurrent mutation invalidated any of these tags while fn() was in flight,
        // abort storing this pre-mutation snapshot into Next.js Data Cache.
        if (computeTagVersionStamp(tags) !== versionBefore) {
          throw new StaleReadAbortError();
        }
        return value;
      } catch (err) {
        if (err instanceof StaleReadAbortError) {
          throw err;
        }
        fnThrown = true;
        fnError = err;
        throw err;
      }
    },
    versionedKeyParts,
    {
      tags: [...tags],
      revalidate: revalidateSeconds,
    }
  );

  try {
    return await runner();
  } catch (err) {
    if (fnThrown) {
      throw fnError;
    }
    if (hasResult) {
      return fnResult as T;
    }
    if (!fnExecuted) {
      return fn();
    }
    throw err;
  }
}

function safeRevalidateTag(tag: string): void {
  // Always bump the monotonic tag version synchronously so concurrent & subsequent reads
  // immediately advance to a fresh versioned key even before async revalidation settles.
  bumpTagVersion(tag);

  if (!isNextCacheAvailable()) {
    return;
  }
  try {
    // Next.js 16 two-argument revalidateTag with immediate expiration for strict read-your-writes
    revalidateTag(tag, { expire: 0 });
  } catch (err) {
    if (isOutsideRequestContextError(err)) {
      return;
    }
    console.warn(`[cache] revalidateTag("${tag}") failed; retrying once`, err);
    try {
      revalidateTag(tag, { expire: 0 });
    } catch (retryErr) {
      console.error(`[cache] revalidateTag("${tag}") retry failed`, retryErr);
    }
  }
}

export function invalidateUserCache(userId: string): void {
  safeRevalidateTag(userCacheTag(userId));
}

export function invalidateCollectionCache(userId: string, collectionId: string): void {
  safeRevalidateTag(collectionCacheTag(userId, collectionId));
  safeRevalidateTag(userCacheTag(userId));
}

export function invalidatePublicProfileCache(username: string): void {
  safeRevalidateTag(publicProfileCacheTag(username));
}

/**
 * Advances local tag version epochs without invoking Next.js `revalidateTag()`.
 * Safe to call during Server Component render (e.g., 24h auto-refresh on `/profile`).
 */
export function bumpProfileCacheVersionInMemory(userId: string, username: string): void {
  bumpTagVersion(userCacheTag(userId));
  bumpTagVersion(publicProfileCacheTag(username));
}
