/**
 * Strict, fail-closed environment & PostgreSQL database isolation policy.
 *
 * Ensures production, preview, development, and test environments ALWAYS run
 * against distinct, uncontaminated database states (separate PostgreSQL databases
 * or isolated PostgreSQL schemas) and never leak dev/test flags or credentials
 * across environment boundaries.
 */

export const APP_ENVIRONMENTS = ["production", "preview", "development", "test"] as const;
export type AppEnvironment = (typeof APP_ENVIRONMENTS)[number];

export interface EnvLike {
  APP_ENV?: string;
  DATABASE_ENV?: string;
  DATABASE_URL?: string;
  DIRECT_URL?: string;
  PRODUCTION_DATABASE_FINGERPRINT?: string;
  PRODUCTION_SUPABASE_PROJECT_REF?: string;
  PRODUCTION_DATABASE_HOST?: string;
  VERCEL?: string;
  VERCEL_ENV?: string;
  VERCEL_URL?: string;
  NODE_ENV?: string;
  CI?: string;
  ENABLE_TEST_AUTH?: string;
  ENABLE_PREVIEW_DEV_AUTH?: string;
  RAILWAY_ENVIRONMENT?: string;
  RENDER?: string;
  FLY_APP_NAME?: string;
  NEXT_PUBLIC_APP_URL?: string;
  MAL_REDIRECT_URI?: string;
  MAL_CLIENT_ID?: string;
  MAL_CLIENT_SECRET?: string;
  TOKEN_ENCRYPTION_KEY?: string;
  SESSION_SECRET?: string;
}

export interface DatabaseTarget {
  host: string;
  port: number;
  database: string;
  schema: string;
  supabaseProjectRef: string | null;
  logicalHost: string;
  fingerprint: string;
  isLocal: boolean;
}

export interface EnvironmentViolation {
  code: string;
  message: string;
  remediation: string;
}

export type EnvironmentIsolationReport =
  | {
      ok: true;
      environment: AppEnvironment;
      databaseTarget: DatabaseTarget;
      directTarget: DatabaseTarget | null;
      violations: [];
    }
  | {
      ok: false;
      environment: AppEnvironment | null;
      databaseTarget: DatabaseTarget | null;
      directTarget: DatabaseTarget | null;
      violations: EnvironmentViolation[];
    };

export class EnvironmentIsolationError extends Error {
  readonly environment: AppEnvironment | null;
  readonly violations: readonly EnvironmentViolation[];

  constructor(
    message: string,
    environment: AppEnvironment | null,
    violations: readonly EnvironmentViolation[]
  ) {
    super(message);
    this.name = "EnvironmentIsolationError";
    this.environment = environment;
    this.violations = violations;
  }
}

const VALID_PG_SCHEMA_RE = /^[a-z_][a-z0-9_]{0,62}$/;
const SUPABASE_DIRECT_HOST_RE = /^db\.([a-z0-9-]+)\.supabase\.co$/i;
const SUPABASE_POOLER_HOST_RE = /\.pooler\.supabase\.com$/i;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "postgres"]);
const BLOCKED_PRODUCTION_HOSTS = new Set(["mal-pairwise-ranker.vercel.app"]);
const NON_PROD_SCHEMA_NAMES = new Set(["preview", "dev", "development", "staging", "test", "e2e"]);
const NON_PROD_SCHEMA_PREFIXES = ["preview_", "pr_", "dev_", "development_", "staging_", "test_", "e2e_"];
const NON_PROD_DB_TOKENS = ["test", "dev", "preview", "staging"];
const PLACEHOLDER_SECRET_MARKERS = [
  "ci_test_",
  "your_mal_client_",
  "replace_with_",
  "0000000000000000000000000000000000000000000000000000000000000000",
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
];

function isAppEnvironment(value: string): value is AppEnvironment {
  return (APP_ENVIRONMENTS as readonly string[]).includes(value);
}

