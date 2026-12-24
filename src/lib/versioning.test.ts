import { describe, expect, it } from "vitest";
import {
  APP_VERSION,
  APP_VERSION_TAG,
  bumpVersion,
  classifyVersionBump,
  formatVersionTag,
  parseVersion,
  requiresChangelogUpdate,
  validatePullRequestVersionBump,
} from "./versioning";

describe("Primary / Secondary / Tertiary versioning policy", () => {
  it("parses valid versions and rejects malformed strings", () => {
    expect(parseVersion("0.2.1")).toEqual({ primary: 0, secondary: 2, tertiary: 1 });
    expect(parseVersion("v1.0.0")).toEqual({ primary: 1, secondary: 0, tertiary: 0 });
    expect(formatVersionTag("1.2.3")).toBe("v1.2.3");
    expect(APP_VERSION_TAG).toBe(`v${APP_VERSION}`);

    expect(() => parseVersion("1.2")).toThrow(/Invalid version/);
    expect(() => parseVersion("01.0.0")).toThrow(/Invalid version/);
    expect(() => parseVersion("1.0.0-alpha")).toThrow(/Invalid version/);
  });

  it("follows the exact Primary, Secondary, and Tertiary reset lifecycle", () => {
    // develop (0.1.0) -> new feature into develop (0.2.0) -> fix typo into develop (0.2.1)
    // -> new stable version from develop into main (1.0.0) -> hotfix into main (1.0.1)
    const start = "0.1.0";
    const afterFeature = bumpVersion(start, "secondary");
    expect(afterFeature).toBe("0.2.0");

    const afterTypo = bumpVersion(afterFeature, "tertiary");
    expect(afterTypo).toBe("0.2.1");

    const afterStableRelease = bumpVersion(afterTypo, "primary");
    expect(afterStableRelease).toBe("1.0.0");

    const afterHotfix = bumpVersion(afterStableRelease, "tertiary");
    expect(afterHotfix).toBe("1.0.1");

    // Next secondary resets tertiary back to 0
    const nextFeature = bumpVersion(afterHotfix, "secondary");
    expect(nextFeature).toBe("1.1.0");

    // Next primary resets both secondary and tertiary back to 0
    const nextPrimary = bumpVersion(nextFeature, "primary");
    expect(nextPrimary).toBe("2.0.0");
  });

  it("classifies version transitions accurately", () => {
    expect(classifyVersionBump("0.2.1", "0.2.1")).toBe("unchanged");
    expect(classifyVersionBump("0.2.1", "0.2.2")).toBe("tertiary");
    expect(classifyVersionBump("0.2.1", "0.3.0")).toBe("secondary");
    expect(classifyVersionBump("0.2.1", "1.0.0")).toBe("primary");
    // Skipping resets or jumping multiple versions is invalid
    expect(classifyVersionBump("0.2.1", "0.3.1")).toBe("invalid");
    expect(classifyVersionBump("0.2.1", "1.1.0")).toBe("invalid");
    expect(classifyVersionBump("0.2.1", "2.0.0")).toBe("invalid");
  });

  it("requires About-page changelog updates exclusively on primary versions", () => {
    expect(requiresChangelogUpdate("primary")).toBe(true);
    expect(requiresChangelogUpdate("secondary")).toBe(false);
    expect(requiresChangelogUpdate("tertiary")).toBe(false);
  });

  it("validates develop -> main release PRs require a primary bump and changelog entry", () => {
    const missingChangelog = validatePullRequestVersionBump({
      baseBranch: "main",
      headBranch: "develop",
      baseVersion: "0.2.1",
      headVersion: "1.0.0",
      lockfileVersion: "1.0.0",
      changelogVersions: ["v0.2.1", "v0.2.0"],
    });
    expect(missingChangelog.ok).toBe(false);
    expect(missingChangelog.reason).toContain("changelog");

    const validRelease = validatePullRequestVersionBump({
      baseBranch: "main",
      headBranch: "develop",
      baseVersion: "0.2.1",
      headVersion: "1.0.0",
      lockfileVersion: "1.0.0",
      changelogVersions: ["v1.0.0", "v0.2.1"],
    });
    expect(validRelease.ok).toBe(true);
    expect(validRelease.bumpKind).toBe("primary");

    const wrongTierRelease = validatePullRequestVersionBump({
      baseBranch: "main",
      headBranch: "develop",
      baseVersion: "0.2.1",
      headVersion: "0.3.0",
      lockfileVersion: "0.3.0",
      changelogVersions: ["v0.3.0"],
    });
    expect(wrongTierRelease.ok).toBe(false);
  });

  it("validates hotfix PRs straight to main require a tertiary bump", () => {
    expect(
      validatePullRequestVersionBump({
        baseBranch: "main",
        headBranch: "hotfix/oauth-timeout",
        baseVersion: "1.0.0",
        headVersion: "1.0.1",
        lockfileVersion: "1.0.1",
      }).ok
    ).toBe(true);

    expect(
      validatePullRequestVersionBump({
        baseBranch: "main",
        headBranch: "hotfix/oauth-timeout",
        baseVersion: "1.0.0",
        headVersion: "1.1.0",
        lockfileVersion: "1.1.0",
      }).ok
    ).toBe(false);
  });

  it("validates PRs into develop require secondary or tertiary bumps and matching lockfile", () => {
    expect(
      validatePullRequestVersionBump({
        baseBranch: "develop",
        headBranch: "feat/new-constellation",
        baseVersion: "0.2.1",
        headVersion: "0.3.0",
        lockfileVersion: "0.3.0",
      }).ok
    ).toBe(true);

    expect(
      validatePullRequestVersionBump({
        baseBranch: "develop",
        headBranch: "chore/fix-typo",
        baseVersion: "0.2.1",
        headVersion: "0.2.2",
        lockfileVersion: "0.2.2",
      }).ok
    ).toBe(true);

    // Rejects unbumped PRs, primary bumps into develop, and lockfile mismatch
    expect(
      validatePullRequestVersionBump({
        baseBranch: "develop",
        headBranch: "feat/forgot-bump",
        baseVersion: "0.2.1",
        headVersion: "0.2.1",
        lockfileVersion: "0.2.1",
      }).ok
    ).toBe(false);

    expect(
      validatePullRequestVersionBump({
        baseBranch: "develop",
        headBranch: "feat/wrong-primary",
        baseVersion: "0.2.1",
        headVersion: "1.0.0",
        lockfileVersion: "1.0.0",
      }).ok
    ).toBe(false);

    expect(
      validatePullRequestVersionBump({
        baseBranch: "develop",
        headBranch: "feat/lock-mismatch",
        baseVersion: "0.2.1",
        headVersion: "0.3.0",
        lockfileVersion: "0.2.1",
      }).ok
    ).toBe(false);
  });
});
