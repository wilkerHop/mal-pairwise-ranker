import { Prisma } from "@prisma/client";
import {
  assertEnvironmentIsolation,
  type AppEnvironment,
  type EnvLike,
} from "@/lib/env/isolation";

export const ENVIRONMENT_GUARD_SINGLETON_ID = "singleton" as const;

export interface EnvironmentGuardRow {
  id: string;
  environment: string;
  schemaName: string;
}

export interface EnvironmentGuardDbLike {
  environmentGuard: {
    findUnique(args: {
      where: { id: string };
      select: { id: true; environment: true; schemaName: true };
    }): Promise<EnvironmentGuardRow | null>;
    upsert(args: {
      where: { id: string };
      create: { id: string; environment: string; schemaName: string };
      update: Record<string, never>;
      select: { id: true; environment: true; schemaName: true };
    }): Promise<EnvironmentGuardRow>;
  };
  user: {
    count(): Promise<number>;
  };
}

export class EnvironmentContaminationError extends Error {
  readonly expectedEnvironment: AppEnvironment;
  readonly actualEnvironment: string | null;
  readonly schemaName: string;

  constructor(
    message: string,
    params: {
      expectedEnvironment: AppEnvironment;
      actualEnvironment: string | null;
      schemaName: string;
    }
  ) {
    super(message);
    this.name = "EnvironmentContaminationError";
    this.expectedEnvironment = params.expectedEnvironment;
    this.actualEnvironment = params.actualEnvironment;
    this.schemaName = params.schemaName;
  }
}

export type SentinelStatus = "matched" | "bootstrapped" | "uninitialized" | "table_missing";

export interface DatabaseSentinelResult {
  verified: boolean;
  status: SentinelStatus;
  expectedEnvironment: AppEnvironment;
  actualEnvironment: string | null;
  schemaName: string;
}

function isMissingTableError(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    return err.code === "P2021";
  }
  if (typeof err === "object" && err !== null && "code" in err) {
    return (err as { code?: unknown }).code === "P2021";
  }
  return false;
}

