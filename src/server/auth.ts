import { cookies } from "next/headers";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth/session";
import { getServerEnv } from "@/lib/env";
import { db } from "./db";

export function isSecureCookieEnv(): boolean {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  return appUrl.startsWith("https://") || process.env.VERCEL === "1";
}

export async function getSessionUserId(): Promise<string | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) {
    return null;
  }

  const env = getServerEnv();
  const payload = verifySessionToken(rawToken, env.SESSION_SECRET);
  return payload?.userId ?? null;
}

export async function getCurrentUser() {
  const userId = await getSessionUserId();
  if (!userId) {
    return null;
  }

  return db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      malUserId: true,
      malUsername: true,
      avatarUrl: true,
      excludeHentai: true,
      lastSyncedAt: true,
      _count: {
        select: {
          animeEntries: true,
          collections: true,
        },
      },
    },
  });
}
