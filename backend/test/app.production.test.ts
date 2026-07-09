import request from "supertest";
import { GameState } from "@core/game.types";
import { GameService } from "../src/application/services/GameService";
import { ReadinessService } from "../src/application/services/ReadinessService";
import { IGameManagementRepository } from "../src/ports/IGameManagementRepository";
import { IGameEventRepository } from "../src/ports/IGameEventRepository";
import { IEventPublisher } from "../src/ports/IEventPublisher";
import { IGameRealtimePublisher } from "../src/ports/IGameRealtimePublisher";

jest.mock("../src/middleware/auth", () => ({
  checkJwt: (_req: any, _res: any, next: any) => next(),
  requireAuth: (_req: any, _res: any, next: any) => next(),
}));

import { createApp } from "../src/app";

class InMemoryGameManagementRepository implements IGameManagementRepository {
  private readonly games = new Map<string, GameState>();

  async getAllGamesByStatus(status: "LOBBY" | "ACTIVE" | "FINISHED", level?: number): Promise<GameState[]> {
    return Array.from(this.games.values()).filter((game) => {
      const statusMatches = status === "FINISHED" ? game.status === "FINISHED" : game.status !== "FINISHED";
      const levelMatches = level === undefined || game.level === level;
      return statusMatches && levelMatches;
    });
  }

  async getGameById(id: string): Promise<GameState | null> {
    return this.games.get(id) ?? null;
  }

  async saveGame(game: GameState): Promise<void> {
    this.games.set(game.id, game);
  }

  async updateGame(game: GameState): Promise<void> {
    this.games.set(game.id, game);
  }
}

const eventRepository: IGameEventRepository = {
  saveEvent: async () => undefined,
  getEventsByGameId: async () => [],
  getAllEvents: async () => [],
};

const eventPublisher: IEventPublisher = {
  publish: async () => undefined,
};

const buildMainDb = () => ({
  game: {
    create: jest.fn().mockResolvedValue(undefined),
    update: jest.fn().mockResolvedValue(undefined),
    findMany: jest.fn().mockResolvedValue([]),
    findUnique: jest.fn().mockResolvedValue(null),
  },
  playerGame: {
    updateMany: jest.fn().mockResolvedValue(undefined),
  },
});

const buildGameDb = () => ({
  gameState: {
    create: jest.fn().mockResolvedValue(undefined),
    aggregate: jest.fn().mockResolvedValue({ _max: { serialNo: 1 } }),
    findFirst: jest.fn().mockResolvedValue(null),
    findMany: jest.fn().mockResolvedValue([]),
  },
});

const buildApp = (readinessService?: ReadinessService, isProduction = false) => {
  const repository = new InMemoryGameManagementRepository();
  const gameService = new GameService(repository, eventRepository, eventPublisher, buildMainDb() as any, buildGameDb() as any);
  return createApp({ gameService, readinessService, isProduction });
};

const buildAppWithRepository = (repository: IGameManagementRepository, isProduction = false) => {
  const gameService = new GameService(repository, eventRepository, eventPublisher, buildMainDb() as any, buildGameDb() as any);
  return createApp({ gameService, isProduction });
};

