import { GameManagementRepository } from "../src/adapters/out/repositories/GameManagementRepository";

const buildMainDb = () => ({
  game: {
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
});

const buildGameDb = () => ({
  gameState: {
    findMany: jest.fn(),
    create: jest.fn(),
    aggregate: jest.fn(),
  },
});

const buildGameRecord = (overrides: Record<string, unknown> = {}) => ({
  id: "game-1",
  gameStatus: "InProgress",
  level: 2,
  initialState: { RED_1: 0 },
  players: [
    {
      player: {
        nickname: "alice",
      },
    },
  ],
  ...overrides,
});

const buildGameState = (overrides: Record<string, unknown> = {}) => ({
  id: "game-1",
  status: "ACTIVE",
  players: ["alice", "bob"],
  pawnPositions: { RED_1: 4 },
  currentTurn: "BLUE",
  level: 2,
  ...overrides,
});

describe("GameManagementRepository", () => {
  it("queries Prisma with level filtering and maps the latest snapshot", async () => {
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const repository = new GameManagementRepository(mainDb as any, gameDb as any);
    const games = [buildGameRecord()];
    const latestSnapshot = {
      status: "ACTIVE",
      players: ["alice", "bob"],
      pawnPositions: { RED_1: 4 },
      currentTurn: "BLUE",
      level: 4,
    };

    mainDb.game.findMany.mockResolvedValue(games);
    gameDb.gameState.findMany.mockResolvedValue([
      { gameId: "game-1", serialNo: 2, gameState: latestSnapshot },
      {
        gameId: "game-1",
        serialNo: 1,
        gameState: {
          status: "LOBBY",
          players: ["alice"],
          pawnPositions: { RED_1: 1 },
          currentTurn: "RED",
          level: 1,
        },
      },
    ]);

    const result = await repository.getAllGamesByStatus("ACTIVE", 2);

    expect(mainDb.game.findMany).toHaveBeenCalledWith({
      where: { gameStatus: "InProgress", level: 2 },
      include: {
        players: {
          include: {
            player: true,
          },
        },
      },
    });
    expect(gameDb.gameState.findMany).toHaveBeenCalledWith({
      where: { gameId: { in: ["game-1"] } },
      orderBy: [{ gameId: "asc" }, { serialNo: "desc" }],
    });
    expect(result).toEqual([
      {
        id: "game-1",
        status: "ACTIVE",
        players: ["alice", "bob"],
        pawnPositions: { RED_1: 4 },
        currentTurn: "BLUE",
        level: 4,
      },
    ]);
  });

  it("maps invalid database levels to 0 and empty in-progress games to LOBBY", async () => {
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const repository = new GameManagementRepository(mainDb as any, gameDb as any);

    mainDb.game.findMany.mockResolvedValue([
      buildGameRecord({
        id: "game-lobby",
        level: 99,
        players: [],
        initialState: { YELLOW_1: 6 },
      }),
    ]);
    gameDb.gameState.findMany.mockResolvedValue([]);

    const result = await repository.getAllGamesByStatus("LOBBY");

    expect(mainDb.game.findMany).toHaveBeenCalledWith({
      where: { gameStatus: "InProgress" },
      include: {
        players: {
          include: {
            player: true,
          },
        },
      },
    });
    expect(result).toEqual([
      {
        id: "game-lobby",
        status: "LOBBY",
        players: [],
        pawnPositions: { YELLOW_1: 6 },
        currentTurn: "RED",
        level: 0,
      },
    ]);
  });

  it("maps completed games to FINISHED when no snapshot exists", async () => {
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const repository = new GameManagementRepository(mainDb as any, gameDb as any);

    mainDb.game.findMany.mockResolvedValue([
      buildGameRecord({
        id: "game-finished",
        gameStatus: "Completed",
        players: [{ player: { nickname: "winner" } }],
      }),
    ]);
    gameDb.gameState.findMany.mockResolvedValue([]);

    const result = await repository.getAllGamesByStatus("FINISHED");

    expect(mainDb.game.findMany).toHaveBeenCalledWith({
      where: { gameStatus: "Completed" },
      include: {
        players: {
          include: {
            player: true,
          },
        },
      },
    });
    expect(result[0]).toMatchObject({
      id: "game-finished",
      status: "FINISHED",
      players: ["winner"],
    });
  });

  it("maps in-progress games with players to ACTIVE when no snapshot exists", async () => {
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const repository = new GameManagementRepository(mainDb as any, gameDb as any);

    mainDb.game.findMany.mockResolvedValue([
      buildGameRecord({
        id: "game-active",
        players: [{ player: { nickname: "alice" } }, { player: { nickname: "bob" } }],
      }),
    ]);
    gameDb.gameState.findMany.mockResolvedValue([]);

    const result = await repository.getAllGamesByStatus("ACTIVE", 0);

    expect(mainDb.game.findMany).toHaveBeenCalledWith({
      where: { gameStatus: "InProgress", level: 0 },
      include: {
        players: {
          include: {
            player: true,
          },
        },
      },
    });
    expect(result[0]).toMatchObject({
      id: "game-active",
      status: "ACTIVE",
      players: ["alice", "bob"],
      level: 2,
    });
  });

  it("returns only games whose mapped status matches the requested LOBBY status", async () => {
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const repository = new GameManagementRepository(mainDb as any, gameDb as any);

    mainDb.game.findMany.mockResolvedValue([
      buildGameRecord({
        id: "game-lobby",
        players: [],
      }),
      buildGameRecord({
        id: "game-active",
        players: [{ player: { nickname: "alice" } }],
      }),
    ]);
    gameDb.gameState.findMany.mockResolvedValue([]);

    const result = await repository.getAllGamesByStatus("LOBBY");

    expect(result).toEqual([
      expect.objectContaining({
        id: "game-lobby",
        status: "LOBBY",
      }),
    ]);
  });

  it("returns only games whose mapped status matches the requested ACTIVE status", async () => {
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const repository = new GameManagementRepository(mainDb as any, gameDb as any);

    mainDb.game.findMany.mockResolvedValue([
      buildGameRecord({
        id: "game-lobby",
        players: [],
      }),
      buildGameRecord({
        id: "game-active",
        players: [{ player: { nickname: "alice" } }],
      }),
    ]);
    gameDb.gameState.findMany.mockResolvedValue([]);

    const result = await repository.getAllGamesByStatus("ACTIVE");

    expect(result).toEqual([
      expect.objectContaining({
        id: "game-active",
        status: "ACTIVE",
      }),
    ]);
  });

  it("propagates main database findMany failures", async () => {
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const repository = new GameManagementRepository(mainDb as any, gameDb as any);

    mainDb.game.findMany.mockRejectedValue(new Error("main query failed"));

    await expect(repository.getAllGamesByStatus("ACTIVE")).rejects.toThrow("main query failed");
    expect(gameDb.gameState.findMany).not.toHaveBeenCalled();
  });

  it("propagates snapshot query failures", async () => {
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const repository = new GameManagementRepository(mainDb as any, gameDb as any);

    mainDb.game.findMany.mockResolvedValue([buildGameRecord({ id: "game-2" })]);
    gameDb.gameState.findMany.mockRejectedValue(new Error("snapshot query failed"));

    await expect(repository.getAllGamesByStatus("ACTIVE")).rejects.toThrow("snapshot query failed");
    expect(gameDb.gameState.findMany).toHaveBeenCalledWith({
      where: { gameId: { in: ["game-2"] } },
      orderBy: [{ gameId: "asc" }, { serialNo: "desc" }],
    });
  });

  it("saveGame creates the main game row and the first snapshot", async () => {
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const repository = new GameManagementRepository(mainDb as any, gameDb as any);
    const game = buildGameState({
      id: "game-save",
      status: "LOBBY",
      players: [],
      pawnPositions: { RED_1: 0 },
      currentTurn: "RED",
      level: 1,
    });

    mainDb.game.create.mockResolvedValue(undefined);
    gameDb.gameState.create.mockResolvedValue(undefined);

    await repository.saveGame(game as any);

    expect(mainDb.game.create).toHaveBeenCalledWith({
      data: {
        id: "game-save",
        gameFormat: "Individual",
        level: 1,
        mode: "Online",
        gameStatus: "InProgress",
        initialState: { RED_1: 0 },
      },
    });
    expect(gameDb.gameState.create).toHaveBeenCalledWith({
      data: {
        gameId: "game-save",
        serialNo: 1,
        gameState: game,
      },
    });
  });

  it("saveGame propagates main DB failures and skips snapshot creation", async () => {
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const repository = new GameManagementRepository(mainDb as any, gameDb as any);

    mainDb.game.create.mockRejectedValue(new Error("main create failed"));

    await expect(repository.saveGame(buildGameState() as any)).rejects.toThrow("main create failed");
    expect(gameDb.gameState.create).not.toHaveBeenCalled();
  });

  it("saveGame propagates snapshot write failures after the main row is created", async () => {
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const repository = new GameManagementRepository(mainDb as any, gameDb as any);

    mainDb.game.create.mockResolvedValue(undefined);
    gameDb.gameState.create.mockRejectedValue(new Error("snapshot create failed"));

    await expect(repository.saveGame(buildGameState() as any)).rejects.toThrow("snapshot create failed");
    expect(mainDb.game.create).toHaveBeenCalledTimes(1);
    expect(gameDb.gameState.create).toHaveBeenCalledTimes(1);
  });

  it("updateGame maps FINISHED to Completed and appends the next snapshot serial", async () => {
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const repository = new GameManagementRepository(mainDb as any, gameDb as any);
    const game = buildGameState({
      id: "game-finish",
      status: "FINISHED",
      level: 4,
    });

    mainDb.game.update.mockResolvedValue(undefined);
    gameDb.gameState.aggregate.mockResolvedValue({ _max: { serialNo: 7 } });
    gameDb.gameState.create.mockResolvedValue(undefined);

    await repository.updateGame(game as any);

    expect(mainDb.game.update).toHaveBeenCalledWith({
      where: { id: "game-finish" },
      data: {
        gameStatus: "Completed",
      },
    });
    expect(gameDb.gameState.aggregate).toHaveBeenCalledWith({
      where: { gameId: "game-finish" },
      _max: { serialNo: true },
    });
    expect(gameDb.gameState.create).toHaveBeenCalledWith({
      data: {
        gameId: "game-finish",
        serialNo: 8,
        gameState: game,
      },
    });
  });

  it("updateGame starts snapshot serial at 1 when no previous snapshot exists", async () => {
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const repository = new GameManagementRepository(mainDb as any, gameDb as any);
    const game = buildGameState({
      id: "game-first-update",
      status: "ACTIVE",
    });

    mainDb.game.update.mockResolvedValue(undefined);
    gameDb.gameState.aggregate.mockResolvedValue({ _max: { serialNo: null } });
    gameDb.gameState.create.mockResolvedValue(undefined);

    await repository.updateGame(game as any);

    expect(mainDb.game.update).toHaveBeenCalledWith({
      where: { id: "game-first-update" },
      data: {
        gameStatus: "InProgress",
      },
    });
    expect(gameDb.gameState.create).toHaveBeenCalledWith({
      data: {
        gameId: "game-first-update",
        serialNo: 1,
        gameState: game,
      },
    });
  });

  it("updateGame propagates main DB update failures and skips snapshot work", async () => {
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const repository = new GameManagementRepository(mainDb as any, gameDb as any);

    mainDb.game.update.mockRejectedValue(new Error("main update failed"));

    await expect(repository.updateGame(buildGameState() as any)).rejects.toThrow("main update failed");
    expect(gameDb.gameState.aggregate).not.toHaveBeenCalled();
    expect(gameDb.gameState.create).not.toHaveBeenCalled();
  });

  it("updateGame propagates game DB failures", async () => {
    const mainDb = buildMainDb();
    const gameDb = buildGameDb();
    const repository = new GameManagementRepository(mainDb as any, gameDb as any);

    mainDb.game.update.mockResolvedValue(undefined);
    gameDb.gameState.aggregate.mockRejectedValue(new Error("aggregate failed"));

    await expect(repository.updateGame(buildGameState() as any)).rejects.toThrow("aggregate failed");
    expect(gameDb.gameState.create).not.toHaveBeenCalled();
  });
});
