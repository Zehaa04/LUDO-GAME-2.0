import { KEYCLOAK_CONFIG } from "../config";

const ACCESS_TOKEN_KEY = "ludo-access-token";
const REFRESH_TOKEN_KEY = "ludo-refresh-token";
const ID_TOKEN_KEY = "ludo-id-token";
const TOKEN_EXPIRES_AT_KEY = "ludo-token-expires-at";
const LAST_ACTIVITY_KEY = "ludo-last-activity";
const AUTH_STATE_KEY = "ludo-auth-state";
const CODE_VERIFIER_KEY = "ludo-auth-code-verifier";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

type KeycloakTokenResponse = {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  expires_in?: number;
};

type TokenPayload = {
  sub?: string;
  preferred_username?: string;
  name?: string;
  email?: string;
  exp?: number;
};

export type LoginMode = "login" | "register" | "reset";

function getRealmUrl() {
  const baseUrl = KEYCLOAK_CONFIG.url.replace(/\/$/, "");
  return `${baseUrl}/realms/${KEYCLOAK_CONFIG.realm}`;
}

function getRedirectUri() {
  return `${window.location.origin}/auth/callback`;
}

function encodeBase64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function createRandomString(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  window.crypto.getRandomValues(bytes);
  return encodeBase64Url(bytes);
}

async function createCodeChallenge(verifier: string) {
  const data = new TextEncoder().encode(verifier);
  const digest = await window.crypto.subtle.digest("SHA-256", data);
  return encodeBase64Url(new Uint8Array(digest));
}

function decodePayload(token: string): TokenPayload {
  const payload = token.split(".")[1];
  if (!payload) return {};

  const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(
    normalized.length + ((4 - (normalized.length % 4)) % 4),
    "="
  );

  try {
    return JSON.parse(atob(padded)) as TokenPayload;
  } catch {
    return {};
  }
}

function storeSession(tokens: KeycloakTokenResponse, recordActivity: boolean) {
  const payload = decodePayload(tokens.access_token);
  const displayName =
    payload.preferred_username || payload.name || payload.email || "Player";

  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.access_token);
  localStorage.setItem("ludo-user", displayName);

  if (tokens.refresh_token) {
    localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh_token);
  }

  if (tokens.id_token) {
    localStorage.setItem(ID_TOKEN_KEY, tokens.id_token);
  }

  if (tokens.expires_in) {
    localStorage.setItem(
      TOKEN_EXPIRES_AT_KEY,
      String(Date.now() + tokens.expires_in * 1000)
    );
  }

  if (payload.email) {
    localStorage.setItem("ludo-email", payload.email);
  } else {
    localStorage.removeItem("ludo-email");
  }

  if (payload.preferred_username) {
    localStorage.setItem("ludo-username", payload.preferred_username);
  } else {
    localStorage.removeItem("ludo-username");
  }

  if (payload.sub) {
    localStorage.setItem("ludo-keycloak-sub", payload.sub);
  }

  localStorage.removeItem("ludo-session-expired");

  if (recordActivity) {
    updateLastActivity();
  }
}

