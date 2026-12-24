import { cache } from "react";
import { cookies, headers } from "next/headers";
import { isPreviewDevModeAllowed } from "@/lib/auth/dev-preview";
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
  type SessionPayload,
} from "@/lib/auth/session";
import { getServerEnv } from "@/lib/env";
import { db } from "./db";

export function isSecureCookieEnv(): boolean {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  return appUrl.startsWith("https://") || process.env.VERCEL === "1";
}

export const getSessionPayload = cache(async (): Promise<SessionPayload | null> => {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) {
    return null;
  }

  const env = getServerEnv();
  const payload = verifySessionToken(rawToken, env.SESSION_SECRET);
  if (!payload) {
    return null;
  }

  // Defense-in-depth: never accept a dev_preview signed cookie on production or when disabled
  if (payload.mode === "dev_preview") {
    const hdrs = await headers();
    const requestHost = hdrs.get("x-forwarded-host") ?? hdrs.get("host");
    if (!isPreviewDevModeAllowed(process.env, requestHost)) {
      return null;
    }
  }

  return payload;
});

export const getSessionUserId = cache(async (): Promise<string | null> => {
  const payload = await getSessionPayload();
  return payload?.userId ?? null;
});

export const isCurrentSessionDevPreview = cache(async (): Promise<boolean> => {
  const payload = await getSessionPayload();
  return payload?.mode === "dev_preview";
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
