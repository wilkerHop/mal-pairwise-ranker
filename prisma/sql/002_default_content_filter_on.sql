-- Idempotent migration for setting User.excludeHentai default to true on existing PostgreSQL databases.
-- Run `npm run db:push` or execute this script against production before deploying this release.
ALTER TABLE "User" ALTER COLUMN "excludeHentai" SET DEFAULT true;
