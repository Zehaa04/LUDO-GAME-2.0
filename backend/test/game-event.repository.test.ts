import { GameEventRepository } from "../src/adapters/out/repositories/GameEventRepository";
import { GameEventType } from "@core/domain/GameEventType";

const buildGameDb = () => ({
  gameEvent: {
    create: jest.fn(),
    findMany: jest.fn(),
  },
});

const buildEvent = (overrides: Record<string, unknown> = {}) => ({
  gameId: "game-1",
  type: GameEventType.GAME_STARTED,
  timestamp: new Date("2026-06-16T10:00:00.000Z"),
  payload: {
    level: 2,
    createdBy: "system",
  },
  ...overrides,
});

describe("GameEventRepository", () => {
  it("saveEvent writes gameId, type, payload, and timestamp", async () => {
    const gameDb = buildGameDb();
    const repository = new GameEventRepository(gameDb as any);
    const event = buildEvent();

    gameDb.gameEvent.create.mockResolvedValue(undefined);

    await repository.saveEvent(event as any);

    expect(gameDb.gameEvent.create).toHaveBeenCalledWith({
      data: {
        gameId: "game-1",
        type: GameEventType.GAME_STARTED,
        payload: {
          level: 2,
          createdBy: "system",
        },
        createdAt: new Date("2026-06-16T10:00:00.000Z"),
      },
    });
  });

  it("getEventsByGameId returns ascending events and preserves payload", async () => {
    const gameDb = buildGameDb();
    const repository = new GameEventRepository(gameDb as any);
    const firstTimestamp = new Date("2026-06-16T10:00:00.000Z");
    const secondTimestamp = new Date("2026-06-16T10:01:00.000Z");

    gameDb.gameEvent.findMany.mockResolvedValue([
      {
        gameId: "game-1",
        type: GameEventType.GAME_STARTED,
        createdAt: firstTimestamp,
        payload: { level: 1, createdBy: "system" },
      },
      {
        gameId: "game-1",
        type: GameEventType.PLAYER_JOINED,
        createdAt: secondTimestamp,
        payload: { player: "alice", playedAs: "RED" },
      },
    ]);

    const result = await repository.getEventsByGameId("game-1");

    expect(gameDb.gameEvent.findMany).toHaveBeenCalledWith({
      where: { gameId: "game-1" },
      orderBy: { createdAt: "asc" },
    });
    expect(result).toEqual([
      {
        gameId: "game-1",
        type: GameEventType.GAME_STARTED,
        timestamp: firstTimestamp,
        payload: { level: 1, createdBy: "system" },
      },
      {
        gameId: "game-1",
        type: GameEventType.PLAYER_JOINED,
        timestamp: secondTimestamp,
        payload: { player: "alice", playedAs: "RED" },
      },
    ]);
  });

  it("getEventsByGameId returns an empty array when no events exist", async () => {
    const gameDb = buildGameDb();
    const repository = new GameEventRepository(gameDb as any);

    gameDb.gameEvent.findMany.mockResolvedValue([]);

    const result = await repository.getEventsByGameId("missing-game");

    expect(result).toEqual([]);
  });

  it("getAllEvents preserves chronological order and payloads", async () => {
    const gameDb = buildGameDb();
    const repository = new GameEventRepository(gameDb as any);
    const firstTimestamp = new Date("2026-06-16T10:00:00.000Z");
    const secondTimestamp = new Date("2026-06-16T10:01:00.000Z");

    gameDb.gameEvent.findMany.mockResolvedValue([
      {
        gameId: "game-1",
        type: GameEventType.GAME_STARTED,
        createdAt: firstTimestamp,
        payload: { level: 1, createdBy: "system" },
      },
      {
        gameId: "game-2",
        type: GameEventType.GAME_FINISHED,
        createdAt: secondTimestamp,
        payload: { winner: "alice" },
      },
    ]);

    const result = await repository.getAllEvents();

    expect(gameDb.gameEvent.findMany).toHaveBeenCalledWith({
      orderBy: { createdAt: "asc" },
    });
    expect(result).toEqual([
      {
        gameId: "game-1",
        type: GameEventType.GAME_STARTED,
        timestamp: firstTimestamp,
        payload: { level: 1, createdBy: "system" },
      },
      {
        gameId: "game-2",
        type: GameEventType.GAME_FINISHED,
        timestamp: secondTimestamp,
        payload: { winner: "alice" },
      },
    ]);
  });

  it("propagates saveEvent create failures", async () => {
    const gameDb = buildGameDb();
    const repository = new GameEventRepository(gameDb as any);

    gameDb.gameEvent.create.mockRejectedValue(new Error("event create failed"));

    await expect(repository.saveEvent(buildEvent() as any)).rejects.toThrow("event create failed");
  });

  it("propagates getEventsByGameId find failures", async () => {
    const gameDb = buildGameDb();
    const repository = new GameEventRepository(gameDb as any);

    gameDb.gameEvent.findMany.mockRejectedValue(new Error("event query failed"));

    await expect(repository.getEventsByGameId("game-1")).rejects.toThrow("event query failed");
  });

  it("propagates getAllEvents find failures", async () => {
    const gameDb = buildGameDb();
    const repository = new GameEventRepository(gameDb as any);

    gameDb.gameEvent.findMany.mockRejectedValue(new Error("all events query failed"));

    await expect(repository.getAllEvents()).rejects.toThrow("all events query failed");
  });
});
