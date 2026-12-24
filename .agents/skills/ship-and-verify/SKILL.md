---
name: ship-and-verify
description: "Commits with Conventional Commits, pushes to a feature branch, opens or updates a PR, and monitors GitHub Actions CI until green."
---

# Ship and Verify on GitHub

Execute these steps in order after completing a feature or fix:

1. **Branch Safety**
   - Run `git branch --show-current`.
   - If on `main` or `develop`, create and switch to a descriptive branch (e.g., `git checkout -b feat/<short-slug>`). **Never push directly to `main` or `develop`.**

2. **Version Bump & Changelog Policy (See `VERSIONING.md`)**
   - Apply the required tier bump before committing:
     - **Primary (`X.0.0`)** (`develop` → `main` stable release): run `npm run version:primary` AND add a matching `vX.0.0` entry to `src/data/changelog.ts` (About page).
     - **Secondary (`0.X.0`)** (features, fixes, user QoL, DB changes, or crash-capable changes into `develop`): run `npm run version:secondary` (resets tertiary to `0`).
     - **Tertiary (`0.0.X`)** (dev QoL, static content/docs, or hotfixes straight into `main` or `develop`): run `npm run version:tertiary`.
   - Verify locally: `BASE_REF=<target> HEAD_REF=<current-branch> BASE_SHA=<target> npm run version:check`.

3. **Local Pre-Flight Checks**
   - Run `npm run lint && npm run typecheck && npm run test`.
   - Fix any local failures before committing.

4. **Commit & Push**
   - Review `git status` and `git diff --stat` to ensure no secrets, `.env` files, or stray artifacts are staged.
   - Stage changes and commit using a Conventional Commit message (`feat:`, `fix:`, `refactor:`, `test:`, `chore:`) with header `<= 100` chars.
   - Push to origin: `git push -u origin HEAD`.

5. **Ensure PR Exists**
   - Check for an open PR: `gh pr view --json url 2>/dev/null`.
   - If none exists, create one targeting `--base develop` (or `--base main` ONLY for hotfixes or `develop` → `main` primary releases) using a Conventional Commit PR title (`<= 100` chars).

6. **Verify GitHub Actions CI**
   - Wait for checks to finish: `gh pr checks --watch` (or `gh run watch --exit-status`).
   - **If all checks pass:** Report the commit hash, PR URL, and green CI status to the user.
   - **If any check fails:**
     1. Inspect the failing logs with `gh run view <run-id> --log-failed`.
     2. Diagnose and fix the root cause locally.
     3. Commit the fix (`fix(ci): ...`), push, and re-run `gh pr checks --watch`.
     4. **Retry cap:** Stop after **2 failed CI fix attempts** and report the exact failing log output to the user for guidance.

7. **Address All Review Comments, Squash Merge ONLY & Verify Post-Merge Green State**
   - Before considering a PR done or ready to merge, inspect all review threads via `gh api graphql` (`reviewThreads`) and address every unresolved comment until `unresolved == 0`.
   - **MANDATORY SQUASH MERGE:** Whenever merging into `main` or `develop`, ALWAYS use `gh pr merge <number> --squash --delete-branch` (never `--merge` or `--rebase`).
   - Ensure the squash commit title passes `npx commitlint`.
   - After merging into `main` or `develop`, monitor the resulting branch workflow runs (including `Auto-Tag Main Releases` on `main`) until green.
