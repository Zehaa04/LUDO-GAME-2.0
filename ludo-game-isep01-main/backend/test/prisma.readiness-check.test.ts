import { PrismaReadinessCheck } from "../src/adapters/out/readiness/PrismaReadinessCheck";

const buildClient = () => ({
  $queryRawUnsafe: jest.fn(),
});

describe("PrismaReadinessCheck", () => {
  it("returns ok when SELECT 1 succeeds", async () => {
    const client = buildClient();
    const check = new PrismaReadinessCheck("db-main", client);

    client.$queryRawUnsafe.mockResolvedValue([{ "?column?": 1 }]);

    await expect(check.check()).resolves.toEqual({
      name: "db-main",
      status: "ok",
    });
    expect(client.$queryRawUnsafe).toHaveBeenCalledWith("SELECT 1");
  });

  it("returns an error result when the query throws an Error", async () => {
    const client = buildClient();
    const check = new PrismaReadinessCheck("db-game", client);

    client.$queryRawUnsafe.mockRejectedValue(new Error("database offline"));

    await expect(check.check()).resolves.toEqual({
      name: "db-game",
      status: "error",
      message: "database offline",
    });
  });

  it("returns Unknown error when a non-Error value is thrown", async () => {
    const client = buildClient();
    const check = new PrismaReadinessCheck("db-main", client);

    client.$queryRawUnsafe.mockRejectedValue("boom");

    await expect(check.check()).resolves.toEqual({
      name: "db-main",
      status: "error",
      message: "Unknown error",
    });
  });
});
