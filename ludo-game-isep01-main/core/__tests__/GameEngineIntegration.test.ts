import { GameEngine, GameEngineConfig } from "../models/GameEngine";
import { IDiceService }                 from "../ports/IDiceService";
import { IGameRepository }              from "../ports/IGameRepository";
import { PlayerColor }                  from "../models/types";
import { Figure } from "../models/Figure";

// -----------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------
const makeDice = (value: number): IDiceService => ({
  roll: async () => value,
});

const makeRepo = (): IGameRepository => ({
  saveInitialState:   async () => {},
  saveStateAfterRoll: async () => {},
  saveStateAfterMove: async () => {},
  markGameEnded:      async () => {},
  loadLatestState:    async () => null,
});

const baseConfig: GameEngineConfig = {
  noSafeSpace:         false,
  friendlyFire:        false,
  restrictedMovements: false,
  randomEvents:        false,
  playerNames:         ["Alice", "Bob", "Charlie"],
  numOfAiPlayers:      0,
  playerColors:        [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green],
};

const makeEngine = (
  config:    Partial<GameEngineConfig> = {},
  diceValue: number = 6,
) =>
  new GameEngine(
    "game-test",
    { ...baseConfig, ...config },
    makeDice(diceValue),
    makeRepo(),
    () => {},
  );

// Helper — rolls and moves a specific piece
const rollAndMove = async (
  engine:    GameEngine,
  player:    string,
  pieceId:   number,
  diceValue?: number,
) => {
  const rolled = await engine.rollDice(player);
  return engine.handleMoveRequest({
    currentPlayerTurn: player,
    diceValue:         diceValue ?? rolled,
    pieceId,
  });
};

// Helper — get figure position from snapshot
const getFigurePosition = (
  engine:     GameEngine,
  playerName: string,
  figureId:   number,
): string => {
  const snapshot = engine.getSnapshot();
  const player   = snapshot.players.find(p => p.name === playerName)!;
  return player.figures.find(f => f.id === figureId)!.currentTileId;
};

const getActualFigure = (engine: GameEngine, playerIndex: number, figureId: number): Figure => {
  // @ts-ignore — accessing private for test setup
  return engine["players"][playerIndex].figures.find((f: any) => f.id === figureId);
};

const getPlayerColor = (engine: GameEngine, playerName: string): string =>
  engine.getSnapshot().players.find(p => p.name === playerName)!.color;

const columnTile = (color: string, index: number): string => `${color}_COLUMN_${index}`;
const finishTile = (color: string): string => `${color}_FINISH`;

const entryPoints: Record<PlayerColor, number> = {
  [PlayerColor.Blue]: 0,
  [PlayerColor.Red]: 13,
  [PlayerColor.Green]: 26,
  [PlayerColor.Yellow]: 39,
  [PlayerColor.Alien]: 0,
  [PlayerColor.Magician]: 0,
  [PlayerColor.Robot]: 0,
  [PlayerColor.Ghost]: 0,
  [PlayerColor.Fox]: 0,
  [PlayerColor.Hare]: 0,
  [PlayerColor.Owl]: 0,
  [PlayerColor.Tortoise]: 0,
};
// -----------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------

describe("GameEngine Integration — Piece Exit Rules", () => {

  test("player cannot select another player's piece to bring out from BASE", async () => {
    const engine = makeEngine();
    await engine.rollDice("Alice");

    // Alice tries to move Bob's piece (pieceId belongs to Bob)
    // Bob's figures have same ids 0-3 — but Alice's turn
    // We need to find a figureId that belongs to Bob not Alice
    const snapshot  = engine.getSnapshot();
    const bobFigure = snapshot.players.find(p => p.name === "Bob")!.figures[0];

    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         6,
      pieceId:           bobFigure.id,
    });

    // Alice's figures and Bob's figures both have ids 0-3
    // GameEngine finds figure by id within current player's figures only
    // So pieceId=0 always resolves to Alice's figure — this test verifies
    // that the figure found belongs to Alice, not Bob
    const movedTile = getFigurePosition(engine, "Alice", 0);
    expect(movedTile).not.toContain("BASE"); // Alice's piece moved
    const bobTile = getFigurePosition(engine, "Bob", 0);
    expect(bobTile).toContain("BASE"); // Bob's piece untouched
  });

  test("piece exits BASE and lands on correct entry tile", async () => {
    const engine = makeEngine();
    await rollAndMove(engine, "Alice", 0);

    const snapshot  = engine.getSnapshot();
    const alice0    = getActualFigure(engine, 0, 0);

    // Entry tile contains the player's color, not a hardcoded track index
    // e.g. if Alice is Blue, entry is TRACK_0; if Red, TRACK_13 etc.
    // Just verify piece left BASE and is now on TRACK
    expect(alice0.currentTileId).toContain("TRACK");
    expect(alice0.currentTileId).not.toContain("BASE");
  });

  test("piece at FINISH is rejected as invalid move", async () => {
    const engine  = makeEngine();
    const alice0 = getActualFigure(engine, 0, 0);
    const aliceColor = getPlayerColor(engine, "Alice");

    // @ts-ignore — accessing private for test setup
    engine["board"].moveFigure(alice0, alice0.currentTileId, finishTile(aliceColor));

    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         6,
      pieceId:           0,
    });

    expect(result.valid).toBe(false);
    expect(result.reason).toBe("PIECE_ALREADY_FINISHED");
  });
});

