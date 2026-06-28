import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ensureActiveKeycloakSession,
  getLastActivity,
  hasActiveKeycloakSession,
  updateLastActivity,
} from "./keycloak";

const token = (payload: object) =>
  `header.${btoa(JSON.stringify(payload)).replace(/=/g, "")}.signature`;

describe("Keycloak session", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("expires a session after seven days without activity", () => {
    localStorage.setItem("ludo-access-token", token({ sub: "user-1" }));
    localStorage.setItem("ludo-token-expires-at", String(Date.now() + 60000));
    localStorage.setItem("ludo-last-activity", String(Date.now() - 8 * 24 * 60 * 60 * 1000));

    expect(hasActiveKeycloakSession()).toBe(false);
    expect(localStorage.getItem("ludo-access-token")).toBeNull();
  });

  it("records user activity", () => {
    vi.spyOn(Date, "now").mockReturnValue(12345);

    updateLastActivity();

    expect(getLastActivity()).toBe(12345);
  });

  it("refreshes an expired access token", async () => {
    localStorage.setItem("ludo-access-token", token({ sub: "user-1" }));
    localStorage.setItem("ludo-refresh-token", "refresh-token");
    localStorage.setItem("ludo-token-expires-at", String(Date.now() - 1000));
    localStorage.setItem("ludo-last-activity", String(Date.now()));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        access_token: token({ sub: "user-1", preferred_username: "Alice" }),
        refresh_token: "new-refresh-token",
        expires_in: 300,
      }),
    }));

    await expect(ensureActiveKeycloakSession()).resolves.toBe(true);
    expect(localStorage.getItem("ludo-refresh-token")).toBe("new-refresh-token");
    expect(localStorage.getItem("ludo-user")).toBe("Alice");
  });
});
