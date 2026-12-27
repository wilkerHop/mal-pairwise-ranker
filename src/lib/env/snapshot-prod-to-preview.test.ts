import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SNAPSHOT_SCRIPT = path.resolve(process.cwd(), "scripts/snapshot-prod-to-preview.mjs");

// Dynamically import exported pure helpers from the .mjs script.
async function loadSnapshotModule() {
  return (await import(SNAPSHOT_SCRIPT)) as {
    SNAPSHOT_COPY_TABLES: string[];
    SNAPSHOT_EXCLUDED_TABLES: string[];
    isNonProductionSchema: (schema: string) => boolean;
    intersectTableColumns: (src: string[], dst: string[]) => string[];
    parseAllowedUsernames: (raw: string | null, env?: Record<string, string | undefined>) => string[];
    validateSnapshotConfig: (opts: {
      env?: Record<string, string | undefined>;
      argv?: string[];
    }) => {
      ok: boolean;
      errors: Array<{ code: string; message: string }>;
      config: {
        databaseUrl: string;
        sourceSchema: string;
        targetSchema: string;
        usernames: string[];
        allUsers: boolean;
        dryRun: boolean;
        force: boolean;
      } | null;
    };
  };
}

function runSnapshotCli(
  argv: string[],
  envOverrides: Record<string, string | undefined>
): { ok: boolean; output: string } {
  const cleanEnv: Record<string, string | undefined> = {
    PATH: process.env.PATH,
    SKIP_DOTENV_LOAD: "1",
    ...envOverrides,
  };

  try {
    const stdout = execFileSync(process.execPath, [SNAPSHOT_SCRIPT, ...argv], {
      env: cleanEnv as NodeJS.ProcessEnv,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, output: stdout };
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string };
    return { ok: false, output: `${e.stdout ?? ""}\n${e.stderr ?? ""}` };
  }
}

