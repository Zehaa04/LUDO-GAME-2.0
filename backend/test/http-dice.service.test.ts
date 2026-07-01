import { HttpDiceService } from "../src/adapters/out/dice/HttpDiceService";

describe("DICE-010 HttpDiceService", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("returns the dice value from a successful dice-service response", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ value: 5 }),
    });
    global.fetch = fetchMock as any;

    await expect(new HttpDiceService("http://dice-ms:3005").roll()).resolves.toBe(5);
    expect(fetchMock).toHaveBeenCalledWith("http://dice-ms:3005/api/v1/dice/roll", { method: "GET" });
  });

  it.each([
    ["non-200 response", jest.fn().mockResolvedValue({ ok: false, status: 503 })],
    ["network failure", jest.fn().mockRejectedValue(new Error("connection refused"))],
    ["malformed JSON", jest.fn().mockResolvedValue({ ok: true, json: async () => { throw new Error("bad json"); } })],
  ])("falls back to a local 1..6 value after %s", async (_name, fetchMock) => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    jest.spyOn(Math, "random").mockReturnValue(0.999);
    global.fetch = fetchMock as any;

    await expect(new HttpDiceService("http://dice-ms:3005").roll()).resolves.toBe(6);

    expect(warnSpy).toHaveBeenCalledWith(
      "[HttpDiceService] Microservice unavailable, using local fallback:",
      expect.any(Error),
    );
  });

  it("falls back when the dice service returns an out-of-range value", async () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    jest.spyOn(Math, "random").mockReturnValue(0);
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ value: 99 }),
    }) as any;

    await expect(new HttpDiceService("http://dice-ms:3005").roll()).resolves.toBe(1);
    expect(warnSpy).toHaveBeenCalledWith(
      "[HttpDiceService] Microservice unavailable, using local fallback:",
      expect.any(Error),
    );
  });
});
