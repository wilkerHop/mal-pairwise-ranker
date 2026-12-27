import { isPreviewDevModeAllowed, type PreviewDevEnvLike } from "@/lib/auth/dev-preview";

/**
 * Determines whether the 6-hour manual profile refresh cooldown is bypassed
 * for Developer Mode.
 *
 * Bypass activates ONLY when:
 *   1. Local development (`NODE_ENV === "development"`), OR
 *   2. Preview Developer Mode is explicitly allowed by multi-layer fail-closed guards
 *      (`isPreviewDevModeAllowed(env, requestHost)` — never true on production), OR
 *   3. Both `isDevPreviewSession` is true AND `isPreviewDevModeAllowed(env, requestHost)` is true.
 */
export function isProfileCooldownBypassed(
  env: PreviewDevEnvLike = process.env,
  requestHost?: string | null,
  isDevPreviewSession = false
): boolean {
  if (env.NODE_ENV === "development" && env.VERCEL_ENV !== "production") {
    return true;
  }

  if (isPreviewDevModeAllowed(env, requestHost)) {
    return true;
  }

  // Defense-in-depth: dev_preview session never bypasses unless preview dev mode is allowed
  return isDevPreviewSession && isPreviewDevModeAllowed(env, requestHost);
}
