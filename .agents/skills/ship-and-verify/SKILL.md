---
name: ship-and-verify
description: "Commits with Conventional Commits, pushes to a feature branch, opens or updates a PR, and monitors GitHub Actions CI until green."
---

# Ship and Verify on GitHub

Execute these steps in order after completing a feature or fix:

1. **Branch Safety**
   - Run `git branch --show-current`.
   - If on `main`, create and switch to a descriptive branch (e.g., `git checkout -b feat/<short-slug>`). Never push directly to `main`.

2. **Local Pre-Flight Checks**
   - Run `npm run lint && npm run typecheck && npm run test`.
   - Fix any local failures before committing.

3. **Commit & Push**
   - Review `git status` and `git diff --stat` to ensure no secrets, `.env` files, or stray artifacts are staged.
   - Stage changes and commit using a Conventional Commit message (`feat:`, `fix:`, `refactor:`, `test:`, `chore:`).
   - Push to origin: `git push -u origin HEAD`.

4. **Ensure PR Exists**
   - Check for an open PR: `gh pr view --json url 2>/dev/null`.
   - If none exists, create one: `gh pr create --fill` (or with a concise summary and checklist).

5. **Verify GitHub Actions CI**
   - Wait for checks to finish: `gh pr checks --watch` (or `gh run watch --exit-status`).
   - **If all checks pass:** Report the commit hash, PR URL, and green CI status to the user.
   - **If any check fails:**
     1. Inspect the failing logs with `gh run view <run-id> --log-failed`.
     2. Diagnose and fix the root cause locally.
     3. Commit the fix (`fix(ci): ...`), push, and re-run `gh pr checks --watch`.
     4. **Retry cap:** Stop after **2 failed CI fix attempts** and report the exact failing log output to the user for guidance.

6. **Address All Review Comments & Verify Post-Merge Green State**
   - Before considering a PR done or ready to merge, inspect all review threads via `gh api graphql` (`reviewThreads`) and address every unresolved comment until `unresolved == 0`.
   - When merging a PR into `main`, ensure the squash commit title passes `npx commitlint` and monitor the resulting `main` workflow run until green.
