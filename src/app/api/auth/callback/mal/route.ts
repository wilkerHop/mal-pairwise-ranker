import { after, NextRequest, NextResponse } from "next/server";
import {
  createSessionToken,
  getSessionCookieOptions,
  PKCE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  verifyPkceToken,
} from "@/lib/auth/session";
import { getServerEnv } from "@/lib/env";
import { exchangeCodeForTokens, fetchMalUserProfile } from "@/lib/mal/client";
import { isSecureCookieEnv } from "@/server/auth";
import { db } from "@/server/db";
import { syncUserAnimeList, upsertMalUserAndTokens } from "@/server/mal/sync";

export const maxDuration = 60;

function redirectWithError(baseUrl: string, errorCode: string): NextResponse {
  const url = new URL("/", baseUrl);
  url.searchParams.set("authError", errorCode);
  return NextResponse.redirect(url, { status: 302 });
}

export async function GET(request: NextRequest) {
  const env = getServerEnv();
  const { searchParams } = request.nextUrl;

  const oauthError = searchParams.get("error");
  if (oauthError) {
    return redirectWithError(env.NEXT_PUBLIC_APP_URL, oauthError);
  }

  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const rawPkceCookie = request.cookies.get(PKCE_COOKIE_NAME)?.value;

  if (!code || !state || !rawPkceCookie) {
    return redirectWithError(env.NEXT_PUBLIC_APP_URL, "missing_oauth_state");
  }

  const pkcePayload = verifyPkceToken(rawPkceCookie, env.SESSION_SECRET);
  if (!pkcePayload || pkcePayload.state !== state) {
    return redirectWithError(env.NEXT_PUBLIC_APP_URL, "invalid_oauth_state");
  }

  try {
    const tokens = await exchangeCodeForTokens({
      code,
      codeVerifier: pkcePayload.codeVerifier,
      clientId: env.MAL_CLIENT_ID,
      clientSecret: env.MAL_CLIENT_SECRET,
      redirectUri: env.MAL_REDIRECT_URI,
    });

    const profile = await fetchMalUserProfile(tokens.access_token);
    const { userId } = await upsertMalUserAndTokens(profile, tokens);

    // Never block the OAuth redirect on a full MAL library sync (which can take
    // tens of seconds for large lists). For brand-new users with 0 synced entries,
    // kick off a fast background sync after sending the redirect response.
    const existingEntryCount = await db.animeEntry.count({ where: { userId } });
    if (existingEntryCount === 0) {
      after(async () => {
        try {
          await syncUserAnimeList(userId, fetch, { enrichRelations: false });
        } catch (err) {
          console.warn("[mal-oauth] background initial sync failed:", err);
        }
      });
    }

    const sessionToken = createSessionToken(userId, env.SESSION_SECRET);
    const response = NextResponse.redirect(new URL("/", env.NEXT_PUBLIC_APP_URL), {
      status: 302,
    });

    response.cookies.set(
      SESSION_COOKIE_NAME,
      sessionToken,
      getSessionCookieOptions(isSecureCookieEnv())
    );
    response.cookies.delete(PKCE_COOKIE_NAME);
    return response;
  } catch {
    return redirectWithError(env.NEXT_PUBLIC_APP_URL, "oauth_exchange_failed");
  }
}
