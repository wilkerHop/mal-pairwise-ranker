import { describe, expect, it } from "vitest";
import {
  assertEnvironmentIsolation,
  EnvironmentIsolationError,
  isTestSeedEnvironmentSafe,
  isValidPostgresSchemaName,
  parsePostgresTarget,
  resolveAppEnvironment,
  validateEnvironmentIsolation,
  type EnvLike,
} from "./isolation";

const VALID_PROD_SECRET = "a".repeat(64);
const VALID_PROD_SESSION = "b".repeat(64);

function makeProdEnv(overrides: Partial<EnvLike> = {}): EnvLike {
  return {
    VERCEL: "1",
    VERCEL_ENV: "production",
    NODE_ENV: "production",
    DATABASE_URL:
      "postgresql://postgres.prodref123:supersecret@aws-0-us-west-2.pooler.supabase.com:6543/postgres?pgbouncer=true",
    DIRECT_URL: "postgresql://postgres:supersecret@db.prodref123.supabase.co:5432/postgres",
    NEXT_PUBLIC_APP_URL: "https://mal-pairwise-ranker.vercel.app",
    MAL_REDIRECT_URI: "https://mal-pairwise-ranker.vercel.app/api/auth/callback/mal",
    MAL_CLIENT_ID: "real-prod-client-id",
    MAL_CLIENT_SECRET: "real-prod-client-secret",
    TOKEN_ENCRYPTION_KEY: VALID_PROD_SECRET,
    SESSION_SECRET: VALID_PROD_SESSION,
    ...overrides,
  };
}

function makePreviewEnv(overrides: Partial<EnvLike> = {}): EnvLike {
  return {
    VERCEL: "1",
    VERCEL_ENV: "preview",
    NODE_ENV: "production",
    DATABASE_URL:
      "postgresql://postgres.prodref123:supersecret@aws-0-us-west-2.pooler.supabase.com:6543/postgres?pgbouncer=true&schema=preview",
    DIRECT_URL:
      "postgresql://postgres:supersecret@db.prodref123.supabase.co:5432/postgres?schema=preview",
    PRODUCTION_SUPABASE_PROJECT_REF: "prodref123",
    NEXT_PUBLIC_APP_URL: "https://mal-pairwise-ranker-git-feat.vercel.app",
    MAL_REDIRECT_URI: "https://mal-pairwise-ranker-git-feat.vercel.app/api/auth/callback/mal",
    ENABLE_PREVIEW_DEV_AUTH: "true",
    ...overrides,
  };
}

function makeTestEnv(overrides: Partial<EnvLike> = {}): EnvLike {
  return {
    APP_ENV: "test",
    NODE_ENV: "test",
    ENABLE_TEST_AUTH: "true",
    DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/mal_ranker_test?schema=public",
    DIRECT_URL: "postgresql://postgres:postgres@localhost:5432/mal_ranker_test?schema=public",
    NEXT_PUBLIC_APP_URL: "http://127.0.0.1:3000",
    MAL_REDIRECT_URI: "http://127.0.0.1:3000/api/auth/callback/mal",
    ...overrides,
  };
}