function normalizeHost(raw: string | null | undefined): string {
  if (!raw) {
    return "";
  }
  const trimmed = raw.trim().toLowerCase();
  const withoutProtocol = trimmed.replace(/^https?:\/\//, "");
  const hostOnly = withoutProtocol.split("/")[0] ?? "";
  return hostOnly.split(":")[0] ?? "";
}

function isLocalUrl(raw: string | undefined): boolean {
  const host = normalizeHost(raw);
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

function isNonProductionSchema(schema: string): boolean {
  if (NON_PROD_SCHEMA_NAMES.has(schema)) {
    return true;
  }
  return NON_PROD_SCHEMA_PREFIXES.some((prefix) => schema.startsWith(prefix));
}

function isTestDatabaseTarget(target: DatabaseTarget): boolean {
  if (target.isLocal) {
    return true;
  }
  const dbLower = target.database.toLowerCase();
  if (dbLower.includes("test") || dbLower.includes("e2e")) {
    return true;
  }
  return (
    target.schema === "test" ||
    target.schema === "e2e" ||
    target.schema.startsWith("test_") ||
    target.schema.startsWith("e2e_")
  );
}

export function isValidPostgresSchemaName(schema: string): boolean {
  return VALID_PG_SCHEMA_RE.test(schema);
}

export function parsePostgresTarget(rawUrl: string | undefined): DatabaseTarget | null {
  if (!rawUrl || !rawUrl.trim()) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!host) {
    return null;
  }

  const port = parsed.port ? Number(parsed.port) : 5432;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    return null;
  }

  const rawPath = parsed.pathname.replace(/^\/+/, "");
  const database = decodeURIComponent(rawPath.split("/")[0] ?? "") || "postgres";
  const schemaParam = parsed.searchParams.get("schema");
  const schema = (schemaParam ? schemaParam.trim().toLowerCase() : "public") || "public";

  let supabaseProjectRef: string | null = null;
  const directMatch = SUPABASE_DIRECT_HOST_RE.exec(host);
  if (directMatch?.[1]) {
    supabaseProjectRef = directMatch[1].toLowerCase();
  } else if (SUPABASE_POOLER_HOST_RE.test(host) && parsed.username) {
    const decodedUser = decodeURIComponent(parsed.username);
    const dotIndex = decodedUser.indexOf(".");
    if (dotIndex > 0 && dotIndex < decodedUser.length - 1) {
      supabaseProjectRef = decodedUser.slice(dotIndex + 1).toLowerCase();
    }
  }

  const logicalHost = supabaseProjectRef ? `supabase:${supabaseProjectRef}` : host;
  const isLocal = LOCAL_HOSTS.has(host) || host.endsWith(".local");
  const fingerprint = `${logicalHost}/${database}?schema=${schema}`;

  return {
    host,
    port,
    database,
    schema,
    supabaseProjectRef,
    logicalHost,
    fingerprint,
    isLocal,
  };
}

