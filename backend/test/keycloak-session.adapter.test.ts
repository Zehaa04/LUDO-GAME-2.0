import { KeycloakSessionAdapter } from "../src/adapters/out/auth/KeycloakSessionAdapter";

describe("AUTH-040 KeycloakSessionAdapter", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("exchanges an authorization code with the PKCE payload expected by Keycloak", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        access_token: "access",
        refresh_token: "refresh",
        id_token: "id",
        expires_in: 120,
        refresh_expires_in: 600,
      }),
    });
    global.fetch = fetchMock as any;
    const adapter = new KeycloakSessionAdapter("http://keycloak:8080/", "isep-01", "frontend");

    await expect(
      adapter.exchangeCode("code value", "v".repeat(43), "http://frontend:5173/auth/callback"),
    ).resolves.toEqual({
      accessToken: "access",
      refreshToken: "refresh",
      idToken: "id",
      expiresIn: 120,
      refreshExpiresIn: 600,
    });

    const [, options] = fetchMock.mock.calls[0];
    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://keycloak:8080/realms/isep-01/protocol/openid-connect/token",
    );
    expect(options).toMatchObject({
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });
    expect((options.body as URLSearchParams).toString()).toBe(
      "grant_type=authorization_code&client_id=frontend&code=code+value&redirect_uri=http%3A%2F%2Ffrontend%3A5173%2Fauth%2Fcallback&code_verifier=" +
        "v".repeat(43),
    );
  });

  it("refreshes with the refresh-token grant and defaults missing expiry fields", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: "new-access" }),
    });
    global.fetch = fetchMock as any;
    const adapter = new KeycloakSessionAdapter("http://keycloak:8080", "isep-01", "frontend");

    await expect(adapter.refresh("refresh value")).resolves.toEqual({
      accessToken: "new-access",
      refreshToken: undefined,
      idToken: undefined,
      expiresIn: 300,
      refreshExpiresIn: undefined,
    });

    expect((fetchMock.mock.calls[0][1].body as URLSearchParams).toString()).toBe(
      "grant_type=refresh_token&client_id=frontend&refresh_token=refresh+value",
    );
  });

  it("rejects failed and malformed token responses instead of returning an invalid session", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 401 }) as any;
    const adapter = new KeycloakSessionAdapter("http://keycloak:8080", "isep-01", "frontend");

    await expect(adapter.refresh("expired")).rejects.toThrow(
      "Keycloak token request failed with status 401",
    );

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => {
        throw new Error("invalid JSON");
      },
    }) as any;

    await expect(adapter.refresh("expired")).rejects.toThrow("invalid JSON");
  });

  it("builds an encoded logout URL with an optional ID-token hint", () => {
    const adapter = new KeycloakSessionAdapter("http://keycloak:8080/", "isep 01", "front end");

    const withHint = new URL(adapter.createLogoutUrl("id token/+", "http://frontend:5173/after logout?x=1"));
    expect(withHint.pathname).toBe("/realms/isep%2001/protocol/openid-connect/logout");
    expect(withHint.searchParams.get("client_id")).toBe("front end");
    expect(withHint.searchParams.get("id_token_hint")).toBe("id token/+");
    expect(withHint.searchParams.get("post_logout_redirect_uri")).toBe(
      "http://frontend:5173/after logout?x=1",
    );

    const withoutHint = new URL(adapter.createLogoutUrl(undefined, "http://frontend:5173/"));
    expect(withoutHint.searchParams.has("id_token_hint")).toBe(false);
  });
});
