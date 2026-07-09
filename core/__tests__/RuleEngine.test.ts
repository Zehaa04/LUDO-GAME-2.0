import { RuleEngine, RuleConfig, RejectionReason } from "../models/RuleEngine";
import { Figure }                from "../models/Figure";
import { PlayerColor, TileType } from "../models/types";
import { Tile }                  from "../models/Tile";
import { IBoardReader }          from "../ports/IBoardReader";

// -----------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------

const makeEngine = (overrides: Partial<RuleConfig> = {}): RuleEngine =>
  new RuleEngine({
    noSafeSpace:         false,
    friendlyFire:        false,
    restrictedMovements: false,
    randomEvents:        false,
    ...overrides,
  });

const makeFigure = (
  id:       number,
  color:    PlayerColor,
  tileId:   string,
  shielded: boolean = false,
): Figure => {
  const f        = new Figure(id, color, tileId);
  f.isShielded   = shielded;
  return f;
};

const makeTile = (id: string, type: TileType, owner?: PlayerColor): Tile =>
  new Tile(id, type, owner);

const makeBoard = (tiles: Record<string, Tile>, occupants: Record<string, Figure[]> = {}): IBoardReader => ({
  getTile:       (id)    => tiles[id],
  getOccupants:  (id)    => occupants[id] ?? [],
  stepsToFinish: ()      => 3,
  getEntryTileId: ()      => "TRACK_0",
  getAllActiveFigures: () => Object.values(occupants).flat(),
  computeDestination: (fromTileId, steps) => {
    const index = Number(fromTileId.replace("TRACK_", ""));
    if (Number.isNaN(index)) return null;
    return `TRACK_${index + steps}`;
  },
  getTrackIndex: (tileId) => {
    const index = Number(tileId.replace("TRACK_", ""));
    return Number.isNaN(index) ? null : index;
  },
});

const makeContext = (board: IBoardReader, overrides = {}) => ({
  board,
  movedPieceIdsThisCycle: new Set<number>(),
  activeFigureIds:         new Set<number>(),
  intermediatePath:        [] as string[],
  ...overrides,
});

// -----------------------------------------------------------------------
// Home Exit
// -----------------------------------------------------------------------
describe("RuleEngine — Home Exit", () => {

  test("rejects move from BASE without rolling 6", () => {
    const engine  = makeEngine();
    const figure  = makeFigure(0, PlayerColor.Red, "red_BASE_0");
    const board   = makeBoard({
      "red_BASE_0": makeTile("red_BASE_0", TileType.Home),
      "TRACK_0":    makeTile("TRACK_0",    TileType.Track),
    });

    const result = engine.validateTraversal(figure, "TRACK_0", 3, makeContext(board));
    expect(result.valid).toBe(false);
    expect(result.reason).toBe(RejectionReason.MUST_ROLL_SIX_TO_EXIT_HOME);
  });

  test("allows move from BASE with a 6", () => {
    const engine = makeEngine();
    const figure = makeFigure(0, PlayerColor.Red, "red_BASE_0");
    const board  = makeBoard({
      "red_BASE_0": makeTile("red_BASE_0", TileType.Home),
      "TRACK_0":    makeTile("TRACK_0",    TileType.Safe),
    });

    const result = engine.validateTraversal(figure, "TRACK_0", 6, makeContext(board));
    expect(result.valid).toBe(true);
    expect(result.grantsExtraRoll).toBe(true);
  });
});

