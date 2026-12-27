import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EnvironmentIsolationError } from "@/lib/env/isolation";
import { getServerEnv, resetServerEnvCache } from "./env";

describe("getServerEnv isolation enforcement", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetServerEnvCache();
  });

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, originalEnv);
    resetServerEnvCache();
  });

  it("returns resolvedEnvironment and databaseTarget for an isolated test environment", () => {
    process.env.APP_ENV = "test";
    process.env.DATABASE_URL =
      "postgresql://postgres:postgres@localhost:5432/mal_ranker_test?schema=public";
    process.env.DIRECT_URL =
      "postgresql://postgres:postgres@localhost:5432/mal_ranker_test?schema=public";
    process.env.MAL_CLIENT_ID = "ci_test_client_id";
    process.env.MAL_REDIRECT_URI = "http://127.0.0.1:3000/api/auth/callback/mal";
    process.env.TOKEN_ENCRYPTION_KEY = "a".repeat(64);
    process.env.SESSION_SECRET = "b".repeat(40);
    process.env.NEXT_PUBLIC_APP_URL = "http://127.0.0.1:3000";

    const env = getServerEnv();
    expect(env.resolvedEnvironment).toBe("test");
    expect(env.databaseTarget.fingerprint).toBe("localhost/mal_ranker_test?schema=public");
  });

  it("throws EnvironmentIsolationError when preview points to remote public schema", () => {
    process.env.VERCEL = "1";
    process.env.VERCEL_ENV = "preview";
    delete process.env.APP_ENV;
    delete process.env.DATABASE_ENV;
    process.env.DATABASE_URL =
      "postgresql://postgres:secret@db.prodref123.supabase.co:5432/postgres";
    process.env.DIRECT_URL =
      "postgresql://postgres:secret@db.prodref123.supabase.co:5432/postgres";
    process.env.MAL_CLIENT_ID = "preview-client-id";
    process.env.MAL_REDIRECT_URI = "https://preview.vercel.app/api/auth/callback/mal";
    process.env.TOKEN_ENCRYPTION_KEY = "c".repeat(64);
    process.env.SESSION_SECRET = "d".repeat(40);
    process.env.NEXT_PUBLIC_APP_URL = "https://preview.vercel.app";

    expect(() => getServerEnv()).toThrow(EnvironmentIsolationError);
  });
});
