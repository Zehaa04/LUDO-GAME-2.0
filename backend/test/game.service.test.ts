import { GameService } from "../src/application/services/GameService";
import { GameEventType } from "@core/domain/GameEventType";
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

const buildMainDb = (overrides: any = {}) => ({
  game: {
    create: jest.fn().mockResolvedValue(undefined),
    update: jest.fn().mockResolvedValue(undefined),
    findMany: jest.fn().mockResolvedValue([]),
    findUnique: jest.fn().mockResolvedValue(null),
  },
  playerGame: {
    updateMany: jest.fn().mockResolvedValue(undefined),
  },
  ...overrides,
});

const buildGameDb = (overrides: any = {}) => ({
  gameState: {
    create: jest.fn().mockResolvedValue(undefined),
    aggregate: jest.fn().mockResolvedValue({ _max: { serialNo: 1 } }),
    findFirst: jest.fn().mockResolvedValue(null),
    findMany: jest.fn().mockResolvedValue([]),
  },
  ...overrides,
});

const buildGameService = (
  gameRepository: IGameManagementRepository,
  eventRepository: IGameEventRepository,
  eventPublisher: IEventPublisher,
  mainDb: any = buildMainDb(),
  gameDb: any = buildGameDb(),
) => new GameService(gameRepository, eventRepository, eventPublisher, mainDb, gameDb);