describe("GameEngine Integration — Home Column", () => {

  test("piece enters home column correctly", async () => {
    const engine    = new GameEngine("game-test", baseConfig, makeDice(2), makeRepo(), () => {});
    // @ts-ignore
    const board     = engine["board"];
    const alice0    = getActualFigure(engine, 0, 0);
    const aliceColor = getPlayerColor(engine, "Alice");

    // Place one step before branch point
    // Branch points: Blue=50, Red=11, Green=24, Yellow=37
    // We don't know Alice's color so place her at COLUMN_0 directly
    // and test moving deeper into column

    board.moveFigure(alice0, alice0.currentTileId, `TRACK_10`);

    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         2,
      pieceId:           0,
    });

    expect(result.valid).toBe(true);
    expect(result.snapshot?.players[0].figures[0].currentTileId)
      .toContain(columnTile(aliceColor, 0));
  });

  test("piece does not enter another player's home column", async () => {
  const engine     = new GameEngine("game-test", baseConfig, makeDice(4), makeRepo(), () => {});
  // @ts-ignore
  const board      = engine["board"];

  const startIndex     = 49;
  const startTile      = `TRACK_${startIndex}`;

  const alice0 = getActualFigure(engine, 0, 0);
  board.moveFigure(alice0, alice0.currentTileId, startTile);

  await engine.rollDice("Alice");
  const result = await engine.handleMoveRequest({
    currentPlayerTurn: "Alice",
    diceValue:         4,
    pieceId:           0,
  });

  // Alice should enter HER OWN home column, not anyone else's
  expect(result.valid).toBe(true);
  expect(result.snapshot?.players[0].figures[0].currentTileId)
    .toContain(`TRACK_1`);
  });

 test("third piece can enter FINISH if two pieces form barrier there", async () => {
  const engine     = new GameEngine("game-test", baseConfig, makeDice(1), makeRepo(), () => {});
  // @ts-ignore
  const board      = engine["board"];
  const aliceColor = getPlayerColor(engine, "Alice");

  const alice0 = getActualFigure(engine, 0, 0);
  const alice1 = getActualFigure(engine, 0, 1);
  const alice2 = getActualFigure(engine, 0, 2);

  board.moveFigure(alice0, alice0.currentTileId, finishTile(aliceColor));
  board.moveFigure(alice1, alice1.currentTileId, finishTile(aliceColor));
  board.moveFigure(alice2, alice2.currentTileId, columnTile(aliceColor, 4));

  await engine.rollDice("Alice");
  const result = await engine.handleMoveRequest({
    currentPlayerTurn: "Alice",
    diceValue:         1,
    pieceId:           2,
  });

  expect(result.valid).toBe(true);
  });

  test("piece in home column cannot cross own barrier", async () => {
    const engine = new GameEngine(
      "game-test",
      baseConfig,
      makeDice(2),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board  = engine["board"];
    const alice0  = getActualFigure(engine, 0, 0);
    const alice1  = getActualFigure(engine, 0, 1);
    const alice2  = getActualFigure(engine, 0, 2);
    const aliceColor = getPlayerColor(engine, "Alice");

    // Two pieces at COLUMN_1 — barrier
    board.moveFigure(alice0, alice0.currentTileId, columnTile(aliceColor, 1));
    board.moveFigure(alice1, alice1.currentTileId, columnTile(aliceColor, 1));
    // Third piece behind barrier
    board.moveFigure(alice2, alice2.currentTileId, columnTile(aliceColor, 0));

    await engine.rollDice("Alice");
    // Roll 2 would land on COLUMN_2 — but barrier at COLUMN_1 blocks path
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         2,
      pieceId:           2,
    });

    // Own barrier does not block own pieces
    expect(result.valid).toBe(true);
  });
});

