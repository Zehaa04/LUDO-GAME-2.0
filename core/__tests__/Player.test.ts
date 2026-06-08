// core/__tests__/Player.test.ts

import { Player }                   from "../models/Player";
import { PlayerColor, FigureState } from "../models/types";

describe("Player", () => {

  let humanPlayer: Player;
  let aiPlayer:    Player;

  beforeEach(() => {
    humanPlayer = new Player(false, "Alice", PlayerColor.Red);
    aiPlayer    = new Player(true,  "AI_1",  PlayerColor.Blue);
  });

  // --- Construction ---
  test("initializes with correct name, color and isAI", () => {
    expect(humanPlayer.name).toBe("Alice");
    expect(humanPlayer.color).toBe(PlayerColor.Red);
    expect(humanPlayer.isAI).toBe(false);
  });

  test("AI player sets isAI to true", () => {
    expect(aiPlayer.isAI).toBe(true);
  });

  // --- Figures ---
  test("creates exactly 4 figures", () => {
    expect(humanPlayer.figures.length).toBe(4);
  });

  test("figures have correct ids 0-3", () => {
    humanPlayer.figures.forEach((f, i) => {
      expect(f.id).toBe(i);
    });
  });

  test("figures have correct color matching player", () => {
    humanPlayer.figures.forEach(f => {
      expect(f.color).toBe(PlayerColor.Red);
    });
  });

  test("figures start on correct BASE tiles", () => {
    humanPlayer.figures.forEach((f, i) => {
      expect(f.currentTileId).toBe(`${PlayerColor.Red}_BASE_${i}`);
    });
  });

  test("figures start in Home state", () => {
    humanPlayer.figures.forEach(f => {
      expect(f.getState()).toBe(FigureState.Home);
    });
  });
});