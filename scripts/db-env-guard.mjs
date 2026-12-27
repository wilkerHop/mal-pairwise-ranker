#!/usr/bin/env node
/**
 * Delivery-cycle database & environment isolation guard.
 *
 * Commands:
 *   check        - Layer 1 static environment & URL isolation verification (no DB connection).
 *   guard        - Layer 1 + Layer 2 live PostgreSQL EnvironmentGuard sentinel verification (read-only).
 *   prepare      - Layer 1 + Layer 2 check + schema sync & sentinel stamp for isolated non-prod DBs.
 *                  NEVER runs `prisma db push` against production.
 *   vercel-build - Full Vercel build pipeline: check -> prisma generate -> guard/prepare -> next build.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const APP_ENVIRONMENTS = ["production", "preview", "development", "test"];
const VALID_PG_SCHEMA_RE = /^[a-z_][a-z0-9_]{0,62}$/;
const SUPABASE_DIRECT_HOST_RE = /^db\.([a-z0-9-]+)\.supabase\.co$/i;
const SUPABASE_POOLER_HOST_RE = /\.pooler\.supabase\.com$/i;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "postgres"]);
const BLOCKED_PRODUCTION_HOSTS = new Set(["mal-pairwise-ranker.vercel.app"]);
const NON_PROD_SCHEMA_NAMES = new Set(["preview", "dev", "development", "staging", "test", "e2e"]);
const NON_PROD_SCHEMA_PREFIXES = [
  "preview_",
  "pr_",
  "dev_",
  "development_",
  "staging_",
  "test_",
  "e2e_",
];
const NON_PROD_DB_TOKENS = ["test", "dev", "preview", "staging"];
const PLACEHOLDER_SECRET_MARKERS = [
  "ci_test_",
  "your_mal_client_",
  "replace_with_",
  "0000000000000000000000000000000000000000000000000000000000000000",
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
];

function loadLocalEnvFilesIfNeeded() {
  if (process.env.SKIP_DOTENV_LOAD === "1" || process.env.VERCEL === "1" || process.env.CI === "true") {
    return;
  }

  const root = process.cwd();
  const candidates = [".env.local", ".env"];
  for (const filename of candidates) {
    const filePath = path.join(root, filename);
    if (!fs.existsSync(filePath)) continue;
    const content = fs.readFileSync(filePath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      if (process.env[key] !== undefined) continue;
      let val = line.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
  }
}

function normalizeHost(raw) {
  if (!raw) return "";
  const trimmed = String(raw).trim().toLowerCase();
  const withoutProtocol = trimmed.replace(/^https?:\/\//, "");
  const hostOnly = withoutProtocol.split("/")[0] ?? "";
  if (hostOnly.startsWith("[")) {
    const end = hostOnly.indexOf("]");
    return end > 1 ? hostOnly.slice(1, end) : hostOnly;
  }
  return hostOnly.split(":")[0] ?? "";
}

function isLocalUrl(raw) {
  const host = normalizeHost(raw);
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

function isNonProductionSchema(schema) {
  if (NON_PROD_SCHEMA_NAMES.has(schema)) return true;
  return NON_PROD_SCHEMA_PREFIXES.some((prefix) => schema.startsWith(prefix));
}

const TEST_DB_NAME_TOKEN_RE = /(^|[_-])(test|e2e)\d*([_-]|$)/;

function isTestDatabaseTarget(target) {
  if (target.isLocal) return true;
  const dbLower = target.database.toLowerCase();
  if (TEST_DB_NAME_TOKEN_RE.test(dbLower)) return true;
  return (
    target.schema === "test" ||
    target.schema === "e2e" ||
    target.schema.startsWith("test_") ||
    target.schema.startsWith("e2e_")
  );
}

function parsePostgresTarget(rawUrl) {
  if (!rawUrl || !String(rawUrl).trim()) return null;
  let parsed;
  try {
    parsed = new URL(String(rawUrl).trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") return null;
  const host = parsed.hostname.toLowerCase();
  if (!host) return null;
  const port = parsed.port ? Number(parsed.port) : 5432;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;

  const rawPath = parsed.pathname.replace(/^\/+/, "");
  let database;
  try {
    database = decodeURIComponent(rawPath.split("/")[0] ?? "") || "postgres";
  } catch {
    return null;
  }
  const schemaParams = parsed.searchParams.getAll("schema");
  if (schemaParams.length > 1) return null;
  const schemaParam = schemaParams[0];
  const schema = (schemaParam ? schemaParam.trim() : "public") || "public";

  let supabaseProjectRef = null;
  const directMatch = SUPABASE_DIRECT_HOST_RE.exec(host);
  if (directMatch?.[1]) {
    supabaseProjectRef = directMatch[1].toLowerCase();
  } else if (SUPABASE_POOLER_HOST_RE.test(host) && parsed.username) {
    let decodedUser;
    try {
      decodedUser = decodeURIComponent(parsed.username);
    } catch {
      return null;
    }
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

function resolveAppEnvironment(env) {
  const rawAppEnv = env.APP_ENV?.trim().toLowerCase();
  const isVercel = env.VERCEL === "1";
  const rawVercelEnv = env.VERCEL_ENV?.trim().toLowerCase();

  if (isVercel) {
    if (
      rawVercelEnv !== "production" &&
      rawVercelEnv !== "preview" &&
      rawVercelEnv !== "development"
    ) {
      return {
        error: {
          code: "INVALID_VERCEL_ENV",
          message: `VERCEL=1 requires VERCEL_ENV to be "production", "preview", or "development".`,
          remediation: "Ensure Vercel injects a valid VERCEL_ENV.",
        },
      };
    }
  }

  if (rawAppEnv) {
    if (!APP_ENVIRONMENTS.includes(rawAppEnv)) {
      return {
        error: {
          code: "INVALID_APP_ENV",
          message: `APP_ENV must be one of ${APP_ENVIRONMENTS.join(", ")}, got "${env.APP_ENV ?? ""}".`,
          remediation: "Set APP_ENV to production, preview, development, or test.",
        },
      };
    }
    if (isVercel && rawVercelEnv && rawAppEnv !== rawVercelEnv) {
      return {
        error: {
          code: "APP_ENV_VERCEL_MISMATCH",
          message: `VERCEL_ENV is "${rawVercelEnv}" but APP_ENV is "${rawAppEnv}".`,
          remediation: `Remove APP_ENV override or set APP_ENV="${rawVercelEnv}" to match Vercel's environment.`,
        },
      };
    }
    return { environment: rawAppEnv };
  }

  if (isVercel && rawVercelEnv && APP_ENVIRONMENTS.includes(rawVercelEnv)) {
    return { environment: rawVercelEnv };
  }

  if (env.NODE_ENV === "test" || env.ENABLE_TEST_AUTH === "true") {
    return { environment: "test" };
  }

  if (env.NODE_ENV === "production") {
    const target = parsePostgresTarget(env.DATABASE_URL);
    if (env.CI === "true" && target && isTestDatabaseTarget(target)) {
      return { environment: "test" };
    }
    if (target?.isLocal && isLocalUrl(env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000")) {
      return { environment: "development" };
    }
    return { environment: "production" };
  }

  return { environment: "development" };
}

function matchesProductionReference(target, env) {
  const prodFingerprint = env.PRODUCTION_DATABASE_FINGERPRINT?.trim().toLowerCase();
  if (prodFingerprint && target.fingerprint.toLowerCase() === prodFingerprint) return true;
  const prodRef = env.PRODUCTION_SUPABASE_PROJECT_REF?.trim().toLowerCase();
  if (prodRef && target.supabaseProjectRef === prodRef && target.schema === "public") return true;
  const prodHost = normalizeHost(env.PRODUCTION_DATABASE_HOST);
  if (prodHost && target.host === prodHost && target.schema === "public") return true;
  return false;
}

function hasPlaceholderSecret(value) {
  if (!value) return false;
  const lower = String(value).trim().toLowerCase();
  return PLACEHOLDER_SECRET_MARKERS.some((marker) => lower.includes(marker));
}

function validateEnvironmentIsolation(env) {
  const resolved = resolveAppEnvironment(env);
  if (resolved.error) {
    return {
      ok: false,
      environment: null,
      databaseTarget: null,
      directTarget: null,
      violations: [resolved.error],
    };
  }

  const environment = resolved.environment;
  const violations = [];
  const databaseTarget = parsePostgresTarget(env.DATABASE_URL);
  const directTarget = env.DIRECT_URL?.trim() ? parsePostgresTarget(env.DIRECT_URL) : null;

  if (!databaseTarget) {
    violations.push({
      code: "INVALID_DATABASE_URL",
      message: "DATABASE_URL is missing or not a valid PostgreSQL connection string.",
      remediation: "Set DATABASE_URL to a valid postgresql:// connection string for this environment.",
    });
  } else if (!VALID_PG_SCHEMA_RE.test(databaseTarget.schema)) {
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
    } else if (!VALID_PG_SCHEMA_RE.test(directTarget.schema)) {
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
    if (!APP_ENVIRONMENTS.includes(rawDbEnv)) {
      violations.push({
        code: "INVALID_DATABASE_ENV",
        message: `DATABASE_ENV="${env.DATABASE_ENV}" is invalid.`,
        remediation: `Set DATABASE_ENV="${environment}".`,
      });
    } else if (rawDbEnv !== environment) {
      violations.push({
        code: "DATABASE_ENV_MISMATCH",
        message: `DATABASE_ENV is "${rawDbEnv}", but active runtime environment is "${environment}".`,
        remediation: `Use a dedicated ${environment} database and set DATABASE_ENV="${environment}".`,
      });
    }
  }

  if (environment === "production") {
    if (env.ENABLE_TEST_AUTH === "true") {
      violations.push({
        code: "PROD_TEST_AUTH_ENABLED",
        message: "ENABLE_TEST_AUTH must never be enabled in production.",
        remediation: "Remove ENABLE_TEST_AUTH from Production environment variables.",
      });
    }
    if (env.ENABLE_PREVIEW_DEV_AUTH === "true") {
      violations.push({
        code: "PROD_PREVIEW_AUTH_ENABLED",
        message: "ENABLE_PREVIEW_DEV_AUTH must never be enabled in production.",
        remediation: "Remove ENABLE_PREVIEW_DEV_AUTH from Production environment variables.",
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
      if (NON_PROD_DB_TOKENS.some((t) => dbLower.includes(t))) {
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
    for (const key of ["NEXT_PUBLIC_APP_URL", "MAL_REDIRECT_URI"]) {
      const value = env[key];
      if (value && (!value.startsWith("https://") || isLocalUrl(value))) {
        violations.push({
          code: "PROD_INSECURE_URL",
          message: `${key} must be a non-local https:// URL in production.`,
          remediation: `Set ${key} to your production https:// domain.`,
        });
      }
    }
    for (const key of ["MAL_CLIENT_ID", "MAL_CLIENT_SECRET", "TOKEN_ENCRYPTION_KEY", "SESSION_SECRET"]) {
      if (hasPlaceholderSecret(env[key])) {
        violations.push({
          code: "PROD_PLACEHOLDER_SECRET",
          message: `${key} contains a placeholder or CI test value in production.`,
          remediation: `Rotate ${key} to a fresh production secret.`,
        });
      }
    }
  }

  if (environment === "preview") {
    if (env.ENABLE_TEST_AUTH === "true") {
      violations.push({
        code: "PREVIEW_TEST_AUTH_ENABLED",
        message: "ENABLE_TEST_AUTH must not be enabled in Preview deployments.",
        remediation: "Remove ENABLE_TEST_AUTH from Preview environment variables.",
      });
    }
    for (const key of ["NEXT_PUBLIC_APP_URL", "MAL_REDIRECT_URI"]) {
      const value = env[key];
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
            "Either append ?schema=preview to Preview DATABASE_URL and DIRECT_URL, OR point Preview to a dedicated preview database and set DATABASE_ENV=preview (plus PRODUCTION_SUPABASE_PROJECT_REF).",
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
            "Point test DATABASE_URL/DIRECT_URL to localhost PostgreSQL or a dedicated test database/schema.",
        });
      }
    }
  }

  return {
    ok: violations.length === 0 && Boolean(databaseTarget),
    environment,
    databaseTarget,
    directTarget,
    violations,
  };
}

function assertStaticIsolation() {
  const report = validateEnvironmentIsolation(process.env);
  if (!report.ok) {
    console.error(
      `ERROR: Environment isolation check failed (resolved env: ${report.environment ?? "unknown"}):`
    );
    for (const v of report.violations) {
      console.error(`  - [${v.code}] ${v.message}`);
      console.error(`    Remediation: ${v.remediation}`);
    }
    process.exit(1);
  }
  console.log(
    `OK: Environment isolation verified (env=${report.environment}, target=${report.databaseTarget.fingerprint}).`
  );
  return report;
}

function runCommand(bin, args) {
  execFileSync(bin, args, { stdio: "inherit", env: process.env });
}

function isMissingRelationError(err) {
  const code = err?.code;
  const metaCode = err?.meta?.code;
  const msg = String(err?.message ?? "");
  return (
    code === "P2021" ||
    metaCode === "42P01" ||
    msg.includes("42P01") ||
    /\brelation\b.*\bdoes not exist\b/i.test(msg)
  );
}

async function createPrismaClient() {
  const { PrismaClient } = await import("@prisma/client");
  // Prefer DATABASE_URL (IPv4-compatible Transaction Pooler on Supabase/Vercel) for Prisma Client queries;
  // Prisma CLI (`prisma db push`) automatically reads `directUrl = env("DIRECT_URL")` from schema.prisma.
  const datasourceUrl = process.env.DATABASE_URL?.trim() || process.env.DIRECT_URL;
  return new PrismaClient({
    datasources: {
      db: {
        url: datasourceUrl,
      },
    },
  });
}

async function inspectDatabaseSentinel(prisma, { environment, schema, isLocal, strict }) {
  try {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT "environment", "schemaName" FROM "${schema}"."EnvironmentGuard" WHERE "id" = 'singleton' LIMIT 1`
    );
    if (Array.isArray(rows) && rows.length > 0) {
      const actual = String(rows[0].environment ?? "").trim().toLowerCase();
      if (actual !== environment) {
        console.error(
          `ERROR: Database contamination blocked! Schema "${schema}" is stamped as "${actual}", but current environment is "${environment}".`
        );
        process.exit(1);
      }
      console.log(`OK: Database sentinel matched (env=${actual}, schema=${schema}).`);
      return { exists: true, stamped: true };
    }
  } catch (err) {
    if (!isMissingRelationError(err)) {
      throw err;
    }
    if (strict) {
      console.error(
        `ERROR: EnvironmentGuard table is missing in schema "${schema}". Apply prisma/sql/003_add_environment_guard.sql or run "npm run db:prepare" (non-prod).`
      );
      process.exit(1);
    }
    console.warn(
      `WARN: EnvironmentGuard table not yet created in schema "${schema}" (apply prisma/sql/003_add_environment_guard.sql for production).`
    );
    return { exists: false, stamped: false };
  }

  // Table exists, no row yet. Check for existing User rows on remote non-prod DBs.
  if (!isLocal && environment !== "production") {
    try {
      const userRows = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS count FROM "${schema}"."User"`);
      const count = Array.isArray(userRows) ? Number(userRows[0]?.count ?? 0) : 0;
      if (count > 0) {
        console.error(
          `ERROR: Refusing to treat unstamped remote schema "${schema}" (${count} existing users) as "${environment}". It may be an unstamped production database.`
        );
        process.exit(1);
      }
    } catch (err) {
      if (!isMissingRelationError(err)) {
        throw err;
      }
    }
  }

  return { exists: true, stamped: false };
}

async function runGuard(strict = false) {
  const report = assertStaticIsolation();
  const prisma = await createPrismaClient();
  try {
    await inspectDatabaseSentinel(prisma, {
      environment: report.environment,
      schema: report.databaseTarget.schema,
      isLocal: report.databaseTarget.isLocal,
      strict,
    });
  } finally {
    await prisma.$disconnect();
  }
}

async function runPrepare() {
  const report = assertStaticIsolation();
  const { environment, databaseTarget } = report;
  const schema = databaseTarget.schema;

  if (environment === "production") {
    console.log("Production environment detected: skipping automatic prisma db push (read-only guard only).");
    await runGuard(process.env.REQUIRE_DB_SENTINEL === "true");
    return;
  }

  const prisma = await createPrismaClient();
  try {
    // 1. Ensure isolated non-public schema exists before inspecting/pushing.
    if (schema !== "public") {
      await prisma.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
    }

    // 2. Verify sentinel BEFORE pushing any schema changes!
    const sentinel = await inspectDatabaseSentinel(prisma, {
      environment,
      schema,
      isLocal: databaseTarget.isLocal,
      strict: false,
    });

    // 3. Extra check when EnvironmentGuard table doesn't exist yet on a remote non-prod DB:
    // refuse to push if User table already exists with rows (protects unstamped prod DBs).
    if (!sentinel.exists && !databaseTarget.isLocal) {
      try {
        const userRows = await prisma.$queryRawUnsafe(
          `SELECT COUNT(*)::int AS count FROM "${schema}"."User"`
        );
        const count = Array.isArray(userRows) ? Number(userRows[0]?.count ?? 0) : 0;
        if (count > 0) {
          console.error(
            `ERROR: Refusing to run prisma db push for "${environment}" against unstamped remote schema "${schema}" containing ${count} existing user(s).`
          );
          process.exit(1);
        }
      } catch (err) {
        if (!isMissingRelationError(err)) {
          throw err;
        }
      }
    }
  } finally {
    await prisma.$disconnect();
  }

  // 4. Safely push Prisma schema to the verified isolated non-production DB/schema.
  console.log(`Syncing Prisma schema to isolated ${environment} database (${databaseTarget.fingerprint})...`);
  runCommand("npx", ["prisma", "db", "push", "--skip-generate"]);

  // 5. Stamp EnvironmentGuard singleton row without overwriting a concurrent stamp.
  const prismaAfter = await createPrismaClient();
  try {
    const stamped = await prismaAfter.environmentGuard.upsert({
      where: { id: "singleton" },
      create: {
        id: "singleton",
        environment,
        schemaName: schema,
      },
      update: {},
    });
    const stampedEnv = String(stamped.environment ?? "").trim().toLowerCase();
    if (stampedEnv !== environment) {
      console.error(
        `ERROR: Database contamination blocked during stamp! Schema "${schema}" was concurrently stamped as "${stampedEnv}", expected "${environment}".`
      );
      process.exit(1);
    }
    console.log(`OK: Stamped EnvironmentGuard (environment="${stampedEnv}", schema="${stamped.schemaName}").`);
  } finally {
    await prismaAfter.$disconnect();
  }
}

async function runVercelBuild() {
  const report = assertStaticIsolation();
  runCommand("npx", ["prisma", "generate"]);

  if (process.env.VERCEL === "1") {
    if (report.environment === "preview") {
      await runPrepare();
      if (process.env.ENABLE_PREVIEW_DEV_AUTH === "true") {
        console.log("Ensuring isolated preview database has demo developer preview data...");
        runCommand("node", ["scripts/seed-dev-preview.mjs"]);
      }
    } else if (report.environment === "production") {
      await runGuard(process.env.REQUIRE_DB_SENTINEL === "true");
    }
  }

  runCommand("npx", ["next", "build"]);
}

async function main() {
  loadLocalEnvFilesIfNeeded();
  const cmd = process.argv[2] ?? "check";
  const strict = process.argv.includes("--strict");

  if (cmd === "check") {
    assertStaticIsolation();
    return;
  }
  if (cmd === "guard") {
    await runGuard(strict);
    return;
  }
  if (cmd === "prepare") {
    await runPrepare();
    return;
  }
  if (cmd === "vercel-build") {
    await runVercelBuild();
    return;
  }

  console.error(`Unknown subcommand "${cmd}". Expected: check | guard | prepare | vercel-build`);
  process.exit(1);
}

main().catch((err) => {
  console.error("ERROR in db-env-guard:", err instanceof Error ? err.message : err);
  process.exit(1);
});
