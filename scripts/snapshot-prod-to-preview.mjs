#!/usr/bin/env node
/**
 * Copies a sanitized, read-only snapshot of production data into an isolated
 * Preview or Development schema so PR previews can be evaluated with realistic data.
 *
 * SECURITY & ISOLATION INVARIANTS:
 *   1. NEVER runs in production (VERCEL_ENV=production or APP_ENV=production).
 *   2. NEVER writes to schema "public" or any database not stamped "preview"/"development"
 *      in its EnvironmentGuard singleton table.
 *   3. NEVER reads or copies MalToken rows (real MAL OAuth credentials stay strictly in prod).
 *      Instead, inserts freshly encrypted placeholder tokens in the target schema.
 *   4. NEVER overwrites EnvironmentGuard in the target schema.
 *   5. Clears ProfileSnapshot in the target schema (if present) so preview generates fresh snapshots.
 *   6. Uses information_schema column intersection so schema drift between prod and preview PRs
 *      (e.g., new columns or tables on a feature branch) never breaks the copy.
 *   7. Runs all target mutations atomically inside a single transaction after confirming
 *      matching source users exist.
 *
 * Usage:
 *   node scripts/snapshot-prod-to-preview.mjs [--target-schema=preview] [--source-schema=public]
 *     [--users=vilcotaku] [--all-users] [--dry-run] [--force]
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const VALID_PG_SCHEMA_RE = /^[a-z_][a-z0-9_]{0,62}$/;
export const VALID_PG_COLUMN_RE = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;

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

/**
 * Exact allowlist of tables copied from source -> target in foreign-key dependency order.
 * MalToken, EnvironmentGuard, and ProfileSnapshot are intentionally excluded.
 */
export const SNAPSHOT_COPY_TABLES = [
  "User",
  "AnimeEntry",
  "Collection",
  "CollectionItem",
  "SortingSession",
];

export const SNAPSHOT_EXCLUDED_TABLES = ["MalToken", "EnvironmentGuard", "ProfileSnapshot"];

export const SYNTHETIC_DEMO_MAL_USER_ID = 900001;

export function isNonProductionSchema(schema) {
  if (!schema || typeof schema !== "string") return false;
  if (NON_PROD_SCHEMA_NAMES.has(schema)) return true;
  return NON_PROD_SCHEMA_PREFIXES.some((prefix) => schema.startsWith(prefix));
}

export function loadLocalEnvFilesIfNeeded(env = process.env) {
  if (env.SKIP_DOTENV_LOAD === "1" || env.VERCEL === "1" || env.CI === "true") {
    return;
  }
  const root = process.cwd();
  for (const filename of [".env.local", ".env"]) {
    const filePath = path.join(root, filename);
    if (!fs.existsSync(filePath)) continue;
    const content = fs.readFileSync(filePath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      if (env[key] !== undefined) continue;
      let val = line.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      env[key] = val;
    }
  }
}

export function parseCliArgs(argv) {
  const args = {
    sourceSchema: null,
    targetSchema: null,
    users: null,
    allUsers: false,
    dryRun: false,
    force: false,
  };

  for (const raw of argv) {
    if (raw === "--dry-run") {
      args.dryRun = true;
    } else if (raw === "--force") {
      args.force = true;
    } else if (raw === "--all-users") {
      args.allUsers = true;
    } else if (raw.startsWith("--source-schema=")) {
      args.sourceSchema = raw.slice("--source-schema=".length).trim();
    } else if (raw.startsWith("--target-schema=")) {
      args.targetSchema = raw.slice("--target-schema=".length).trim();
    } else if (raw.startsWith("--users=")) {
      args.users = raw.slice("--users=".length).trim();
    }
  }

  return args;
}

export function parseAllowedUsernames(rawUsers, env = process.env) {
  const source = rawUsers ?? env.PREVIEW_DEV_MAL_USERS ?? "vilcotaku";
  const parsed = String(source)
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set(parsed)];
}

