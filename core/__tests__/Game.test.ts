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

  it("surfaces repository failures when ending a game", async () => {
    const repo = makeRepo();
    repo.markGameEnded.mockRejectedValueOnce(new Error("final persistence failed"));
    const game = new Game(baseConfig, makeDice(), repo);

    await expect(game.endGame()).rejects.toThrow("final persistence failed");
    expect(repo.markGameEnded).toHaveBeenCalledTimes(1);
    expect(game.isEnded()).toBe(true);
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

  it("ends the game through the repository when a move puts all figures in finish", async () => {
    jest.spyOn(Math, "random").mockReturnValue(0.999);
    const repo = makeRepo();
    const game = new Game(baseConfig, makeDice(1), repo);
    const engine = (game as any).gameEngine;
    const board = engine.getBoard();

    for (const figureId of [1, 2, 3]) {
      const fromTileId = `Red_BASE_${figureId}`;
      const figure = board.getTile(fromTileId)!.currentFigures[0];
      board.moveFigure(figure, fromTileId, "Red_FINISH");
    }

    const winningFigure = board.getTile("Red_BASE_0")!.currentFigures[0];
    board.moveFigure(winningFigure, "Red_BASE_0", "Red_COLUMN_4");

    await game.rollDice("Alice");
    const move = await game.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue: 1,
      pieceId: 0,
    });

    expect(move.valid).toBe(true);
    expect(move.snapshot).toMatchObject({
      isGameOver: true,
      winnerId: "Alice",
    });
    expect(game.isEnded()).toBe(true);
    expect(repo.markGameEnded).toHaveBeenCalledTimes(1);
    const [gameIdArg, durationArg, scoresArg] = repo.markGameEnded.mock.calls[0];
    expect(gameIdArg).toBe(game.gameId);
    expect(typeof durationArg).toBe("bigint");
    expect(scoresArg).toEqual(expect.arrayContaining([
      expect.objectContaining({ playerName: "Alice", score: expect.any(Number) }),
      expect.objectContaining({ playerName: "Bob", score: expect.any(Number) }),
    ]));
  });
});
