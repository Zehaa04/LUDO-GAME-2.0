import request from "supertest";
import app from "./app";

describe("dice-service app", () => {
  it("returns the health payload", async () => {
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: "ok",
      service: "dice-microservice",
    });
  });

  it("returns a valid dice roll on the mounted route", async () => {
    const response = await request(app).get("/api/v1/dice/roll");

    expect(response.status).toBe(200);
    expect(Number.isInteger(response.body.value)).toBe(true);
    expect(response.body.value).toBeGreaterThanOrEqual(1);
    expect(response.body.value).toBeLessThanOrEqual(6);
  });

  it("keeps the route exact and does not expose a shorter path", async () => {
    const response = await request(app).get("/api/v1/dice");

    expect(response.status).toBe(404);
  });
});
