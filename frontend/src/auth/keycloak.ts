import { API_BASE_URL, KEYCLOAK_CONFIG } from "../config";

const AUTHENTICATED_KEY = "ludo-authenticated";
const LAST_ACTIVITY_KEY = "ludo-last-activity";
const AUTH_STATE_KEY = "ludo-auth-state";
const CODE_VERIFIER_KEY = "ludo-auth-code-verifier";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export type LoginMode = "login" | "register" | "reset";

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

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rightRotate(value: number, bits: number) {
  return (value >>> bits) | (value << (32 - bits));
}

function sha256Software(input: string) {
  const bytes = new TextEncoder().encode(input);
  const bitLength = bytes.length * 8;
  const paddedLength = Math.ceil((bytes.length + 1 + 8) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000));
  view.setUint32(paddedLength - 4, bitLength >>> 0);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const words = new Uint32Array(64);

  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      words[i] = view.getUint32(offset + i * 4);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rightRotate(words[i - 15], 7) ^ rightRotate(words[i - 15], 18) ^ (words[i - 15] >>> 3);
      const s1 = rightRotate(words[i - 2], 17) ^ rightRotate(words[i - 2], 19) ^ (words[i - 2] >>> 10);
      words[i] = (words[i - 16] + s0 + words[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const s1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + SHA256_K[i] + words[i]) >>> 0;
      const s0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const output = new Uint8Array(32);
  const outputView = new DataView(output.buffer);
  [h0, h1, h2, h3, h4, h5, h6, h7].forEach((value, index) => {
    outputView.setUint32(index * 4, value);
  });
  return output;
}

function createRandomString(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  window.crypto.getRandomValues(bytes);
  return encodeBase64Url(bytes);
}

async function createCodeChallenge(verifier: string) {
  if (!window.crypto?.subtle) {
    // University VM demos may run via http://<ip>:5173, where WebCrypto subtle
    // is unavailable. Keycloak still requires PKCE S256, so compute it locally.
    return encodeBase64Url(sha256Software(verifier));
  }

  const data = new TextEncoder().encode(verifier);
  const digest = await window.crypto.subtle.digest("SHA-256", data);
  return encodeBase64Url(new Uint8Array(digest));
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

  if (!code) {
    throw new Error("Keycloak did not return an authorization code.");
  }

  if (!returnedState || !expectedState || returnedState !== expectedState) {
    throw new Error("Keycloak login state is invalid. Please start login again.");
  }

  if (!verifier) {
    throw new Error("Keycloak PKCE verifier is missing. Please start login again.");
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
    throw new Error(await getAuthCallbackError(response));
  }

  sessionStorage.removeItem(AUTH_STATE_KEY);
  sessionStorage.removeItem(CODE_VERIFIER_KEY);

  const active = await ensureActiveKeycloakSession();
  if (!active) {
    throw new Error("Keycloak session could not be verified.");
  }
}

async function getAuthCallbackError(response: Response) {
  const fallback = `Backend auth callback failed with HTTP ${response.status}.`;

  try {
    const text = await response.text();
    if (!text) return fallback;

    try {
      const parsed = JSON.parse(text) as { error?: string; message?: string };
      const detail = parsed.error || parsed.message;
      return detail ? `${fallback} ${detail}` : `${fallback} ${text}`;
    } catch {
      return `${fallback} ${text}`;
    }
  } catch {
    return fallback;
  }
}