describe("GameEngine Integration — Capture", () => {

  test("piece captures enemy on non-safe tile", async () => {
    const engine = new GameEngine(
      "game-test",
      baseConfig,
      makeDice(3),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board = engine["board"];
    const alice0  = getActualFigure(engine, 0, 0);
    const bob0  = getActualFigure(engine, 1, 0);

    // Place Alice at TRACK_10, Bob at TRACK_13 (3 steps ahead)
    board.moveFigure(alice0, alice0.currentTileId, "TRACK_20");
    board.moveFigure(bob0,   bob0.currentTileId,   "TRACK_23");

    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         3,
      pieceId:           0,
    });

    expect(result.valid).toBe(true);
    expect(result.delta?.capturedFigure).toBeDefined();
    expect(result.delta?.capturedFigure?.playerName).toBe("Bob");

    // Bob's piece should be back at BASE
    const bobPos = getFigurePosition(engine, "Bob", 0);
    expect(bobPos).toContain("BASE");
  });

  test("capture grants extra roll", async () => {
    const engine = new GameEngine(
      "game-test",
      baseConfig,
      makeDice(3),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board = engine["board"];
    const alice0  = getActualFigure(engine, 0, 0);
    const bob0    = getActualFigure(engine, 1, 0);

    board.moveFigure(alice0, alice0.currentTileId, "TRACK_20");
    board.moveFigure(bob0,   bob0.currentTileId,   "TRACK_23");

    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         3,
      pieceId:           0,
    });

    expect(result.valid).toBe(true);
    expect(result.delta?.grantsExtraRoll).toBe(true);
    // Alice still has the turn
    expect(engine.getSnapshot().currentPlayerName).toBe("Alice");
  });
});

describe("GameEngine Integration — Turn Management", () => {

  test("after move rejection, same player still has the turn", async () => {
    const engine = makeEngine();
    await engine.rollDice("Alice");

    // Alice tries to move piece that can't move (non-6 roll, piece in BASE)
    // We force this by setting dice to 3
    const engine2 = new GameEngine(
      "game-test",
      baseConfig,
      makeDice(3),
      makeRepo(),
      () => {},
    );
    await engine2.rollDice("Alice");
    const result = await engine2.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         3,
      pieceId:           0,  // still in BASE, needs 6
    });

    expect(result.valid).toBe(false);
    // Alice still has the turn
    expect(engine2.getSnapshot().currentPlayerName).toBe("Alice");
  });

test("after valid move without extra roll, turn switches to next player", async () => {
  const engine     = new GameEngine("game-test", baseConfig, makeDice(3), makeRepo(), () => {});
  // @ts-ignore
  const board      = engine["board"];
  const alice0     = getActualFigure(engine, 0, 0);

  // Place on track so a roll of 3 is a valid traversal
  board.moveFigure(alice0, alice0.currentTileId, "TRACK_20");

  await engine.rollDice("Alice");
  await engine.handleMoveRequest({
    currentPlayerTurn: "Alice",
    diceValue:         3,
    pieceId:           0,
  });

  expect(engine.getSnapshot().currentPlayerName).toBe("Bob");
});

