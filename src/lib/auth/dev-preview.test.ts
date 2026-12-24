import { describe, expect, it } from "vitest";
import {
  DEFAULT_DEV_MAL_USERS,
  getAllowedDevMalUsers,
  isAllowedDevMalUser,
  isPreviewDevModeAllowed,
} from "./dev-preview";

describe("Preview Developer Mode safety guards", () => {
  it("fails closed when ENABLE_PREVIEW_DEV_AUTH is absent or not 'true'", () => {
    expect(isPreviewDevModeAllowed({})).toBe(false);
    expect(isPreviewDevModeAllowed({ ENABLE_PREVIEW_DEV_AUTH: "false", VERCEL_ENV: "preview" })).toBe(
      false
    );
    expect(isPreviewDevModeAllowed({ ENABLE_PREVIEW_DEV_AUTH: "1", VERCEL_ENV: "preview" })).toBe(
      false
    );
  });

  it("blocks activation on Vercel production regardless of env flag or hostname", () => {
    expect(
      isPreviewDevModeAllowed(
        {
          ENABLE_PREVIEW_DEV_AUTH: "true",
          VERCEL: "1",
          VERCEL_ENV: "production",
        },
        "mal-pairwise-ranker-git-feat.vercel.app"
      )
    ).toBe(false);

    expect(
      isPreviewDevModeAllowed({
        ENABLE_PREVIEW_DEV_AUTH: "true",
        VERCEL: "1",
        VERCEL_ENV: undefined,
      })
    ).toBe(false);
  });

  it("blocks activation when request host or VERCEL_URL matches the production domain", () => {
    expect(
      isPreviewDevModeAllowed(
        {
          ENABLE_PREVIEW_DEV_AUTH: "true",
          VERCEL: "1",
          VERCEL_ENV: "preview",
        },
        "mal-pairwise-ranker.vercel.app"
      )
    ).toBe(false);

    expect(
      isPreviewDevModeAllowed(
        {
          ENABLE_PREVIEW_DEV_AUTH: "true",
          VERCEL: "1",
          VERCEL_ENV: "preview",
          VERCEL_URL: "https://mal-pairwise-ranker.vercel.app",
        },
        "preview.vercel.app"
      )
    ).toBe(false);
  });

  it("allows activation on Vercel preview deploys and local dev when explicitly opted in", () => {
    expect(
      isPreviewDevModeAllowed(
        {
          ENABLE_PREVIEW_DEV_AUTH: "true",
          VERCEL: "1",
          VERCEL_ENV: "preview",
          VERCEL_URL: "mal-pairwise-ranker-git-feat-a-ff58bf-wilkers-projects-00e259c2.vercel.app",
        },
        "mal-pairwise-ranker-git-feat-a-ff58bf-wilkers-projects-00e259c2.vercel.app"
      )
    ).toBe(true);

    expect(
      isPreviewDevModeAllowed(
        {
          ENABLE_PREVIEW_DEV_AUTH: "true",
          NODE_ENV: "development",
        },
        "localhost:3000"
      )
    ).toBe(true);
  });

  it("includes vilcotaku by default and merges/dedupes extra PREVIEW_DEV_MAL_USERS case-insensitively", () => {
    expect(DEFAULT_DEV_MAL_USERS).toContain("vilcotaku");
    expect(isAllowedDevMalUser("vilcotaku", {})).toBe(true);
    expect(isAllowedDevMalUser("VILCOTAKU", {})).toBe(true);
    expect(isAllowedDevMalUser("random_stranger", {})).toBe(false);
    expect(isAllowedDevMalUser("", {})).toBe(false);

    const expanded = getAllowedDevMalUsers({
      PREVIEW_DEV_MAL_USERS: "Vilcotaku, tester_two,  dev_three ",
    });
    expect(expanded).toEqual(["vilcotaku", "tester_two", "dev_three"]);
    expect(isAllowedDevMalUser("tester_two", { PREVIEW_DEV_MAL_USERS: "tester_two" })).toBe(true);
  });
});
