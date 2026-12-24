import { describe, expect, it } from "vitest";
import {
  createPkceToken,
  createSessionToken,
  getPkceCookieOptions,
  getSessionCookieOptions,
  verifyPkceToken,
  verifySessionToken,
} from "./session";

const SECRET = "test_session_secret_at_least_32_characters_long_123456";

describe("signed session and PKCE cookie tokens", () => {
  it("signs and verifies valid session tokens including short-lived dev_preview mode", () => {
    const now = 1_700_000_000;
    const token = createSessionToken("user_123", SECRET, now);

    const verified = verifySessionToken(token, SECRET, now + 100);
    expect(verified).not.toBeNull();
    expect(verified?.userId).toBe("user_123");
    expect(verified?.mode).toBeUndefined();

    const devToken = createSessionToken("user_dev", SECRET, now, "dev_preview");
    const verifiedDev = verifySessionToken(devToken, SECRET, now + 60);
    expect(verifiedDev?.userId).toBe("user_dev");
    expect(verifiedDev?.mode).toBe("dev_preview");
    // dev_preview sessions expire after 24 hours
    expect(verifySessionToken(devToken, SECRET, now + 60 * 60 * 24 + 1)).toBeNull();
  });

  it("rejects expired, tampered, or wrong-secret session tokens", () => {
    const now = 1_700_000_000;
    const token = createSessionToken("user_123", SECRET, now);

    // Expired
    expect(verifySessionToken(token, SECRET, now + 60 * 60 * 24 * 30)).toBeNull();
    // Wrong secret
    expect(verifySessionToken(token, `${SECRET}_other`, now + 10)).toBeNull();
    // Tampered payload
    const [payload, sig] = token.split(".");
    expect(verifySessionToken(`${payload}x.${sig}`, SECRET, now + 10)).toBeNull();
    // Malformed
    expect(verifySessionToken("no-dot-here", SECRET, now + 10)).toBeNull();
  });

  it("signs and verifies short-lived PKCE tokens", () => {
    const now = 1_700_000_000;
    const verifier = "a".repeat(64);
    const token = createPkceToken("state_abc", verifier, SECRET, now);

    const verified = verifyPkceToken(token, SECRET, now + 60);
    expect(verified?.state).toBe("state_abc");
    expect(verified?.codeVerifier).toBe(verifier);

    // Expired after 10 minutes
    expect(verifyPkceToken(token, SECRET, now + 601)).toBeNull();
  });

  it("enforces HttpOnly and SameSite=Lax cookie options", () => {
    expect(getSessionCookieOptions(true)).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      path: "/",
    });
    expect(getPkceCookieOptions(false)).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
    });
  });
});
