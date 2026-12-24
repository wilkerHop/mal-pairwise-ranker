---
trigger: always_on
description: "Enforce Primary/Secondary/Tertiary versioning, About-page changelog updates on primary releases, main tagging, and MANDATORY squash merges into main and develop."
---

# Versioning & Squash-Merge Policy (MANDATORY)

Every developer, AI agent, and automation working in this repository MUST follow `VERSIONING.md` without exception:

## 1. Squash Merge ONLY into `main` and `develop`
- **ALWAYS squash merge** Pull Requests into `main` and `develop` (`gh pr merge --squash --delete-branch`).
- **NEVER** create merge commits (`--merge`) or rebase-merges (`--rebase`) into `main` or `develop`.
- **NEVER** push directly to `main` or `develop`. All work happens on short-lived branches merged via PR.
- Keep the PR title compliant with Conventional Commits (`<= 100` chars), because GitHub uses the PR title as the squash commit message on `main` and `develop`.

## 2. Three-Tier Version Bumping (`package.json` + `package-lock.json`)
Before opening or updating a PR, bump the version using the repo scripts (never edit `package.json` alone):
- **Primary (`X.0.0`)** — `npm run version:primary`
  - **When:** Merging `develop` → `main` for a new stable production-ready release.
  - **Reset rule:** Resets **both** secondary and tertiary to `0` (`0.2.1` → `1.0.0`).
  - **Changelog rule (REQUIRED):** Add a matching `vX.0.0` release entry at the top of `src/data/changelog.ts` for the `/about` page.
- **Secondary (`0.X.0`)** — `npm run version:secondary`
  - **When:** Any PR targeting `develop` with new features, bug fixes, user QoL changes, database/schema changes, or anything that could crash.
  - **Reset rule:** Resets **tertiary** to `0` (`0.2.1` → `0.3.0`).
- **Tertiary (`0.0.X`)** — `npm run version:tertiary`
  - **When:** Dev QoL, static content/copy/docs updates, or hotfixes merged straight into `main` or `develop` (`0.2.1` → `0.2.2`, or `1.0.0` → `1.0.1`).

## 3. Main Commit Tagging
- Every commit on `main` MUST be tagged with its current version (`vX.Y.Z`).
- `.github/workflows/release-versioning.yml` automatically creates and pushes annotated tag `v<version>` on every push to `main`. Verify the workflow succeeds after merging to `main`.