describe("parsePostgresTarget", () => {
  it("normalizes Supabase Transaction Pooler and Direct URLs to the same logical fingerprint", () => {
    const pooler = parsePostgresTarget(
      "postgresql://postgres.AbCd1234:pass@aws-0-us-west-2.pooler.supabase.com:6543/postgres?pgbouncer=true&schema=preview"
    );
    const direct = parsePostgresTarget(
      "postgresql://postgres:pass@db.abcd1234.supabase.co:5432/postgres?schema=preview"
    );

    expect(pooler).not.toBeNull();
    expect(direct).not.toBeNull();
    expect(pooler?.supabaseProjectRef).toBe("abcd1234");
    expect(direct?.supabaseProjectRef).toBe("abcd1234");
    expect(pooler?.fingerprint).toBe("supabase:abcd1234/postgres?schema=preview");
    expect(direct?.fingerprint).toBe("supabase:abcd1234/postgres?schema=preview");
    expect(pooler?.isLocal).toBe(false);
  });

  it("identifies local hosts and defaults schema to public", () => {
    const local = parsePostgresTarget("postgresql://postgres:postgres@localhost:5432/mal_ranker_dev");
    expect(local).toEqual({
      host: "localhost",
      port: 5432,
      database: "mal_ranker_dev",
      schema: "public",
      supabaseProjectRef: null,
      logicalHost: "localhost",
      fingerprint: "localhost/mal_ranker_dev?schema=public",
      isLocal: true,
    });
  });

  it("rejects non-postgres URLs, duplicate schema params, and invalid/uppercase schema names", () => {
    expect(parsePostgresTarget("mysql://root:pass@localhost:3306/app")).toBeNull();
    expect(parsePostgresTarget("not-a-url")).toBeNull();
    expect(parsePostgresTarget("")).toBeNull();
    expect(parsePostgresTarget("postgresql://postgres:pass@localhost:5432/bad%ZZdb")).toBeNull();
    expect(
      parsePostgresTarget("postgresql://postgres.%ZZref:pass@aws-0-us-west-2.pooler.supabase.com:6543/postgres")
    ).toBeNull();
    expect(
      parsePostgresTarget(
        "postgresql://postgres:postgres@localhost:5432/mal_ranker_dev?schema=public&schema=preview"
      )
    ).toBeNull();
    const mixedCase = parsePostgresTarget(
      "postgresql://postgres:postgres@localhost:5432/mal_ranker_dev?schema=Preview"
    );
    expect(mixedCase?.schema).toBe("Preview");
    expect(isValidPostgresSchemaName("Preview")).toBe(false);
    expect(isValidPostgresSchemaName("preview_pr_37")).toBe(true);
    expect(isValidPostgresSchemaName("preview; DROP TABLE users;--")).toBe(false);
  });
});

describe("resolveAppEnvironment", () => {
  it("resolves Vercel production/preview and blocks APP_ENV spoofing on Vercel", () => {
    expect(resolveAppEnvironment({ VERCEL: "1", VERCEL_ENV: "production" })).toBe("production");
    expect(resolveAppEnvironment({ VERCEL: "1", VERCEL_ENV: "preview" })).toBe("preview");

    expect(() =>
      resolveAppEnvironment({ VERCEL: "1", VERCEL_ENV: "production", APP_ENV: "preview" })
    ).toThrow(EnvironmentIsolationError);

    expect(() =>
      resolveAppEnvironment({ VERCEL: "1", VERCEL_ENV: "preview", APP_ENV: "production" })
    ).toThrow(EnvironmentIsolationError);

    expect(() =>
      resolveAppEnvironment({ VERCEL: "1", VERCEL_ENV: "preview", APP_ENV: "development" })
    ).toThrow(EnvironmentIsolationError);

    expect(() =>
      resolveAppEnvironment({ VERCEL: "1", VERCEL_ENV: "preview", APP_ENV: "test" })
    ).toThrow(EnvironmentIsolationError);

    expect(() => resolveAppEnvironment({ VERCEL: "1", VERCEL_ENV: undefined })).toThrow(
      EnvironmentIsolationError
    );
  });

  it("resolves local development and CI/E2E test environments accurately", () => {
    expect(resolveAppEnvironment({ NODE_ENV: "development" })).toBe("development");
    expect(resolveAppEnvironment({ NODE_ENV: "test" })).toBe("test");
    expect(
      resolveAppEnvironment({
        NODE_ENV: "production",
        ENABLE_TEST_AUTH: "true",
      })
    ).toBe("test");
    expect(
      resolveAppEnvironment({
        NODE_ENV: "production",
        CI: "true",
        DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/mal_ranker_test",
      })
    ).toBe("test");
  });
});

