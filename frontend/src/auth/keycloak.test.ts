import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ensureActiveKeycloakSession,
  getLastActivity,
  startKeycloakRedirect,
  updateLastActivity,
} from "./keycloak";

describe("Keycloak cookie session", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("expires a session after seven days without activity", async () => {
    localStorage.setItem("ludo-authenticated", "true");
    localStorage.setItem("ludo-last-activity", String(Date.now() - 8 * 24 * 60 * 60 * 1000));
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    await expect(ensureActiveKeycloakSession()).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:3000/api/auth/logout",
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
    expect(localStorage.getItem("ludo-authenticated")).toBeNull();
  });

  it("records user activity", () => {
    vi.spyOn(Date, "now").mockReturnValue(12345);

    updateLastActivity();

    expect(getLastActivity()).toBe(12345);
  });

  it("refreshes through the backend without storing tokens in localStorage", async () => {
    localStorage.setItem("ludo-authenticated", "true");
    localStorage.setItem("ludo-last-activity", String(Date.now()));
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: "user-1", username: "Alice", email: "alice@example.com" }),
      });
    vi.stubGlobal("fetch", fetchMock);

    await expect(ensureActiveKeycloakSession()).resolves.toBe(true);
    expect(localStorage.getItem("ludo-user")).toBe("Alice");
    expect(localStorage.getItem("ludo-access-token")).toBeNull();
    expect(localStorage.getItem("ludo-refresh-token")).toBeNull();
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "http://localhost:3000/api/auth/refresh",
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
  });

  it("keeps S256 PKCE when WebCrypto subtle is unavailable on HTTP VM origins", async () => {
    const originalCrypto = window.crypto;
    const originalLocation = window.location;
    const assignedUrls: string[] = [];

    vi.stubGlobal("crypto", {
      getRandomValues: (bytes: Uint8Array) => {
        bytes.fill(7);
        return bytes;
      },
    });
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        ...originalLocation,
        origin: "http://192.168.64.131:5173",
        assign: vi.fn((url: string) => assignedUrls.push(url)),
      },
    });

    await startKeycloakRedirect("login");

    const redirectUrl = new URL(assignedUrls[0]);
    expect(redirectUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(redirectUrl.searchParams.get("code_challenge")).not.toBe(
      sessionStorage.getItem("ludo-auth-code-verifier")
    );
    expect(redirectUrl.searchParams.get("redirect_uri")).toBe(
      "http://192.168.64.131:5173/auth/callback"
    );

    Object.defineProperty(window, "location", {
      configurable: true,
      value: originalLocation,
    });
    vi.stubGlobal("crypto", originalCrypto);
  });
});
