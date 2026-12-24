# AGENTS.md — MAL Pairwise Ranker

## 1. Product Requirements (Source of Truth)
Build a zero-cost, full-stack web application that lets a MyAnimeList (MAL) user manually sort and rank their scored anime entries through pairwise comparisons.

### Core Functional Requirements
1. **MAL Authentication & Sync ("Connect to MAL")**
   - Users log in via a **"Connect to MAL"** button using MAL API v2 OAuth2 PKCE (`code_challenge_method=plain`).
   - Sync all scored anime entries (`score > 0`) with: poster image, Japanese title, English title (fallback to main title), released season (`Winter`/`Spring`/`Summer`/`Fall` + `Year`), studios, genres, and MAL score.
2. **Relative Collections (Many Independent Ranked Lists)**
   - Users can create unlimited **Collections** using dynamic filters—for example:
     - All entries rated `7`
     - All entries rated `6` from studio `Madhouse`
     - All entries rated `8` with genre/tag `Sci-Fi`
   - Every collection maintains its **own isolated ranking state and rank score** per entry. Sorting an anime in one collection must never mutate its rank in another collection.
3. **Manual Pairwise Sorting Loop**
   - Present two anime cards side-by-side showing:
     - Anime poster
     - Japanese name (`titleJa`)
     - English name (`titleEn`)
     - Released season (`Winter/Spring/Summer/Fall YYYY`)
   - The user picks a winner (click or keyboard `←` / `→`, `Z` to undo).
   - Default mode runs through an **exhaustive all-pairs loop** until every possible combination ($\frac{N(N-1)}{2}$) in the collection is exhausted, updating the collection-specific ranking property on every choice.
   - Persist session state after every swap so the user can pause and resume at any time.

---

## 2. Tech Stack & Zero-Cost Constraints
- **Framework:** Next.js (App Router) + React + TypeScript
- **Styling & UI:** Tailwind CSS + shadcn/ui
- **Database & ORM:** Prisma ORM + Supabase (PostgreSQL) — free tier only
- **Testing:** Vitest (unit/integration) + Playwright (E2E)
- **Hosting & CI/CD:** Vercel (Hobby) + GitHub Actions
- **Cost Rule:** Never introduce paid third-party services, paid auth providers, or paid APIs.

---

## 3. Architecture & Coding Standards
- **Strict TypeScript:** `strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`. **Zero `any` types** and no `@ts-ignore`.
- **Clean Boundaries:**
  - `src/core/sorting/` — Pure TypeScript sorting engine. **Zero** imports from React, Next.js, or Prisma.
  - `src/lib/mal/` — MAL OAuth2 PKCE client, token encryption, and paginated list fetcher.
  - `src/server/` — Prisma queries, collection filter engine, and Server Actions / Route Handlers.
  - `src/components/` — Presentational UI and shadcn/ui components.
- **Validation:** Validate all external API payloads (MAL API) and environment variables with `zod`.
- **Security:** Encrypt MAL `accessToken` and `refreshToken` at rest (AES-256-GCM) and use HTTP-only, `SameSite=Lax` session cookies.

---

## 4. Agent Skills
Before implementing domain features, load and follow the corresponding skill file in `.agents/skills/`:
- `.agents/skills/mal-api-oauth/SKILL.md` — MAL OAuth2 PKCE & data sync rules
- `.agents/skills/pairwise-sorting/SKILL.md` — Exhaustive pairwise engine & state serialization
- `.agents/skills/collections-prisma/SKILL.md` — Prisma schema, isolated rankings, & filter builder
- `.agents/skills/ship-and-verify/SKILL.md` — Conventional commits, PR creation, and CI monitoring

---

## 5. Git, Versioning, PR & Human Review Workflow
- **Branching & Squash-Only Merges (MANDATORY):**
  - Default integration branch is **`develop`**; production branch is **`main`**. Never push directly to `main` or `develop`.
  - **EVERY merge into `main` and `develop` MUST be SQUASH MERGED** (`gh pr merge --squash --delete-branch`). Never create merge commits or rebase-merges into `main` or `develop`.
- **Versioning Policy (Primary / Secondary / Tertiary — see `VERSIONING.md`):**
  - **Primary (`X.0.0`)** via `npm run version:primary`: Merging `develop` → `main` for a new stable release. Resets secondary and tertiary to `0`, **MUST** add a `vX.0.0` entry to `src/data/changelog.ts` (About page), and is auto-tagged `vX.0.0` on `main`.
  - **Secondary (`0.X.0`)** via `npm run version:secondary`: Resolving a PR on `develop` with features, fixes, user QoL, DB changes, or anything that could crash. Resets tertiary to `0`.
  - **Tertiary (`0.0.X`)** via `npm run version:tertiary`: Dev QoL, static content/docs, or hotfixes straight into `main` or `develop`.
  - **Main Tagging:** Every commit on `main` must carry an annotated tag `v<package.json.version>` (automated by `.github/workflows/release-versioning.yml`).
- **Commits:** Strictly follow **Conventional Commits** (`feat:`, `fix:`, `chore:`, `test:`, `docs:`, `refactor:`) with headers `<= 100` chars.
- **Small Vertical Slices:** Implement one phase/issue per commit/PR. Never bundle unrelated refactors.
- **Definition of Done (Required before pushing/opening a PR):**
  1. Version bumped with `npm run version:<primary|secondary|tertiary>` and `npm run version:check` passes.
  2. `npm run lint` passes with zero warnings.
  3. `npm run typecheck` (`tsc --noEmit`) passes.
  4. `npm run test` (Vitest) passes with >= 90% coverage on `src/core/`.
  5. `npm run test:e2e` (Playwright) passes for affected flows.
  6. PR description includes: summary of changes, version tier selected, screenshots/notes for UI changes, and any new env vars.
- **Human Review Gate:** Wait for CI and human review before releasing to production.

---

## 6. Phased Roadmap
- **Phase 1:** Repo scaffold (Next.js, Tailwind, shadcn/ui, Prisma, Vitest, Playwright, Commitlint, GitHub Actions).
- **Phase 2:** Pure TypeScript pairwise sorting engine (`src/core/sorting/`) + full Vitest suite.
- **Phase 3:** "Connect to MAL" OAuth2 PKCE flow + encrypted token storage + anime list sync.
- **Phase 4:** Dynamic Collection builder (score, studio, genre/tag, season filters) + isolated `CollectionItem` persistence.
- **Phase 5:** Pairwise Comparison Card UI (poster, JP/EN titles, season/year, keyboard shortcuts, undo, progress bar) + final ranked list view.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
