// core/__tests__/Tile.test.ts

import { Tile }                  from "../models/Tile";
import { Figure }                from "../models/Figure";
import { PlayerColor, TileType } from "../models/types";

describe("Tile", () => {

  test("initializes with id and type", () => {
    const tile = new Tile("TRACK_0", TileType.Track);
    expect(tile.id).toBe("TRACK_0");
    expect(tile.type).toBe(TileType.Track);
    expect(tile.owner).toBeUndefined();
    expect(tile.currentFigures).toEqual([]);
  });

  test("initializes with optional owner", () => {
    const tile = new Tile("red_HOME_0", TileType.Home, PlayerColor.Red);
    expect(tile.owner).toBe(PlayerColor.Red);
  });

  test("currentFigures starts empty", () => {
    const tile = new Tile("TRACK_5", TileType.Track);
    expect(tile.currentFigures.length).toBe(0);
  });

  test("can push figures onto currentFigures", () => {
    const tile   = new Tile("TRACK_5", TileType.Track);
    const figure = new Figure(0, PlayerColor.Red, "TRACK_5");
    tile.currentFigures.push(figure);
    expect(tile.currentFigures.length).toBe(1);
  });
});