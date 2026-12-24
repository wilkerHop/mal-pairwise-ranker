#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const tier = process.argv[2];
if (tier !== "primary" && tier !== "secondary" && tier !== "tertiary") {
  console.error("Usage: node scripts/bump-version.mjs <primary|secondary|tertiary>");
  process.exit(1);
}

const rootDir = process.cwd();
const pkgPath = path.join(rootDir, "package.json");
const lockPath = path.join(rootDir, "package-lock.json");

const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(String(pkg.version ?? ""));
if (!match) {
  console.error(`Invalid current package.json version: "${pkg.version}"`);
  process.exit(1);
}

const primary = Number(match[1]);
const secondary = Number(match[2]);
const tertiary = Number(match[3]);

let nextVersion;
if (tier === "primary") {
  nextVersion = `${primary + 1}.0.0`;
} else if (tier === "secondary") {
  nextVersion = `${primary}.${secondary + 1}.0`;
} else {
  nextVersion = `${primary}.${secondary}.${tertiary + 1}`;
}

pkg.version = nextVersion;
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");

if (fs.existsSync(lockPath)) {
  const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
  lock.version = nextVersion;
  if (lock.packages && lock.packages[""]) {
    lock.packages[""].version = nextVersion;
  }
  fs.writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`, "utf8");
}

console.log(`Bumped ${tier} version: ${match[0]} -> ${nextVersion} (tag: v${nextVersion})`);
if (tier === "primary") {
  console.log(
    `IMPORTANT: Primary release detected — add a "v${nextVersion}" entry to src/data/changelog.ts before opening the release PR into main.`
  );
}
