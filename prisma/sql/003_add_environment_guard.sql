-- Idempotent migration for adding the EnvironmentGuard sentinel table on existing PostgreSQL databases.
-- Ensures production, preview, development, and test databases remain strictly isolated and uncontaminated.
CREATE TABLE IF NOT EXISTS "EnvironmentGuard" (
  "id" TEXT NOT NULL DEFAULT 'singleton',
  "environment" TEXT NOT NULL,
  "schemaName" TEXT NOT NULL DEFAULT 'public',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EnvironmentGuard_pkey" PRIMARY KEY ("id")
);

-- Stamp existing production databases as "production" without overwriting an existing stamp.
-- For preview/development databases, run `npm run db:prepare` instead of executing this production stamp.
INSERT INTO "EnvironmentGuard" ("id", "environment", "schemaName", "createdAt", "updatedAt")
VALUES ('singleton', 'production', 'public', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
