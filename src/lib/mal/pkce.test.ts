import { describe, expect, it } from "vitest";
import {
  buildMalAuthorizeUrl,
  generateCodeVerifier,
  generateOAuthState,
  MAL_OAUTH_AUTHORIZE_URL,
} from "./pkce";

describe("MAL OAuth2 PKCE helpers", () => {
  it("generates high-entropy PKCE verifiers within MAL's 43-128 char constraint", () => {
    const v1 = generateCodeVerifier();
    const v2 = generateCodeVerifier();

    expect(v1.length).toBeGreaterThanOrEqual(43);
    expect(v1.length).toBeLessThanOrEqual(128);
    expect(v1).toMatch(/^[A-Za-z0-9._~-]+$/);
    expect(v1).not.toBe(v2);
  });

  it("generates unique random OAuth states", () => {
    const s1 = generateOAuthState();
    const s2 = generateOAuthState();
    expect(s1.length).toBeGreaterThanOrEqual(32);
    expect(s1).not.toBe(s2);
  });

  it("builds a MAL authorize URL using code_challenge_method=plain", () => {
    const urlStr = buildMalAuthorizeUrl({
      clientId: "client-123",
      redirectUri: "http://localhost:3000/api/auth/callback/mal",
      codeChallenge: "verifier-abc",
      state: "state-xyz",
    });

    const parsed = new URL(urlStr);
    expect(`${parsed.origin}${parsed.pathname}`).toBe(MAL_OAUTH_AUTHORIZE_URL);
    expect(parsed.searchParams.get("response_type")).toBe("code");
    expect(parsed.searchParams.get("client_id")).toBe("client-123");
    expect(parsed.searchParams.get("code_challenge")).toBe("verifier-abc");
    expect(parsed.searchParams.get("code_challenge_method")).toBe("plain");
    expect(parsed.searchParams.get("state")).toBe("state-xyz");
    expect(parsed.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/api/auth/callback/mal"
    );
  });
});
