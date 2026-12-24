# Versioning & Merge Policy

This document is the canonical source of truth for **versioning**, **release tagging**, **About-page changelog updates**, and **merge strategy** in `mal-pairwise-ranker`. It applies equally to **human developers, AI agents, and automated CI/CD tools**.

---

## 1. MANDATORY: Squash Merge ONLY into `main` and `develop`

> **CRITICAL RULE:** Every Pull Request merged into **`main`** or **`develop`** **MUST be squash merged** (`gh pr merge --squash --delete-branch`).

- **NEVER** create merge commits (`--merge`) or rebase-merges (`--rebase`) into `main` or `develop`.
- GitHub repository settings physically enforce squash-only merges (`allow_squash_merge=true`, `allow_merge_commit=false`, `allow_rebase_merge=false`) and use the **PR title** as the squash commit subject (validated by Commitlint in CI).
- **NEVER** push commits directly to `main` or `develop` — always open a PR from a feature/fix/chore/hotfix branch (or `develop` → `main` for stable releases).

---

## 2. Three-Tier Version Scheme (`PRIMARY.SECONDARY.TERTIARY`)

The app version lives in `package.json` (and stays strictly in sync with `package-lock.json` and `APP_VERSION` / `APP_VERSION_TAG` in `src/lib/versioning.ts`).

| Tier | Format | Reset Rule | What Triggers It | Command |
| :--- | :--- | :--- | :--- | :--- |
| **Primary** | `X.0.0` | Resets **secondary** and **tertiary** to `0` | Merging **`develop` → `main`** to publish a new stable, production-ready version. **MUST update `src/data/changelog.ts` (About page changelog).** | `npm run version:primary` |
| **Secondary** | `0.X.0` | Resets **tertiary** to `0` | Resolving a PR into **`develop`** containing **new features, bug fixes, user QoL improvements, database/schema changes, or anything that could crash**. | `npm run version:secondary` |
| **Tertiary** | `0.0.X` | No reset | **Dev QoL, static content/copy/docs tweaks, or hotfixes** merged straight into **`main`** or **`develop`**. | `npm run version:tertiary` |

### Lifecycle Example
```text
develop (0.1.0)
  ├─ PR (new feature)  ──▶ squash into develop ──▶ 0.2.0  (secondary +1, tertiary reset to 0)
  ├─ PR (fix typo)     ──▶ squash into develop ──▶ 0.2.1  (tertiary +1)
  ├─ PR (develop→main) ──▶ squash into main    ──▶ 1.0.0  (primary +1, secondary & tertiary reset to 0; update About changelog; auto-tagged v1.0.0)
  └─ PR (hotfix→main)  ──▶ squash into main    ──▶ 1.0.1  (tertiary +1; auto-tagged v1.0.1)
```

---

## 3. Automated Enforcement & Tagging

1. **Bumping Versions (`scripts/bump-version.mjs`):**
   - Always use `npm run version:primary`, `npm run version:secondary`, or `npm run version:tertiary` so `package.json` and `package-lock.json` stay in lockstep.
2. **CI Policy Gate (`scripts/verify-version-bump.mjs` via `.github/workflows/ci.yml`):**
   - Every PR into `develop` must apply a valid **secondary** (`X.Y+1.0`) or **tertiary** (`X.Y.Z+1`) bump relative to `develop`.
   - Every PR from `develop` → `main` must apply a **primary** (`X+1.0.0`) bump relative to `main` **AND** include a matching `vX.0.0` entry in `src/data/changelog.ts`.
   - Every hotfix PR straight into `main` (from any branch other than `develop`) must apply a **tertiary** (`X.Y.Z+1`) bump relative to `main`.
   - `package-lock.json` version must match `package.json`.
   - Automated `dependabot[bot]` PRs are exempt from the PR bump gate.
3. **Automatic Git Tagging on `main` (`.github/workflows/release-versioning.yml`):**
   - Every commit pushed/squash-merged onto `main` is automatically tagged with an annotated tag `v<package.json.version>` (e.g., `v1.0.0`, `v1.0.1`).
   - The workflow fails if the tag already exists on a different commit, ensuring every `main` commit carries a unique version tag.

---

## 4. About Page Changelog Rule

- The Changelog displayed on `/about` (`src/data/changelog.ts`) **MUST be updated on every Primary (`X.0.0`) release** before merging `develop` → `main`.
- Add a new `ChangelogRelease` object at the **top** of `APP_CHANGELOG` with `version: "vX.0.0"`, summarizing all features, improvements, fixes, and security updates accumulated since the previous primary release.
- Secondary and tertiary PRs do **not** require a changelog entry (though the Hero badge on `/about` automatically reflects `APP_VERSION_TAG` from `package.json`).
