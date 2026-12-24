import packageJson from "../../package.json";

export type VersionTier = "primary" | "secondary" | "tertiary";

export interface ParsedVersion {
  readonly primary: number;
  readonly secondary: number;
  readonly tertiary: number;
}

export type VersionBumpKind =
  | "primary"
  | "secondary"
  | "tertiary"
  | "unchanged"
  | "invalid";

export interface PrVersionValidationInput {
  readonly baseBranch: string;
  readonly headBranch: string;
  readonly baseVersion: string;
  readonly headVersion: string;
  readonly lockfileVersion?: string | null;
  readonly changelogVersions?: readonly string[];
}

export interface PrVersionValidationResult {
  readonly ok: boolean;
  readonly bumpKind: VersionBumpKind;
  readonly reason: string;
}

const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export const APP_VERSION: string = packageJson.version;
export const APP_VERSION_TAG = `v${APP_VERSION}` as const;

export function parseVersion(raw: string): ParsedVersion {
  const trimmed = raw.trim().replace(/^v/i, "");
  const match = SEMVER_RE.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid version "${raw}": expected MAJOR.MINOR.PATCH (e.g. "1.0.0")`);
  }
  return {
    primary: Number(match[1]),
    secondary: Number(match[2]),
    tertiary: Number(match[3]),
  };
}

export function formatVersion(v: ParsedVersion): string {
  return `${v.primary}.${v.secondary}.${v.tertiary}`;
}

export function formatVersionTag(v: ParsedVersion | string): string {
  const parsed = typeof v === "string" ? parseVersion(v) : v;
  return `v${formatVersion(parsed)}`;
}

/**
 * Bumps a Primary.Secondary.Tertiary version according to repository policy:
 * - primary   (X.0.0): new stable release from develop -> main; resets secondary & tertiary to 0
 * - secondary (0.X.0): features, fixes, user QoL, DB changes on develop; resets tertiary to 0
 * - tertiary  (0.0.X): dev QoL, static content, typos, or hotfixes straight to main/develop
 */
export function bumpVersion(current: string, tier: VersionTier): string {
  const parsed = parseVersion(current);
  switch (tier) {
    case "primary":
      return formatVersion({ primary: parsed.primary + 1, secondary: 0, tertiary: 0 });
    case "secondary":
      return formatVersion({
        primary: parsed.primary,
        secondary: parsed.secondary + 1,
        tertiary: 0,
      });
    case "tertiary":
      return formatVersion({
        primary: parsed.primary,
        secondary: parsed.secondary,
        tertiary: parsed.tertiary + 1,
      });
  }
}

export function requiresChangelogUpdate(tier: VersionTier): boolean {
  return tier === "primary";
}

export function classifyVersionBump(previous: string, next: string): VersionBumpKind {
  let prev: ParsedVersion;
  let curr: ParsedVersion;
  try {
    prev = parseVersion(previous);
    curr = parseVersion(next);
  } catch {
    return "invalid";
  }

  if (
    curr.primary === prev.primary &&
    curr.secondary === prev.secondary &&
    curr.tertiary === prev.tertiary
  ) {
    return "unchanged";
  }
  if (curr.primary === prev.primary + 1 && curr.secondary === 0 && curr.tertiary === 0) {
    return "primary";
  }
  if (
    curr.primary === prev.primary &&
    curr.secondary === prev.secondary + 1 &&
    curr.tertiary === 0
  ) {
    return "secondary";
  }
  if (
    curr.primary === prev.primary &&
    curr.secondary === prev.secondary &&
    curr.tertiary === prev.tertiary + 1
  ) {
    return "tertiary";
  }
  return "invalid";
}

/**
 * Validates that a Pull Request applies the exact version bump tier (and primary changelog entry)
 * required by its target & source branches:
 * - develop -> main: primary bump (X.0.0) + matching vX.0.0 entry in src/data/changelog.ts
 * - hotfix/* -> main (any non-develop branch -> main): tertiary bump (X.Y.Z+1)
 * - * -> develop: secondary bump (X.Y+1.0) or tertiary bump (X.Y.Z+1)
 */
export function validatePullRequestVersionBump(
  input: PrVersionValidationInput
): PrVersionValidationResult {
  const bumpKind = classifyVersionBump(input.baseVersion, input.headVersion);

  if (input.lockfileVersion != null && input.lockfileVersion !== input.headVersion) {
    return {
      ok: false,
      bumpKind,
      reason: `package-lock.json version (${input.lockfileVersion}) does not match package.json (${input.headVersion}). Run npm run version:<tier>.`,
    };
  }

  if (input.baseBranch === "main" && input.headBranch === "develop") {
    const expected = bumpVersion(input.baseVersion, "primary");
    if (bumpKind !== "primary") {
      return {
        ok: false,
        bumpKind,
        reason: `Merging develop -> main requires a PRIMARY version bump (${input.baseVersion} -> ${expected}), got ${input.headVersion} (${bumpKind}). Run: npm run version:primary`,
      };
    }

    const expectedTag = formatVersionTag(input.headVersion);
    const hasChangelogEntry = (input.changelogVersions ?? []).some(
      (v) => v.trim().toLowerCase() === expectedTag.toLowerCase()
    );
    if (!hasChangelogEntry) {
      return {
        ok: false,
        bumpKind,
        reason: `Primary release ${expectedTag} must add a release entry to src/data/changelog.ts for the About page.`,
      };
    }

    return {
      ok: true,
      bumpKind,
      reason: `Valid primary release ${input.baseVersion} -> ${input.headVersion} with ${expectedTag} changelog entry.`,
    };
  }

  if (input.baseBranch === "main") {
    const expected = bumpVersion(input.baseVersion, "tertiary");
    if (bumpKind !== "tertiary") {
      return {
        ok: false,
        bumpKind,
        reason: `Hotfix PRs straight into main require a TERTIARY version bump (${input.baseVersion} -> ${expected}), got ${input.headVersion} (${bumpKind}). Run: npm run version:tertiary`,
      };
    }
    return {
      ok: true,
      bumpKind,
      reason: `Valid main hotfix tertiary bump ${input.baseVersion} -> ${input.headVersion}.`,
    };
  }

  if (input.baseBranch === "develop") {
    const expectedSecondary = bumpVersion(input.baseVersion, "secondary");
    const expectedTertiary = bumpVersion(input.baseVersion, "tertiary");
    if (bumpKind !== "secondary" && bumpKind !== "tertiary") {
      return {
        ok: false,
        bumpKind,
        reason: `PRs into develop require a SECONDARY (${expectedSecondary} for features/fixes/user QoL/DB changes) or TERTIARY (${expectedTertiary} for dev QoL/static/hotfixes) version bump, got ${input.headVersion} (${bumpKind}).`,
      };
    }
    return {
      ok: true,
      bumpKind,
      reason: `Valid develop ${bumpKind} bump ${input.baseVersion} -> ${input.headVersion}.`,
    };
  }

  return {
    ok: true,
    bumpKind,
    reason: `Non-release target branch "${input.baseBranch}" (${input.baseVersion} -> ${input.headVersion}).`,
  };
}
