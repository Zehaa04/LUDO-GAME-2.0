import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BOARD_SIZE,
  HOME_COLUMN_SIZE,
  SAFE_SPACES,
  createNewGame,
  getLevelSettings,
  moveSelectedPiece,
  playTurn,
  rollDice,
} from "./ludoRules";

describe("local ludo rules", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates clamped 2, 3, and 4 player games with all pieces in base", () => {
    expect(createNewGame(1).players.map((player) => player.color)).toEqual(["red", "yellow"]);
    expect(createNewGame(3).players.map((player) => player.color)).toEqual(["red", "green", "yellow"]);
    expect(createNewGame(5).players.map((player) => player.color)).toEqual(["red", "green", "yellow", "blue"]);

    const game = createNewGame(4);
    expect(game.players.every((player) => player.pieces.length === 4)).toBe(true);
    expect(game.players.flatMap((player) => player.pieces).every((piece) => piece.position === -1)).toBe(true);
  });

  it("rollDice returns the inclusive 1..6 range", () => {
    vi.spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValueOnce(0.999);

    expect(rollDice()).toBe(1);
    expect(rollDice()).toBe(6);
  });

  it("moves a base piece out only on six and keeps the same player turn", () => {
    const game = createNewGame(2);
    game.diceValue = 6;

    const result = moveSelectedPiece(game, 0);

    expect(result.players[0].pieces[0].position).toBe(0);
    expect(result.currentPlayerIndex).toBe(0);
    expect(result.diceValue).toBeNull();
  });

  it("does not move without a dice value and advances on a non-six base attempt", () => {
    const noDiceGame = createNewGame(2);
    expect(moveSelectedPiece(noDiceGame, 0)).toBe(noDiceGame);

    const game = createNewGame(2);
    game.diceValue = 3;
    const result = moveSelectedPiece(game, 0);

    expect(result.players[0].pieces[0].position).toBe(-1);
    expect(result.currentPlayerIndex).toBe(1);
    expect(result.diceValue).toBeNull();
  });

  it("does not overshoot the home column", () => {
    const game = createNewGame(2);
    game.diceValue = 2;
    game.players[0].pieces[0].position = BOARD_SIZE + HOME_COLUMN_SIZE - 1;

    const result = moveSelectedPiece(game, 0);

    expect(result.players[0].pieces[0].position).toBe(BOARD_SIZE + HOME_COLUMN_SIZE - 1);
    expect(result.currentPlayerIndex).toBe(1);
    expect(result.diceValue).toBeNull();
  });

  it("resets the selected piece after three consecutive sixes", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.999);
    const game = createNewGame(2);

    playTurn(game, 0);
    playTurn(game, 0);
    playTurn(game, 0);

    expect(game.players[0].pieces[0].position).toBe(-1);
    expect(game.players[0].consecutiveSixes).toBe(0);
    expect(game.currentPlayerIndex).toBe(1);
  });

  it("protects pieces on safe spaces until noSafeSpaces is enabled", () => {
    const safeTile = SAFE_SPACES.find((tile) => tile > 0)!;
    const protectedGame = createNewGame(2, { noSafeSpaces: false });
    protectedGame.diceValue = 1;
    protectedGame.players[0].pieces[0].position = safeTile - 1;
    protectedGame.players[1].pieces[0].position = safeTile;

    const protectedResult = moveSelectedPiece(protectedGame, 0);

    expect(protectedResult.players[0].pieces[0].position).toBe(safeTile);
    expect(protectedResult.players[1].pieces[0].position).toBe(safeTile);
    expect(protectedResult.players[0].score).toBe(0);

    const unsafeGame = createNewGame(2, { noSafeSpaces: true });
    unsafeGame.diceValue = 1;
    unsafeGame.players[0].pieces[0].position = safeTile - 1;
    unsafeGame.players[1].pieces[0].position = safeTile;

    const unsafeResult = moveSelectedPiece(unsafeGame, 0);

    expect(unsafeResult.players[0].pieces[0].position).toBe(safeTile);
    expect(unsafeResult.players[1].pieces[0].position).toBe(-1);
    expect(unsafeResult.players[0].score).toBe(50);
    expect(unsafeResult.players[0].xp).toBe(30);
  });

  it("keeps own pieces safe until friendlyFire is enabled", () => {
    const standardGame = createNewGame(2, { friendlyFire: false });
    standardGame.diceValue = 2;
    standardGame.players[0].pieces[0].position = 1;
    standardGame.players[0].pieces[1].position = 3;

    const standardResult = moveSelectedPiece(standardGame, 0);

    expect(standardResult.players[0].pieces[0].position).toBe(3);
    expect(standardResult.players[0].pieces[1].position).toBe(3);
    expect(standardResult.players[0].score).toBe(0);

    const friendlyFireGame = createNewGame(2, { friendlyFire: true });
    friendlyFireGame.diceValue = 2;
    friendlyFireGame.players[0].pieces[0].position = 1;
    friendlyFireGame.players[0].pieces[1].position = 3;

    const friendlyFireResult = moveSelectedPiece(friendlyFireGame, 0);

    expect(friendlyFireResult.players[0].pieces[0].position).toBe(3);
    expect(friendlyFireResult.players[0].pieces[1].position).toBe(-1);
    expect(friendlyFireResult.players[0].score).toBe(50);
    expect(friendlyFireResult.players[0].xp).toBe(30);
  });

  it("exposes restrictedMovement through level 4 settings and game configuration", () => {
    expect(getLevelSettings(4)).toMatchObject({
      noSafeSpaces: true,
      friendlyFire: true,
      restrictedMovement: true,
      randomEvents: true,
    });

    const game = createNewGame(2, getLevelSettings(4));

    expect(game.settings.restrictedMovement).toBe(true);
  });

  it("enforces restrictedMovement during a same-player extra-turn chain", () => {
    const game = createNewGame(2, { restrictedMovement: true });
    game.players[0].pieces[0].position = 0;
    game.players[0].pieces[1].position = 5;
    game.diceValue = 6;

    const firstMove = moveSelectedPiece(game, 0);
    expect(firstMove.players[0].pieces[0].position).toBe(6);
    expect(firstMove.currentPlayerIndex).toBe(0);

    firstMove.diceValue = 6;
    const blockedRepeatMove = moveSelectedPiece(firstMove, 0);
    expect(blockedRepeatMove.players[0].pieces[0].position).toBe(6);
    expect(blockedRepeatMove.diceValue).toBe(6);
    expect(blockedRepeatMove.currentPlayerIndex).toBe(0);

    const differentPieceMove = moveSelectedPiece(blockedRepeatMove, 1);
    expect(differentPieceMove.players[0].pieces[1].position).toBe(11);
  });
});