describe("validateEnvironmentIsolation", () => {
  it("accepts a clean production configuration with matching Supabase pooler & direct URLs", () => {
    const report = validateEnvironmentIsolation(makeProdEnv());
    expect(report.ok).toBe(true);
    if (report.ok) {
      expect(report.environment).toBe("production");
      expect(report.databaseTarget.fingerprint).toBe("supabase:prodref123/postgres?schema=public");
    }
  });

  it("blocks DATABASE_URL and DIRECT_URL pointing to different projects or schemas", () => {
    const differentSchema = validateEnvironmentIsolation(
      makePreviewEnv({
        DIRECT_URL: "postgresql://postgres:supersecret@db.prodref123.supabase.co:5432/postgres",
      })
    );
    expect(differentSchema.ok).toBe(false);
    expect(differentSchema.violations.map((v) => v.code)).toContain("DATABASE_DIRECT_URL_MISMATCH");

    const differentProject = validateEnvironmentIsolation(
      makeProdEnv({
        DIRECT_URL: "postgresql://postgres:supersecret@db.otherref999.supabase.co:5432/postgres",
      })
    );
    expect(differentProject.ok).toBe(false);
    expect(differentProject.violations.map((v) => v.code)).toContain("DATABASE_DIRECT_URL_MISMATCH");
  });

  it("blocks production contamination vectors (local DB, preview schema, dev/test flags, placeholder secrets)", () => {
    const report = validateEnvironmentIsolation(
      makeProdEnv({
        DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/mal_ranker_test?schema=preview",
        DIRECT_URL: "postgresql://postgres:postgres@localhost:5432/mal_ranker_test?schema=preview",
        ENABLE_TEST_AUTH: "true",
        ENABLE_PREVIEW_DEV_AUTH: "true",
        NEXT_PUBLIC_APP_URL: "http://localhost:3000",
        MAL_CLIENT_ID: "ci_test_client_id",
        TOKEN_ENCRYPTION_KEY: "0000000000000000000000000000000000000000000000000000000000000000",
      })
    );

    expect(report.ok).toBe(false);
    const codes = report.violations.map((v) => v.code);
    expect(codes).toContain("PROD_LOCAL_DATABASE");
    expect(codes).toContain("PROD_NON_PROD_DATABASE_NAME");
    expect(codes).toContain("PROD_NON_PROD_SCHEMA");
    expect(codes).toContain("PROD_TEST_AUTH_ENABLED");
    expect(codes).toContain("PROD_PREVIEW_AUTH_ENABLED");
    expect(codes).toContain("PROD_INSECURE_URL");
    expect(codes).toContain("PROD_PLACEHOLDER_SECRET");
  });

  it("allows preview with isolated ?schema=preview OR dedicated preview Supabase project", () => {
    expect(validateEnvironmentIsolation(makePreviewEnv()).ok).toBe(true);

    const dedicatedPreviewProject = validateEnvironmentIsolation(
      makePreviewEnv({
        DATABASE_ENV: "preview",
        DATABASE_URL:
          "postgresql://postgres.previewref999:secret@aws-0-us-west-2.pooler.supabase.com:6543/postgres?pgbouncer=true",
        DIRECT_URL: "postgresql://postgres:secret@db.previewref999.supabase.co:5432/postgres",
        PRODUCTION_SUPABASE_PROJECT_REF: "prodref123",
      })
    );
    expect(dedicatedPreviewProject.ok).toBe(true);
  });

  it("blocks preview from connecting to remote public schema or matching production ref", () => {
    // Copy-pasted prod URL on remote public schema without isolation
    const unisolated = validateEnvironmentIsolation(
      makePreviewEnv({
        PRODUCTION_SUPABASE_PROJECT_REF: undefined,
        DATABASE_URL:
          "postgresql://postgres.prodref123:supersecret@aws-0-us-west-2.pooler.supabase.com:6543/postgres?pgbouncer=true",
        DIRECT_URL: "postgresql://postgres:supersecret@db.prodref123.supabase.co:5432/postgres",
      })
    );
    expect(unisolated.ok).toBe(false);
    expect(unisolated.violations.map((v) => v.code)).toContain("PREVIEW_REQUIRES_ISOLATED_DATABASE");

    // Even with DATABASE_ENV=preview, matching PRODUCTION_SUPABASE_PROJECT_REF on public is blocked!
    const prodRefCollision = validateEnvironmentIsolation(
      makePreviewEnv({
        DATABASE_ENV: "preview",
        PRODUCTION_SUPABASE_PROJECT_REF: "prodref123",
        DATABASE_URL:
          "postgresql://postgres.prodref123:supersecret@aws-0-us-west-2.pooler.supabase.com:6543/postgres?pgbouncer=true",
        DIRECT_URL: "postgresql://postgres:supersecret@db.prodref123.supabase.co:5432/postgres",
      })
    );
    expect(prodRefCollision.ok).toBe(false);
    expect(prodRefCollision.violations.map((v) => v.code)).toContain(
      "NON_PROD_TARGETS_PRODUCTION_DB"
    );
  });

  it("blocks development from accidentally pointing at remote public production schema", () => {
    const contaminatedDev = validateEnvironmentIsolation({
      APP_ENV: "development",
      NODE_ENV: "development",
      DATABASE_URL: "postgresql://postgres:secret@db.prodref123.supabase.co:5432/postgres",
      DIRECT_URL: "postgresql://postgres:secret@db.prodref123.supabase.co:5432/postgres",
    });
    expect(contaminatedDev.ok).toBe(false);
    expect(contaminatedDev.violations.map((v) => v.code)).toContain("DEV_REQUIRES_ISOLATED_DATABASE");

    const isolatedLocalDev = validateEnvironmentIsolation({
      APP_ENV: "development",
      NODE_ENV: "development",
      DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/mal_ranker_dev",
      DIRECT_URL: "postgresql://postgres:postgres@localhost:5432/mal_ranker_dev",
    });
    expect(isolatedLocalDev.ok).toBe(true);

    const isolatedRemoteSchemaDev = validateEnvironmentIsolation({
      APP_ENV: "development",
      NODE_ENV: "development",
      DATABASE_URL:
        "postgresql://postgres:secret@db.prodref123.supabase.co:5432/postgres?schema=development",
      DIRECT_URL:
        "postgresql://postgres:secret@db.prodref123.supabase.co:5432/postgres?schema=development",
      PRODUCTION_SUPABASE_PROJECT_REF: "prodref123",
    });
    expect(isolatedRemoteSchemaDev.ok).toBe(true);
  });

  it("blocks test environment and /api/test/seed from touching remote non-test databases", () => {
    expect(isTestSeedEnvironmentSafe(makeTestEnv())).toBe(true);

    // Even locally with ENABLE_TEST_AUTH=true, pointing DATABASE_URL to remote Supabase public MUST fail closed!
    const remoteProdTest = makeTestEnv({
      DATABASE_URL: "postgresql://postgres:secret@db.prodref123.supabase.co:5432/postgres",
      DIRECT_URL: "postgresql://postgres:secret@db.prodref123.supabase.co:5432/postgres",
    });
    expect(validateEnvironmentIsolation(remoteProdTest).ok).toBe(false);
    expect(isTestSeedEnvironmentSafe(remoteProdTest)).toBe(false);

    // Remote DB whose name merely contains "test" as a substring (e.g. "contest" / "latest") is rejected
    const substringRemote = makeTestEnv({
      DATABASE_URL: "postgresql://postgres:secret@db.prodref123.supabase.co:5432/contest",
      DIRECT_URL: "postgresql://postgres:secret@db.prodref123.supabase.co:5432/contest",
    });
    expect(validateEnvironmentIsolation(substringRemote).ok).toBe(false);

    // On Vercel or HTTPS (case-insensitive / trimmed), test seed MUST fail closed even with local DB string
    expect(isTestSeedEnvironmentSafe(makeTestEnv({ VERCEL: "1", VERCEL_ENV: "preview" }))).toBe(
      false
    );
    expect(
      isTestSeedEnvironmentSafe(
        makeTestEnv({ NEXT_PUBLIC_APP_URL: "  HTTPS://mal-pairwise-ranker.vercel.app " })
      )
    ).toBe(false);
  });

  it("handles bracketed IPv6 loopback URLs in local and production checks", () => {
    expect(
      resolveAppEnvironment({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://postgres:postgres@[::1]:5432/mal_ranker_dev",
        NEXT_PUBLIC_APP_URL: "http://[::1]:3000",
      })
    ).toBe("development");

    const prodWithIpv6Loopback = validateEnvironmentIsolation(
      makeProdEnv({
        NEXT_PUBLIC_APP_URL: "https://[::1]:3000",
      })
    );
    expect(prodWithIpv6Loopback.ok).toBe(false);
    expect(prodWithIpv6Loopback.violations.map((v) => v.code)).toContain("PROD_INSECURE_URL");
  });

  it("throws EnvironmentIsolationError with violation details via assertEnvironmentIsolation", () => {
    expect(() =>
      assertEnvironmentIsolation(makeProdEnv({ ENABLE_PREVIEW_DEV_AUTH: "true" }))
    ).toThrow(EnvironmentIsolationError);
  });
});