describe("production app behavior", () => {
  it("adds security headers to normal responses", async () => {
    const res = await request(buildApp()).get("/health");

    expect(res.status).toBe(200);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
  });

  it("serves the Swagger UI when swagger-ui-express is available", async () => {
    const res = await request(buildApp()).get("/api-docs/");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/html/);
    expect(res.text).toContain("Swagger UI");
  });

  it("returns the OpenAPI JSON fallback when swagger-ui-express is unavailable", async () => {
    let fallbackApp: ReturnType<typeof createApp> | undefined;
    jest.doMock("swagger-ui-express", () => {
      throw new Error("swagger UI unavailable");
    });

    try {
      jest.isolateModules(() => {
        const { createApp: createFallbackApp } = require("../src/app") as {
          createApp: typeof createApp;
        };
        fallbackApp = createFallbackApp({ gameService: {} as GameService });
      });
    } finally {
      jest.dontMock("swagger-ui-express");
    }

    expect(fallbackApp).toBeDefined();
    const res = await request(fallbackApp!).get("/api-docs");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(res.body).toMatchObject({
      openapi: "3.0.0",
      info: { title: "Ludo Game API" },
    });
    expect(res.body.paths).toHaveProperty("/api/games");
    expect(res.body.paths).toHaveProperty("/api/lobby");
    expect(res.body.paths).toHaveProperty("/api/leaderboard/global");
  });

  it("publishes created games to the realtime publisher", async () => {
    const repository = new InMemoryGameManagementRepository();
    const gameService = new GameService(repository, eventRepository, eventPublisher, buildMainDb() as any, buildGameDb() as any);
    const realtimePublisher: jest.Mocked<IGameRealtimePublisher> = {
      gameCreated: jest.fn(),
      gameUpdated: jest.fn(),
      gameAction: jest.fn(),
    };
    const app = createApp({ gameService, realtimePublisher });

    const res = await request(app).post("/api/games").send({ level: 2 });

    expect(res.status).toBe(201);
    expect(realtimePublisher.gameCreated).toHaveBeenCalledTimes(1);
    expect(realtimePublisher.gameCreated).toHaveBeenCalledWith(res.body);
  });

  it("returns JSON 500 when POST /api/games fails in the service and does not publish realtime events", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const realtimePublisher: jest.Mocked<IGameRealtimePublisher> = {
      gameCreated: jest.fn(),
      gameUpdated: jest.fn(),
      gameAction: jest.fn(),
    };
    const gameService = {
      createGame: jest.fn(async () => {
        throw new Error("create failed");
      }),
    } as unknown as GameService;
    const app = createApp({ gameService, realtimePublisher });

    const res = await request(app).post("/api/games").send({ level: 2 });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "create failed" });
    expect(gameService.createGame).toHaveBeenCalledWith(["Player 1", "Player 2"], 2);
    expect(realtimePublisher.gameCreated).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("rejects invalid POST /api/games levels before calling the service or realtime publisher", async () => {
    const realtimePublisher: jest.Mocked<IGameRealtimePublisher> = {
      gameCreated: jest.fn(),
      gameUpdated: jest.fn(),
      gameAction: jest.fn(),
    };
    const gameService = {
      createGame: jest.fn(),
    } as unknown as GameService;
    const app = createApp({ gameService, realtimePublisher });

    const res = await request(app).post("/api/games").send({ level: 2.5 });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Invalid level. Must be 0, 1, 2, 3, or 4" });
    expect(gameService.createGame).not.toHaveBeenCalled();
    expect(realtimePublisher.gameCreated).not.toHaveBeenCalled();
  });

  it("GET /ready returns ready when dependencies pass", async () => {
    const readinessService = new ReadinessService([
      { name: "db-main", check: async () => ({ name: "db-main", status: "ok" }) },
      { name: "db-game", check: async () => ({ name: "db-game", status: "ok" }) },
    ]);

    const res = await request(buildApp(readinessService)).get("/ready");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: "ready",
      checks: [
        { name: "db-main", status: "ok" },
        { name: "db-game", status: "ok" },
      ],
    });
  });

  it("GET /ready returns ready with empty checks when no readiness service is configured", async () => {
    const res = await request(buildApp()).get("/ready");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: "ready",
      checks: [],
    });
  });

  it("GET /ready returns 503 when a dependency fails", async () => {
    const readinessService = new ReadinessService([
      { name: "db-main", check: async () => ({ name: "db-main", status: "ok" }) },
      { name: "db-game", check: async () => ({ name: "db-game", status: "error", message: "offline" }) },
    ]);

    const res = await request(buildApp(readinessService)).get("/ready");

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      status: "not_ready",
      checks: [
        { name: "db-main", status: "ok" },
        { name: "db-game", status: "error", message: "offline" },
      ],
    });
  });

  it("GET /ready returns JSON 500 when the readiness service throws", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const readinessService = new ReadinessService([
      { name: "db-main", check: async () => Promise.reject(new Error("readiness exploded")) },
    ]);

    const res = await request(buildApp(readinessService)).get("/ready");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "readiness exploded" });
    errorSpy.mockRestore();
  });

  it("returns JSON 404 for unknown routes", async () => {
    const res = await request(buildApp()).get("/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found" });
    expect(res.headers["content-type"]).toMatch(/application\/json/);
  });

  it("returns JSON 413 when the request body exceeds the JSON parser limit", async () => {
    const largePayload = { note: "x".repeat(1024 * 1024 + 1) };

    const res = await request(buildApp()).post("/api/games").send(largePayload);

    expect(res.status).toBe(413);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(res.body).toHaveProperty("error");
    expect(String(res.body.error)).toMatch(/too large/i);
  });

  it("returns JSON 500 when a repository call fails", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const repository = new InMemoryGameManagementRepository();
    repository.getAllGamesByStatus = async () => {
      throw new Error("database failed");
    };

    const res = await request(buildAppWithRepository(repository)).get("/api/games");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "database failed" });
    errorSpy.mockRestore();
  });

  it("hides internal error messages in production mode", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const repository = new InMemoryGameManagementRepository();
    repository.getAllGamesByStatus = async () => {
      throw new Error("database failed");
    };

    const res = await request(buildAppWithRepository(repository, true)).get("/api/games");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Internal server error" });
    errorSpy.mockRestore();
  });
});
