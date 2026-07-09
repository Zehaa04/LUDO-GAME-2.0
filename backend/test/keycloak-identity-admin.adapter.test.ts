import { KeycloakIdentityAdminAdapter } from "../src/adapters/out/auth/KeycloakIdentityAdminAdapter";

describe("AUTH-041 KeycloakIdentityAdminAdapter", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("uses client credentials before deleting an encoded Keycloak user id", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: "admin-token" }) })
      .mockResolvedValueOnce({ ok: true, status: 204 });
    global.fetch = fetchMock as any;
    const adapter = new KeycloakIdentityAdminAdapter(
      "http://keycloak:8080/",
      "isep-01",
      "backend-admin",
      "secret",
    );

    await expect(adapter.deleteUser("a/b c")).resolves.toBeUndefined();

    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://keycloak:8080/realms/isep-01/protocol/openid-connect/token",
    );
    expect((fetchMock.mock.calls[0][1].body as URLSearchParams).toString()).toBe(
      "grant_type=client_credentials&client_id=backend-admin&client_secret=secret",
    );
    expect(fetchMock.mock.calls[1]).toEqual([
      "http://keycloak:8080/admin/realms/isep-01/users/a%2Fb%20c",
      { method: "DELETE", headers: { Authorization: "Bearer admin-token" } },
    ]);
  });

  it("rejects missing admin configuration before making an HTTP call", async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as any;

    await expect(
      new KeycloakIdentityAdminAdapter("http://keycloak:8080", "isep-01", undefined, undefined)
        .deleteUser("user-1"),
    ).rejects.toThrow("Keycloak account deletion is not configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("propagates failed admin authentication and delete failures while allowing an already-deleted user", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 401 }) as any;
    const adapter = new KeycloakIdentityAdminAdapter("http://keycloak:8080", "isep-01", "id", "secret");
    await expect(adapter.deleteUser("user-1")).rejects.toThrow(
      "Keycloak admin authentication failed with status 401",
    );

    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: "token" }) })
      .mockResolvedValueOnce({ ok: false, status: 500 }) as any;
    await expect(adapter.deleteUser("user-1")).rejects.toThrow(
      "Keycloak account deletion failed with status 500",
    );

    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: "token" }) })
      .mockResolvedValueOnce({ ok: false, status: 404 }) as any;
    await expect(adapter.deleteUser("user-1")).resolves.toBeUndefined();
  });
});
