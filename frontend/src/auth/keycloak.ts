import { API_BASE_URL, KEYCLOAK_CONFIG } from "../config";

const AUTHENTICATED_KEY = "ludo-authenticated";
const LAST_ACTIVITY_KEY = "ludo-last-activity";
const AUTH_STATE_KEY = "ludo-auth-state";
const CODE_VERIFIER_KEY = "ludo-auth-code-verifier";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export type LoginMode = "login" | "register" | "reset";
type CodeChallenge = {
  challenge: string;
  method: "S256" | "plain";
};

interface SessionUser {
  id: string;
  username?: string;
  name?: string;
  email?: string;
}

function getRealmUrl() {
  const baseUrl = KEYCLOAK_CONFIG.url.replace(/\/$/, "");
  return `${baseUrl}/realms/${KEYCLOAK_CONFIG.realm}`;
}

function getRedirectUri() {
  return `${window.location.origin}/auth/callback`;
}

function getApiUrl(path: string) {
  return `${API_BASE_URL.replace(/\/$/, "")}${path}`;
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
  if (!window.crypto?.subtle) {
    // University VM demos may run via http://<ip>:5173, where WebCrypto subtle
    // is unavailable. Keep PKCE active with the standards-defined plain method.
    return { challenge: verifier, method: "plain" } satisfies CodeChallenge;
  }

  const data = new TextEncoder().encode(verifier);
  const digest = await window.crypto.subtle.digest("SHA-256", data);
  return {
    challenge: encodeBase64Url(new Uint8Array(digest)),
    method: "S256",
  } satisfies CodeChallenge;
}

function storeProfile(user: SessionUser) {
  const displayName = user.username || user.name || user.email || "Player";
  localStorage.setItem(AUTHENTICATED_KEY, "true");
  localStorage.setItem("ludo-user", displayName);
  localStorage.setItem("ludo-keycloak-sub", user.id);

  if (user.username) localStorage.setItem("ludo-username", user.username);
  else localStorage.removeItem("ludo-username");

  if (user.email) localStorage.setItem("ludo-email", user.email);
  else localStorage.removeItem("ludo-email");

  localStorage.removeItem("ludo-session-expired");
}

async function readSession(): Promise<SessionUser | null> {
  const response = await fetch(getApiUrl("/api/auth/session"), {
    credentials: "include",
  });
  if (!response.ok) return null;
  return response.json() as Promise<SessionUser>;
}

export function hasKeycloakSessionHint() {
  return localStorage.getItem(AUTHENTICATED_KEY) === "true";
}

export function getLastActivity() {
  const value = Number(localStorage.getItem(LAST_ACTIVITY_KEY));
  return Number.isFinite(value) ? value : 0;
}

export function updateLastActivity() {
  localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
}

export function clearKeycloakSession() {
  localStorage.removeItem(AUTHENTICATED_KEY);
  localStorage.removeItem(LAST_ACTIVITY_KEY);
  localStorage.removeItem("ludo-user");
  localStorage.removeItem("ludo-username");
  localStorage.removeItem("ludo-email");
  localStorage.removeItem("ludo-keycloak-sub");
  localStorage.removeItem("ludo-access-token");
  localStorage.removeItem("ludo-refresh-token");
  localStorage.removeItem("ludo-id-token");
  localStorage.removeItem("ludo-token-expires-at");
  sessionStorage.removeItem(AUTH_STATE_KEY);
  sessionStorage.removeItem(CODE_VERIFIER_KEY);
}

export async function ensureActiveKeycloakSession() {
  const lastActivity = getLastActivity();
  if (lastActivity && Date.now() - lastActivity > SEVEN_DAYS_MS) {
    await fetch(getApiUrl("/api/auth/logout"), {
      method: "POST",
      credentials: "include",
    }).catch(() => undefined);
    clearKeycloakSession();
    return false;
  }

  try {
    let user = await readSession();
    if (!user) {
      const refresh = await fetch(getApiUrl("/api/auth/refresh"), {
        method: "POST",
        credentials: "include",
      });
      if (!refresh.ok) {
        clearKeycloakSession();
        return false;
      }
      user = await readSession();
    }

    if (!user) {
      clearKeycloakSession();
      return false;
    }

    storeProfile(user);
    if (!lastActivity) updateLastActivity();
    return true;
  } catch {
    clearKeycloakSession();
    return false;
  }
}

export async function clearBackendSession() {
  await fetch(getApiUrl("/api/auth/logout"), {
    method: "POST",
    credentials: "include",
  }).catch(() => undefined);
  clearKeycloakSession();
}

export async function logoutFromKeycloak() {
  try {
    const response = await fetch(getApiUrl("/api/auth/logout"), {
      method: "POST",
      credentials: "include",
    });
    const data = response.ok ? await response.json() as { logoutUrl?: string } : {};
    clearKeycloakSession();
    window.location.assign(data.logoutUrl || "/");
  } catch {
    clearKeycloakSession();
    window.location.assign("/");
  }
}

export async function startKeycloakRedirect(mode: LoginMode) {
  const state = createRandomString(16);
  const verifier = createRandomString(64);
  const { challenge, method } = await createCodeChallenge(verifier);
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
  url.searchParams.set("code_challenge_method", method);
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

  const response = await fetch(getApiUrl("/api/auth/callback"), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      code,
      codeVerifier: verifier,
      redirectUri: getRedirectUri(),
    }),
  });

  if (!response.ok) {
    throw new Error("Keycloak login could not be completed.");
  }

  sessionStorage.removeItem(AUTH_STATE_KEY);
  sessionStorage.removeItem(CODE_VERIFIER_KEY);

  const active = await ensureActiveKeycloakSession();
  if (!active) {
    throw new Error("Keycloak session could not be verified.");
  }
}
