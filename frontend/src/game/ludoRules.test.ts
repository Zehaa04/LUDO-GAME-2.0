import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BOARD_SIZE,
  HOME_COLUMN_SIZE,
  createNewGame,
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
});