// -----------------------------------------------------------------------
// Basic Traversal
// -----------------------------------------------------------------------
describe("RuleEngine — Traversal", () => {

  test("allows simple traversal on empty track tile", () => {
    const engine = makeEngine();
    const figure = makeFigure(0, PlayerColor.Red, "TRACK_3");
    const board  = makeBoard({
      "TRACK_3": makeTile("TRACK_3", TileType.Track),
      "TRACK_7": makeTile("TRACK_7", TileType.Track),
    });

    const result = engine.validateTraversal(figure, "TRACK_7", 4, makeContext(board));
    expect(result.valid).toBe(true);
  });

  test("grants extra roll on dice 6 for traversal", () => {
    const engine = makeEngine();
    const figure = makeFigure(0, PlayerColor.Red, "TRACK_3");
    const board  = makeBoard({
      "TRACK_3": makeTile("TRACK_3", TileType.Track),
      "TRACK_9": makeTile("TRACK_9", TileType.Track),
    });

    const result = engine.validateTraversal(figure, "TRACK_9", 6, makeContext(board));
    expect(result.valid).toBe(true);
    expect(result.grantsExtraRoll).toBe(true);
  });

  test("rejects traversal blocked by enemy barricade along path", () => {
    const engine  = makeEngine();
    const figure  = makeFigure(0, PlayerColor.Red,  "TRACK_3");
    const enemy1  = makeFigure(0, PlayerColor.Blue, "TRACK_5");
    const enemy2  = makeFigure(1, PlayerColor.Blue, "TRACK_5");
    const board   = makeBoard(
      {
        "TRACK_3": makeTile("TRACK_3", TileType.Track),
        "TRACK_5": makeTile("TRACK_5", TileType.Track),
        "TRACK_9": makeTile("TRACK_9", TileType.Track),
      },
      { "TRACK_5": [enemy1, enemy2] },
    );

    const result = engine.validateTraversal(
      figure, "TRACK_9", 6,
      makeContext(board, { intermediatePath: ["TRACK_5"] }),
    );
    expect(result.valid).toBe(false);
    expect(result.reason).toBe(RejectionReason.BARRICADE_ALONG_PATH);
  });
});

// -----------------------------------------------------------------------
// Capture — Basic Rules
// -----------------------------------------------------------------------
describe("RuleEngine — Capture (basic rules)", () => {

  test("allows capture of enemy on non-safe tile", () => {
    const engine = makeEngine();
    const figure = makeFigure(0, PlayerColor.Red,  "TRACK_3");
    const enemy  = makeFigure(0, PlayerColor.Blue, "TRACK_7");
    const board  = makeBoard({
      "TRACK_3": makeTile("TRACK_3", TileType.Track),
      "TRACK_7": makeTile("TRACK_7", TileType.Track),
    });

    const result = engine.validateCapture(figure, "TRACK_7", [enemy], 4, makeContext(board));
    expect(result.valid).toBe(true);
    expect(result.capturedFigure).toBe(enemy);
    expect(result.grantsExtraRoll).toBe(true);
  });

  test("blocks capture on safe tile in basic rules", () => {
    const engine = makeEngine();
    const figure = makeFigure(0, PlayerColor.Red,  "TRACK_3");
    const enemy  = makeFigure(0, PlayerColor.Blue, "TRACK_8");
    const board  = makeBoard({
      "TRACK_3": makeTile("TRACK_3", TileType.Track),
      "TRACK_8": makeTile("TRACK_8", TileType.Safe),
    });

    const result = engine.validateCapture(figure, "TRACK_8", [enemy], 5, makeContext(board));
    expect(result.valid).toBe(true);         // shared spot — not rejected
    expect(result.capturedFigure).toBeUndefined(); // no capture
  });

  test("blocks capture when target is shielded", () => {
    const engine = makeEngine({ noSafeSpace: true });
    const figure = makeFigure(0, PlayerColor.Red,  "TRACK_3");
    const enemy  = makeFigure(0, PlayerColor.Blue, "TRACK_7", true); // shielded
    const board  = makeBoard({
      "TRACK_3": makeTile("TRACK_3", TileType.Track),
      "TRACK_7": makeTile("TRACK_7", TileType.Track),
    });

    const result = engine.validateCapture(figure, "TRACK_7", [enemy], 4, makeContext(board));
    expect(result.valid).toBe(false);
    expect(result.reason).toBe(RejectionReason.TARGET_SHIELDED);
  });

  test("blocks move when destination barricade on non-safe tile", () => {
    const engine = makeEngine();
    const figure = makeFigure(0, PlayerColor.Red,  "TRACK_3");
    const enemy1 = makeFigure(0, PlayerColor.Blue, "TRACK_7");
    const enemy2 = makeFigure(1, PlayerColor.Blue, "TRACK_7");
    const board  = makeBoard({
      "TRACK_3": makeTile("TRACK_3", TileType.Track),
      "TRACK_7": makeTile("TRACK_7", TileType.Track),
    });

    const result = engine.validateCapture(figure, "TRACK_7", [enemy1, enemy2], 4, makeContext(board));
    expect(result.valid).toBe(false);
    expect(result.reason).toBe(RejectionReason.BARRICADE_ON_DESTINATION);
  });
});