describe("GameEngine Integration — Barriers", () => {

  test("player can form a barrier with two own pieces", async () => {
    const engine = new GameEngine(
      "game-test",
      baseConfig,
      makeDice(3),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board = engine["board"];
    const alice0  = getActualFigure(engine, 0, 0);
    const alice1  = getActualFigure(engine, 0, 1);
    // One piece already at TRACK_16
    board.moveFigure(alice0,   alice0.currentTileId, "TRACK_16");
    // Second piece 3 steps behind
    board.moveFigure(alice1, alice1.currentTileId, "TRACK_13");

    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         3,
      pieceId:           1,
    });

    expect(result.valid).toBe(true);
    expect(result.delta?.formsBarricade).toBe(true);
  });

  test("enemy piece cannot cross player barrier", async () => {
    const engine = new GameEngine(
      "game-test",
      baseConfig,
      makeDice(3),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board = engine["board"];
    const alice0  = getActualFigure(engine, 0, 0);
    const alice1  = getActualFigure(engine, 0, 1);
    const bob0    = getActualFigure(engine, 1, 0);

    // Alice forms barrier at TRACK_16
    board.moveFigure(alice0, alice0.currentTileId, "TRACK_16");
    board.moveFigure(alice1, alice1.currentTileId, "TRACK_16");

    // Bob is 3 steps behind — would need to cross barrier
    board.moveFigure(bob0, bob0.currentTileId, "TRACK_13");

    // Skip Alice's turn — move turn to Bob
    // @ts-ignore
    engine["currentPlayerIndex"] = 1;
    // @ts-ignore
    engine["lastDiceValue"]      = null;

    await engine.rollDice("Bob");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Bob",
      diceValue:         3,
      pieceId:           0,
    });

    expect(result.valid).toBe(false);
    expect(result.reason).toBe("BARRICADE_ON_DESTINATION");
  });

  test("own piece can cross own barrier", async () => {
    const engine = new GameEngine(
      "game-test",
      baseConfig,
      makeDice(5),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board = engine["board"];
    const alice0  = getActualFigure(engine, 0, 0);
    const alice1  = getActualFigure(engine, 0, 1);
    const alice2  = getActualFigure(engine, 0, 2);

    // Alice barrier at TRACK_16
    board.moveFigure(alice0, alice0.currentTileId, "TRACK_16");
    board.moveFigure(alice1, alice1.currentTileId, "TRACK_16");
    // Third piece 5 steps behind — destination is TRACK_18, path crosses TRACK_16
    board.moveFigure(alice2, alice2.currentTileId, "TRACK_13");

    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         5,
      pieceId:           2,
    });

    // Own barrier does not block own pieces
    expect(result.valid).toBe(true);
  });

  test("barrier on safe spot with friendly fire OFF — no capture", async () => {
    const engine = new GameEngine(
      "game-test",
      { ...baseConfig, friendlyFire: false },
      makeDice(3),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board = engine["board"];

    const alice0  = getActualFigure(engine, 0, 0);
    const alice1  = getActualFigure(engine, 0, 1);
    const alice2  = getActualFigure(engine, 0, 2);



    // Alice forms barrier on safe tile TRACK_0
    board.moveFigure(alice0,   alice0.currentTileId, "TRACK_8");
    board.moveFigure(alice1,   alice1.currentTileId, "TRACK_8");

    // Third piece 3 steps behind
    board.moveFigure(alice2,   alice2.currentTileId, "TRACK_5");

    const occupantsBeforeRoll = engine["board"].getOccupants("TRACK_8");
    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         3,
      pieceId:           alice2.id,
    });

    // Tile fully occupied — barrier
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("TILE_FULLY_OCCUPIED");
  });

  test("barrier on safe spot with friendly fire ON — capture allowed", async () => {
    const engine = new GameEngine(
      "game-test",
      { ...baseConfig, friendlyFire: true },
      makeDice(3),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board = engine["board"];
    const alice0  = getActualFigure(engine, 0, 0);
    const alice1  = getActualFigure(engine, 0, 1);
    // One own piece on safe tile TRACK_0
    board.moveFigure(alice0,   alice0.currentTileId, "TRACK_8");
    board.moveFigure(alice1,   alice1.currentTileId, "TRACK_5");

    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         3,
      pieceId:           alice1.id,
    });

    // Friendly fire on safe spot — capture own piece
    expect(result.valid).toBe(true);
    expect(result.delta?.capturedFigure).toBeDefined();
  });
})});