export function getAccessToken() {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getLastActivity() {
  const value = Number(localStorage.getItem(LAST_ACTIVITY_KEY));
  return Number.isFinite(value) ? value : 0;
}

export function updateLastActivity() {
  localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
}

export function clearKeycloakSession() {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem(ID_TOKEN_KEY);
  localStorage.removeItem(TOKEN_EXPIRES_AT_KEY);
  localStorage.removeItem(LAST_ACTIVITY_KEY);
  localStorage.removeItem("ludo-user");
  localStorage.removeItem("ludo-username");
  localStorage.removeItem("ludo-email");
  localStorage.removeItem("ludo-keycloak-sub");
  sessionStorage.removeItem(AUTH_STATE_KEY);
  sessionStorage.removeItem(CODE_VERIFIER_KEY);
}

export function hasActiveKeycloakSession() {
  const token = getAccessToken();
  const expiresAt = Number(localStorage.getItem(TOKEN_EXPIRES_AT_KEY));
  const lastActivity = getLastActivity();

  if (!token) return false;
  if (lastActivity && Date.now() - lastActivity > SEVEN_DAYS_MS) {
    clearKeycloakSession();
    return false;
  }
  if (!lastActivity) {
    updateLastActivity();
  }
  if (!Number.isFinite(expiresAt) || !expiresAt) return true;

  return Date.now() < expiresAt - 10000;
}

export async function ensureActiveKeycloakSession() {
  if (hasActiveKeycloakSession()) {
    return true;
  }

  const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
  const lastActivity = getLastActivity();
  if (!refreshToken || !lastActivity || Date.now() - lastActivity > SEVEN_DAYS_MS) {
    clearKeycloakSession();
    return false;
  }

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: KEYCLOAK_CONFIG.clientId,
    refresh_token: refreshToken,
  });

  try {
    const response = await fetch(`${getRealmUrl()}/protocol/openid-connect/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });

    if (!response.ok) {
      clearKeycloakSession();
      return false;
    }

    const tokens = (await response.json()) as KeycloakTokenResponse;
    storeSession(tokens, false);
    return true;
  } catch {
    clearKeycloakSession();
    return false;
  }
}

export async function getValidAccessToken() {
  return await ensureActiveKeycloakSession() ? getAccessToken() : null;
}

export function logoutFromKeycloak() {
  const idToken = localStorage.getItem(ID_TOKEN_KEY);
  const url = new URL(`${getRealmUrl()}/protocol/openid-connect/logout`);

  url.searchParams.set("client_id", KEYCLOAK_CONFIG.clientId);
  url.searchParams.set("post_logout_redirect_uri", window.location.origin);
  if (idToken) {
    url.searchParams.set("id_token_hint", idToken);
  }

  clearKeycloakSession();
  window.location.assign(url.toString());
}

export async function startKeycloakRedirect(mode: LoginMode) {
  const state = createRandomString(16);
  const verifier = createRandomString(64);
  const challenge = await createCodeChallenge(verifier);
  const endpoint = mode === "register"
    ? "registrations"
    : mode === "reset"
      ? "forgot-credentials"
      : "auth";
  const url = new URL(`${getRealmUrl()}/protocol/openid-connect/${endpoint}`);

  sessionStorage.setItem(AUTH_STATE_KEY, state);
  sessionStorage.setItem(CODE_VERIFIER_KEY, verifier);

  url.searchParams.set("client_id", KEYCLOAK_CONFIG.clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid profile email");
  url.searchParams.set("redirect_uri", getRedirectUri());
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");

  window.location.assign(url.toString());
}

export async function completeKeycloakLogin(search = window.location.search) {
  const params = new URLSearchParams(search);
  const error = params.get("error");
  const code = params.get("code");
  const returnedState = params.get("state");
  const expectedState = sessionStorage.getItem(AUTH_STATE_KEY);
  const verifier = sessionStorage.getItem(CODE_VERIFIER_KEY);

  if (error) {
    throw new Error(params.get("error_description") || error);
  }

  if (!code || !returnedState || !expectedState || returnedState !== expectedState || !verifier) {
    throw new Error("Keycloak login could not be completed.");
  }

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: KEYCLOAK_CONFIG.clientId,
    code,
    redirect_uri: getRedirectUri(),
    code_verifier: verifier,
  });

  const response = await fetch(`${getRealmUrl()}/protocol/openid-connect/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });

  if (!response.ok) {
    throw new Error("Keycloak token exchange failed.");
  }

  const tokens = (await response.json()) as KeycloakTokenResponse;
  storeSession(tokens, true);
  sessionStorage.removeItem(AUTH_STATE_KEY);
  sessionStorage.removeItem(CODE_VERIFIER_KEY);

  return tokens;
}
