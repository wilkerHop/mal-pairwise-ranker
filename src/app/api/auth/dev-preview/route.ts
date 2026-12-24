import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getAllowedDevMalUsers,
  isAllowedDevMalUser,
  isPreviewDevModeAllowed,
} from "@/lib/auth/dev-preview";
import {
  createSessionToken,
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { getServerEnv } from "@/lib/env";
import { getCurrentUserBasic, isCurrentSessionDevPreview, isSecureCookieEnv } from "@/server/auth";
import { db } from "@/server/db";

const switchUserSchema = z.object({
  username: z.string().trim().min(1).max(64),
});

function getRequestHost(request: NextRequest): string | null {
  return request.headers.get("x-forwarded-host") ?? request.headers.get("host");
}

function notFoundIfDisabled(request: NextRequest): NextResponse | null {
  if (!isPreviewDevModeAllowed(process.env, getRequestHost(request))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return null;
}

export async function GET(request: NextRequest) {
  const blocked = notFoundIfDisabled(request);
  if (blocked) {
    return blocked;
  }

  const allowlist = getAllowedDevMalUsers();
  const [savedUsers, activeUser, isDevPreviewSession] = await Promise.all([
    db.user.findMany({
      where: {
        OR: allowlist.map((username) => ({
          malUsername: { equals: username, mode: "insensitive" as const },
        })),
      },
      select: {
        malUsername: true,
        avatarUrl: true,
        _count: {
          select: {
            animeEntries: true,
            collections: true,
          },
        },
      },
      orderBy: { malUsername: "asc" },
    }),
    getCurrentUserBasic(),
    isCurrentSessionDevPreview(),
  ]);

  return NextResponse.json(
    {
      enabled: true,
      activeUsername: activeUser?.malUsername ?? null,
      isDevPreviewSession,
      users: savedUsers.map((u) => ({
        malUsername: u.malUsername,
        avatarUrl: u.avatarUrl,
        animeCount: u._count.animeEntries,
        collectionCount: u._count.collections,
      })),
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

export async function POST(request: NextRequest) {
  const blocked = notFoundIfDisabled(request);
  if (blocked) {
    return blocked;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = switchUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid developer username" }, { status: 400 });
  }

  if (!isAllowedDevMalUser(parsed.data.username)) {
    return NextResponse.json(
      { error: "This MAL username is not in the developer preview allowlist." },
      { status: 403 }
    );
  }

  const user = await db.user.findFirst({
    where: {
      malUsername: { equals: parsed.data.username, mode: "insensitive" },
    },
    select: {
      id: true,
      malUsername: true,
    },
  });

  if (!user) {
    return NextResponse.json(
      {
        error: `No pre-saved data found for "${parsed.data.username}". Sign in on production once to sync their entries first.`,
      },
      { status: 404 }
    );
  }

  const env = getServerEnv();
  const sessionToken = createSessionToken(
    user.id,
    env.SESSION_SECRET,
    Math.floor(Date.now() / 1000),
    "dev_preview"
  );

  const response = NextResponse.json({
    ok: true,
    malUsername: user.malUsername,
    mode: "dev_preview",
  });

  response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
    ...getSessionCookieOptions(isSecureCookieEnv()),
    maxAge: 60 * 60 * 24,
  });

  return response;
}

export async function DELETE(request: NextRequest) {
  const blocked = notFoundIfDisabled(request);
  if (blocked) {
    return blocked;
  }

  const response = NextResponse.json({ ok: true, mode: "off" });
  response.cookies.delete(SESSION_COOKIE_NAME);
  return response;
}
