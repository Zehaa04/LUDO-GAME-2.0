import { GameService } from "../src/application/services/GameService";
import type { IGameManagementRepository } from "../src/ports/IGameManagementRepository";
import type { IGameEventRepository } from "../src/ports/IGameEventRepository";
import type { IEventPublisher } from "../src/ports/IEventPublisher";

const buildGameRepository = (overrides: Partial<IGameManagementRepository> = {}): IGameManagementRepository => ({
  saveGame: jest.fn().mockResolvedValue(undefined),
  updateGame: jest.fn().mockResolvedValue(undefined),
  getAllGamesByStatus: jest.fn().mockResolvedValue([]),
  getGameById: jest.fn().mockResolvedValue(null),
  ...overrides,
});

const buildEventRepository = (overrides: Partial<IGameEventRepository> = {}): IGameEventRepository => ({
  saveEvent: jest.fn().mockResolvedValue(undefined),
  getEventsByGameId: jest.fn().mockResolvedValue([]),
  getAllEvents: jest.fn().mockResolvedValue([]),
  ...overrides,
});

const buildEventPublisher = (overrides: Partial<IEventPublisher> = {}): IEventPublisher => ({
  publish: jest.fn().mockResolvedValue(undefined),
  ...overrides,
});

describe("GameService", () => {
  it("createGame returns canonical defaults and persists the created game", async () => {
    const saveGame = jest.fn().mockResolvedValue(undefined);
    const saveEvent = jest.fn().mockResolvedValue(undefined);
    const publish = jest.fn().mockResolvedValue(undefined);
    const gameRepository = buildGameRepository({ saveGame });
    const eventRepository = buildEventRepository({ saveEvent });
    const eventPublisher = buildEventPublisher({ publish });
    const service = new GameService(gameRepository, eventRepository, eventPublisher);

    const result = await service.createGame(3);

    expect(result).toMatchObject({
      status: "LOBBY",
      players: [],
      pawnPositions: {},
      currentTurn: "RED",
      level: 3,
    });
    expect(typeof result.id).toBe("string");
    expect(result.id.length).toBeGreaterThan(0);
    
    expect(saveGame).toHaveBeenCalledTimes(1);
    expect(saveGame).toHaveBeenCalledWith(result);
    expect(saveEvent).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it("getAllGames delegates the status and level filter to the repository", async () => {
    const expectedGames = [{ id: "game-1", level: 2 } as any];
    const getAllGamesByStatus = jest.fn().mockResolvedValue(expectedGames);
    const gameRepository = buildGameRepository({ getAllGamesByStatus });
    const eventRepository = buildEventRepository();
    const eventPublisher = buildEventPublisher();
    const service = new GameService(gameRepository, eventRepository, eventPublisher);

    const result = await service.getAllGames(2);

    expect(getAllGamesByStatus).toHaveBeenCalledTimes(1);
    expect(getAllGamesByStatus).toHaveBeenCalledWith("ACTIVE", 2);
    expect(result).toBe(expectedGames);
  });

  it("getGameById delegates the id to the repository", async () => {
    const expectedGame = { id: "game-42", level: 1 } as any;
    const getGameById = jest.fn().mockResolvedValue(expectedGame);
    const gameRepository = buildGameRepository({ getGameById });
    const eventRepository = buildEventRepository();
    const eventPublisher = buildEventPublisher();
    const service = new GameService(gameRepository, eventRepository, eventPublisher);

    const result = await service.getGameById("game-42");

    expect(getGameById).toHaveBeenCalledTimes(1);
    expect(getGameById).toHaveBeenCalledWith("game-42");
    expect(result).toBe(expectedGame);
  });

  it("rejects when saveGame fails during createGame", async () => {
    const saveError = new Error("save failed");
    const saveGame = jest.fn().mockRejectedValue(saveError);
    const gameRepository = buildGameRepository({ saveGame });
    const eventRepository = buildEventRepository();
    const eventPublisher = buildEventPublisher();
    const service = new GameService(gameRepository, eventRepository, eventPublisher);

    await expect(service.createGame(0)).rejects.toThrow("save failed");
    expect(saveGame).toHaveBeenCalledTimes(1);
  });
});
