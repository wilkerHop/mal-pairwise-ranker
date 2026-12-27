-- Idempotent migration for adding ProfileSnapshot table on existing PostgreSQL databases.
-- Run `npm run db:push` or execute this script against production before deploying this release.
CREATE TABLE IF NOT EXISTS "ProfileSnapshot" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "statsJson" JSONB NOT NULL,
  "statsHash" TEXT NOT NULL,
  "changedAreas" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "previousSummary" JSONB,
  "refreshedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "statsUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProfileSnapshot_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ProfileSnapshot_userId_key" ON "ProfileSnapshot"("userId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ProfileSnapshot_userId_fkey'
  ) THEN
    ALTER TABLE "ProfileSnapshot"
      ADD CONSTRAINT "ProfileSnapshot_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
