const DEFAULT_API_BASE_URL = "http://localhost:3000";
const DEFAULT_KEYCLOAK_URL = "http://192.168.64.139:8080";
const DEFAULT_KEYCLOAK_REALM = "isep-01";
const DEFAULT_KEYCLOAK_CLIENT_ID = "frontend";

export type KeycloakConfig = {
  url: string;
  realm: string;
  clientId: string;
};

export function resolveApiBaseUrl(
  env: Partial<ImportMetaEnv> = import.meta.env
): string {
  return env.VITE_API_URL || DEFAULT_API_BASE_URL;
}

export function resolveKeycloakConfig(
  env: Partial<ImportMetaEnv> = import.meta.env
): KeycloakConfig {
  return {
    url: env.VITE_KEYCLOAK_URL || DEFAULT_KEYCLOAK_URL,
    realm: env.VITE_KEYCLOAK_REALM || DEFAULT_KEYCLOAK_REALM,
    clientId: env.VITE_KEYCLOAK_CLIENT_ID || DEFAULT_KEYCLOAK_CLIENT_ID,
  };
}

export const API_BASE_URL = resolveApiBaseUrl();
export const KEYCLOAK_CONFIG = resolveKeycloakConfig();
