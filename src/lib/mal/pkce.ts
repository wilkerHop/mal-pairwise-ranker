import { randomBytes } from "node:crypto";

export const MAL_OAUTH_AUTHORIZE_URL = "https://myanimelist.net/v1/oauth2/authorize";
export const MAL_OAUTH_TOKEN_URL = "https://myanimelist.net/v1/oauth2/token";

/**
 * Generates a high-entropy PKCE code_verifier (64 URL-safe chars, within MAL's 43-128 requirement).
 * MAL API v2 uses code_challenge_method=plain, so code_challenge === code_verifier.
 */
export function generateCodeVerifier(): string {
  return randomBytes(48).toString("base64url");
}

export function generateOAuthState(): string {
  return randomBytes(32).toString("base64url");
}

export interface BuildMalAuthorizeUrlParams {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string;
}

export function buildMalAuthorizeUrl(params: BuildMalAuthorizeUrlParams): string {
  const url = new URL(MAL_OAUTH_AUTHORIZE_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "plain");
  url.searchParams.set("state", params.state);
  url.searchParams.set("redirect_uri", params.redirectUri);
  return url.toString();
}
