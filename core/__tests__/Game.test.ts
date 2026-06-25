import { Game, GameConfig } from "../models/Game";
import { GameFormat, Mode } from "../models/types";
import { IDiceService } from "../ports/IDiceService";
import { IGameRepository } from "../ports/IGameRepository";

const baseConfig: GameConfig = {
  noSafeSpace: false,
  friendlyFire: false,
  restrictedMovements: false,
  randomEvents: false,
  playerNames: ["Alice", "Bob"],
  numOfAiPlayers: 0,
  gameFormat: GameFormat.OneVOne,
  mode: Mode.Online,
  level: 0,
};

const makeDice = (value = 6): jest.Mocked<IDiceService> => ({
  roll: jest.fn().mockResolvedValue(value),
});

const makeRepo = (): jest.Mocked<IGameRepository> => ({
  saveInitialState: jest.fn().mockResolvedValue(undefined),
  saveStateAfterRoll: jest.fn().mockResolvedValue(undefined),
  saveStateAfterMove: jest.fn().mockResolvedValue(undefined),
  markGameEnded: jest.fn().mockResolvedValue(undefined),
  loadLatestState: jest.fn().mockResolvedValue(null),
});

describe("CORE-020 Game wrapper", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("creates a game with generated identity, metadata, and a GameEngine snapshot", () => {
    const game = new Game(baseConfig, makeDice(), makeRepo());

    expect(game.gameId).toEqual(expect.any(String));
    expect(game.startedAt).toBeInstanceOf(Date);
    expect(game.gameFormat).toBe(GameFormat.OneVOne);
    expect(game.mode).toBe(Mode.Online);
    expect(game.level).toBe(0);
    expect(game.isEnded()).toBe(false);
    expect(game.getSnapshot()).toMatchObject({
      gameId: game.gameId,
      currentPlayerName: "Alice",
      players: expect.arrayContaining([
        expect.objectContaining({ name: "Alice" }),
        expect.objectContaining({ name: "Bob" }),
      ]),
    });
  });

  it("delegates roll and move behavior to GameEngine and persists snapshots", async () => {
    const dice = makeDice(6);
    const repo = makeRepo();
    const game = new Game(baseConfig, dice, repo);

    await expect(game.rollDice("Alice")).resolves.toBe(6);
    const move = await game.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue: 6,
      pieceId: 0,
    });

    expect(dice.roll).toHaveBeenCalledTimes(1);
    expect(repo.saveStateAfterRoll).toHaveBeenCalled();
    expect(repo.saveStateAfterMove).toHaveBeenCalled();
    expect(move.valid).toBe(true);
  });

  it("rejects invalid player counts and game-format mismatches", () => {
    expect(
      () =>
        new Game(
          { ...baseConfig, playerNames: ["Alice"], numOfAiPlayers: 0 },
          makeDice(),
          makeRepo(),
        ),
    ).toThrow("Ludo requires 2");

    expect(
      () =>
        new Game(
          { ...baseConfig, gameFormat: GameFormat.OneVAI, playerNames: ["Alice", "Bob"], numOfAiPlayers: 0 },
          makeDice(),
          makeRepo(),
        ),
    ).toThrow("1VAI requires exactly 1 human and 1 AI");
  });

  it("marks the game ended once and stores final scores through the repository", async () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const repo = makeRepo();
    const game = new Game(baseConfig, makeDice(), repo);

    await game.endGame();
    await game.endGame();

    expect(game.isEnded()).toBe(true);
    expect(typeof game.duration).toBe("bigint");
    expect(repo.markGameEnded).toHaveBeenCalledTimes(1);
    const [, durationArg] = repo.markGameEnded.mock.calls[0];
    expect(typeof durationArg).toBe("bigint");
    expect(repo.markGameEnded).toHaveBeenCalledWith(
      game.gameId,
      durationArg,
      expect.arrayContaining([
        expect.objectContaining({ playerName: "Alice" }),
        expect.objectContaining({ playerName: "Bob" }),
      ]),
    );
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("endGame() called more than once"));
  });

  it("blocks gameplay actions after the game has ended", async () => {
    const game = new Game(baseConfig, makeDice(), makeRepo());

    await game.endGame();

    await expect(game.rollDice("Alice")).rejects.toThrow("has already ended");
    await expect(
      game.handleMoveRequest({ currentPlayerTurn: "Alice", diceValue: 6, pieceId: 0 }),
    ).rejects.toThrow("has already ended");
    expect(() => game.skipMove("Alice")).toThrow("has already ended");
  });
});
