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

const buildApp = (readinessService?: ReadinessService, isProduction = false) => {
  const repository = new InMemoryGameManagementRepository();
  const gameService = new GameService(repository, eventRepository, eventPublisher);
  return createApp({ gameService, readinessService, isProduction });
};

const buildAppWithRepository = (repository: IGameManagementRepository, isProduction = false) => {
  const gameService = new GameService(repository, eventRepository, eventPublisher);
  return createApp({ gameService, isProduction });
};

describe("production app behavior", () => {
  it("publishes created games to the realtime publisher", async () => {
    const repository = new InMemoryGameManagementRepository();
    const gameService = new GameService(repository, eventRepository, eventPublisher);
    const realtimePublisher: jest.Mocked<IGameRealtimePublisher> = {
      gameCreated: jest.fn(),
      gameUpdated: jest.fn(),
    };
    const app = createApp({ gameService, realtimePublisher });

    const res = await request(app).post("/api/games").send({ level: 2 });

    expect(res.status).toBe(201);
    expect(realtimePublisher.gameCreated).toHaveBeenCalledTimes(1);
    expect(realtimePublisher.gameCreated).toHaveBeenCalledWith(res.body);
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

  it("GET /ready returns 503 when a dependency fails", async () => {
    const readinessService = new ReadinessService([
      { name: "db-main", check: async () => ({ name: "db-main", status: "ok" }) },
      { name: "db-game", check: async () => ({ name: "db-game", status: "error", message: "offline" }) },
    ]);

    const res = await request(buildApp(readinessService)).get("/ready");

    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ status: "not_ready" });
  });

  it("returns JSON 404 for unknown routes", async () => {
    const res = await request(buildApp()).get("/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found" });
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
