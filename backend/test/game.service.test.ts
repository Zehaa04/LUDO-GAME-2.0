import { GameService } from "../src/application/services/GameService";
import { GameEventType } from "@core/domain/GameEventType";
import type { IGameManagementRepository } from "../src/ports/IGameManagementRepository";
import type { IGameEventRepository } from "../src/ports/IGameEventRepository";
import type { IEventPublisher } from "../src/ports/IEventPublisher";
import type { IDiceService } from "@core/ports/IDiceService";
import { DiceAdapter } from "../src/adapters/out/dice/DiceAdapter";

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
  diceService?: IDiceService,
) => new GameService(gameRepository, eventRepository, eventPublisher, mainDb, gameDb, diceService);

const buildLoadedGameService = async () => {
  const saveEvent = jest.fn().mockResolvedValue(undefined);
  const gameRepository = buildGameRepository();
  const eventRepository = buildEventRepository({ saveEvent });
  const eventPublisher = buildEventPublisher();
  const mainDb = buildMainDb();
  const gameDb = buildGameDb();
  const service = buildGameService(
    gameRepository,
    eventRepository,
    eventPublisher,
    mainDb,
    gameDb,
  );
  const game = await service.createGame(["Alice", "Bob"], 0);

  saveEvent.mockClear();
  gameDb.gameState.create.mockClear();

  return { service, game, saveEvent, gameDb };
};