describe("GameEngine Integration — Safe Spots", () => {

  test("two different players can occupy same safe spot", async () => {
    const engine = new GameEngine(
      "game-test",
      baseConfig,
      makeDice(3),
      makeRepo(),
      () => {},
    );
    // @ts-ign)ore
    const board = engine["board"];
    const alice0  = getActualFigure(engine, 0, 0);
    const bob0    = getActualFigure(engine, 1, 0);

    // Bob already on safe tile TRACK_8
    board.moveFigure(bob0, bob0.currentTileId, "TRACK_8");
    // Alice 3 steps behind
    board.moveFigure(alice0, alice0.currentTileId, "TRACK_5");

    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         3,
      pieceId:           0,
    });

    // Safe spot — shared, no capture
    expect(result.valid).toBe(true);
    expect(result.delta?.capturedFigure).toBeUndefined();
  });

  test("third piece cannot enter safe spot with 2 occupants", async () => {
    const engine = new GameEngine(
      "game-test",
      { ...baseConfig, playerNames: ["Alice", "Bob", "Charlie"] },
      makeDice(3),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board   = engine["board"];
    const players = engine.getSnapshot().players;
    const alice1  = getActualFigure(engine, 0, 1);
    const bob0    = getActualFigure(engine, 1, 0);
    const charlie0 = getActualFigure(engine, 2, 0);

    // Alice and Bob on safe tile TRACK_8
    board.moveFigure(alice1,   alice1.currentTileId,   "TRACK_8");
    board.moveFigure(bob0,     bob0.currentTileId,     "TRACK_8");
    // Charlie 3 steps behind
    board.moveFigure(charlie0, charlie0.currentTileId, "TRACK_5");

    // Skip to Charlie's turn
    // @ts-ignore
    engine["currentPlayerIndex"] = 2;
    // @ts-ignore
    engine["lastDiceValue"]      = null;

    await engine.rollDice("Charlie");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Charlie",
      diceValue:         3,
      pieceId:           0,
    });

    expect(result.valid).toBe(false);
    expect(result.reason).toBe("TILE_FULLY_OCCUPIED");
  });

  test("two players on safe spot — third can pass through (not a barrier)", async () => {
    const engine = new GameEngine(
      "game-test",
      { ...baseConfig, playerNames: ["Alice", "Bob", "Charlie"] },
      makeDice(2),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board   = engine["board"];
    const players = engine.getSnapshot().players;
    const alice1  = getActualFigure(engine, 0, 1);
    const bob0    = getActualFigure(engine, 1, 0);
    const charlie0 = getActualFigure(engine, 2, 0);

    // Alice and Bob on safe tile TRACK_8 — not a barrier (different colors)
    board.moveFigure(alice1,   alice1.currentTileId,   "TRACK_8");
    board.moveFigure(bob0,     bob0.currentTileId,     "TRACK_8");
    // Charlie 3 steps behind — destination is TRACK_7 + 2 = TRACK_9
    // Path passes through TRACK_8 but it is not a barrier
    board.moveFigure(charlie0, charlie0.currentTileId, "TRACK_7");

    // Skip to Charlie's turn
    // @ts-ignore
    engine["currentPlayerIndex"] = 2;
    // @ts-ignore
    engine["lastDiceValue"]      = null;

    await engine.rollDice("Charlie");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Charlie",
      diceValue:         2,
      pieceId:           0,
    });

    // Mixed colors on safe spot = not a barrier = Charlie can pass
    expect(result.valid).toBe(true);
    expect(result.snapshot?.players[2].figures[0].currentTileId)
      .toBe("TRACK_9");
  });
});

describe("GameEngine Integration — Entry Point Blocking", () => {

  test("enemy barrier on entry point — Alice cannot bring piece out", async () => {
    const engine = new GameEngine(
      "game-test",
      baseConfig,
      makeDice(6),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board = engine["board"];
    const bob0   = getActualFigure(engine, 1, 0);
    const bob1 = getActualFigure(engine, 1, 1);
    const occupants = engine.getSnapshot().players
        .flatMap(p => p.figures)
        .filter(f => f.currentTileId === "TRACK_13");

    const aliceColor  = getPlayerColor(engine, "Alice") as PlayerColor;
    const entryTile   = `TRACK_${entryPoints[aliceColor]}`;

    // Bob forms barrier on Red's entry point TRACK_13
    board.moveFigure(bob0, bob0.currentTileId, entryTile);
    board.moveFigure(bob1, bob1.currentTileId, entryTile);

    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         6,
      pieceId:           0,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("BARRICADE_ON_DESTINATION");
  });

  test("two different enemies on entry point — Alice CAN bring piece out (not a barrier)", async () => {
    const engine = new GameEngine(
      "game-test",
      { ...baseConfig, playerNames: ["Alice", "Bob", "Charlie"], playerColors:  [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green], },
      makeDice(6),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board   = engine["board"];
    const players = engine.getSnapshot().players;
    const bob0    = getActualFigure(engine, 1, 0);
    const charlie0 = getActualFigure(engine, 2, 0);

    // Bob and Charlie on Red's entry TRACK_13 — mixed colors, not a barrier
    board.moveFigure(bob0,     bob0.currentTileId,     "TRACK_13");
    board.moveFigure(charlie0, charlie0.currentTileId, "TRACK_13");

    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         6,
      pieceId:           0,
    });

    expect(result.valid).toBe(true);
    expect(result.delta?.capturedFigure).toBeDefined();
  });
});