// -----------------------------------------------------------------------
// Capture — No Safe Spaces
// -----------------------------------------------------------------------
describe("RuleEngine — No Safe Spaces", () => {

  test("allows capture on safe tile when noSafeSpace enabled", () => {
    const engine = makeEngine({ noSafeSpace: true });
    const figure = makeFigure(0, PlayerColor.Red,  "TRACK_3");
    const enemy  = makeFigure(0, PlayerColor.Blue, "TRACK_8");
    const board  = makeBoard({
      "TRACK_3": makeTile("TRACK_3", TileType.Track),
      "TRACK_8": makeTile("TRACK_8", TileType.Safe),
    });

    const result = engine.validateCapture(figure, "TRACK_8", [enemy], 5, makeContext(board));
    expect(result.valid).toBe(true);
    expect(result.capturedFigure).toBe(enemy);
  });
});

// -----------------------------------------------------------------------
// Capture — Friendly Fire
// -----------------------------------------------------------------------
describe("RuleEngine — Friendly Fire", () => {

  test("allows capture of own piece on safe tile when friendlyFire enabled", () => {
    const engine = makeEngine({ friendlyFire: true });
    const figure = makeFigure(0, PlayerColor.Red, "TRACK_3");
    const own    = makeFigure(1, PlayerColor.Red, "TRACK_8");
    const board  = makeBoard({
      "TRACK_3": makeTile("TRACK_3", TileType.Track),
      "TRACK_8": makeTile("TRACK_8", TileType.Safe),
    });

    const result = engine.validateCapture(figure, "TRACK_8", [own], 5, makeContext(board));
    expect(result.valid).toBe(true);
    expect(result.capturedFigure).toBe(own);
  });

  test("forms barricade with own piece on non-safe tile when only friendlyFire", () => {
    const engine = makeEngine({ friendlyFire: true });
    const figure = makeFigure(0, PlayerColor.Red, "TRACK_3");
    const own    = makeFigure(1, PlayerColor.Red, "TRACK_7");
    const board  = makeBoard({
      "TRACK_3": makeTile("TRACK_3", TileType.Track),
      "TRACK_7": makeTile("TRACK_7", TileType.Track),
    });

    const result = engine.validateCapture(figure, "TRACK_7", [own], 4, makeContext(board));
    expect(result.valid).toBe(true);
    expect(result.formsBarricade).toBe(true);
    expect(result.capturedFigure).toBeUndefined();
  });
});