describe("scripts/snapshot-prod-to-preview.mjs safety & sanitization", () => {
  it("never includes MalToken, EnvironmentGuard, or ProfileSnapshot in copied tables", async () => {
    const mod = await loadSnapshotModule();
    expect(mod.SNAPSHOT_COPY_TABLES).toEqual([
      "User",
      "AnimeEntry",
      "Collection",
      "CollectionItem",
      "SortingSession",
    ]);
    expect(mod.SNAPSHOT_COPY_TABLES).not.toContain("MalToken");
    expect(mod.SNAPSHOT_COPY_TABLES).not.toContain("EnvironmentGuard");
    expect(mod.SNAPSHOT_COPY_TABLES).not.toContain("ProfileSnapshot");
    expect(mod.SNAPSHOT_EXCLUDED_TABLES).toEqual(
      expect.arrayContaining(["MalToken", "EnvironmentGuard", "ProfileSnapshot"])
    );
  });

  it("blocks execution in production environments (VERCEL_ENV=production or APP_ENV=production)", async () => {
    const mod = await loadSnapshotModule();

    const vercelProd = mod.validateSnapshotConfig({
      env: {
        VERCEL_ENV: "production",
        DATABASE_URL: "postgresql://user:pw@db.proj.supabase.co:5432/postgres?schema=preview",
      },
      argv: ["--target-schema=preview"],
    });
    expect(vercelProd.ok).toBe(false);
    expect(vercelProd.errors.map((e) => e.code)).toContain("SNAPSHOT_BLOCKED_IN_PRODUCTION");

    const appProd = mod.validateSnapshotConfig({
      env: {
        APP_ENV: "production",
        DATABASE_URL: "postgresql://user:pw@db.proj.supabase.co:5432/postgres?schema=preview",
      },
      argv: ["--target-schema=preview"],
    });
    expect(appProd.ok).toBe(false);
    expect(appProd.errors.map((e) => e.code)).toContain("SNAPSHOT_BLOCKED_IN_PRODUCTION");
  });

  it("blocks writing into public or non-isolated schemas", async () => {
    const mod = await loadSnapshotModule();

    const publicTarget = mod.validateSnapshotConfig({
      env: {
        APP_ENV: "preview",
        DATABASE_URL: "postgresql://user:pw@db.proj.supabase.co:5432/postgres?schema=public",
      },
      argv: [],
    });
    expect(publicTarget.ok).toBe(false);
    expect(publicTarget.errors.map((e) => e.code)).toContain("TARGET_SCHEMA_NOT_ISOLATED");

    const customTarget = mod.validateSnapshotConfig({
      env: {
        APP_ENV: "preview",
        DATABASE_URL: "postgresql://user:pw@db.proj.supabase.co:5432/postgres?schema=prod_copy",
      },
      argv: [],
    });
    expect(customTarget.ok).toBe(false);
    expect(customTarget.errors.map((e) => e.code)).toContain("TARGET_SCHEMA_NOT_ISOLATED");
  });

  it("blocks identical source and target schemas and unsafe SQL identifiers", async () => {
    const mod = await loadSnapshotModule();

    const sameSchema = mod.validateSnapshotConfig({
      env: {
        APP_ENV: "preview",
        DATABASE_URL: "postgresql://user:pw@db.proj.supabase.co:5432/postgres?schema=preview",
      },
      argv: ["--source-schema=preview", "--target-schema=preview"],
    });
    expect(sameSchema.ok).toBe(false);
    expect(sameSchema.errors.map((e) => e.code)).toContain("SOURCE_EQUALS_TARGET");

    const sqlInjection = mod.validateSnapshotConfig({
      env: {
        APP_ENV: "preview",
        DATABASE_URL: "postgresql://user:pw@db.proj.supabase.co:5432/postgres?schema=preview",
      },
      argv: ["--target-schema=preview;DROP TABLE users"],
    });
    expect(sqlInjection.ok).toBe(false);
    expect(sqlInjection.errors.map((e) => e.code)).toContain("INVALID_TARGET_SCHEMA");
  });

  it("accepts valid isolated preview config and rewrites target connection URL schema", async () => {
    const mod = await loadSnapshotModule();

    const valid = mod.validateSnapshotConfig({
      env: {
        APP_ENV: "development",
        DATABASE_URL: "postgresql://user:pw@db.proj.supabase.co:5432/postgres?schema=public",
        PREVIEW_DEV_MAL_USERS: "VilcOtaku, second_user",
      },
      argv: ["--target-schema=preview", "--dry-run", "--force"],
    });
    expect(valid.ok).toBe(true);
    expect(valid.config).not.toBeNull();
    expect(valid.config?.sourceSchema).toBe("public");
    expect(valid.config?.targetSchema).toBe("preview");
    expect(valid.config?.usernames).toEqual(["vilcotaku", "second_user"]);
    expect(valid.config?.dryRun).toBe(true);
    expect(valid.config?.force).toBe(true);
    expect(valid.config?.databaseUrl).toContain("schema=preview");
  });

  it("intersects source and target columns safely across schema drift", async () => {
    const mod = await loadSnapshotModule();
    const common = mod.intersectTableColumns(
      ["id", "malUserId", "malUsername", "legacyCol"],
      ["id", "malUserId", "malUsername", "newPreviewFeatureCol"]
    );
    expect(common).toEqual(["id", "malUserId", "malUsername"]);

    expect(() => mod.intersectTableColumns(["id; DROP TABLE"], ["id; DROP TABLE"])).toThrow(
      /unsafe/i
    );
  });

  it("exits non-zero from CLI when targeting production or public schema", () => {
    const res = runSnapshotCli(["--dry-run"], {
      VERCEL_ENV: "production",
      DATABASE_URL: "postgresql://user:pw@db.proj.supabase.co:5432/postgres?schema=public",
    });
    expect(res.ok).toBe(false);
    expect(res.output).toContain("SNAPSHOT_BLOCKED_IN_PRODUCTION");
    expect(res.output).toContain("TARGET_SCHEMA_NOT_ISOLATED");
  });
});
