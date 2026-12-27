import { NextRequest, NextResponse } from "next/server";
import { validateEnvironmentIsolation } from "@/lib/env/isolation";
import { verifyDbEnvironment } from "@/server/db";
import { EnvironmentContaminationError } from "@/server/db-guard";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const isolation = validateEnvironmentIsolation(process.env);
  const envHeader = isolation.environment ?? "unknown";
  const detail = request.nextUrl.searchParams.get("detail");

  if (detail !== "env") {
    return NextResponse.json(
      {
        status: "ok",
        service: "mal-pairwise-ranker",
      },
      {
        headers: {
          "Cache-Control": "no-store",
          "X-App-Environment": envHeader,
        },
      }
    );
  }

  if (!isolation.ok) {
    return NextResponse.json(
      {
        status: "error",
        service: "mal-pairwise-ranker",
        environment: isolation.environment,
        isolated: false,
        violationCodes: isolation.violations.map((v) => v.code),
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
          "X-App-Environment": envHeader,
        },
      }
    );
  }

  try {
    const sentinel = await verifyDbEnvironment({ bypassCache: true });
    return NextResponse.json(
      {
        status: "ok",
        service: "mal-pairwise-ranker",
        environment: isolation.environment,
        isolated: true,
        database: {
          schema: isolation.databaseTarget.schema,
          isLocal: isolation.databaseTarget.isLocal,
        },
        sentinel: {
          verified: sentinel.verified,
          status: sentinel.status,
          environment: sentinel.actualEnvironment,
        },
      },
      {
        headers: {
          "Cache-Control": "no-store",
          "X-App-Environment": isolation.environment,
        },
      }
    );
  } catch (err) {
    const isContamination = err instanceof EnvironmentContaminationError;
    return NextResponse.json(
      {
        status: "error",
        service: "mal-pairwise-ranker",
        environment: isolation.environment,
        isolated: false,
        error: isContamination ? "database_environment_mismatch" : "database_check_failed",
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
          "X-App-Environment": isolation.environment,
        },
      }
    );
  }
}
