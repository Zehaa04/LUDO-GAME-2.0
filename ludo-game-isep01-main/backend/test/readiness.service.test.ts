import { ReadinessService } from "../src/application/services/ReadinessService";

describe("ReadinessService", () => {
  it("returns ready when all checks pass", async () => {
    const service = new ReadinessService([
      { name: "db-main", check: async () => ({ name: "db-main", status: "ok" }) },
      { name: "db-game", check: async () => ({ name: "db-game", status: "ok" }) },
    ]);

    await expect(service.getReadiness()).resolves.toEqual({
      status: "ready",
      checks: [
        { name: "db-main", status: "ok" },
        { name: "db-game", status: "ok" },
      ],
    });
  });

  it("returns not_ready when one check fails", async () => {
    const service = new ReadinessService([
      { name: "db-main", check: async () => ({ name: "db-main", status: "ok" }) },
      { name: "db-game", check: async () => ({ name: "db-game", status: "error", message: "offline" }) },
    ]);

    await expect(service.getReadiness()).resolves.toMatchObject({
      status: "not_ready",
      checks: [
        { name: "db-main", status: "ok" },
        { name: "db-game", status: "error", message: "offline" },
      ],
    });
  });

  it("propagates a rejected readiness check", async () => {
    const failure = new Error("db-main check exploded");
    const service = new ReadinessService([
      { name: "db-main", check: async () => Promise.reject(failure) },
    ]);

    await expect(service.getReadiness()).rejects.toBe(failure);
  });
});
