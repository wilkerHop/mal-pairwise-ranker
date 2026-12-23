import { revalidateTag, unstable_cache } from "next/cache";

export const DEFAULT_CACHE_TTL_SECONDS = 300;

export function userCacheTag(userId: string): string {
  return `user:${userId}`;
}

export function collectionCacheTag(userId: string, collectionId: string): string {
  return `user:${userId}:col:${collectionId}`;
}

function isNextCacheAvailable(): boolean {
  return process.env.VITEST !== "true" && process.env.NODE_ENV !== "test";
}

/**
 * Executes a heavy database read behind Next.js 16's persistent Data Cache (`unstable_cache`)
 * scoped strictly by `keyParts` and `tags`.
 *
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
        return value;
      } catch (err) {
        fnThrown = true;
        fnError = err;
        throw err;
      }
    },
    [...keyParts],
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
  if (!isNextCacheAvailable()) {
    return;
  }
  try {
    // Next.js 16 two-argument revalidateTag with immediate expiration for strict read-your-writes
    revalidateTag(tag, { expire: 0 });
  } catch {
    // Ignore outside Next.js request context (e.g. standalone scripts or unit tests)
  }
}

export function invalidateUserCache(userId: string): void {
  safeRevalidateTag(userCacheTag(userId));
}

export function invalidateCollectionCache(userId: string, collectionId: string): void {
  safeRevalidateTag(collectionCacheTag(userId, collectionId));
  safeRevalidateTag(userCacheTag(userId));
}