export function extractSchemaFromUrl(rawUrl) {
  if (!rawUrl || !String(rawUrl).trim()) return null;
  let parsed;
  try {
    parsed = new URL(String(rawUrl).trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    return null;
  }
  const schemas = parsed.searchParams.getAll("schema");
  if (schemas.length > 1) return null;
  return (schemas[0]?.trim() || "public") || "public";
}

export function withSchemaParam(rawUrl, schema) {
  if (!VALID_PG_SCHEMA_RE.test(schema)) {
    throw new Error(`Invalid PostgreSQL schema identifier: "${schema}"`);
  }
  const parsed = new URL(String(rawUrl).trim());
  parsed.searchParams.set("schema", schema);
  return parsed.toString();
}

export function validateSnapshotConfig({ env = process.env, argv = [] }) {
  const errors = [];
  const cli = parseCliArgs(argv);

  const vercelEnv = env.VERCEL_ENV?.trim().toLowerCase();
  const appEnv = env.APP_ENV?.trim().toLowerCase();
  if (vercelEnv === "production" || appEnv === "production") {
    errors.push({
      code: "SNAPSHOT_BLOCKED_IN_PRODUCTION",
      message: "db:snapshot:preview MUST NEVER run in production.",
    });
  }

  const rawDatabaseUrl =
    env.PREVIEW_DATABASE_URL?.trim() ||
    env.DATABASE_URL?.trim() ||
    env.DIRECT_URL?.trim() ||
    "";

  if (!rawDatabaseUrl) {
    errors.push({
      code: "MISSING_DATABASE_URL",
      message: "DATABASE_URL (or PREVIEW_DATABASE_URL) is required.",
    });
  }

  const urlSchema = rawDatabaseUrl ? extractSchemaFromUrl(rawDatabaseUrl) : null;
  if (rawDatabaseUrl && !urlSchema) {
    errors.push({
      code: "INVALID_DATABASE_URL",
      message: "DATABASE_URL is not a valid PostgreSQL connection string or has duplicate ?schema= params.",
    });
  }

  const sourceSchema = cli.sourceSchema || env.SNAPSHOT_SOURCE_SCHEMA?.trim() || "public";
  if (!VALID_PG_SCHEMA_RE.test(sourceSchema)) {
    errors.push({
      code: "INVALID_SOURCE_SCHEMA",
      message: `Invalid source schema "${sourceSchema}". Must match ${VALID_PG_SCHEMA_RE}.`,
    });
  }

  const targetSchema = cli.targetSchema || env.SNAPSHOT_TARGET_SCHEMA?.trim() || urlSchema || "";
  if (!VALID_PG_SCHEMA_RE.test(targetSchema)) {
    errors.push({
      code: "INVALID_TARGET_SCHEMA",
      message: `Invalid target schema "${targetSchema}". Pass --target-schema=preview or include ?schema=preview on DATABASE_URL.`,
    });
  } else if (!isNonProductionSchema(targetSchema)) {
    errors.push({
      code: "TARGET_SCHEMA_NOT_ISOLATED",
      message: `Refusing to write snapshot into non-isolated schema "${targetSchema}". Target schema must be a non-production schema (e.g. "preview", "development").`,
    });
  }

  if (sourceSchema && targetSchema && sourceSchema === targetSchema) {
    errors.push({
      code: "SOURCE_EQUALS_TARGET",
      message: `Source schema and target schema cannot be identical ("${sourceSchema}").`,
    });
  }

  const usernames = cli.allUsers ? [] : parseAllowedUsernames(cli.users, env);
  if (!cli.allUsers && usernames.length === 0) {
    errors.push({
      code: "EMPTY_USER_ALLOWLIST",
      message: "No usernames specified for snapshot. Set PREVIEW_DEV_MAL_USERS, pass --users=..., or pass --all-users.",
    });
  }

  return {
    ok: errors.length === 0,
    errors,
    config:
      errors.length === 0
        ? {
            databaseUrl: withSchemaParam(rawDatabaseUrl, targetSchema),
            sourceSchema,
            targetSchema,
            usernames,
            allUsers: cli.allUsers,
            dryRun: cli.dryRun,
            force: cli.force,
          }
        : null,
  };
}

export function intersectTableColumns(sourceColumns, targetColumns) {
  const targetSet = new Set(targetColumns);
  const common = [];
  for (const col of sourceColumns) {
    if (!VALID_PG_COLUMN_RE.test(col)) {
      throw new Error(`Refusing unsafe PostgreSQL column identifier: "${col}"`);
    }
    if (targetSet.has(col) && !common.includes(col)) {
      common.push(col);
    }
  }
  return common;
}

export function quoteIdent(ident) {
  if (!VALID_PG_COLUMN_RE.test(ident)) {
    throw new Error(`Unsafe PostgreSQL identifier: "${ident}"`);
  }
  return `"${ident}"`;
}

export function encryptPlaceholderToken(plainText, hexKey) {
  const key = Buffer.from(hexKey, "hex");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

async function getSchemaColumns(prisma, schema, table) {
  const rows = await prisma.$queryRawUnsafe(
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = $1
       AND table_name = $2
       AND is_generated = 'NEVER'
     ORDER BY ordinal_position ASC`,
    schema,
    table
  );
  return Array.isArray(rows) ? rows.map((r) => String(r.column_name)) : [];
}

async function tableExists(prisma, schema, table) {
  const rows = await prisma.$queryRawUnsafe(
    `SELECT 1
     FROM information_schema.tables
     WHERE table_schema = $1 AND table_name = $2
     LIMIT 1`,
    schema,
    table
  );
  return Array.isArray(rows) && rows.length > 0;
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

async function verifyTargetSentinel(prisma, targetSchema) {
  try {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT "environment", "schemaName" FROM ${quoteIdent(targetSchema)}."EnvironmentGuard" WHERE "id" = 'singleton' LIMIT 1`
    );
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error(
        `Target schema "${targetSchema}" has no EnvironmentGuard sentinel row. Run "npm run db:prepare" first.`
      );
    }
    const envName = String(rows[0].environment ?? "").trim().toLowerCase();
    if (envName !== "preview" && envName !== "development") {
      throw new Error(
        `Refusing snapshot write: target schema "${targetSchema}" is stamped "${envName}" (only "preview" or "development" allowed).`
      );
    }
    return envName;
  } catch (err) {
    if (isMissingRelationError(err)) {
      throw new Error(
        `Target schema "${targetSchema}" is missing EnvironmentGuard table. Run "npm run db:prepare" first.`
      );
    }
    throw err;
  }
}

