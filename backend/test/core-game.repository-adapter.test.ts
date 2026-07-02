import { CoreGameRepositoryAdapter } from "../src/adapters/out/repositories/CoreGameRepositoryAdapter";

const snapshot = {
  gameId: "game-1",
  currentPlayerName: "Alice",
  lastDiceValue: 6,
  consecutiveSixes: 1,
  isGameOver: false,
  winnerId: null,
  players: [
    {
      name: "Alice",
      color: "Red",
      isAI: false,
      figures: [],
    },
  ],
};

const buildDbs = () => {
  const mainDb = {
    game: {
      create: jest.fn().mockResolvedValue(undefined),
      update: jest.fn().mockResolvedValue(undefined),
      findUnique: jest.fn().mockResolvedValue({ gameFormat: "Individual", level: 2, mode: "Online" }),
    },
    playerGame: {
      updateMany: jest.fn().mockResolvedValue(undefined),
      findMany: jest.fn().mockResolvedValue([
        { playerId: "alice-id", player: { nickname: "Alice" } },
        { playerId: "bob-id", player: { nickname: "Bob" } },
      ]),
    },
    statsPlayer: {
      upsert: jest.fn().mockResolvedValue(undefined),
    },
  };

  const gameDb = {
    gameState: {
      create: jest.fn().mockResolvedValue(undefined),
      aggregate: jest.fn().mockResolvedValue({ _max: { serialNo: 2 } }),
      findFirst: jest.fn().mockResolvedValue({ gameState: snapshot }),
    },
  };

  return { mainDb, gameDb, repository: new CoreGameRepositoryAdapter(mainDb as any, gameDb as any) };
};

describe("DBA-021 CoreGameRepositoryAdapter", () => {
  it("saves initial game metadata and the first snapshot", async () => {
    const { mainDb, gameDb, repository } = buildDbs();

    await repository.saveInitialState(snapshot, "Individual", 2, "Online");

    expect(mainDb.game.create).toHaveBeenCalledWith({
      data: {
        id: "game-1",
        gameFormat: "Individual",
        level: 2,
        mode: "Online",
        gameStatus: "InProgress",
        initialState: snapshot,
      },
    });
    expect(gameDb.gameState.create).toHaveBeenCalledWith({
      data: {
        gameId: "game-1",
        serialNo: 1,
        gameState: snapshot,
      },
    });
  });

  it("maps core AI game formats to Prisma enum values", async () => {
    const { mainDb, repository } = buildDbs();

    await repository.saveInitialState(snapshot, "1vAI", 2, "Online");

    expect(mainDb.game.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ gameFormat: "OneVAI" }),
    });
  });

  it("appends roll and move snapshots with incremented serial numbers", async () => {
    const { gameDb, repository } = buildDbs();

    await repository.saveStateAfterRoll(snapshot);
    await repository.saveStateAfterMove({ ...snapshot, lastDiceValue: null });

    expect(gameDb.gameState.aggregate).toHaveBeenCalledTimes(2);
    expect(gameDb.gameState.create).toHaveBeenNthCalledWith(1, {
      data: { gameId: "game-1", serialNo: 3, gameState: snapshot },
    });
    expect(gameDb.gameState.create).toHaveBeenNthCalledWith(2, {
      data: { gameId: "game-1", serialNo: 3, gameState: { ...snapshot, lastDiceValue: null } },
    });
  });

  it("starts snapshot serial at 1 when no previous state exists", async () => {
    const { gameDb, repository } = buildDbs();
    gameDb.gameState.aggregate.mockResolvedValueOnce({ _max: { serialNo: null } });

    await repository.saveStateAfterRoll(snapshot);

    expect(gameDb.gameState.create).toHaveBeenCalledWith({
      data: { gameId: "game-1", serialNo: 1, gameState: snapshot },
    });
  });

  it("marks games as completed and persists winner flags by score ranking", async () => {
    const { mainDb, repository } = buildDbs();

    await repository.markGameEnded("game-1", 12_345n, [
      { playerName: "Bob", score: 10, xp: 0 },
      { playerName: "Alice", score: 30, xp: 5 },
    ]);

    expect(mainDb.game.update).toHaveBeenCalledWith({
      where: { id: "game-1" },
      data: { gameStatus: "Completed", durationSeconds: 12 },
    });
    expect(mainDb.playerGame.updateMany).toHaveBeenNthCalledWith(1, {
      where: { gameId: "game-1", player: { nickname: "Alice" } },
      data: { gameScore: 30, gameXp: 5, won: true },
    });
    expect(mainDb.playerGame.updateMany).toHaveBeenNthCalledWith(2, {
      where: { gameId: "game-1", player: { nickname: "Bob" } },
      data: { gameScore: 10, gameXp: 0, won: false },
    });
    expect(mainDb.statsPlayer.upsert).toHaveBeenNthCalledWith(1, {
      where: {
        playerId_gameFormat_level_mode: {
          playerId: "alice-id",
          gameFormat: "Individual",
          level: 2,
          mode: "Online",
        },
      },
      create: expect.objectContaining({
        playerId: "alice-id",
        gameFormat: "Individual",
        level: 2,
        mode: "Online",
        wins: 1,
        losses: 0,
        score: 30,
        xp: 5,
        updatedAt: expect.any(Date),
      }),
      update: expect.objectContaining({
        wins: { increment: 1 },
        losses: { increment: 0 },
        score: { increment: 30 },
        xp: { increment: 5 },
        updatedAt: expect.any(Date),
      }),
    });
    expect(mainDb.statsPlayer.upsert).toHaveBeenNthCalledWith(2, {
      where: {
        playerId_gameFormat_level_mode: {
          playerId: "bob-id",
          gameFormat: "Individual",
          level: 2,
          mode: "Online",
        },
      },
      create: expect.objectContaining({
        playerId: "bob-id",
        wins: 0,
        losses: 1,
        score: 10,
        xp: 0,
      }),
      update: expect.objectContaining({
        wins: { increment: 0 },
        losses: { increment: 1 },
        score: { increment: 10 },
        xp: { increment: 0 },
      }),
    });
  });

  it("loads the latest snapshot and returns null when no snapshot exists", async () => {
    const { gameDb, repository } = buildDbs();

    await expect(repository.loadLatestState("game-1")).resolves.toEqual(snapshot);
    expect(gameDb.gameState.findFirst).toHaveBeenCalledWith({
      where: { gameId: "game-1" },
      orderBy: { serialNo: "desc" },
    });

    gameDb.gameState.findFirst.mockResolvedValueOnce(null);
    await expect(repository.loadLatestState("missing-game")).resolves.toBeNull();
  });

  it("propagates database failures", async () => {
    const { mainDb, gameDb, repository } = buildDbs();

    mainDb.game.create.mockRejectedValueOnce(new Error("main write failed"));
    await expect(repository.saveInitialState(snapshot, "Individual", 0, "Online")).rejects.toThrow("main write failed");

    gameDb.gameState.aggregate.mockRejectedValueOnce(new Error("aggregate failed"));
    await expect(repository.saveStateAfterRoll(snapshot)).rejects.toThrow("aggregate failed");

    mainDb.game.update.mockRejectedValueOnce(new Error("end failed"));
    await expect(repository.markGameEnded("game-1", 1000n, [])).rejects.toThrow("end failed");
  });
});
