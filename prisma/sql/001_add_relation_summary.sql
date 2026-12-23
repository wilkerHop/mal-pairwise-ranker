-- Idempotent migration for adding AnimeEntry.relationSummary on existing PostgreSQL databases.
-- Run `npm run db:push` or execute this script against production before deploying this release.
ALTER TABLE "AnimeEntry" ADD COLUMN IF NOT EXISTS "relationSummary" TEXT;
