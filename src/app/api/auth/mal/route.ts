import { NextResponse } from "next/server";
import {
  createPkceToken,
  getPkceCookieOptions,
  PKCE_COOKIE_NAME,
} from "@/lib/auth/session";
import { getServerEnv } from "@/lib/env";
import {
  buildMalAuthorizeUrl,
  generateCodeVerifier,
  generateOAuthState,
} from "@/lib/mal/pkce";
import { isSecureCookieEnv } from "@/server/auth";

export async function GET() {
  const env = getServerEnv();
  const codeVerifier = generateCodeVerifier();
  const state = generateOAuthState();

  const authorizeUrl = buildMalAuthorizeUrl({
    clientId: env.MAL_CLIENT_ID,
    redirectUri: env.MAL_REDIRECT_URI,
    codeChallenge: codeVerifier,
    state,
  });

  const pkceToken = createPkceToken(state, codeVerifier, env.SESSION_SECRET);
  const response = NextResponse.redirect(authorizeUrl, { status: 302 });
  response.cookies.set(PKCE_COOKIE_NAME, pkceToken, getPkceCookieOptions(isSecureCookieEnv()));
  return response;
}