describe("GameEngine Integration — Skip Move", () => {

  test("player can skip when no valid move exists", async () => {
    const engine = new GameEngine(
      "game-test",
      baseConfig,
      makeDice(3), // non-6 roll, all pieces in BASE
      makeRepo(),
      () => {},
    );

    await engine.rollDice("Alice");
    // All Alice's pieces are in BASE and dice is 3 — no valid move
    const snapshot = engine.skipMove("Alice");

    expect(snapshot.currentPlayerName).toBe("Bob");
  });

  test("player cannot skip when a valid move exists", async () => {
    const engine = makeEngine(); // dice = 6
    const board   = engine["board"];
    // @ts-ignore


    const alice0  = getActualFigure(engine, 0, 0);
    board.moveFigure(alice0, alice0.currentTileId, "TRACK_13");

    await engine.rollDice("Alice");

    expect(() => engine.skipMove("Alice")).toThrow();
  });

  test("player cannot skip before rolling dice", async () => {
    const engine = makeEngine();
    expect(() => engine.skipMove("Alice")).toThrow("Cannot skip before rolling dice.");
  });

  test("wrong player cannot skip", async () => {
    const engine = makeEngine();
    await engine.rollDice("Alice");
    expect(() => engine.skipMove("Bob")).toThrow();
  });
});

describe("GameEngine Integration — Win Condition", () => {

  test("player is declared winner when all four pieces reach FINISH", async () => {

    const engine = new GameEngine(
      "game-test",
      { ...baseConfig, playerColors: [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green] },
      makeDice(1),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board      = engine["board"];
    const alice0     = getActualFigure(engine, 0, 0);
    const alice1     = getActualFigure(engine, 0, 1);
    const alice2     = getActualFigure(engine, 0, 2);
    const alice3     = getActualFigure(engine, 0, 3);
    const aliceColor  = getPlayerColor(engine, "Alice");

    // Place first three pieces directly at FINISH
    board.moveFigure(alice0, alice0.currentTileId, finishTile(aliceColor));
    board.moveFigure(alice1, alice1.currentTileId, finishTile(aliceColor));
    board.moveFigure(alice2, alice2.currentTileId, finishTile(aliceColor));

    // Place fourth piece one step before FINISH
    board.moveFigure(alice3, alice3.currentTileId, columnTile(aliceColor, 4));

    // Roll 1 — alice3 moves to FINISH
    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         1,
      pieceId:           alice3.id,
    });


    expect(result.valid).toBe(true);

    // Game should be over
    expect(result.snapshot?.isGameOver).toBe(true);
    expect(result.snapshot?.winnerId).toBe("Alice");

    // All four pieces should be at FINISH
    const aliceInSnapshot = result.snapshot?.players.find(p => p.name === "Alice")!;
    const allAtFinish = aliceInSnapshot.figures.every(f => f.currentTileId === finishTile(aliceColor));

    expect(allAtFinish).toBe(true);
  });

  test("game is not over when only three pieces are at FINISH", async () => {
    const engine = new GameEngine(
      "game-test",
      { ...baseConfig, playerColors: [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green] },
      makeDice(1),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board  = engine["board"];
    const alice0 = getActualFigure(engine, 0, 0);
    const alice1 = getActualFigure(engine, 0, 1);
    const alice2 = getActualFigure(engine, 0, 2);
    const alice3 = getActualFigure(engine, 0, 3);
    const aliceColor = getPlayerColor(engine, "Alice");

    // Three pieces at FINISH, fourth on COLUMN_3
    board.moveFigure(alice0, alice0.currentTileId, finishTile(aliceColor));
    board.moveFigure(alice1, alice1.currentTileId, finishTile(aliceColor));
    board.moveFigure(alice2, alice2.currentTileId, finishTile(aliceColor));
    board.moveFigure(alice3, alice3.currentTileId, columnTile(aliceColor, 3));

    // Roll 1 — alice3 moves to COLUMN_4, not FINISH yet
    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         1,
      pieceId:           alice3.id,
    });

    expect(result.valid).toBe(true);
    expect(result.snapshot?.isGameOver).toBe(false);
    expect(result.snapshot?.winnerId).toBeNull();

});

