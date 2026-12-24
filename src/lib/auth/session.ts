import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const SESSION_COOKIE_NAME = "mal_ranker_session";
export const PKCE_COOKIE_NAME = "mal_oauth_pkce";

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days
const DEV_PREVIEW_SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 hours
const PKCE_TTL_SECONDS = 60 * 10; // 10 minutes

export type SessionAuthMode = "oauth" | "dev_preview";

const sessionPayloadSchema = z.object({
  userId: z.string().min(1),
  mode: z.enum(["oauth", "dev_preview"]).optional(),
  iat: z.number().int(),
  exp: z.number().int(),
});

const pkcePayloadSchema = z.object({
  state: z.string().min(1),
  codeVerifier: z.string().min(43).max(128),
  exp: z.number().int(),
});

export type SessionPayload = z.infer<typeof sessionPayloadSchema>;
export type PkceCookiePayload = z.infer<typeof pkcePayloadSchema>;

function signString(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

function encodeSignedToken(payload: object, secret: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signString(encoded, secret);
  return `${encoded}.${signature}`;
}

function decodeSignedToken<T>(
  token: string,
  secret: string,
  schema: z.ZodType<T>
): T | null {
  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) {
    return null;
  }

  const expectedSig = signString(encoded, secret);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");

  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }

  if (!timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  try {
    const raw: unknown = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    const parsed = schema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function createSessionToken(
  userId: string,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
  mode: SessionAuthMode = "oauth"
): string {
  const ttl = mode === "dev_preview" ? DEV_PREVIEW_SESSION_TTL_SECONDS : SESSION_TTL_SECONDS;
  const payload: SessionPayload = {
    userId,
    ...(mode === "dev_preview" ? { mode: "dev_preview" } : {}),
    iat: nowSeconds,
    exp: nowSeconds + ttl,
  };
  return encodeSignedToken(payload, secret);
}

export function verifySessionToken(
  token: string,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): SessionPayload | null {
  const payload = decodeSignedToken(token, secret, sessionPayloadSchema);
  if (!payload || payload.exp <= nowSeconds) {
    return null;
  }
  return payload;
}

export function createPkceToken(
  state: string,
  codeVerifier: string,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): string {
  const payload: PkceCookiePayload = {
    state,
    codeVerifier,
    exp: nowSeconds + PKCE_TTL_SECONDS,
  };
  return encodeSignedToken(payload, secret);
}

export function verifyPkceToken(
  token: string,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): PkceCookiePayload | null {
  const payload = decodeSignedToken(token, secret, pkcePayloadSchema);
  if (!payload || payload.exp <= nowSeconds) {
    return null;
  }
  return payload;
}

export interface CookieOptions {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  maxAge: number;
}

export function getSessionCookieOptions(isProduction: boolean): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

export function getPkceCookieOptions(isProduction: boolean): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    path: "/",
    maxAge: PKCE_TTL_SECONDS,
  };
}
