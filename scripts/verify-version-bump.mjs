#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function parseVersion(raw) {
  const match = SEMVER_RE.exec(String(raw ?? "").trim().replace(/^v/i, ""));
  if (!match) return null;
  return {
    primary: Number(match[1]),
    secondary: Number(match[2]),
    tertiary: Number(match[3]),
  };
}

function classifyBump(previous, next) {
  const prev = parseVersion(previous);
  const curr = parseVersion(next);
  if (!prev || !curr) return "invalid";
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

function extractChangelogVersions(source) {
  const versions = [];
  const re = /version:\s*"([^"]+)"/g;
  let m;
  while ((m = re.exec(source)) !== null) {
    versions.push(m[1]);
  }
  return versions;
}

const rootDir = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
const lockPath = path.join(rootDir, "package-lock.json");
const lock = fs.existsSync(lockPath) ? JSON.parse(fs.readFileSync(lockPath, "utf8")) : null;

const headVersion = String(pkg.version ?? "");
const lockVersion = lock ? String(lock.version ?? "") : null;

if (!parseVersion(headVersion)) {
  console.error(`ERROR: package.json version "${headVersion}" is not valid X.Y.Z.`);
  process.exit(1);
}

if (lockVersion !== null && lockVersion !== headVersion) {
  console.error(
    `ERROR: package-lock.json version (${lockVersion}) does not match package.json (${headVersion}). Run npm run version:<primary|secondary|tertiary>.`
  );
  process.exit(1);
}

const actor = process.env.GITHUB_ACTOR ?? "";
if (actor === "dependabot[bot]") {
  console.log("Skipping PR version bump check for dependabot[bot].");
  process.exit(0);
}

const baseBranch = process.env.BASE_REF ?? "";
const headBranch = process.env.HEAD_REF ?? "";
const baseSha = process.env.BASE_SHA ?? "";

if (!baseBranch || !baseSha) {
  console.log(`Version format & lockfile match OK (v${headVersion}).`);
  process.exit(0);
}

let basePkgRaw;
try {
  basePkgRaw = execFileSync("git", ["show", `${baseSha}:package.json`], { encoding: "utf8" });
} catch (err) {
  console.error(`ERROR: Could not read package.json from base SHA ${baseSha}:`, err);
  process.exit(1);
}

const basePkg = JSON.parse(basePkgRaw);
const baseVersion = String(basePkg.version ?? "");
const bumpKind = classifyBump(baseVersion, headVersion);
const parsedBase = parseVersion(baseVersion);

if (!parsedBase) {
  console.error(`ERROR: Base version "${baseVersion}" is invalid.`);
  process.exit(1);
}

if (baseBranch === "main" && headBranch === "develop") {
  const expected = `${parsedBase.primary + 1}.0.0`;
  if (bumpKind !== "primary") {
    console.error(
      `ERROR: Merging develop -> main requires a PRIMARY version bump (${baseVersion} -> ${expected}), got ${headVersion} (${bumpKind}). Run: npm run version:primary`
    );
    process.exit(1);
  }
  const changelogSource = fs.readFileSync(
    path.join(rootDir, "src/data/changelog.ts"),
    "utf8"
  );
  const changelogVersions = extractChangelogVersions(changelogSource);
  const expectedTag = `v${headVersion}`;
  if (!changelogVersions.some((v) => v.toLowerCase() === expectedTag.toLowerCase())) {
    console.error(
      `ERROR: Primary release ${expectedTag} must add a "${expectedTag}" entry in src/data/changelog.ts for the About page.`
    );
    process.exit(1);
  }
  console.log(
    `OK: Valid PRIMARY release ${baseVersion} -> ${headVersion} with ${expectedTag} entry in src/data/changelog.ts.`
  );
  process.exit(0);
}

if (baseBranch === "main") {
  const expected = `${parsedBase.primary}.${parsedBase.secondary}.${parsedBase.tertiary + 1}`;
  if (bumpKind !== "tertiary") {
    console.error(
      `ERROR: Hotfix PRs straight into main require a TERTIARY version bump (${baseVersion} -> ${expected}), got ${headVersion} (${bumpKind}). Run: npm run version:tertiary`
    );
    process.exit(1);
  }
  console.log(`OK: Valid hotfix TERTIARY bump into main (${baseVersion} -> ${headVersion}).`);
  process.exit(0);
}

if (baseBranch === "develop") {
  const expectedSecondary = `${parsedBase.primary}.${parsedBase.secondary + 1}.0`;
  const expectedTertiary = `${parsedBase.primary}.${parsedBase.secondary}.${parsedBase.tertiary + 1}`;
  if (bumpKind !== "secondary" && bumpKind !== "tertiary") {
    console.error(
      `ERROR: PRs into develop require a SECONDARY (${expectedSecondary} for features/fixes/user QoL/DB changes) or TERTIARY (${expectedTertiary} for dev QoL/static/hotfixes) version bump, got ${headVersion} (${bumpKind}).`
    );
    process.exit(1);
  }
  console.log(`OK: Valid ${bumpKind.toUpperCase()} bump into develop (${baseVersion} -> ${headVersion}).`);
  process.exit(0);
}

console.log(`OK: Version ${baseVersion} -> ${headVersion} (${bumpKind}) for target ${baseBranch}.`);
