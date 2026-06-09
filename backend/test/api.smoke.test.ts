import request from "supertest";
import type { GameState } from "../../core/game.types";

const mockGames = new Map<string, GameState>();

jest.mock("../src/middleware/auth", () => ({
  checkJwt: (req: any, res: any, next: any) => {
    const authHeader = req.headers?.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    if (authHeader === "Bearer valid-test-token") {
      req.auth = { sub: "test-user" };
      return next();
    }
    return res.status(401).json({ error: "Unauthorized" });
  },
}));

const { createApp } = require("../src/app");

describe("Backend smoke / contract tests", () => {
  const app = createApp({
    getAllGames: async (level?: number) => {
      const games = Array.from(mockGames.values()).filter(game => game.status === "LOBBY");
      return level === undefined ? games : games.filter(game => game.level === level);
    },
    getGameById: async (id: string) => mockGames.get(id) || null,
    saveGame: async (game: GameState) => {
      mockGames.set(game.id, game);
    }
  });

  beforeEach(() => {
    mockGames.clear();
  });

  it("GET /health returns ok status", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "ok" });
  });

  it("GET /api/games returns an array", async () => {
    const res = await request(app).get("/api/games");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it("POST /api/games creates a game and is retrievable", async () => {
    const created = await request(app).post("/api/games");
    expect(created.status).toBe(201);
    expect(created.body).toHaveProperty("id");

    const gameId = String(created.body.id);
    const fetched = await request(app).get(`/api/games/${gameId}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body).toHaveProperty("id", gameId);
  });

  it("GET /api/games/:id returns 404 for unknown id", async () => {
    const res = await request(app).get("/api/games/does-not-exist");
    expect(res.status).toBe(404);
  });

  it("GET /protected is unauthorized without token", async () => {
    const res = await request(app).get("/protected");
    expect(res.status).toBe(401);
  });

  it("GET /protected is accessible with test token", async () => {
    const res = await request(app)
      .get("/protected")
      .set("Authorization", "Bearer valid-test-token");
    expect(res.status).toBe(200);
  });
});
