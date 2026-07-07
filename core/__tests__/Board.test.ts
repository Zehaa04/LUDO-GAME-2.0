import { Board }                 from "../models/Board";
import { Figure }                from "../models/Figure";
import { PlayerColor, TileType } from "../models/types";

describe("Board — Initialization", () => {

  let board: Board;

  beforeEach(() => {
    board = new Board();
  });

  test("creates 52 track tiles", () => {
    for (let i = 0; i < 52; i++) {
      const tile = board.getTile(`TRACK_${i}`);
      expect(tile).toBeDefined();
    }
  });

  test("creates 4 BASE tiles per player", () => {
    const colors = [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green, PlayerColor.Yellow];
    colors.forEach(color => {
      for (let i = 0; i < 4; i++) {
        expect(board.getTile(`${color}_BASE_${i}`)).toBeDefined();
      }
    });
  });

  test("creates 5 column tiles per player", () => {
    const colors = [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green, PlayerColor.Yellow];
    colors.forEach(color => {
      for (let i = 0; i < 5; i++) {
        expect(board.getTile(`${color}_COLUMN_${i}`)).toBeDefined();
      }
    });
  });

  test("creates FINISH tile per player", () => {
    const colors = [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green, PlayerColor.Yellow];
    colors.forEach(color => {
      expect(board.getTile(`${color}_FINISH`)).toBeDefined();
    });
  });

  test("safe tiles have correct type", () => {
    const tile = board.getTile("TRACK_0");
    expect(tile?.type).toBe(TileType.Safe);
  });

  test("non-safe track tiles have Track type", () => {
    const tile = board.getTile("TRACK_1");
    expect(tile?.type).toBe(TileType.Track);
  });
});

describe("Board — placeFigure", () => {

  let board:  Board;
  let figure: Figure;

  beforeEach(() => {
    board  = new Board();
    figure = new Figure(0, PlayerColor.Red, `${PlayerColor.Red}_BASE_0`);
  });

  test("places figure on tile", () => {
    board.placeFigure(figure, "TRACK_5");
    expect(board.getOccupants("TRACK_5")).toContain(figure);
  });

  test("updates figure currentTileId", () => {
    board.placeFigure(figure, "TRACK_5");
    expect(figure.currentTileId).toBe("TRACK_5");
  });

  test("throws on non-existent tile", () => {
    expect(() => board.placeFigure(figure, "INVALID_TILE"))
      .toThrow();
  });
});

describe("Board — moveFigure", () => {

  let board:  Board;
  let figure: Figure;

  beforeEach(() => {
    board  = new Board();
    figure = new Figure(0, PlayerColor.Red, `${PlayerColor.Red}_BASE_0`);
    board.placeFigure(figure, `${PlayerColor.Red}_BASE_0`);
  });

  test("removes figure from source tile", () => {
    board.moveFigure(figure, `${PlayerColor.Red}_BASE_0`, "TRACK_0");
    expect(board.getOccupants(`${PlayerColor.Red}_BASE_0`).some(f => f.id === figure.id)).toBe(false);  });

  test("adds figure to destination tile", () => {
    board.moveFigure(figure, `${PlayerColor.Red}_BASE_0`, "TRACK_0");
    expect(board.getOccupants("TRACK_0").some(f => f.id === figure.id)).toBe(true);  });

  test("updates figure currentTileId to destination", () => {
    board.moveFigure(figure, `${PlayerColor.Red}_BASE_0`, "TRACK_0");
    expect(figure.currentTileId).toBe("TRACK_0");
  });

  test("moves only the selected figure when another color has the same local id", () => {
    const red = new Figure(0, PlayerColor.Red, `${PlayerColor.Red}_BASE_0`);
    const blue = new Figure(0, PlayerColor.Blue, `${PlayerColor.Blue}_BASE_0`);

    board.placeFigure(red, "TRACK_8");
    board.placeFigure(blue, "TRACK_8");

    board.moveFigure(red, "TRACK_8", "TRACK_9");

    expect(board.getOccupants("TRACK_8")).toEqual([blue]);
    expect(board.getOccupants("TRACK_9")).toEqual([red]);
  });
});

describe("Board — getOccupants", () => {

  let board: Board;

  beforeEach(() => {
    board = new Board();
  });

  test("returns empty array for empty tile", () => {
    expect(board.getOccupants("TRACK_5")).toEqual([]);
  });

  test("returns figures on tile", () => {
    const f1 = new Figure(0, PlayerColor.Red,  `${PlayerColor.Red}_BASE_0`);
    const f2 = new Figure(0, PlayerColor.Blue, `${PlayerColor.Blue}_BASE_0`);
    board.placeFigure(f1, "TRACK_5");
    board.placeFigure(f2, "TRACK_5");
    expect(board.getOccupants("TRACK_5").length).toBe(2);
  });
});