describe("GameService", () => {
  it("createGame returns canonical defaults and persists the created game", async () => {
    const saveEvent = jest.fn().mockResolvedValue(undefined);
    const publish = jest.fn().mockResolvedValue(undefined);
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const gameRepository = buildGameRepository();
    const eventRepository = buildEventRepository({ saveEvent });
    const eventPublisher = buildEventPublisher({ publish });
    const service = buildGameService(gameRepository, eventRepository, eventPublisher, mainDb, gameDb);

    const result = await service.createGame(3);

    expect(result).toMatchObject({
      status: "ACTIVE",
      players: ["Player 1", "Player 2"],
      currentTurn: "Player 1",
      level: 3,
    });
    expect(typeof result.id).toBe("string");
    expect(result.id.length).toBeGreaterThan(0);
    expect(result.pawnPositions).toMatchObject({
      "Player 1-0": 0,
      "Player 2-0": 0,
    });

    expect(mainDb.game.create).toHaveBeenCalledTimes(1);
    expect(gameDb.gameState.create).toHaveBeenCalledTimes(1);
    expect(saveEvent).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledTimes(1);

    const savedEvent = saveEvent.mock.calls[0][0];
    const publishedEvent = publish.mock.calls[0][0];
    expect(savedEvent).toBe(publishedEvent);
    expect(savedEvent).toMatchObject({
      gameId: result.id,
      type: GameEventType.GAME_STARTED,
      payload: {
        level: 3,
        createdBy: "system",
      },
    });
    expect(savedEvent.timestamp).toBeInstanceOf(Date);
    expect(mainDb.game.create.mock.invocationCallOrder[0]).toBeLessThan(saveEvent.mock.invocationCallOrder[0]);
    expect(mainDb.game.create.mock.invocationCallOrder[0]).toBeLessThan(publish.mock.invocationCallOrder[0]);
  });

  it("createGame uses level 0 defaults in the returned game and GAME_STARTED event", async () => {
    const saveGame = jest.fn().mockResolvedValue(undefined);
    const saveEvent = jest.fn().mockResolvedValue(undefined);
    const publish = jest.fn().mockResolvedValue(undefined);
    const gameRepository = buildGameRepository({ saveGame });
    const eventRepository = buildEventRepository({ saveEvent });
    const eventPublisher = buildEventPublisher({ publish });
    const service = buildGameService(gameRepository, eventRepository, eventPublisher);

    const result = await service.createGame();

    expect(result.level).toBe(0);
    expect(saveEvent.mock.calls[0][0]).toMatchObject({
      gameId: result.id,
      type: GameEventType.GAME_STARTED,
      payload: {
        level: 0,
        createdBy: "system",
      },
    });
    expect(publish.mock.calls[0][0]).toBe(saveEvent.mock.calls[0][0]);
  });

  it("getAllGames delegates the status and level filter to the repository", async () => {
    const expectedGames = [{ id: "game-1", level: 2 } as any];
    const getAllGamesByStatus = jest.fn().mockResolvedValue(expectedGames);
    const gameRepository = buildGameRepository({ getAllGamesByStatus });
    const eventRepository = buildEventRepository();
    const eventPublisher = buildEventPublisher();
    const service = buildGameService(gameRepository, eventRepository, eventPublisher);

    const result = await service.getAllGames(2);

    expect(getAllGamesByStatus).toHaveBeenCalledTimes(1);
    expect(getAllGamesByStatus).toHaveBeenCalledWith("ACTIVE", 2);
    expect(result).toEqual(expectedGames);
  });

  it.each([
    ["LOBBY", 1],
    ["ACTIVE", 3],
    ["FINISHED", 4],
  ] as const)("getAllGames forwards explicit %s status unchanged", async (status, level) => {
    const expectedGames = [{ id: `game-${status}`, status, level } as any];
    const getAllGamesByStatus = jest.fn().mockResolvedValue(expectedGames);
    const gameRepository = buildGameRepository({ getAllGamesByStatus });
    const eventRepository = buildEventRepository();
    const eventPublisher = buildEventPublisher();
    const service = buildGameService(gameRepository, eventRepository, eventPublisher);

    const result = await service.getAllGames(level, status);

    expect(getAllGamesByStatus).toHaveBeenCalledTimes(1);
    expect(getAllGamesByStatus).toHaveBeenCalledWith(status, level);
    expect(result).toEqual(expectedGames);
  });

  it("getAllGames preserves an undefined level when using the default ACTIVE status", async () => {
    const expectedGames = [{ id: "game-without-level-filter" } as any];
    const getAllGamesByStatus = jest.fn().mockResolvedValue(expectedGames);
    const gameRepository = buildGameRepository({ getAllGamesByStatus });
    const eventRepository = buildEventRepository();
    const eventPublisher = buildEventPublisher();
    const service = buildGameService(gameRepository, eventRepository, eventPublisher);

    const result = await service.getAllGames(undefined);

    expect(getAllGamesByStatus).toHaveBeenCalledTimes(1);
    expect(getAllGamesByStatus).toHaveBeenCalledWith("ACTIVE", undefined);
    expect(result).toEqual(expectedGames);
  });

  it("getAllGames does not treat level 0 as missing", async () => {
    const expectedGames = [{ id: "game-level-0", level: 0 } as any];
    const getAllGamesByStatus = jest.fn().mockResolvedValue(expectedGames);
    const gameRepository = buildGameRepository({ getAllGamesByStatus });
    const eventRepository = buildEventRepository();
    const eventPublisher = buildEventPublisher();
    const service = buildGameService(gameRepository, eventRepository, eventPublisher);

    const result = await service.getAllGames(0, "LOBBY");

    expect(getAllGamesByStatus).toHaveBeenCalledTimes(1);
    expect(getAllGamesByStatus).toHaveBeenCalledWith("LOBBY", 0);
    expect(result).toEqual(expectedGames);
  });

  it("getAllGames propagates repository failures", async () => {
    const repositoryError = new Error("repository failed");
    const getAllGamesByStatus = jest.fn().mockRejectedValue(repositoryError);
    const gameRepository = buildGameRepository({ getAllGamesByStatus });
    const eventRepository = buildEventRepository();
    const eventPublisher = buildEventPublisher();
    const service = buildGameService(gameRepository, eventRepository, eventPublisher);

    await expect(service.getAllGames(undefined, "FINISHED")).rejects.toThrow("repository failed");
    expect(getAllGamesByStatus).toHaveBeenCalledTimes(1);
    expect(getAllGamesByStatus).toHaveBeenCalledWith("FINISHED", undefined);
  });

  it("getGameById delegates the id to the repository", async () => {
    const expectedGame = { id: "game-42", level: 1 } as any;
    const getGameById = jest.fn().mockResolvedValue(expectedGame);
    const gameRepository = buildGameRepository({ getGameById });
    const eventRepository = buildEventRepository();
    const eventPublisher = buildEventPublisher();
    const service = buildGameService(gameRepository, eventRepository, eventPublisher);

    const result = await service.getGameById("game-42");

    expect(getGameById).toHaveBeenCalledTimes(1);
    expect(getGameById).toHaveBeenCalledWith("game-42");
    expect(result).toBe(expectedGame);
  });

  it("rejects when initial state persistence fails during createGame", async () => {
    const saveError = new Error("save failed");
    const saveEvent = jest.fn().mockResolvedValue(undefined);
    const publish = jest.fn().mockResolvedValue(undefined);
    const mainDb = buildMainDb({
      game: {
        create: jest.fn().mockRejectedValue(saveError),
        update: jest.fn().mockResolvedValue(undefined),
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      playerGame: {
        updateMany: jest.fn().mockResolvedValue(undefined),
      },
    });
    const gameRepository = buildGameRepository();
    const eventRepository = buildEventRepository({ saveEvent });
    const eventPublisher = buildEventPublisher({ publish });
    const service = buildGameService(gameRepository, eventRepository, eventPublisher, mainDb);

    await expect(service.createGame(0)).rejects.toThrow("save failed");
    expect(mainDb.game.create).toHaveBeenCalledTimes(1);
    expect(saveEvent).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it("rejects when saving the GAME_STARTED event fails during createGame", async () => {
    const eventError = new Error("event save failed");
    const mainDb = buildMainDb();
    const saveEvent = jest.fn().mockRejectedValue(eventError);
    const publish = jest.fn().mockResolvedValue(undefined);
    const gameRepository = buildGameRepository();
    const eventRepository = buildEventRepository({ saveEvent });
    const eventPublisher = buildEventPublisher({ publish });
    const service = buildGameService(gameRepository, eventRepository, eventPublisher, mainDb);

    await expect(service.createGame(2)).rejects.toThrow("event save failed");

    expect(mainDb.game.create).toHaveBeenCalledTimes(1);
    expect(saveEvent).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish.mock.calls[0][0]).toBe(saveEvent.mock.calls[0][0]);
  });

  it("rejects when publishing the GAME_STARTED event fails during createGame", async () => {
    const publishError = new Error("publish failed");
    const mainDb = buildMainDb();
    const saveEvent = jest.fn().mockResolvedValue(undefined);
    const publish = jest.fn().mockRejectedValue(publishError);
    const gameRepository = buildGameRepository();
    const eventRepository = buildEventRepository({ saveEvent });
    const eventPublisher = buildEventPublisher({ publish });
    const service = buildGameService(gameRepository, eventRepository, eventPublisher, mainDb);

    await expect(service.createGame(4)).rejects.toThrow("publish failed");

    expect(mainDb.game.create).toHaveBeenCalledTimes(1);
    expect(saveEvent).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish.mock.calls[0][0]).toBe(saveEvent.mock.calls[0][0]);
  });
});