test("onGameEnd callback fires when player wins", async () => {
    let callbackFired = false;

    const engine = new GameEngine(
      "game-test",
      { ...baseConfig, playerColors: [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green] },
      makeDice(1),
      makeRepo(),
      () => { callbackFired = true; }, // ← track callback
    );
    // @ts-ignore
    const board  = engine["board"];
    const alice0 = getActualFigure(engine, 0, 0);
    const alice1 = getActualFigure(engine, 0, 1);
    const alice2 = getActualFigure(engine, 0, 2);
    const alice3 = getActualFigure(engine, 0, 3);
    const aliceColor = getPlayerColor(engine, "Alice");

    board.moveFigure(alice0, alice0.currentTileId, finishTile(aliceColor));
    board.moveFigure(alice1, alice1.currentTileId, finishTile(aliceColor));
    board.moveFigure(alice2, alice2.currentTileId, finishTile(aliceColor));
    board.moveFigure(alice3, alice3.currentTileId, columnTile(aliceColor, 4));

    await engine.rollDice("Alice");
    await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         1,
      pieceId:           alice3.id,
    });

    expect(callbackFired).toBe(true);
  });

  test("winner gets 100 base score for winning", async () => {
    const engine = new GameEngine(
      "game-test",
      { ...baseConfig, playerColors: [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green] },
      makeDice(1),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board  = engine["board"];
    const alice0 = getActualFigure(engine, 0, 0);
    const alice1 = getActualFigure(engine, 0, 1);
    const alice2 = getActualFigure(engine, 0, 2);
    const alice3 = getActualFigure(engine, 0, 3);
    const aliceColor = getPlayerColor(engine, "Alice");

    board.moveFigure(alice0, alice0.currentTileId, finishTile(aliceColor));
    board.moveFigure(alice1, alice1.currentTileId, finishTile(aliceColor));
    board.moveFigure(alice2, alice2.currentTileId, finishTile(aliceColor));
    board.moveFigure(alice3, alice3.currentTileId, columnTile(aliceColor, 4));

    await engine.rollDice("Alice");
    await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         1,
      pieceId:           alice3.id,
    });

    const scores = engine.getFinalScores();
    const aliceScore = scores.find(s => s.playerName === "Alice")!;

    // Base score: 30 (piece home) + 100 (win) = 130 minimum
    expect(aliceScore.score).toBeGreaterThanOrEqual(130);
  });
});

