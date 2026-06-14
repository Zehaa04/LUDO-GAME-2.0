import { GameState } from "../../core/game.types";
import { __resetMockGames, dbAdapter } from "../src/dbAdapter";

const buildGame = (overrides: Partial<GameState>): GameState => ({
  id: overrides.id ?? "game-default",
  status: overrides.status ?? "LOBBY",
  players: overrides.players ?? [],
  pawnPositions: overrides.pawnPositions ?? {},
  currentTurn: overrides.currentTurn ?? "RED",
  level: overrides.level ?? 0,
});

describe("dbAdapter", () => {
  beforeEach(() => {
    __resetMockGames();
  });

  it("saveGame followed by getGameById returns the stored game", async () => {
    const game = buildGame({
      id: "game-1",
      level: 2,
      players: ["alice", "bob"],
    });

    await dbAdapter.saveGame(game);

    await expect(dbAdapter.getGameById("game-1")).resolves.toEqual(game);
  });

  it("getAllGames without a level returns all and only lobby games", async () => {
    const lobbyGameOne = buildGame({ id: "game-1", level: 0, status: "LOBBY" });
    const lobbyGameTwo = buildGame({ id: "game-2", level: 3, status: "LOBBY" });
    const activeGame = buildGame({ id: "game-3", level: 3, status: "ACTIVE" });
    const finishedGame = buildGame({ id: "game-4", level: 1, status: "FINISHED" });

    await dbAdapter.saveGame(lobbyGameOne);
    await dbAdapter.saveGame(lobbyGameTwo);
    await dbAdapter.saveGame(activeGame);
    await dbAdapter.saveGame(finishedGame);

    await expect(dbAdapter.getAllGames()).resolves.toEqual([
      lobbyGameOne,
      lobbyGameTwo,
    ]);
  });

  it("getAllGames with a level returns only lobby games matching that level", async () => {
    const matchingLobbyGame = buildGame({ id: "game-1", level: 2, status: "LOBBY" });
    const differentLevelLobbyGame = buildGame({ id: "game-2", level: 4, status: "LOBBY" });
    const sameLevelActiveGame = buildGame({ id: "game-3", level: 2, status: "ACTIVE" });

    await dbAdapter.saveGame(matchingLobbyGame);
    await dbAdapter.saveGame(differentLevelLobbyGame);
    await dbAdapter.saveGame(sameLevelActiveGame);

    await expect(dbAdapter.getAllGames(2)).resolves.toEqual([matchingLobbyGame]);
  });

  it("getAllGames excludes non-LOBBY games even when they match the requested level", async () => {
    const activeGame = buildGame({ id: "game-1", level: 1, status: "ACTIVE" });
    const finishedGame = buildGame({ id: "game-2", level: 1, status: "FINISHED" });

    await dbAdapter.saveGame(activeGame);
    await dbAdapter.saveGame(finishedGame);

    await expect(dbAdapter.getAllGames(1)).resolves.toEqual([]);
  });

  it("returns null for an unknown game id", async () => {
    await expect(dbAdapter.getGameById("does-not-exist")).resolves.toBeNull();
  });
});
