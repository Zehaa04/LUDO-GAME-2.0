const DEFAULT_API_BASE_URL = "http://localhost:3000";

export function resolveApiBaseUrl(
  env: Partial<ImportMetaEnv> = import.meta.env
): string {
  return env.VITE_API_URL || DEFAULT_API_BASE_URL;
}

export const API_BASE_URL = resolveApiBaseUrl();
