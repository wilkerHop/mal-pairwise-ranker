import { PrismaClient } from "@prisma/client";
import {
  assertRuntimeDatabaseEnvironment,
  type DatabaseSentinelResult,
} from "@/server/db-guard";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

export const db: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}

export async function verifyDbEnvironment(options?: {
  bypassCache?: boolean;
  allowBootstrap?: boolean;
  requireInitialized?: boolean;
}): Promise<DatabaseSentinelResult> {
  return assertRuntimeDatabaseEnvironment(db, process.env, options);
}