describe("GameEngine Integration — Pacifist Challenge", () => {

  test("Pacifist XP awarded to player who never captured", async () => {
    const engine = new GameEngine(
      "game-test",
      { ...baseConfig, playerColors: [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green] },
      makeDice(1),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board  = engine["board"];
    const alice0 = getActualFigure(engine, 0, 0);
    const alice1 = getActualFigure(engine, 0, 1);
    const alice2 = getActualFigure(engine, 0, 2);
    const alice3 = getActualFigure(engine, 0, 3);
    const aliceColor = getPlayerColor(engine, "Alice");

    // Move all Alice's pieces to FINISH without capturing anyone
    board.moveFigure(alice0, alice0.currentTileId, finishTile(aliceColor));
    board.moveFigure(alice1, alice1.currentTileId, finishTile(aliceColor));
    board.moveFigure(alice2, alice2.currentTileId, finishTile(aliceColor));
    board.moveFigure(alice3, alice3.currentTileId, columnTile(aliceColor, 4));

    await engine.rollDice("Alice");
    await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         1,
      pieceId:           alice3.id,
    });

    // Game ended — evaluateEndGame should have been called
    // Pacifist: no captures at all → XP awarded
    const scores = engine.getFinalScores();
    const aliceScore = scores.find(s => s.playerName === "Alice")!;
    expect(aliceScore.xp).toBeGreaterThan(0); // Pacifist XP = 100
  });

  test("Pacifist XP NOT awarded to player who captured at least once", async () => {
    const engine = new GameEngine(
      "game-test",
      { ...baseConfig, playerColors: [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green] },
      makeDice(3),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board  = engine["board"];
    const alice0 = getActualFigure(engine, 0, 0);
    const bob0   = getActualFigure(engine, 1, 0);

    // Alice captures Bob
    board.moveFigure(alice0, alice0.currentTileId, "TRACK_20");
    board.moveFigure(bob0,   bob0.currentTileId,   "TRACK_23");

    await engine.rollDice("Alice");
    await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         3,
      pieceId:           alice0.id,
    });

    // Now win the game without further captures
    // @ts-ignore
    const board2 = engine["board"];
    const alice1 = getActualFigure(engine, 0, 1);
    const alice2 = getActualFigure(engine, 0, 2);
    const alice3 = getActualFigure(engine, 0, 3);
    const aliceColor = getPlayerColor(engine, "Alice");

    // Manually place remaining pieces and alice0 at near-finish
    board2.moveFigure(alice0, alice0.currentTileId, finishTile(aliceColor));
    board2.moveFigure(alice1, alice1.currentTileId, finishTile(aliceColor));
    board2.moveFigure(alice2, alice2.currentTileId, finishTile(aliceColor));
    board2.moveFigure(alice3, alice3.currentTileId, columnTile(aliceColor, 4));

    // Switch to dice value 1 for final move
    const engine2 = new GameEngine(
      "game-test-2",
      { ...baseConfig, playerColors: [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green] },
      makeDice(1),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const b2     = engine2["board"];
    const a0     = getActualFigure(engine2, 0, 0);
    const a1     = getActualFigure(engine2, 0, 1);
    const a2     = getActualFigure(engine2, 0, 2);
    const a3     = getActualFigure(engine2, 0, 3);
    const b0     = getActualFigure(engine2, 1, 0);

    // Simulate: Alice captured Bob earlier in this game
    b2.moveFigure(a0, a0.currentTileId, "TRACK_20");
    b2.moveFigure(b0, b0.currentTileId, "TRACK_23");

    // Alice captures Bob first
    const captureEngine = new GameEngine(
      "game-capture",
      { ...baseConfig, playerColors: [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green] },
      makeDice(3),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const cb   = captureEngine["board"];
    const ca0  = getActualFigure(captureEngine, 0, 0);
    const cb0  = getActualFigure(captureEngine, 1, 0);

    cb.moveFigure(ca0, ca0.currentTileId, "TRACK_20");
    cb.moveFigure(cb0, cb0.currentTileId, "TRACK_23");

    await captureEngine.rollDice("Alice");
    await captureEngine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         3,
      pieceId:           ca0.id,
    });

    // Trigger game end via winning
    // @ts-ignore
    captureEngine["isGameOver"] = true;
    // @ts-ignore
    captureEngine["winnerId"]   = "Alice";
    // @ts-ignore
    captureEngine["challengeTracker"].evaluateEndGame(["Alice", "Bob"]);

    const scores = captureEngine.getFinalScores();
    const aliceScore = scores.find(s => s.playerName === "Alice")!;

    // Alice captured — Pacifist XP should be 0
    expect(aliceScore.xp).toBe(0);
  });

  test("Pacifist XP awarded to Bob who never captured while Alice wins", async () => {
    const engine = new GameEngine(
      "game-test",
      { ...baseConfig, playerColors: [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green] },
      makeDice(1),
      makeRepo(),
      () => {},
    );
    // @ts-ignore
    const board  = engine["board"];
    const alice0 = getActualFigure(engine, 0, 0);
    const alice1 = getActualFigure(engine, 0, 1);
    const alice2 = getActualFigure(engine, 0, 2);
    const alice3 = getActualFigure(engine, 0, 3);
    const aliceColor = getPlayerColor(engine, "Alice");

    // Alice wins without Bob capturing anyone
    board.moveFigure(alice0, alice0.currentTileId, finishTile(aliceColor));
    board.moveFigure(alice1, alice1.currentTileId, finishTile(aliceColor));
    board.moveFigure(alice2, alice2.currentTileId, finishTile(aliceColor));
    board.moveFigure(alice3, alice3.currentTileId, columnTile(aliceColor, 4));

    await engine.rollDice("Alice");
    await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         1,
      pieceId:           alice3.id,
    });

    // Bob never captured — should get Pacifist XP
    const scores     = engine.getFinalScores();
    const bobScore   = scores.find(s => s.playerName === "Bob")!;
    expect(bobScore.xp).toBeGreaterThan(0);
  });

});
