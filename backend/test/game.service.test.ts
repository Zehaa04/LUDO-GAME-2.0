import { GameService } from "../src/application/services/GameService";
import type { IGameManagementRepository } from "../src/ports/IGameManagementRepository";

const buildRepository = (overrides: Partial<IGameManagementRepository> = {}): IGameManagementRepository => ({
  saveGame: jest.fn().mockResolvedValue(undefined),
  updateGame: jest.fn().mockResolvedValue(undefined),
  getAllGamesByStatus: jest.fn().mockResolvedValue([]),
  getGameById: jest.fn().mockResolvedValue(null),
  ...overrides,
});

describe("GameService", () => {
  it("createGame returns canonical defaults and persists the created game", async () => {
    const saveGame = jest.fn().mockResolvedValue(undefined);
    const repository = buildRepository({ saveGame });
    const service = new GameService(repository);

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

  it("getAllGames delegates the status and level filter to the repository", async () => {
    const expectedGames = [{ id: "game-1", level: 2 } as any];
    const getAllGamesByStatus = jest.fn().mockResolvedValue(expectedGames);
    const repository = buildRepository({ getAllGamesByStatus });
    const service = new GameService(repository);

    const result = await service.getAllGames(2);

    expect(getAllGamesByStatus).toHaveBeenCalledTimes(1);
    expect(getAllGamesByStatus).toHaveBeenCalledWith("ACTIVE", 2);
    expect(result).toBe(expectedGames);
  });

  it("getGameById delegates the id to the repository", async () => {
    const expectedGame = { id: "game-42", level: 1 } as any;
    const getGameById = jest.fn().mockResolvedValue(expectedGame);
    const repository = buildRepository({ getGameById });
    const service = new GameService(repository);

    const result = await service.getGameById("game-42");

    expect(getGameById).toHaveBeenCalledTimes(1);
    expect(getGameById).toHaveBeenCalledWith("game-42");
    expect(result).toBe(expectedGame);
  });

  it("rejects when saveGame fails during createGame", async () => {
    const saveError = new Error("save failed");
    const saveGame = jest.fn().mockRejectedValue(saveError);
    const repository = buildRepository({ saveGame });
    const service = new GameService(repository);

    await expect(service.createGame(0)).rejects.toThrow("save failed");
    expect(saveGame).toHaveBeenCalledTimes(1);
  });
});
