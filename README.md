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
