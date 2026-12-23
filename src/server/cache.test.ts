import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { unstableCacheMock, revalidateTagMock } = vi.hoisted(() => ({
  unstableCacheMock: vi.fn(),
  revalidateTagMock: vi.fn(),
}));

vi.mock("next/cache", () => ({
  unstable_cache: unstableCacheMock,
  revalidateTag: revalidateTagMock,
}));

import {
  cachedQuery,
  collectionCacheTag,
  invalidateCollectionCache,
  invalidateUserCache,
  resetCacheVersionsForTests,
  userCacheTag,
} from "./cache";

describe("backend query cache helpers", () => {
  const originalVitest = process.env.VITEST;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    vi.clearAllMocks();
    resetCacheVersionsForTests();
    process.env.VITEST = "";
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
  });

  afterEach(() => {
    resetCacheVersionsForTests();
    vi.restoreAllMocks();
    process.env.VITEST = originalVitest;
    (process.env as Record<string, string | undefined>).NODE_ENV = originalNodeEnv;
  });

  it("builds deterministic user and collection cache tags", () => {
    expect(userCacheTag("u1")).toBe("user:u1");
    expect(collectionCacheTag("u1", "c9")).toBe("user:u1:col:c9");
  });

  it("delegates to unstable_cache with versioned keyParts, tags, and TTL", async () => {
    unstableCacheMock.mockImplementation((fn: () => Promise<unknown>) => () => fn());

    const value = await cachedQuery(["dashboard", "u1"], [userCacheTag("u1")], async () => ({
      count: 42,
    }));

    expect(value).toEqual({ count: 42 });
    expect(unstableCacheMock).toHaveBeenCalledWith(
      expect.any(Function),
      ["dashboard", "u1", "v:0"],
      {
        tags: ["user:u1"],
        revalidate: 300,
      }
    );
  });

  it("prevents an overlapping in-flight read from poisoning post-mutation cache reads", async () => {
    // Simulated persistent Data Cache keyed by JSON(keyParts)
    const store = new Map<string, unknown>();
    unstableCacheMock.mockImplementation(
      (fn: () => Promise<unknown>, keyParts: string[]) => async () => {
        const cacheKey = JSON.stringify(keyParts);
        if (store.has(cacheKey)) {
          return store.get(cacheKey);
        }
        const computed = await fn();
        store.set(cacheKey, computed);
        return computed;
      }
    );

    let releaseSlowRead!: (value: string) => void;
    const slowReadPromise = new Promise<string>((resolve) => {
      releaseSlowRead = resolve;
    });

    const tags = [userCacheTag("u1"), collectionCacheTag("u1", "c1")];

    // 1. Start slow read BEFORE mutation
    const read1Promise = cachedQuery(["rankings", "u1", "c1"], tags, () => slowReadPromise);

    // 2. Mutation completes and invalidates collection cache while read1 is still in flight
    invalidateCollectionCache("u1", "c1");

    // 3. Slow read finishes with pre-mutation data — must NOT populate cache for post-mutation reads
    releaseSlowRead("stale-rankings-v1");
    const read1Result = await read1Promise;
    expect(read1Result).toBe("stale-rankings-v1");
    // Stale read was aborted before being written to store
    expect(store.size).toBe(0);

    // 4. Subsequent read uses bumped version key and fetches fresh post-mutation data
    const read2Fn = vi.fn().mockResolvedValue("fresh-rankings-v2");
    const read2Result = await cachedQuery(["rankings", "u1", "c1"], tags, read2Fn);
    expect(read2Result).toBe("fresh-rankings-v2");
    expect(read2Fn).toHaveBeenCalledTimes(1);

    // 5. Third read hits the cached post-mutation entry without re-querying DB
    const read3Fn = vi.fn().mockResolvedValue("should-not-run");
    const read3Result = await cachedQuery(["rankings", "u1", "c1"], tags, read3Fn);
    expect(read3Result).toBe("fresh-rankings-v2");
    expect(read3Fn).not.toHaveBeenCalled();
  });

  it("re-throws domain errors directly without running fn twice", async () => {
    unstableCacheMock.mockImplementation((fn: () => Promise<unknown>) => () => fn());
    const fn = vi.fn().mockRejectedValue(new Error("CollectionNotFound"));

    await expect(cachedQuery(["col", "missing"], ["user:u1"], fn)).rejects.toThrow(
      "CollectionNotFound"
    );
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("falls back cleanly to fn() when Next.js cache storage throws before invoking fn", async () => {
    unstableCacheMock.mockImplementation(() => async () => {
      throw new Error("incrementalCache missing");
    });

    const fn = vi.fn().mockResolvedValue("fresh-from-db");
    const result = await cachedQuery(["profile", "u1"], ["user:u1"], fn);

    expect(result).toBe("fresh-from-db");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("returns already-computed result if cache persistence fails after fn succeeded", async () => {
    unstableCacheMock.mockImplementation((fn: () => Promise<unknown>) => async () => {
      await fn();
      throw new Error("Item exceeds 2MB cache limit");
    });

    const fn = vi.fn().mockResolvedValue({ huge: true });
    const result = await cachedQuery(["endless", "u1"], ["user:u1"], fn);

    expect(result).toEqual({ huge: true });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("invalidates tags using Next.js 16 two-argument revalidateTag with immediate expiry", () => {
    invalidateUserCache("u1");
    expect(revalidateTagMock).toHaveBeenCalledWith("user:u1", { expire: 0 });

    revalidateTagMock.mockClear();
    invalidateCollectionCache("u1", "c5");
    expect(revalidateTagMock).toHaveBeenCalledWith("user:u1:col:c5", { expire: 0 });
    expect(revalidateTagMock).toHaveBeenCalledWith("user:u1", { expire: 0 });
  });

  it("logs and retries once on unexpected production revalidateTag failures, while ignoring outside-request errors", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    // Expected outside-request-context error stays silent without retry
    revalidateTagMock.mockImplementationOnce(() => {
      throw new Error("Invariant: static generation store missing");
    });
    invalidateUserCache("u-script");
    expect(revalidateTagMock).toHaveBeenCalledTimes(1);
    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();

    // Unexpected production failure logs a warning and retries once
    revalidateTagMock.mockReset();
    revalidateTagMock
      .mockImplementationOnce(() => {
        throw new Error("Redis cache store timeout");
      })
      .mockImplementationOnce(() => {});

    invalidateUserCache("u-prod");
    expect(revalidateTagMock).toHaveBeenCalledTimes(2);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).not.toHaveBeenCalled();

    // Persistent failure logs both warning and error on failed retry
    revalidateTagMock.mockReset();
    revalidateTagMock.mockImplementation(() => {
      throw new Error("Cache backend offline");
    });
    invalidateUserCache("u-prod-2");
    expect(revalidateTagMock).toHaveBeenCalledTimes(2);
    expect(warnSpy).toHaveBeenCalledTimes(2);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });
});
