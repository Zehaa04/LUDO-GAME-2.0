import { KeycloakReadinessCheck } from "../src/adapters/out/readiness/KeycloakReadinessCheck";
import { WebSocketReadinessCheck } from "../src/adapters/out/readiness/WebSocketReadinessCheck";

describe("HARD-021 readiness adapters", () => {
  const originalFetch = global.fetch;
  const originalRealm = process.env.KEYCLOAK_REALM;

  afterEach(() => {
    global.fetch = originalFetch;
    process.env.KEYCLOAK_REALM = originalRealm;
    jest.restoreAllMocks();
  });

  it("reports Keycloak reachable when the realm endpoint returns ok", async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = fetchMock as any;
    process.env.KEYCLOAK_REALM = "isep-01";

    const result = await new KeycloakReadinessCheck("keycloak", "http://keycloak:8080").check();

    expect(fetchMock).toHaveBeenCalledWith("http://keycloak:8080/realms/isep-01", {
      signal: expect.any(AbortSignal),
    });
    expect(result).toEqual({ name: "keycloak", status: "ok", message: "Keycloak reachable" });
  });

  it("reports Keycloak HTTP failures as error results", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503 }) as any;

    await expect(new KeycloakReadinessCheck("keycloak", "http://keycloak:8080").check()).resolves.toEqual({
      name: "keycloak",
      status: "error",
      message: "HTTP 503",
    });
  });

  it("reports Keycloak thrown errors without propagating", async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error("timeout")) as any;

    await expect(new KeycloakReadinessCheck("keycloak", "http://keycloak:8080").check()).resolves.toEqual({
      name: "keycloak",
      status: "error",
      message: "timeout",
    });
  });

  it("reports connected websocket clients", async () => {
    const io = { engine: { clientsCount: 3 } };

    await expect(new WebSocketReadinessCheck("websocket", io as any).check()).resolves.toEqual({
      name: "websocket",
      status: "ok",
      message: "Connected clients: 3",
    });
  });

  it("reports websocket adapter failures without propagating", async () => {
    const io = { engine: {} };
    Object.defineProperty(io.engine, "clientsCount", {
      get: () => {
        throw new Error("socket server unavailable");
      },
    });

    await expect(new WebSocketReadinessCheck("websocket", io as any).check()).resolves.toEqual({
      name: "websocket",
      status: "error",
      message: "socket server unavailable",
    });
  });
});
