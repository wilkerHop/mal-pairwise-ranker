import { z } from "zod";
import {
  APP_ENVIRONMENTS,
  assertEnvironmentIsolation,
  type AppEnvironment,
  type DatabaseTarget,
} from "@/lib/env/isolation";

const appEnvironmentSchema = z.enum(APP_ENVIRONMENTS);

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DIRECT_URL: z.string().min(1).optional(),
  APP_ENV: appEnvironmentSchema.optional(),
  DATABASE_ENV: appEnvironmentSchema.optional(),
  PRODUCTION_DATABASE_FINGERPRINT: z.string().min(1).optional(),
  PRODUCTION_SUPABASE_PROJECT_REF: z.string().min(1).optional(),
  PRODUCTION_DATABASE_HOST: z.string().min(1).optional(),
  MAL_CLIENT_ID: z.string().min(1, "MAL_CLIENT_ID is required"),
  MAL_CLIENT_SECRET: z.string().optional(),
  MAL_REDIRECT_URI: z.string().url("MAL_REDIRECT_URI must be a valid URL"),
  TOKEN_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "TOKEN_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)"),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema> & {
  resolvedEnvironment: AppEnvironment;
  databaseTarget: DatabaseTarget;
};

let cachedEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedEnv) {
    return cachedEnv;
  }
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }

  const isolation = assertEnvironmentIsolation(process.env);

  cachedEnv = {
    ...parsed.data,
    resolvedEnvironment: isolation.environment,
    databaseTarget: isolation.databaseTarget,
  };
  return cachedEnv;
}

export function resetServerEnvCache(): void {
  cachedEnv = null;
}
