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
  userCacheTag,
} from "./cache";

describe("backend query cache helpers", () => {
  const originalVitest = process.env.VITEST;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.VITEST = "";
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
  });

  afterEach(() => {
    process.env.VITEST = originalVitest;
    (process.env as Record<string, string | undefined>).NODE_ENV = originalNodeEnv;
  });

  it("builds deterministic user and collection cache tags", () => {
    expect(userCacheTag("u1")).toBe("user:u1");
    expect(collectionCacheTag("u1", "c9")).toBe("user:u1:col:c9");
  });

  it("delegates to unstable_cache with keyParts, tags, and TTL", async () => {
    unstableCacheMock.mockImplementation((fn: () => Promise<unknown>) => () => fn());

    const value = await cachedQuery(["dashboard", "u1"], [userCacheTag("u1")], async () => ({
      count: 42,
    }));

    expect(value).toEqual({ count: 42 });
    expect(unstableCacheMock).toHaveBeenCalledWith(expect.any(Function), ["dashboard", "u1"], {
      tags: ["user:u1"],
      revalidate: 300,
    });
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
});
