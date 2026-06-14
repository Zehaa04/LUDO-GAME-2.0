import { GameService } from "../src/application/services/GameService";

describe("GameService", () => {
  it("createGame returns canonical defaults and persists the created game", async () => {
    const saveGame = jest.fn().mockResolvedValue(undefined);
    const db = {
      saveGame,
      getAllGames: jest.fn(),
      getGameById: jest.fn(),
    };
    const service = new GameService(db);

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
  });

  it("getAllGames delegates the level filter to the adapter", async () => {
    const expectedGames = [{ id: "game-1", level: 2 }];
    const db = {
      saveGame: jest.fn(),
      getAllGames: jest.fn().mockResolvedValue(expectedGames),
      getGameById: jest.fn(),
    };
    const service = new GameService(db);

    const result = await service.getAllGames(2);

    expect(db.getAllGames).toHaveBeenCalledTimes(1);
    expect(db.getAllGames).toHaveBeenCalledWith(2);
    expect(result).toBe(expectedGames);
  });

  it("getGameById delegates the id to the adapter", async () => {
    const expectedGame = { id: "game-42", level: 1 };
    const db = {
      saveGame: jest.fn(),
      getAllGames: jest.fn(),
      getGameById: jest.fn().mockResolvedValue(expectedGame),
    };
    const service = new GameService(db);

    const result = await service.getGameById("game-42");

    expect(db.getGameById).toHaveBeenCalledTimes(1);
    expect(db.getGameById).toHaveBeenCalledWith("game-42");
    expect(result).toBe(expectedGame);
  });

  it("rejects when saveGame fails during createGame", async () => {
    const saveError = new Error("save failed");
    const db = {
      saveGame: jest.fn().mockRejectedValue(saveError),
      getAllGames: jest.fn(),
      getGameById: jest.fn(),
    };
    const service = new GameService(db);

    await expect(service.createGame(0)).rejects.toThrow("save failed");
    expect(db.saveGame).toHaveBeenCalledTimes(1);
  });
});
