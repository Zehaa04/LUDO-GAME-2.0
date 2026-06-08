// core/__tests__/Figure.test.ts

import { Figure }                from "../models/Figure";
import { PlayerColor, FigureState } from "../models/types";

describe("Figure", () => {

  let figure: Figure;

  beforeEach(() => {
    figure = new Figure(0, PlayerColor.Red, "red_BASE_0");
  });

  // --- Construction ---
  test("initializes with correct id, color and startingTileId", () => {
    expect(figure.id).toBe(0);
    expect(figure.color).toBe(PlayerColor.Red);
    expect(figure.currentTileId).toBe("red_BASE_0");
  });

  test("isShielded defaults to false", () => {
    expect(figure.isShielded).toBe(false);
  });

  // --- getState ---
  test("getState returns Home when on BASE tile", () => {
    expect(figure.getState()).toBe(FigureState.Home);
  });

  test("getState returns Tile when on TRACK tile", () => {
    figure._setPosition("TRACK_5");
    expect(figure.getState()).toBe(FigureState.Tile);
  });

  test("getState returns Finish when on FINISH tile", () => {
    figure._setPosition("red_FINISH");
    expect(figure.getState()).toBe(FigureState.Finish);
  });

  // --- _setPosition ---
  test("_setPosition updates currentTileId", () => {
    figure._setPosition("TRACK_10");
    expect(figure.currentTileId).toBe("TRACK_10");
  });

  test("getCurrentTileId returns currentTileId", () => {
    figure._setPosition("TRACK_3");
    expect(figure.getCurrentTileId()).toBe("TRACK_3");
  });

  // --- isShielded ---
  test("isShielded can be set to true", () => {
    figure.isShielded = true;
    expect(figure.isShielded).toBe(true);
  });
});