export async function runSnapshot(options = {}) {
  const env = options.env ?? process.env;
  const argv = options.argv ?? process.argv.slice(2);

  loadLocalEnvFilesIfNeeded(env);

  const validation = validateSnapshotConfig({ env, argv });
  if (!validation.ok || !validation.config) {
    for (const err of validation.errors) {
      console.error(`ERROR [${err.code}]: ${err.message}`);
    }
    return { ok: false, errors: validation.errors };
  }

  const { databaseUrl, sourceSchema, targetSchema, usernames, allUsers, dryRun, force } =
    validation.config;

  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient({
    datasources: {
      db: {
        url: databaseUrl,
      },
    },
  });

  try {
    // 1. Live sentinel check on target BEFORE touching any table.
    const targetEnv = await verifyTargetSentinel(prisma, targetSchema);

    // 2. Check existing target state when not forced.
    if (!force && !dryRun) {
      const existingUsers = await prisma.$queryRawUnsafe(
        `SELECT "malUserId", "malUsername",
                (SELECT COUNT(*)::int FROM ${quoteIdent(targetSchema)}."AnimeEntry" a WHERE a."userId" = u."id") AS anime_count
         FROM ${quoteIdent(targetSchema)}."User" u`
      );
      const hasRealData =
        Array.isArray(existingUsers) &&
        existingUsers.some(
          (u) => Number(u.malUserId) !== SYNTHETIC_DEMO_MAL_USER_ID && Number(u.anime_count) > 0
        );
      if (hasRealData) {
        console.log(
          `OK: Target "${targetSchema}" (${targetEnv}) already contains snapshotted non-synthetic user data. Pass --force to refresh.`
        );
        return { ok: true, skipped: true };
      }
    }

    // 3. Read-only preflight on source users (NEVER reads MalToken).
    const sourceUsers = allUsers
      ? await prisma.$queryRawUnsafe(
          `SELECT "id", "malUsername" FROM ${quoteIdent(sourceSchema)}."User" ORDER BY "malUsername" ASC`
        )
      : await prisma.$queryRawUnsafe(
          `SELECT "id", "malUsername" FROM ${quoteIdent(sourceSchema)}."User" WHERE LOWER("malUsername") = ANY($1::text[]) ORDER BY "malUsername" ASC`,
          usernames
        );

    if (!Array.isArray(sourceUsers) || sourceUsers.length === 0) {
      console.error(
        `ERROR: No matching users found in source schema "${sourceSchema}" (${allUsers ? "all users" : usernames.join(", ")}). Aborting without modifying "${targetSchema}".`
      );
      return { ok: false, reason: "no_source_users" };
    }

    // 4. Compute safe column intersections for every allowlisted table.
    const tableColumnPlan = {};
    for (const table of SNAPSHOT_COPY_TABLES) {
      const [srcCols, dstCols] = await Promise.all([
        getSchemaColumns(prisma, sourceSchema, table),
        getSchemaColumns(prisma, targetSchema, table),
      ]);
      const common = intersectTableColumns(srcCols, dstCols);
      if (common.length === 0) {
        throw new Error(
          `No common columns found for table "${table}" between "${sourceSchema}" and "${targetSchema}".`
        );
      }
      tableColumnPlan[table] = common;
    }

    const hasTargetProfileSnapshot = await tableExists(prisma, targetSchema, "ProfileSnapshot");
    const hasTargetMalToken = await tableExists(prisma, targetSchema, "MalToken");

    if (dryRun) {
      console.log(
        `DRY RUN: Would snapshot ${sourceUsers.length} user(s) [${sourceUsers.map((u) => u.malUsername).join(", ")}] from "${sourceSchema}" -> "${targetSchema}" (sentinel=${targetEnv}).`
      );
      console.log(`DRY RUN: Excluded tables: ${SNAPSHOT_EXCLUDED_TABLES.join(", ")}`);
      for (const table of SNAPSHOT_COPY_TABLES) {
        console.log(`  - ${table}: ${tableColumnPlan[table].length} common columns`);
      }
      return { ok: true, dryRun: true, userCount: sourceUsers.length };
    }

    const src = quoteIdent(sourceSchema);
    const dst = quoteIdent(targetSchema);
    const encKey = env.TOKEN_ENCRYPTION_KEY?.trim() ?? "";
    const hasValidEncKey = /^[0-9a-fA-F]{64}$/.test(encKey);

    // 5. Atomic target replacement inside a single transaction.
    //    Source schema is strictly read-only (SELECT only); MalToken is NEVER read from source.
    const counts = await prisma.$transaction(
      async (tx) => {
        // Re-verify target EnvironmentGuard inside the write transaction to prevent TOCTOU races.
        const guardRows = await tx.$queryRawUnsafe(
          `SELECT "environment" FROM ${dst}."EnvironmentGuard" WHERE "id" = 'singleton' LIMIT 1 FOR UPDATE`
        );
        const txEnv =
          Array.isArray(guardRows) && guardRows.length > 0
            ? String(guardRows[0].environment ?? "").trim().toLowerCase()
            : "";
        if (txEnv !== "preview" && txEnv !== "development") {
          throw new Error(
            `Aborted snapshot inside transaction: target schema "${targetSchema}" sentinel is "${txEnv || "missing"}".`
          );
        }

        if (hasTargetProfileSnapshot) {
          await tx.$executeRawUnsafe(`DELETE FROM ${dst}."ProfileSnapshot"`);
        }
        await tx.$executeRawUnsafe(`DELETE FROM ${dst}."SortingSession"`);
        await tx.$executeRawUnsafe(`DELETE FROM ${dst}."CollectionItem"`);
        await tx.$executeRawUnsafe(`DELETE FROM ${dst}."Collection"`);
        await tx.$executeRawUnsafe(`DELETE FROM ${dst}."AnimeEntry"`);
        if (hasTargetMalToken) {
          await tx.$executeRawUnsafe(`DELETE FROM ${dst}."MalToken"`);
        }
        await tx.$executeRawUnsafe(`DELETE FROM ${dst}."User"`);

        const userCols = tableColumnPlan.User.map(quoteIdent).join(", ");
        const copiedUsers = allUsers
          ? await tx.$executeRawUnsafe(
              `INSERT INTO ${dst}."User" (${userCols})
               SELECT ${userCols} FROM ${src}."User"`
            )
          : await tx.$executeRawUnsafe(
              `INSERT INTO ${dst}."User" (${userCols})
               SELECT ${userCols} FROM ${src}."User"
               WHERE LOWER("malUsername") = ANY($1::text[])`,
              usernames
            );

        const animeCols = tableColumnPlan.AnimeEntry.map(quoteIdent).join(", ");
        const copiedAnime = await tx.$executeRawUnsafe(
          `INSERT INTO ${dst}."AnimeEntry" (${animeCols})
           SELECT ${animeCols} FROM ${src}."AnimeEntry"
           WHERE "userId" IN (SELECT "id" FROM ${dst}."User")`
        );

        const collectionCols = tableColumnPlan.Collection.map(quoteIdent).join(", ");
        const copiedCollections = await tx.$executeRawUnsafe(
          `INSERT INTO ${dst}."Collection" (${collectionCols})
           SELECT ${collectionCols} FROM ${src}."Collection"
           WHERE "userId" IN (SELECT "id" FROM ${dst}."User")`
        );

        const itemCols = tableColumnPlan.CollectionItem.map(quoteIdent).join(", ");
        const copiedItems = await tx.$executeRawUnsafe(
          `INSERT INTO ${dst}."CollectionItem" (${itemCols})
           SELECT ${itemCols} FROM ${src}."CollectionItem"
           WHERE "collectionId" IN (SELECT "id" FROM ${dst}."Collection")`
        );

        const sessionCols = tableColumnPlan.SortingSession.map(quoteIdent).join(", ");
        const copiedSessions = await tx.$executeRawUnsafe(
          `INSERT INTO ${dst}."SortingSession" (${sessionCols})
           SELECT ${sessionCols} FROM ${src}."SortingSession"
           WHERE "collectionId" IN (SELECT "id" FROM ${dst}."Collection")`
        );

        // Insert sanitized placeholder MalToken rows for the exact inserted users (NEVER copied from production).
        let placeholderTokens = 0;
        if (hasTargetMalToken && hasValidEncKey) {
          const insertedUsers = await tx.$queryRawUnsafe(`SELECT "id" FROM ${dst}."User"`);
          const now = new Date();
          const expiresAt = new Date(Date.now() + 3600_000);
          for (const user of Array.isArray(insertedUsers) ? insertedUsers : []) {
            await tx.$executeRawUnsafe(
              `INSERT INTO ${dst}."MalToken"
                 ("id", "userId", "accessTokenEncrypted", "refreshTokenEncrypted", "expiresAt", "createdAt", "updatedAt")
               VALUES ($1, $2, $3, $4, $5, $6, $7)`,
              `preview_tok_${crypto.randomUUID()}`,
              String(user.id),
              encryptPlaceholderToken("preview-snapshot-placeholder-access", encKey),
              encryptPlaceholderToken("preview-snapshot-placeholder-refresh", encKey),
              expiresAt,
              now,
              now
            );
            placeholderTokens += 1;
          }
        }

        return {
          users: Number(copiedUsers),
          animeEntries: Number(copiedAnime),
          collections: Number(copiedCollections),
          collectionItems: Number(copiedItems),
          sortingSessions: Number(copiedSessions),
          placeholderTokens,
          clearedProfileSnapshots: hasTargetProfileSnapshot,
        };
      },
      { timeout: 60_000 }
    );

    console.log(
      `OK: Sanitized snapshot complete ("${sourceSchema}" -> "${targetSchema}", sentinel=${targetEnv}): ` +
        `${counts.users} user(s), ${counts.animeEntries} anime, ${counts.collections} collections, ` +
        `${counts.collectionItems} collection items, ${counts.sortingSessions} sorting sessions ` +
        `(0 prod OAuth tokens copied; ${counts.placeholderTokens} placeholder token(s) inserted).`
    );

    return { ok: true, counts };
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  runSnapshot()
    .then((result) => {
      if (!result.ok) {
        process.exit(1);
      }
    })
    .catch((err) => {
      console.error("ERROR in snapshot-prod-to-preview:", err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