describe("GameService", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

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

  it("creates and registers an AI game without inactive players", async () => {
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const botService = {
      addBot: jest.fn(),
      handleTurnChange: jest.fn().mockResolvedValue([]),
    };
    const service = new GameService(
      buildGameRepository(),
      buildEventRepository(),
      buildEventPublisher(),
      mainDb as any,
      gameDb as any,
      { roll: jest.fn().mockResolvedValue(4) },
      botService as any,
    );

    const result = await service.createGame(["Alice"], 0, 1);

    expect(result.players).toHaveLength(2);
    expect(result.players).toContain("Alice");
    expect(result.players.some((player) => player.startsWith("AI_"))).toBe(true);
    expect(result.players.some((player) => player.startsWith("_INACTIVE_"))).toBe(false);
    expect(botService.addBot).toHaveBeenCalledTimes(1);
    expect(mainDb.game.create).toHaveBeenCalledTimes(1);
  });

  it("persists skipped bot turns", async () => {
    const gameDb = buildGameDb();
    const saveEvent = jest.fn().mockResolvedValue(undefined);
    const gameUpdated = jest.fn();
    const service = new GameService(
      buildGameRepository(),
      buildEventRepository({ saveEvent }),
      buildEventPublisher(),
      buildMainDb() as any,
      gameDb as any,
      { roll: jest.fn() },
      undefined,
      { gameCreated: jest.fn(), gameUpdated, gameAction: jest.fn() },
    );
    const snapshot = {
      gameId: "game-1",
      currentPlayerName: "Alice",
      lastDiceValue: null,
      consecutiveSixes: 0,
      isGameOver: false,
      winnerId: null,
      players: [],
    };

    await (service as any).recordBotTurns("game-1", [{
      playerName: "AI_1",
      diceValue: 2,
      skipped: true,
      snapshot,
    }]);

    expect(gameDb.gameState.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ gameId: "game-1", gameState: snapshot }),
    });
    expect(saveEvent).not.toHaveBeenCalled();
    expect(gameUpdated).not.toHaveBeenCalled();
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

  it("SVC-041 restores a persisted game snapshot when a service instance activates it", async () => {
    const persistedGame = {
      id: "restart-game",
      status: "ACTIVE",
      players: ["Alice", "Bob"],
      pawnPositions: {},
      currentTurn: "Bob",
      level: 2,
    } as any;
    const persistedSnapshot = {
      gameId: "restart-game",
      currentPlayerName: "Bob",
      lastDiceValue: null,
      consecutiveSixes: 0,
      isGameOver: false,
      winnerId: null,
      players: [
        {
          name: "Alice",
          color: "Red",
          isAI: false,
          figures: [0, 1, 2, 3].map((id) => ({
            id,
            currentTileId: `Red_BASE_${id}`,
            state: "home",
            isShielded: false,
          })),
        },
        {
          name: "Bob",
          color: "Blue",
          isAI: false,
          figures: [0, 1, 2, 3].map((id) => ({
            id,
            currentTileId: `Blue_BASE_${id}`,
            state: "home",
            isShielded: false,
          })),
        },
      ],
    };
    const gameDb = buildGameDb({
      gameState: {
        ...buildGameDb().gameState,
        findFirst: jest.fn().mockResolvedValue({ gameState: persistedSnapshot }),
      },
    });
    const service = buildGameService(
      buildGameRepository({ getGameById: jest.fn().mockResolvedValue(persistedGame) }),
      buildEventRepository(),
      buildEventPublisher(),
      buildMainDb(),
      gameDb,
      { roll: jest.fn().mockResolvedValue(4) },
    );

    await expect(service.activateGame("restart-game")).resolves.toMatchObject({
      id: "restart-game",
      currentTurn: "Bob",
      level: 2,
    });
    await expect(service.getGameViewById("restart-game")).resolves.toMatchObject({
      snapshot: expect.objectContaining({ currentPlayerName: "Bob" }),
    });
  });

  it("restarts a game by creating a fresh backend game with the same setup", async () => {
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const service = buildGameService(
      buildGameRepository(),
      buildEventRepository(),
      buildEventPublisher(),
      mainDb,
      gameDb,
      { roll: jest.fn().mockResolvedValue(4) },
    );
    const original = await service.createGame(["Alice", "Bob"], 2);
    await service.rollDice(original.id, "Alice");
    gameDb.gameState.create.mockClear();

    const restarted = await service.restartGame(original.id);

    expect(restarted).toMatchObject({
      previousGameId: original.id,
      game: {
        status: "ACTIVE",
        players: ["Alice", "Bob"],
        currentTurn: "Alice",
        level: 2,
        snapshot: expect.objectContaining({
          currentPlayerName: "Alice",
          lastDiceValue: null,
          isGameOver: false,
        }),
      },
    });
    expect(restarted?.game.id).not.toBe(original.id);
    expect(gameDb.gameState.create).toHaveBeenCalledTimes(1);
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

  it("rollDice returns the deterministic roll and saves a DICE_ROLLED event", async () => {
    jest.spyOn(DiceAdapter.prototype, "roll").mockResolvedValue(6);
    const { service, game, saveEvent } = await buildLoadedGameService();

    const result = await service.rollDice(game.id, "Alice");

    expect(result.diceValue).toBe(6);
    expect(result.gameState).toMatchObject({
      id: game.id,
      status: "ACTIVE",
      currentTurn: "Alice",
      level: 0,
    });
    expect(saveEvent).toHaveBeenCalledTimes(1);
    expect(saveEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        gameId: game.id,
        type: GameEventType.DICE_ROLLED,
        payload: {
          playerId: "Alice",
          diceValue: 6,
        },
      }),
    );
  });

  it("enforces registered player ownership for game actions", async () => {
    const { service, game, saveEvent } = await buildLoadedGameService();
    service.registerPlayerOwners(game.id, [
      { playerName: "Alice", ownerId: "owner-alice" },
      { playerName: "Bob", ownerId: "owner-bob" },
    ]);

    await expect(service.rollDice(game.id, "Alice", "owner-bob")).rejects.toThrow(
      "Forbidden player action",
    );
    expect(saveEvent).not.toHaveBeenCalled();

    await expect(service.rollDice(game.id, "Alice", "owner-alice")).resolves.toMatchObject({
      gameState: expect.objectContaining({ id: game.id }),
    });
  });

  it("reports stale turn actions before enforcing ownership", async () => {
    const injectedDice: jest.Mocked<IDiceService> = {
      roll: jest.fn().mockResolvedValue(5),
    };
    const saveEvent = jest.fn().mockResolvedValue(undefined);
    const service = buildGameService(
      buildGameRepository(),
      buildEventRepository({ saveEvent }),
      buildEventPublisher(),
      buildMainDb(),
      buildGameDb(),
      injectedDice,
    );
    const game = await service.createGame(["Alice", "Bob"], 0);
    service.registerPlayerOwners(game.id, [
      { playerName: "Alice", ownerId: "owner-alice" },
      { playerName: "Bob", ownerId: "owner-bob" },
    ]);

    await service.rollDice(game.id, "Alice", "owner-alice");
    await service.skipTurn(game.id, "Alice", "owner-alice");

    await expect(service.rollDice(game.id, "Alice", "owner-bob")).rejects.toThrow(
      "Not Alice's turn. Current: Bob.",
    );
    await expect(service.skipTurn(game.id, "Alice", "owner-bob")).rejects.toThrow(
      "Not Alice's turn. Current: Bob.",
    );
  });

  it("SVC-040 serializes concurrent rolls so a stale second roll cannot create a second state transition", async () => {
    let releaseFirstRoll: ((value: number) => void) | undefined;
    const injectedDice: jest.Mocked<IDiceService> = {
      roll: jest
        .fn()
        .mockImplementationOnce(() => new Promise<number>((resolve) => { releaseFirstRoll = resolve; }))
        .mockResolvedValue(5),
    };
    const saveEvent = jest.fn().mockResolvedValue(undefined);
    const service = buildGameService(
      buildGameRepository(),
      buildEventRepository({ saveEvent }),
      buildEventPublisher(),
      buildMainDb(),
      buildGameDb(),
      injectedDice,
    );
    const game = await service.createGame(["Alice", "Bob"], 0);
    saveEvent.mockClear();

    const first = service.rollDice(game.id, "Alice");
    const second = service.rollDice(game.id, "Alice");

    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(releaseFirstRoll).toBeDefined();
    releaseFirstRoll?.(5);

    const results = await Promise.allSettled([first, second]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(injectedDice.roll).toHaveBeenCalledTimes(1);
    expect(saveEvent).toHaveBeenCalledTimes(1);
  });

  it("rollDice rejects when saving the DICE_ROLLED event fails", async () => {
    jest.spyOn(DiceAdapter.prototype, "roll").mockResolvedValue(5);
    const { service, game, saveEvent } = await buildLoadedGameService();
    saveEvent.mockRejectedValueOnce(new Error("roll event save failed"));

    await expect(service.rollDice(game.id, "Alice")).rejects.toThrow("roll event save failed");
    expect(saveEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        gameId: game.id,
        type: GameEventType.DICE_ROLLED,
        payload: {
          playerId: "Alice",
          diceValue: 5,
        },
      }),
    );
  });

  it("rollDice uses the injected dice service instead of the local fallback adapter", async () => {
    const localRollSpy = jest.spyOn(DiceAdapter.prototype, "roll");
    const injectedDice: jest.Mocked<IDiceService> = {
      roll: jest.fn().mockResolvedValue(4),
    };
    const saveEvent = jest.fn().mockResolvedValue(undefined);
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const service = buildGameService(
      buildGameRepository(),
      buildEventRepository({ saveEvent }),
      buildEventPublisher(),
      mainDb,
      gameDb,
      injectedDice,
    );
    const game = await service.createGame(["Alice", "Bob"], 0);
    saveEvent.mockClear();

    const result = await service.rollDice(game.id, "Alice");

    expect(result.diceValue).toBe(4);
    expect(injectedDice.roll).toHaveBeenCalledTimes(1);
    expect(localRollSpy).not.toHaveBeenCalled();
    expect(saveEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: GameEventType.DICE_ROLLED,
        payload: { playerId: "Alice", diceValue: 4 },
      }),
    );
  });

  it("movePiece saves a PIECE_MOVED event for a valid move", async () => {
    jest.spyOn(DiceAdapter.prototype, "roll").mockResolvedValue(6);
    const { service, game, saveEvent } = await buildLoadedGameService();
    await service.rollDice(game.id, "Alice");
    saveEvent.mockClear();

    const result = await service.movePiece(game.id, {
      playerName: "Alice",
      pieceId: 0,
      diceValue: 6,
    });

    expect(result.valid).toBe(true);
    expect(saveEvent).toHaveBeenCalledTimes(1);
    expect(saveEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        gameId: game.id,
        type: GameEventType.PIECE_MOVED,
        payload: expect.objectContaining({
          playerId: "Alice",
          pieceId: 0,
          from: expect.any(String),
          to: expect.any(String),
        }),
      }),
    );
  });

  it("movePiece rejects when saving the PIECE_MOVED event fails", async () => {
    jest.spyOn(DiceAdapter.prototype, "roll").mockResolvedValue(6);
    const { service, game, saveEvent } = await buildLoadedGameService();
    await service.rollDice(game.id, "Alice");
    saveEvent.mockClear();
    saveEvent.mockRejectedValueOnce(new Error("move event save failed"));

    await expect(
      service.movePiece(game.id, {
        playerName: "Alice",
        pieceId: 0,
        diceValue: 6,
      }),
    ).rejects.toThrow("move event save failed");

    expect(saveEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        gameId: game.id,
        type: GameEventType.PIECE_MOVED,
        payload: expect.objectContaining({
          playerId: "Alice",
          pieceId: 0,
        }),
      }),
    );
  });

  it("movePiece does not save a PIECE_MOVED event for an invalid move", async () => {
    jest.spyOn(DiceAdapter.prototype, "roll").mockResolvedValue(1);
    const { service, game, saveEvent } = await buildLoadedGameService();
    await service.rollDice(game.id, "Alice");
    saveEvent.mockClear();

    const result = await service.movePiece(game.id, {
      playerName: "Alice",
      pieceId: 0,
      diceValue: 1,
    });

    expect(result.valid).toBe(false);
    expect(result.reason).toBeDefined();
    expect(saveEvent).not.toHaveBeenCalled();
  });

  it("rejects game actions when the game is not loaded in memory", async () => {
    const service = buildGameService(
      buildGameRepository(),
      buildEventRepository(),
      buildEventPublisher(),
    );
    const expectedMessage = "Game not found or not loaded in memory";

    await expect(service.rollDice("missing-game", "Alice")).rejects.toThrow(expectedMessage);
    await expect(
      service.movePiece("missing-game", {
        playerName: "Alice",
        pieceId: 0,
        diceValue: 6,
      }),
    ).rejects.toThrow(expectedMessage);
    await expect(service.skipTurn("missing-game", "Alice")).rejects.toThrow(expectedMessage);
  });

  it("skipTurn advances the turn and persists the resulting snapshot", async () => {
    jest.spyOn(DiceAdapter.prototype, "roll").mockResolvedValue(1);
    const { service, game, saveEvent, gameDb } = await buildLoadedGameService();
    await service.rollDice(game.id, "Alice");
    saveEvent.mockClear();
    gameDb.gameState.create.mockClear();

    const result = await service.skipTurn(game.id, "Alice");

    expect(result.currentTurn).toBe("Bob");
    expect(saveEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        gameId: game.id,
        type: GameEventType.TURN_SKIPPED,
        payload: { playerId: "Alice" },
      }),
    );
    expect(gameDb.gameState.create).toHaveBeenCalledTimes(1);
    expect(gameDb.gameState.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        gameId: game.id,
        serialNo: 2,
      }),
    });
  });

  it("SVC-042 starts the next bot chain after a human turn is skipped", async () => {
    const botService = {
      addBot: jest.fn(),
      handleTurnChange: jest.fn().mockResolvedValue([]),
    };
    const service = new GameService(
      buildGameRepository(),
      buildEventRepository(),
      buildEventPublisher(),
      buildMainDb(),
      buildGameDb(),
      { roll: jest.fn().mockResolvedValue(1) },
      botService as any,
    );
    const game = await service.createGame(["Alice"], 0, 1);
    botService.handleTurnChange.mockClear();

    await service.rollDice(game.id, "Alice");
    await service.skipTurn(game.id, "Alice");
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(botService.handleTurnChange).toHaveBeenCalledWith(game.id);
  });

  it("getMoveHistory filters non-move events and maps move payloads in repository order", async () => {
    const getEventsByGameId = jest.fn().mockResolvedValue([
      {
        gameId: "game-1",
        type: GameEventType.PIECE_MOVED,
        timestamp: new Date("2026-06-22T10:00:00.000Z"),
        payload: { playerId: "Alice", pieceId: 0, from: "A", to: "B" },
      },
      {
        gameId: "game-1",
        type: GameEventType.DICE_ROLLED,
        timestamp: new Date("2026-06-22T10:00:30.000Z"),
        payload: { playerId: "Bob", diceValue: 4 },
      },
      {
        gameId: "game-1",
        type: GameEventType.PIECE_MOVED,
        timestamp: new Date("2026-06-22T10:01:00.000Z"),
        payload: { playerId: "Bob", pieceId: 2, from: "C", to: "D" },
      },
      {
        gameId: "game-1",
        type: GameEventType.TURN_SKIPPED,
        timestamp: new Date("2026-06-22T10:01:30.000Z"),
        payload: { playerId: "Alice" },
      },
      {
        gameId: "game-1",
        type: GameEventType.PIECE_CAPTURED,
        timestamp: new Date("2026-06-22T10:02:00.000Z"),
        payload: { playerId: "Bob", capturedPlayerName: "Alice", capturedPieceId: 0, tileId: "TRACK_15" },
      },
    ]);
    const service = buildGameService(
      buildGameRepository(),
      buildEventRepository({ getEventsByGameId }),
      buildEventPublisher(),
    );

    const result = await service.getMoveHistory("game-1");

    expect(getEventsByGameId).toHaveBeenCalledWith("game-1");
    expect(result).toEqual([
      { eventType: GameEventType.PIECE_MOVED, playerId: "Alice", pieceId: 0, from: "A", to: "B" },
      { eventType: GameEventType.DICE_ROLLED, playerId: "Bob", diceValue: 4 },
      { eventType: GameEventType.PIECE_MOVED, playerId: "Bob", pieceId: 2, from: "C", to: "D" },
      { eventType: GameEventType.TURN_SKIPPED, playerId: "Alice" },
      { eventType: GameEventType.PIECE_CAPTURED, playerId: "Bob", capturedPlayerName: "Alice", capturedPieceId: 0, tile: "TRACK_15" },
    ]);
  });

  it("getMoveHistory propagates event repository failures", async () => {
    const getEventsByGameId = jest.fn().mockRejectedValue(new Error("history unavailable"));
    const service = buildGameService(
      buildGameRepository(),
      buildEventRepository({ getEventsByGameId }),
      buildEventPublisher(),
    );

    await expect(service.getMoveHistory("game-1")).rejects.toThrow("history unavailable");
  });

  it("getTextState formats an active in-memory game without querying the repository", async () => {
    const getGameById = jest.fn().mockResolvedValue(null);
    const gameRepository = buildGameRepository({ getGameById });
    const service = buildGameService(
      gameRepository,
      buildEventRepository(),
      buildEventPublisher(),
    );
    const game = await service.createGame(["Alice", "Bob"], 0);

    const result = await service.getTextState(game.id);

    expect(result).toBe([
      `Game  : ${game.id}`,
      "Status: ACTIVE",
      "Turn  : Alice",
    ].join("\n"));
    expect(getGameById).not.toHaveBeenCalled();
  });

  it("getTextState formats a persisted game when it is not loaded in memory", async () => {
    const persistedGame = {
      id: "persisted-game",
      status: "FINISHED",
      players: ["Alice", "Bob"],
      pawnPositions: {},
      currentTurn: "Bob",
      level: 4,
    } as const;
    const getGameById = jest.fn().mockResolvedValue(persistedGame);
    const service = buildGameService(
      buildGameRepository({ getGameById }),
      buildEventRepository(),
      buildEventPublisher(),
    );

    const result = await service.getTextState(persistedGame.id);

    expect(result).toBe([
      "Game  : persisted-game",
      "Status: FINISHED",
      "Turn  : Bob",
      "Level : 4",
    ].join("\n"));
    expect(getGameById).toHaveBeenCalledWith(persistedGame.id);
  });

  it("getTextState rejects when neither an active nor persisted game exists", async () => {
    const service = buildGameService(
      buildGameRepository(),
      buildEventRepository(),
      buildEventPublisher(),
    );

    await expect(service.getTextState("missing-game")).rejects.toThrow("Game not found");
  });
});
