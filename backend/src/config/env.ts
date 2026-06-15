export interface BackendConfig {
  port: number;
  databaseUrl: string;
  gameDatabaseUrl: string;
  corsOrigins?: string[];
  isProduction: boolean;
  shutdownTimeoutMs: number;
}

const requireEnv = (env: NodeJS.ProcessEnv, name: string): string => {
  const value = env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

const parseNumber = (value: string | undefined, fallback: number, name: string): number => {
  if (value === undefined) {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid ${name}: ${value}`);
  }

  return parsed;
};

const parseCorsOrigins = (value: string | undefined): string[] | undefined => {
  if (!value) {
    return undefined;
  }

  const origins = value
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return origins.length > 0 ? origins : undefined;
};

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): BackendConfig => ({
  port: parseNumber(env.PORT, 3000, "PORT"),
  databaseUrl: requireEnv(env, "DATABASE_URL"),
  gameDatabaseUrl: requireEnv(env, "GAME_DATABASE_URL"),
  corsOrigins: parseCorsOrigins(env.CORS_ORIGIN),
  isProduction: env.NODE_ENV === "production",
  shutdownTimeoutMs: parseNumber(env.SHUTDOWN_TIMEOUT_MS, 10000, "SHUTDOWN_TIMEOUT_MS"),
});
