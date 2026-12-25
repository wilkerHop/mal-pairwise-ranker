import { describe, expect, it } from "vitest";
import { isProfileCooldownBypassed } from "./dev-cooldown";

describe("isProfileCooldownBypassed", () => {
  it("bypasses cooldown in local NODE_ENV=development", () => {
    expect(
      isProfileCooldownBypassed({ NODE_ENV: "development" }, "localhost:3000", false)
    ).toBe(true);
  });

  it("bypasses cooldown in Vercel Preview Developer Mode", () => {
    expect(
      isProfileCooldownBypassed(
        {
          NODE_ENV: "production",
          ENABLE_PREVIEW_DEV_AUTH: "true",
          VERCEL: "1",
          VERCEL_ENV: "preview",
          VERCEL_URL: "pr-42-mal-ranker.vercel.app",
        },
        "pr-42-mal-ranker.vercel.app",
        true
      )
    ).toBe(true);
  });

  it("NEVER bypasses cooldown on production even if flags or dev session are set", () => {
    expect(
      isProfileCooldownBypassed(
        {
          NODE_ENV: "production",
          ENABLE_PREVIEW_DEV_AUTH: "true",
          VERCEL: "1",
          VERCEL_ENV: "production",
          VERCEL_URL: "mal-pairwise-ranker.vercel.app",
        },
        "mal-pairwise-ranker.vercel.app",
        true
      )
    ).toBe(false);
  });

  it("enforces cooldown in normal production/CI mode", () => {
    expect(
      isProfileCooldownBypassed({ NODE_ENV: "production" }, "127.0.0.1:3000", false)
    ).toBe(false);
  });
});