// -----------------------------------------------------------------------
// Restricted Movement
// -----------------------------------------------------------------------
describe("RuleEngine — Restricted Movement", () => {

  test("rejects piece that already moved this round before all active pieces are used", () => {
    const engine  = makeEngine({ restrictedMovements: true });
    const figure  = makeFigure(0, PlayerColor.Red, "TRACK_3");
    const board   = makeBoard({
      "TRACK_3": makeTile("TRACK_3", TileType.Track),
      "TRACK_7": makeTile("TRACK_7", TileType.Track),
    });
    const context = makeContext(board, {
      movedPieceIdsThisCycle: new Set([0]),
      activeFigureIds: new Set([0, 1]),
    });

    const result = engine.validateTraversal(figure, "TRACK_7", 4, context);
    expect(result.valid).toBe(false);
    expect(result.reason).toBe(RejectionReason.RESTRICTED_PIECE_ALREADY_MOVED);
  });

  test("allows piece that has not moved this cycle", () => {
    const engine = makeEngine({ restrictedMovements: true });
    const figure = makeFigure(0, PlayerColor.Red, "TRACK_3");
    const board  = makeBoard({
      "TRACK_3": makeTile("TRACK_3", TileType.Track),
      "TRACK_7": makeTile("TRACK_7", TileType.Track),
    });

    const result = engine.validateTraversal(figure, "TRACK_7", 4, makeContext(board));
    expect(result.valid).toBe(true);
  });

  test("rejects moving the same piece again after it was already used this round", () => {
    const engine = makeEngine({ restrictedMovements: true });
    const figure = makeFigure(0, PlayerColor.Red, "TRACK_3");
    const board  = makeBoard({
      "TRACK_3": makeTile("TRACK_3", TileType.Track),
      "TRACK_7": makeTile("TRACK_7", TileType.Track),
    });

    const result = engine.validateTraversal(figure, "TRACK_7", 4, makeContext(board, {
      movedPieceIdsThisCycle: new Set([0]),
      activeFigureIds: new Set([0, 1]),
    }));
    expect(result.valid).toBe(false);
    expect(result.reason).toBe(RejectionReason.RESTRICTED_PIECE_ALREADY_MOVED);
  });

  test("allows moving a different piece after the previous one", () => {
    const engine = makeEngine({ restrictedMovements: true });
    const figure = makeFigure(1, PlayerColor.Red, "TRACK_3");
    const board  = makeBoard({
      "TRACK_3": makeTile("TRACK_3", TileType.Track),
      "TRACK_7": makeTile("TRACK_7", TileType.Track),
    });

    const result = engine.validateTraversal(figure, "TRACK_7", 4, makeContext(board, {
      lastMovedFigureId: 0,
    }));
    expect(result.valid).toBe(true);
  });

  test("allows a piece again once every active piece has moved once this round", () => {
    const engine = makeEngine({ restrictedMovements: true });
    const figure = makeFigure(0, PlayerColor.Red, "TRACK_3");
    const board  = makeBoard({
      "TRACK_3": makeTile("TRACK_3", TileType.Track),
      "TRACK_7": makeTile("TRACK_7", TileType.Track),
    });

    const result = engine.validateTraversal(figure, "TRACK_7", 4, makeContext(board, {
      movedPieceIdsThisCycle: new Set([0, 1]),
      activeFigureIds: new Set([0, 1]),
    }));
    expect(result.valid).toBe(true);
  });

  test("flags restrictedReset when piece leaves HOME", () => {
    const engine = makeEngine({ restrictedMovements: true });
    const figure = makeFigure(0, PlayerColor.Red, "red_BASE_0");
    const board  = makeBoard({
      "red_BASE_0": makeTile("red_BASE_0", TileType.Home),
      "TRACK_0":    makeTile("TRACK_0",    TileType.Safe),
    });

    const result = engine.validateTraversal(figure, "TRACK_0", 6, makeContext(board));
    expect(result.valid).toBe(true);
    expect(result.restrictedReset).toBe(true);
  });
});

// -----------------------------------------------------------------------
// Barricade — own pieces
// -----------------------------------------------------------------------
describe("RuleEngine — Barricade formation", () => {

  test("forms barricade when landing on tile with own piece (basic rules)", () => {
    const engine = makeEngine();
    const figure = makeFigure(0, PlayerColor.Red, "TRACK_3");
    const own    = makeFigure(1, PlayerColor.Red, "TRACK_7");
    const board  = makeBoard({
      "TRACK_3": makeTile("TRACK_3", TileType.Track),
      "TRACK_7": makeTile("TRACK_7", TileType.Track),
    });

    const result = engine.validateCapture(figure, "TRACK_7", [own], 4, makeContext(board));
    expect(result.valid).toBe(true);
    expect(result.formsBarricade).toBe(true);
  });

  test("rejects when tile already has 2 own pieces", () => {
    const engine = makeEngine();
    const figure = makeFigure(0, PlayerColor.Red, "TRACK_3");
    const own1   = makeFigure(1, PlayerColor.Red, "TRACK_7");
    const own2   = makeFigure(2, PlayerColor.Red, "TRACK_7");
    const board  = makeBoard({
      "TRACK_3": makeTile("TRACK_3", TileType.Track),
      "TRACK_7": makeTile("TRACK_7", TileType.Track),
    });

    const result = engine.validateCapture(figure, "TRACK_7", [own1, own2], 4, makeContext(board));
    expect(result.valid).toBe(false);
    expect(result.reason).toBe(RejectionReason.TILE_FULLY_OCCUPIED);
  });
});
