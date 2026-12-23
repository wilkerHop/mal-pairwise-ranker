import { cache } from "react";
import { cookies } from "next/headers";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth/session";
import { getServerEnv } from "@/lib/env";
import { db } from "./db";

export function isSecureCookieEnv(): boolean {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  return appUrl.startsWith("https://") || process.env.VERCEL === "1";
}

export const getSessionUserId = cache(async (): Promise<string | null> => {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) {
    return null;
  }

  const env = getServerEnv();
  const payload = verifySessionToken(rawToken, env.SESSION_SECRET);
  return payload?.userId ?? null;
});

/**
 * Lightweight user lookup deduplicated per request via React.cache().
 * Omits _count subqueries so data-dense routes don't pay extra DB count overhead.
 */
export const getCurrentUserBasic = cache(async () => {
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
    },
  });
});

/**
 * Full user lookup including synced anime & collection counts (for /dashboard and /settings).
 */
export const getCurrentUserWithCounts = cache(async () => {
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
});

/** Backwards-compatible alias for getCurrentUserWithCounts */
export const getCurrentUser = getCurrentUserWithCounts;
