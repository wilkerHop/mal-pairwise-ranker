import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const GUARD_SCRIPT = path.resolve(process.cwd(), "scripts/db-env-guard.mjs");

function runGuardCheck(envOverrides: Record<string, string | undefined>): {
  ok: boolean;
  output: string;
} {
  const cleanEnv: Record<string, string | undefined> = {
    PATH: process.env.PATH,
    SKIP_DOTENV_LOAD: "1",
    ...envOverrides,
  };

  try {
    const stdout = execFileSync(process.execPath, [GUARD_SCRIPT, "check"], {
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

describe("scripts/db-env-guard.mjs CLI delivery gate", () => {
  it("passes on isolated preview schema configuration", () => {
    const res = runGuardCheck({
      VERCEL: "1",
      VERCEL_ENV: "preview",
      DATABASE_URL:
        "postgresql://postgres.prodref123:pw@aws-0-us-west-2.pooler.supabase.com:6543/postgres?pgbouncer=true&schema=preview",
      DIRECT_URL:
        "postgresql://postgres:pw@db.prodref123.supabase.co:5432/postgres?schema=preview",
      PRODUCTION_SUPABASE_PROJECT_REF: "prodref123",
      NEXT_PUBLIC_APP_URL: "https://mal-pairwise-ranker-git-feat.vercel.app",
    });
    expect(res.ok).toBe(true);
    expect(res.output).toContain("env=preview");
    expect(res.output).toContain("schema=preview");
  });

  it("fails closed when preview points to remote public schema without isolation", () => {
    const res = runGuardCheck({
      VERCEL: "1",
      VERCEL_ENV: "preview",
      DATABASE_URL:
        "postgresql://postgres.prodref123:pw@aws-0-us-west-2.pooler.supabase.com:6543/postgres?pgbouncer=true",
      DIRECT_URL: "postgresql://postgres:pw@db.prodref123.supabase.co:5432/postgres",
    });
    expect(res.ok).toBe(false);
    expect(res.output).toContain("PREVIEW_REQUIRES_ISOLATED_DATABASE");
  });

  it("fails closed when production targets preview schema or enables dev/test auth", () => {
    const res = runGuardCheck({
      VERCEL: "1",
      VERCEL_ENV: "production",
      DATABASE_URL:
        "postgresql://postgres:pw@db.prodref123.supabase.co:5432/postgres?schema=preview",
      DIRECT_URL:
        "postgresql://postgres:pw@db.prodref123.supabase.co:5432/postgres?schema=preview",
      ENABLE_PREVIEW_DEV_AUTH: "true",
      NEXT_PUBLIC_APP_URL: "https://mal-pairwise-ranker.vercel.app",
    });
    expect(res.ok).toBe(false);
    expect(res.output).toContain("PROD_NON_PROD_SCHEMA");
    expect(res.output).toContain("PROD_PREVIEW_AUTH_ENABLED");
  });

  it("fails closed when DATABASE_URL and DIRECT_URL point to different schemas", () => {
    const res = runGuardCheck({
      APP_ENV: "development",
      DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/mal_ranker_dev?schema=dev",
      DIRECT_URL: "postgresql://postgres:postgres@localhost:5432/mal_ranker_dev?schema=public",
    });
    expect(res.ok).toBe(false);
    expect(res.output).toContain("DATABASE_DIRECT_URL_MISMATCH");
  });

  it("blocks APP_ENV=development override on Vercel Preview", () => {
    const res = runGuardCheck({
      VERCEL: "1",
      VERCEL_ENV: "preview",
      APP_ENV: "development",
      DATABASE_URL:
        "postgresql://postgres:pw@db.prodref123.supabase.co:5432/postgres?schema=preview",
      DIRECT_URL:
        "postgresql://postgres:pw@db.prodref123.supabase.co:5432/postgres?schema=preview",
    });
    expect(res.ok).toBe(false);
    expect(res.output).toContain("APP_ENV_VERCEL_MISMATCH");
  });

  it("rejects duplicate or mixed-case schema parameters", () => {
    const duplicate = runGuardCheck({
      VERCEL: "1",
      VERCEL_ENV: "preview",
      DATABASE_URL:
        "postgresql://postgres:pw@db.prodref123.supabase.co:5432/postgres?schema=public&schema=preview",
    });
    expect(duplicate.ok).toBe(false);
    expect(duplicate.output).toContain("INVALID_DATABASE_URL");

    const uppercase = runGuardCheck({
      VERCEL: "1",
      VERCEL_ENV: "preview",
      DATABASE_URL:
        "postgresql://postgres:pw@db.prodref123.supabase.co:5432/postgres?schema=Preview",
    });
    expect(uppercase.ok).toBe(false);
    expect(uppercase.output).toContain("INVALID_DATABASE_SCHEMA");
  });
});