export async function verifyDatabaseEnvironmentSentinel(
  client: EnvironmentGuardDbLike,
  options: {
    expectedEnvironment: AppEnvironment;
    schemaName: string;
    isLocal: boolean;
    allowBootstrap: boolean;
    requireInitialized: boolean;
  }
): Promise<DatabaseSentinelResult> {
  let row: EnvironmentGuardRow | null;
  try {
    row = await client.environmentGuard.findUnique({
      where: { id: ENVIRONMENT_GUARD_SINGLETON_ID },
      select: { id: true, environment: true, schemaName: true },
    });
  } catch (err) {
    if (isMissingTableError(err)) {
      if (options.requireInitialized) {
        throw new EnvironmentContaminationError(
          `EnvironmentGuard table is missing in schema "${options.schemaName}". Run "npm run db:prepare" (non-prod) or apply prisma/sql/003_add_environment_guard.sql (production).`,
          {
            expectedEnvironment: options.expectedEnvironment,
            actualEnvironment: null,
            schemaName: options.schemaName,
          }
        );
      }
      return {
        verified: false,
        status: "table_missing",
        expectedEnvironment: options.expectedEnvironment,
        actualEnvironment: null,
        schemaName: options.schemaName,
      };
    }
    throw err;
  }

  if (row) {
    const actualEnv = row.environment.trim().toLowerCase();
    if (actualEnv !== options.expectedEnvironment) {
      throw new EnvironmentContaminationError(
        `Database environment contamination blocked: connected schema "${options.schemaName}" is stamped as "${actualEnv}", but current runtime environment is "${options.expectedEnvironment}".`,
        {
          expectedEnvironment: options.expectedEnvironment,
          actualEnvironment: actualEnv,
          schemaName: options.schemaName,
        }
      );
    }

    return {
      verified: true,
      status: "matched",
      expectedEnvironment: options.expectedEnvironment,
      actualEnvironment: actualEnv,
      schemaName: row.schemaName,
    };
  }

  // No EnvironmentGuard row exists yet.
  // Safety check: refuse to auto-stamp a non-production environment onto an unstamped remote DB
  // that already contains User records (protects unstamped production databases from accidental mutation).
  if (options.allowBootstrap) {
    if (!options.isLocal && options.expectedEnvironment !== "production") {
      let existingUsers = 0;
      try {
        existingUsers = await client.user.count();
      } catch (err) {
        if (!isMissingTableError(err)) {
          throw err;
        }
      }
      if (existingUsers > 0) {
        throw new EnvironmentContaminationError(
          `Refusing to stamp "${options.expectedEnvironment}" onto an unstamped remote database (schema "${options.schemaName}") that already contains ${existingUsers} existing user(s). It may be an unstamped production database.`,
          {
            expectedEnvironment: options.expectedEnvironment,
            actualEnvironment: null,
            schemaName: options.schemaName,
          }
        );
      }
    }

    const stamped = await client.environmentGuard.upsert({
      where: { id: ENVIRONMENT_GUARD_SINGLETON_ID },
      create: {
        id: ENVIRONMENT_GUARD_SINGLETON_ID,
        environment: options.expectedEnvironment,
        schemaName: options.schemaName,
      },
      update: {},
      select: { id: true, environment: true, schemaName: true },
    });

    const stampedEnv = stamped.environment.trim().toLowerCase();
    if (stampedEnv !== options.expectedEnvironment) {
      throw new EnvironmentContaminationError(
        `Database environment contamination blocked during bootstrap: connected schema "${options.schemaName}" is stamped as "${stampedEnv}", but current runtime environment is "${options.expectedEnvironment}".`,
        {
          expectedEnvironment: options.expectedEnvironment,
          actualEnvironment: stampedEnv,
          schemaName: options.schemaName,
        }
      );
    }

    return {
      verified: true,
      status: "bootstrapped",
      expectedEnvironment: options.expectedEnvironment,
      actualEnvironment: stampedEnv,
      schemaName: stamped.schemaName,
    };
  }

  if (options.requireInitialized) {
    throw new EnvironmentContaminationError(
      `EnvironmentGuard sentinel is not initialized in schema "${options.schemaName}".`,
      {
        expectedEnvironment: options.expectedEnvironment,
        actualEnvironment: null,
        schemaName: options.schemaName,
      }
    );
  }

  return {
    verified: false,
    status: "uninitialized",
    expectedEnvironment: options.expectedEnvironment,
    actualEnvironment: null,
    schemaName: options.schemaName,
  };
}

let cachedSentinelResult: DatabaseSentinelResult | null = null;
let cachedSentinelKey: string | null = null;

export async function assertRuntimeDatabaseEnvironment(
  client: EnvironmentGuardDbLike,
  env: EnvLike = process.env,
  options?: { bypassCache?: boolean; allowBootstrap?: boolean; requireInitialized?: boolean }
): Promise<DatabaseSentinelResult> {
  const { environment, databaseTarget } = assertEnvironmentIsolation(env);
  const cacheKey = `${environment}:${databaseTarget.fingerprint}`;

  if (!options?.bypassCache && cachedSentinelResult && cachedSentinelKey === cacheKey) {
    return cachedSentinelResult;
  }

  const result = await verifyDatabaseEnvironmentSentinel(client, {
    expectedEnvironment: environment,
    schemaName: databaseTarget.schema,
    isLocal: databaseTarget.isLocal,
    allowBootstrap: options?.allowBootstrap ?? false,
    requireInitialized: options?.requireInitialized ?? false,
  });

  if (result.verified) {
    cachedSentinelResult = result;
    cachedSentinelKey = cacheKey;
  }

  return result;
}

export function resetRuntimeDatabaseEnvironmentCache(): void {
  cachedSentinelResult = null;
  cachedSentinelKey = null;
}
