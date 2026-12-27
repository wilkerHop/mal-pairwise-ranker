import { expect, test } from "@playwright/test";

test("health endpoint confirms isolated test environment and stamped database sentinel without leaking secrets", async ({
  request,
}) => {
  const basicRes = await request.get("/api/health");
  expect(basicRes.ok()).toBe(true);
  expect(basicRes.headers()["x-app-environment"]).toBe("test");
  expect(await basicRes.json()).toEqual({
    status: "ok",
    service: "mal-pairwise-ranker",
  });

  const detailRes = await request.get("/api/health?detail=env");
  expect(detailRes.ok()).toBe(true);
  const rawText = await detailRes.text();

  // Never leak credentials or raw connection strings in health output
  expect(rawText).not.toContain("postgresql://");
  expect(rawText).not.toContain("postgres://");
  expect(rawText).not.toContain("supabase.co");

  const body = JSON.parse(rawText) as {
    status: string;
    service: string;
    environment: string;
    isolated: boolean;
    database: { schema: string; isLocal: boolean };
    sentinel: { verified: boolean; status: string; environment: string | null };
  };

  expect(body).toEqual({
    status: "ok",
    service: "mal-pairwise-ranker",
    environment: "test",
    isolated: true,
    database: {
      schema: "public",
      isLocal: true,
    },
    sentinel: {
      verified: true,
      status: "matched",
      environment: "test",
    },
  });
});