export function resolveAppEnvironment(env: EnvLike = process.env): AppEnvironment {
  const rawAppEnv = env.APP_ENV?.trim().toLowerCase();
  const isVercel = env.VERCEL === "1";
  const rawVercelEnv = env.VERCEL_ENV?.trim().toLowerCase();

  if (isVercel) {
    if (
      rawVercelEnv !== "production" &&
      rawVercelEnv !== "preview" &&
      rawVercelEnv !== "development"
    ) {
      throw new EnvironmentIsolationError(
        `Invalid VERCEL_ENV="${env.VERCEL_ENV ?? ""}" while VERCEL=1.`,
        null,
        [
          {
            code: "INVALID_VERCEL_ENV",
            message: `VERCEL=1 requires VERCEL_ENV to be "production", "preview", or "development".`,
            remediation: "Ensure Vercel injects a valid VERCEL_ENV before running builds or requests.",
          },
        ]
      );
    }
  }

  if (rawAppEnv) {
    if (!isAppEnvironment(rawAppEnv)) {
      throw new EnvironmentIsolationError(
        `Invalid APP_ENV="${env.APP_ENV ?? ""}". Expected one of: ${APP_ENVIRONMENTS.join(", ")}.`,
        null,
        [
          {
            code: "INVALID_APP_ENV",
            message: `APP_ENV must be one of ${APP_ENVIRONMENTS.join(", ")}, got "${env.APP_ENV ?? ""}".`,
            remediation: "Set APP_ENV to production, preview, development, or test.",
          },
        ]
      );
    }

    if (isVercel && rawVercelEnv === "production" && rawAppEnv !== "production") {
      throw new EnvironmentIsolationError(
        `Conflicting environment configuration: VERCEL_ENV=production cannot be overridden by APP_ENV=${rawAppEnv}.`,
        "production",
        [
          {
            code: "APP_ENV_VERCEL_MISMATCH",
            message: `VERCEL_ENV is "production" but APP_ENV is "${rawAppEnv}".`,
            remediation: 'Remove APP_ENV override or set APP_ENV="production" in Vercel Production.',
          },
        ]
      );
    }

    if (isVercel && rawVercelEnv === "preview" && rawAppEnv === "production") {
      throw new EnvironmentIsolationError(
        'Conflicting environment configuration: VERCEL_ENV=preview cannot impersonate APP_ENV="production".',
        "preview",
        [
          {
            code: "APP_ENV_VERCEL_MISMATCH",
            message: 'VERCEL_ENV is "preview" but APP_ENV is "production".',
            remediation: 'Set APP_ENV="preview" (or unset APP_ENV) in Vercel Preview.',
          },
        ]
      );
    }

    return rawAppEnv;
  }

  if (isVercel && rawVercelEnv && isAppEnvironment(rawVercelEnv)) {
    return rawVercelEnv;
  }

  if (env.NODE_ENV === "test" || env.ENABLE_TEST_AUTH === "true") {
    return "test";
  }

  if (env.NODE_ENV === "production") {
    const target = parsePostgresTarget(env.DATABASE_URL);
    if (env.CI === "true" && target && isTestDatabaseTarget(target)) {
      return "test";
    }
    if (target?.isLocal && isLocalUrl(env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000")) {
      return "development";
    }
    return "production";
  }

  return "development";
}

function matchesProductionReference(target: DatabaseTarget, env: EnvLike): boolean {
  const prodFingerprint = env.PRODUCTION_DATABASE_FINGERPRINT?.trim().toLowerCase();
  if (prodFingerprint && target.fingerprint.toLowerCase() === prodFingerprint) {
    return true;
  }

  const prodRef = env.PRODUCTION_SUPABASE_PROJECT_REF?.trim().toLowerCase();
  if (prodRef && target.supabaseProjectRef === prodRef && target.schema === "public") {
    return true;
  }

  const prodHost = normalizeHost(env.PRODUCTION_DATABASE_HOST);
  if (prodHost && target.host === prodHost && target.schema === "public") {
    return true;
  }

  return false;
}

function hasPlaceholderSecret(value: string | undefined): boolean {
  if (!value) {
    return false;
  }
  const lower = value.trim().toLowerCase();
  return PLACEHOLDER_SECRET_MARKERS.some((marker) => lower.includes(marker));
}

export function validateEnvironmentIsolation(env: EnvLike = process.env): EnvironmentIsolationReport {
  let environment: AppEnvironment;
  try {
    environment = resolveAppEnvironment(env);
  } catch (err) {
    if (err instanceof EnvironmentIsolationError) {
      return {
        ok: false,
        environment: err.environment,
        databaseTarget: null,
        directTarget: null,
        violations: [...err.violations],
      };
    }
    throw err;
  }

  const violations: EnvironmentViolation[] = [];
  const databaseTarget = parsePostgresTarget(env.DATABASE_URL);
  const directTarget = env.DIRECT_URL?.trim() ? parsePostgresTarget(env.DIRECT_URL) : null;

  if (!databaseTarget) {
    violations.push({
      code: "INVALID_DATABASE_URL",
      message: "DATABASE_URL is missing or not a valid PostgreSQL connection string.",
      remediation: "Set DATABASE_URL to a valid postgresql:// connection string for this environment.",
    });
  } else if (!isValidPostgresSchemaName(databaseTarget.schema)) {
    violations.push({
      code: "INVALID_DATABASE_SCHEMA",
      message: `DATABASE_URL schema "${databaseTarget.schema}" is not a valid PostgreSQL identifier.`,
      remediation: "Use a lowercase alphanumeric/underscore schema name such as public, preview, or development.",
    });
  }

  if (env.DIRECT_URL?.trim()) {
    if (!directTarget) {
      violations.push({
        code: "INVALID_DIRECT_URL",
        message: "DIRECT_URL is not a valid PostgreSQL connection string.",
        remediation: "Set DIRECT_URL to the matching direct postgresql:// connection string.",
      });
    } else if (!isValidPostgresSchemaName(directTarget.schema)) {
      violations.push({
        code: "INVALID_DIRECT_SCHEMA",
        message: `DIRECT_URL schema "${directTarget.schema}" is not a valid PostgreSQL identifier.`,
        remediation: "Use a valid lowercase PostgreSQL schema name matching DATABASE_URL.",
      });
    } else if (databaseTarget && databaseTarget.fingerprint !== directTarget.fingerprint) {
      violations.push({
        code: "DATABASE_DIRECT_URL_MISMATCH",
        message: `DATABASE_URL (${databaseTarget.fingerprint}) and DIRECT_URL (${directTarget.fingerprint}) point to different databases or schemas.`,
        remediation:
          "Ensure DATABASE_URL (pooler) and DIRECT_URL (direct) target the exact same database project, database name, and ?schema= value.",
      });
    }
  }

  const rawDbEnv = env.DATABASE_ENV?.trim().toLowerCase();
  if (rawDbEnv) {
    if (!isAppEnvironment(rawDbEnv)) {
      violations.push({
        code: "INVALID_DATABASE_ENV",
        message: `DATABASE_ENV="${env.DATABASE_ENV ?? ""}" is invalid. Expected one of: ${APP_ENVIRONMENTS.join(", ")}.`,
        remediation: `Set DATABASE_ENV="${environment}" to match the active environment.`,
      });
    } else if (rawDbEnv !== environment) {
      violations.push({
        code: "DATABASE_ENV_MISMATCH",
        message: `DATABASE_ENV is "${rawDbEnv}", but active runtime environment is "${environment}".`,
        remediation: `Use a dedicated ${environment} database and set DATABASE_ENV="${environment}" (or omit DATABASE_ENV when using an isolated ?schema=${environment}).`,
      });
    }
  }

  if (environment === "production") {
    if (env.ENABLE_TEST_AUTH === "true") {
      violations.push({
        code: "PROD_TEST_AUTH_ENABLED",
        message: "ENABLE_TEST_AUTH must never be enabled in production.",
        remediation: "Remove ENABLE_TEST_AUTH from Vercel Production environment variables.",
      });
    }

    if (env.ENABLE_PREVIEW_DEV_AUTH === "true") {
      violations.push({
        code: "PROD_PREVIEW_AUTH_ENABLED",
        message: "ENABLE_PREVIEW_DEV_AUTH must never be enabled in production.",
        remediation: "Remove ENABLE_PREVIEW_DEV_AUTH from Vercel Production environment variables.",
      });
    }

    if (databaseTarget) {
      if (databaseTarget.isLocal) {
        violations.push({
          code: "PROD_LOCAL_DATABASE",
          message: `Production cannot connect to a local database host (${databaseTarget.host}).`,
          remediation: "Configure a managed production PostgreSQL/Supabase DATABASE_URL.",
        });
      }

      const dbLower = databaseTarget.database.toLowerCase();
      if (NON_PROD_DB_TOKENS.some((token) => dbLower.includes(token))) {
        violations.push({
          code: "PROD_NON_PROD_DATABASE_NAME",
          message: `Production DATABASE_URL targets a non-production database name ("${databaseTarget.database}").`,
          remediation: "Point production DATABASE_URL to the dedicated production database.",
        });
      }

      if (isNonProductionSchema(databaseTarget.schema)) {
        violations.push({
          code: "PROD_NON_PROD_SCHEMA",
          message: `Production DATABASE_URL targets non-production schema "${databaseTarget.schema}".`,
          remediation: 'Use schema "public" (or a dedicated production schema) in production.',
        });
      }
    }

    for (const [key, value] of [
      ["NEXT_PUBLIC_APP_URL", env.NEXT_PUBLIC_APP_URL],
      ["MAL_REDIRECT_URI", env.MAL_REDIRECT_URI],
    ] as const) {
      if (value && (!value.startsWith("https://") || isLocalUrl(value))) {
        violations.push({
          code: "PROD_INSECURE_URL",
          message: `${key} must be a non-local https:// URL in production.`,
          remediation: `Set ${key} to your production https:// domain.`,
        });
      }
    }

    for (const [key, value] of [
      ["MAL_CLIENT_ID", env.MAL_CLIENT_ID],
      ["MAL_CLIENT_SECRET", env.MAL_CLIENT_SECRET],
      ["TOKEN_ENCRYPTION_KEY", env.TOKEN_ENCRYPTION_KEY],
      ["SESSION_SECRET", env.SESSION_SECRET],
    ] as const) {
      if (hasPlaceholderSecret(value)) {
        violations.push({
          code: "PROD_PLACEHOLDER_SECRET",
          message: `${key} contains a placeholder or CI test value in production.`,
          remediation: `Rotate ${key} to a fresh production secret (openssl rand -hex 32).`,
        });
      }
    }
  }

  if (environment === "preview") {
    if (env.ENABLE_TEST_AUTH === "true") {
      violations.push({
        code: "PREVIEW_TEST_AUTH_ENABLED",
        message: "ENABLE_TEST_AUTH must not be enabled in Vercel Preview deployments.",
        remediation: "Remove ENABLE_TEST_AUTH from Preview environment variables; use Preview Developer Mode instead.",
      });
    }

    for (const [key, value] of [
      ["NEXT_PUBLIC_APP_URL", env.NEXT_PUBLIC_APP_URL],
      ["MAL_REDIRECT_URI", env.MAL_REDIRECT_URI],
    ] as const) {
      if (value && BLOCKED_PRODUCTION_HOSTS.has(normalizeHost(value))) {
        violations.push({
          code: "PREVIEW_USES_PROD_DOMAIN",
          message: `${key} points to the production domain in a preview environment.`,
          remediation: `Configure ${key} for the preview environment instead of the production domain.`,
        });
      }
    }

    if (databaseTarget) {
      if (matchesProductionReference(databaseTarget, env)) {
        violations.push({
          code: "NON_PROD_TARGETS_PRODUCTION_DB",
          message: `Preview environment targets the production database/schema (${databaseTarget.fingerprint}).`,
          remediation:
            "Point Preview DATABASE_URL and DIRECT_URL to a dedicated preview Supabase project (with DATABASE_ENV=preview) OR add ?schema=preview to isolate tables and data from production public schema.",
        });
      } else if (!databaseTarget.isLocal && databaseTarget.schema === "public" && rawDbEnv !== "preview") {
        violations.push({
          code: "PREVIEW_REQUIRES_ISOLATED_DATABASE",
          message: `Preview environment cannot connect to remote schema "public" (${databaseTarget.fingerprint}) without explicit isolation.`,
          remediation:
            "Either append ?schema=preview to Preview DATABASE_URL and DIRECT_URL, OR point Preview to a dedicated preview database and set DATABASE_ENV=preview (plus PRODUCTION_SUPABASE_PROJECT_REF to enforce cross-project isolation).",
        });
      }
    }
  }

  if (environment === "development") {
    if (databaseTarget) {
      const dbLower = databaseTarget.database.toLowerCase();
      if (dbLower === "production" || dbLower === "prod") {
        violations.push({
          code: "DEV_TARGETS_PRODUCTION_NAME",
          message: `Development environment cannot target database "${databaseTarget.database}".`,
          remediation: "Use a dedicated local or development database.",
        });
      }

      if (matchesProductionReference(databaseTarget, env)) {
        violations.push({
          code: "NON_PROD_TARGETS_PRODUCTION_DB",
          message: `Development environment targets the production database/schema (${databaseTarget.fingerprint}).`,
          remediation:
            "Use a local PostgreSQL database, a dedicated dev Supabase project (with DATABASE_ENV=development), or ?schema=development.",
        });
      } else if (
        !databaseTarget.isLocal &&
        databaseTarget.schema === "public" &&
        rawDbEnv !== "development"
      ) {
        violations.push({
          code: "DEV_REQUIRES_ISOLATED_DATABASE",
          message: `Development environment cannot connect to remote schema "public" (${databaseTarget.fingerprint}) without explicit isolation.`,
          remediation:
            "Use a local Postgres DB, append ?schema=development to DATABASE_URL & DIRECT_URL, or point to a dedicated dev DB and set DATABASE_ENV=development.",
        });
      }
    }
  }

  if (environment === "test") {
    if (databaseTarget) {
      if (matchesProductionReference(databaseTarget, env)) {
        violations.push({
          code: "NON_PROD_TARGETS_PRODUCTION_DB",
          message: `Test environment targets the production database/schema (${databaseTarget.fingerprint}).`,
          remediation: "Tests must run exclusively against a local or dedicated test database.",
        });
      } else if (!isTestDatabaseTarget(databaseTarget)) {
        violations.push({
          code: "TEST_REQUIRES_ISOLATED_DATABASE",
          message: `Test environment cannot connect to non-test remote database (${databaseTarget.fingerprint}).`,
          remediation:
            "Point test DATABASE_URL/DIRECT_URL to localhost PostgreSQL or a dedicated test database/schema (e.g. mal_ranker_test or ?schema=test).",
        });
      }
    }
  }

  if (violations.length > 0 || !databaseTarget) {
    return {
      ok: false,
      environment,
      databaseTarget,
      directTarget,
      violations,
    };
  }

  return {
    ok: true,
    environment,
    databaseTarget,
    directTarget,
    violations: [],
  };
}

export function assertEnvironmentIsolation(env: EnvLike = process.env): {
  environment: AppEnvironment;
  databaseTarget: DatabaseTarget;
  directTarget: DatabaseTarget | null;
} {
  const report = validateEnvironmentIsolation(env);
  if (!report.ok) {
    const details = report.violations
      .map((v) => `[${v.code}] ${v.message} Remediation: ${v.remediation}`)
      .join("\n");
    throw new EnvironmentIsolationError(
      `Environment isolation check failed (${report.environment ?? "unknown"}):\n${details}`,
      report.environment,
      report.violations
    );
  }
  return {
    environment: report.environment,
    databaseTarget: report.databaseTarget,
    directTarget: report.directTarget,
  };
}

export function isTestSeedEnvironmentSafe(env: EnvLike = process.env): boolean {
  if (env.ENABLE_TEST_AUTH !== "true") {
    return false;
  }

  const appUrl = env.NEXT_PUBLIC_APP_URL ?? "";
  const isCloudOrHttps =
    Boolean(env.VERCEL) ||
    Boolean(env.RAILWAY_ENVIRONMENT) ||
    Boolean(env.RENDER) ||
    Boolean(env.FLY_APP_NAME) ||
    appUrl.startsWith("https://");

  if (isCloudOrHttps) {
    return false;
  }

  const report = validateEnvironmentIsolation(env);
  if (!report.ok || report.environment !== "test") {
    return false;
  }

  return isTestDatabaseTarget(report.databaseTarget);
}
