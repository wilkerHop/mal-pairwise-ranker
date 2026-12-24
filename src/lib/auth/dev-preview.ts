/**
 * Multi-layer safety guards for Preview Developer Mode.
 *
 * Preview Developer Mode lets team members preview PR deployments using pre-saved
 * database snapshots for explicitly allowlisted developer MAL accounts (e.g. `vilcotaku`)
 * without needing to register every ephemeral `*.vercel.app` preview URL in MAL OAuth.
 *
 * SECURITY INVARIANT: This mode MUST NEVER activate on Production.
 * Every guard below is fail-closed:
 *   1. Explicit opt-in: `ENABLE_PREVIEW_DEV_AUTH === "true"` (never set in production).
 *   2. Vercel env guard: `VERCEL_ENV` MUST NOT be `"production"`. When running on Vercel
 *      (`VERCEL === "1"`), `VERCEL_ENV` MUST strictly equal `"preview"`.
 *   3. Production host blocklist: rejects requests targeting `mal-pairwise-ranker.vercel.app`.
 *   4. Strict developer username allowlist (`vilcotaku` + optional `PREVIEW_DEV_MAL_USERS`).
 */

export const DEFAULT_DEV_MAL_USERS = ["vilcotaku"] as const;

const BLOCKED_PRODUCTION_HOSTS = new Set(["mal-pairwise-ranker.vercel.app"]);

export interface PreviewDevEnvLike {
  ENABLE_PREVIEW_DEV_AUTH?: string;
  PREVIEW_DEV_MAL_USERS?: string;
  VERCEL?: string;
  VERCEL_ENV?: string;
  VERCEL_URL?: string;
  NODE_ENV?: string;
}

function normalizeHost(raw: string | null | undefined): string {
  if (!raw) {
    return "";
  }
  const trimmed = raw.trim().toLowerCase();
  const withoutProtocol = trimmed.replace(/^https?:\/\//, "");
  const hostOnly = withoutProtocol.split("/")[0] ?? "";
  return hostOnly.split(":")[0] ?? "";
}

export function isPreviewDevModeAllowed(
  env: PreviewDevEnvLike = process.env,
  requestHost?: string | null
): boolean {
  // 1. Explicit opt-in flag required
  if (env.ENABLE_PREVIEW_DEV_AUTH !== "true") {
    return false;
  }

  // 2. Hard block on Vercel production environment
  if (env.VERCEL_ENV === "production") {
    return false;
  }

  // 3. On Vercel, strictly require preview environment (never unknown/production)
  if (env.VERCEL === "1" && env.VERCEL_ENV !== "preview") {
    return false;
  }

  // 4. Hard production hostname blocklist
  const normalizedRequestHost = normalizeHost(requestHost);
  if (normalizedRequestHost && BLOCKED_PRODUCTION_HOSTS.has(normalizedRequestHost)) {
    return false;
  }

  const normalizedVercelHost = normalizeHost(env.VERCEL_URL);
  if (normalizedVercelHost && BLOCKED_PRODUCTION_HOSTS.has(normalizedVercelHost)) {
    return false;
  }

  return true;
}

export function getAllowedDevMalUsers(env: PreviewDevEnvLike = process.env): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const add = (candidate: string) => {
    const trimmed = candidate.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  };

  for (const user of DEFAULT_DEV_MAL_USERS) {
    add(user);
  }

  if (env.PREVIEW_DEV_MAL_USERS) {
    for (const part of env.PREVIEW_DEV_MAL_USERS.split(",")) {
      add(part);
    }
  }

  return result;
}

export function isAllowedDevMalUser(
  username: string,
  env: PreviewDevEnvLike = process.env
): boolean {
  const normalized = username.trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  return getAllowedDevMalUsers(env).some((allowed) => allowed.toLowerCase() === normalized);
}
