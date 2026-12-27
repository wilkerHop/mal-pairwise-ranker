import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  assertRuntimeDatabaseEnvironment,
  EnvironmentContaminationError,
  resetRuntimeDatabaseEnvironmentCache,
  verifyDatabaseEnvironmentSentinel,
  type EnvironmentGuardDbLike,
  type EnvironmentGuardRow,
} from "./db-guard";

function createMockDb(params: {
  row?: EnvironmentGuardRow | null;
  upsertReturn?: EnvironmentGuardRow;
  findError?: unknown;
  userCount?: number;
}) {
  const findUnique = vi.fn(async () => {
    if (params.findError) {
      throw params.findError;
    }
    return params.row ?? null;
  });
  const upsert = vi.fn(
    async (args: {
      create: { id: string; environment: string; schemaName: string };
      update: Record<string, never>;
    }): Promise<EnvironmentGuardRow> =>
      params.upsertReturn ?? {
        id: args.create.id,
        environment: args.create.environment,
        schemaName: args.create.schemaName,
      }
  );
  const count = vi.fn(async () => params.userCount ?? 0);

  const client: EnvironmentGuardDbLike = {
    environmentGuard: { findUnique, upsert },
    user: { count },
  };
  return { client, findUnique, upsert, count };
}

describe("verifyDatabaseEnvironmentSentinel", () => {
  beforeEach(() => {
    resetRuntimeDatabaseEnvironmentCache();
  });

  it("verifies when database sentinel matches runtime environment", async () => {
    const { client } = createMockDb({
      row: { id: "singleton", environment: "preview", schemaName: "preview" },
    });

    const result = await verifyDatabaseEnvironmentSentinel(client, {
      expectedEnvironment: "preview",
      schemaName: "preview",
      isLocal: false,
      allowBootstrap: false,
      requireInitialized: true,
    });

    expect(result).toEqual({
      verified: true,
      status: "matched",
      expectedEnvironment: "preview",
      actualEnvironment: "preview",
      schemaName: "preview",
    });
  });

  it("blocks cross-environment contamination when preview connects to a production-stamped DB", async () => {
    const { client } = createMockDb({
      row: { id: "singleton", environment: "production", schemaName: "public" },
    });

    await expect(
      verifyDatabaseEnvironmentSentinel(client, {
        expectedEnvironment: "preview",
        schemaName: "public",
        isLocal: false,
        allowBootstrap: true,
        requireInitialized: false,
      })
    ).rejects.toThrow(EnvironmentContaminationError);
  });

  it("blocks cross-environment contamination when production connects to a preview-stamped DB", async () => {
    const { client } = createMockDb({
      row: { id: "singleton", environment: "preview", schemaName: "preview" },
    });

    await expect(
      verifyDatabaseEnvironmentSentinel(client, {
        expectedEnvironment: "production",
        schemaName: "public",
        isLocal: false,
        allowBootstrap: false,
        requireInitialized: false,
      })
    ).rejects.toThrow(EnvironmentContaminationError);
  });

  it("refuses to auto-stamp non-production onto an unstamped remote DB that already has users", async () => {
    const { client, upsert } = createMockDb({
      row: null,
      userCount: 12,
    });

    await expect(
      verifyDatabaseEnvironmentSentinel(client, {
        expectedEnvironment: "preview",
        schemaName: "preview",
        isLocal: false,
        allowBootstrap: true,
        requireInitialized: false,
      })
    ).rejects.toThrow(EnvironmentContaminationError);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("bootstraps sentinel on an empty isolated preview DB or local test DB", async () => {
    const { client, upsert } = createMockDb({
      row: null,
      userCount: 0,
    });

    const result = await verifyDatabaseEnvironmentSentinel(client, {
      expectedEnvironment: "preview",
      schemaName: "preview",
      isLocal: false,
      allowBootstrap: true,
      requireInitialized: false,
    });

    expect(result.verified).toBe(true);
    expect(result.status).toBe("bootstrapped");
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ update: {} }));
  });

  it("throws EnvironmentContaminationError when a concurrent environment stamps first during bootstrap", async () => {
    const { client, upsert } = createMockDb({
      row: null,
      userCount: 0,
      upsertReturn: { id: "singleton", environment: "production", schemaName: "public" },
    });

    await expect(
      verifyDatabaseEnvironmentSentinel(client, {
        expectedEnvironment: "preview",
        schemaName: "preview",
        isLocal: false,
        allowBootstrap: true,
        requireInitialized: false,
      })
    ).rejects.toThrow(EnvironmentContaminationError);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ update: {} }));
  });

  it("handles missing EnvironmentGuard table (P2021) according to requireInitialized", async () => {
    const { client } = createMockDb({
      findError: { code: "P2021", message: "The table public.EnvironmentGuard does not exist." },
    });

    const soft = await verifyDatabaseEnvironmentSentinel(client, {
      expectedEnvironment: "production",
      schemaName: "public",
      isLocal: false,
      allowBootstrap: false,
      requireInitialized: false,
    });
    expect(soft.verified).toBe(false);
    expect(soft.status).toBe("table_missing");

    await expect(
      verifyDatabaseEnvironmentSentinel(client, {
        expectedEnvironment: "production",
        schemaName: "public",
        isLocal: false,
        allowBootstrap: false,
        requireInitialized: true,
      })
    ).rejects.toThrow(EnvironmentContaminationError);
  });

  it("caches verified runtime sentinel per (environment, fingerprint) and bypasses when requested", async () => {
    const { client, findUnique } = createMockDb({
      row: { id: "singleton", environment: "test", schemaName: "public" },
    });

    const env = {
      APP_ENV: "test",
      DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/mal_ranker_test?schema=public",
      DIRECT_URL: "postgresql://postgres:postgres@localhost:5432/mal_ranker_test?schema=public",
    };

    const first = await assertRuntimeDatabaseEnvironment(client, env);
    const second = await assertRuntimeDatabaseEnvironment(client, env);
    expect(first.verified).toBe(true);
    expect(second.verified).toBe(true);
    expect(findUnique).toHaveBeenCalledTimes(1);

    await assertRuntimeDatabaseEnvironment(client, env, { bypassCache: true });
    expect(findUnique).toHaveBeenCalledTimes(2);
  });
});
