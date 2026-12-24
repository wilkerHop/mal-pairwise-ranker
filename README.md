# MAL Pairwise Ranker

A zero-cost, full-stack web application that lets MyAnimeList (MAL) users manually sort and rank their scored anime entries through exhaustive pairwise comparisons across independent, dynamically filtered collections.

## Tech Stack
- **Framework:** Next.js (App Router) + React + TypeScript (`strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`)
- **Styling & UI:** Tailwind CSS v4 + shadcn/ui primitives
- **Database & ORM:** Prisma ORM + Supabase (PostgreSQL)
- **Testing:** Vitest (unit/integration with >= 90% coverage on `src/core/`) + Playwright (E2E)
- **CI/CD:** GitHub Actions (Lint, Typecheck, Commitlint, Unit Tests, Build, Playwright E2E with PostgreSQL 16)

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your Supabase PostgreSQL URL, MAL OAuth2 Client ID/Secret, and generated 32-byte hex secrets:
   ```bash
   cp .env.example .env
   openssl rand -hex 32 # use for TOKEN_ENCRYPTION_KEY and SESSION_SECRET
   ```
   > **Security:** Never commit `.env`. It is excluded via `.gitignore`.
3. Push the Prisma schema to your PostgreSQL database:
   ```bash
   npm run db:push
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```

## Quality Checks
- `npm run lint` — ESLint (zero warnings allowed, architecture boundaries enforced)
- `npm run typecheck` — TypeScript strict check
- `npm run test` — Vitest unit/integration tests + coverage on `src/core/`
- `npm run test:e2e` — Playwright end-to-end tests
- `npm run version:check` — Validates Primary/Secondary/Tertiary version bump and changelog rules

## Versioning & Branching Policy
See [`VERSIONING.md`](./VERSIONING.md) for full details.
- **Squash Merge Only (Mandatory):** All PRs into `main` and `develop` MUST be squash merged (`gh pr merge --squash --delete-branch`).
- **Primary (`X.0.0`)** (`npm run version:primary`): Stable production release from `develop` → `main` (resets secondary & tertiary to `0`, requires adding a `vX.0.0` entry to `src/data/changelog.ts`).
- **Secondary (`0.X.0`)** (`npm run version:secondary`): Features, fixes, user QoL, DB changes, or anything that could crash resolved on `develop` (resets tertiary to `0`).
- **Tertiary (`0.0.X`)** (`npm run version:tertiary`): Dev QoL, static content/docs, or hotfixes straight to `main` or `develop`.
- **Main Release Tags:** Every commit on `main` is automatically tagged `v<version>` via GitHub Actions.

## Deploying to Vercel (Zero-Cost Production)
1. **Database (Supabase PostgreSQL):**
   - Push the Prisma schema against the production database before deploying any release with schema changes: `npm run db:push` (or apply the idempotent SQL scripts in `prisma/sql/`).
   - In Vercel Project Settings → Environment Variables, set:
     - `DATABASE_URL` — Supabase **Transaction Pooler** connection string (`port 6543` with `?pgbouncer=true`)
     - `DIRECT_URL` — Supabase **Direct** connection string (`port 5432`)
2. **MyAnimeList OAuth2 App:**
   - At https://myanimelist.net/apiconfig, add your production callback URL: `https://<your-domain>/api/auth/callback/mal`.
   - Set `MAL_CLIENT_ID`, `MAL_CLIENT_SECRET`, `MAL_REDIRECT_URI="https://<your-domain>/api/auth/callback/mal"`, and `NEXT_PUBLIC_APP_URL="https://<your-domain>"` in Vercel.
3. **Security Secrets:**
   - Generate fresh production secrets with `openssl rand -hex 32` for `TOKEN_ENCRYPTION_KEY` and `SESSION_SECRET`.
   - Never set `ENABLE_TEST_AUTH` in production (the test seed endpoint is also automatically disabled on Vercel/HTTPS).
4. **Health Check:** Verify `GET https://<your-domain>/api/health` returns `{"status":"ok",...}` after deployment.
