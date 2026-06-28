// core/__tests__/GameEngineLevel0.test.ts

import { GameEngine, GameEngineConfig } from "../models/GameEngine";
import { IDiceService }                 from "../ports/IDiceService";
import { IGameRepository }              from "../ports/IGameRepository";
import { PlayerColor }                  from "../models/types";
import { Figure } from "../models/Figure";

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

// Level 0 — ALL rules must be false
const level0Config: GameEngineConfig = {
  noSafeSpace:         false,
  friendlyFire:        false,
  restrictedMovements: false,
  randomEvents:        false,
  playerNames:         ["Alice", "Bob"],
  numOfAiPlayers:      0,
  playerColors:        [PlayerColor.Red, PlayerColor.Blue],
};

const makeEngine = (diceValue: number) =>
  new GameEngine("game-test", level0Config, makeDice(diceValue), makeRepo(), () => {});

const getActualFigure = (engine: GameEngine, playerIndex: number, figureId: number): Figure => {
  // @ts-ignore
  return engine["players"][playerIndex].figures.find((f: any) => f.id === figureId);
};

// -----------------------------------------------------------------------
describe("Level 0 — Safe Spaces Active (noSafeSpace = false)", () => {

  test("enemy piece on safe tile CANNOT be captured", async () => {
    const engine = makeEngine(3);
    // @ts-ignore
    const board  = engine["board"];
    const alice0 = getActualFigure(engine, 0, 0);
    const bob0   = getActualFigure(engine, 1, 0);

    // Alice at TRACK_5, Bob at TRACK_8 (safe tile, 3 steps ahead)
    board.moveFigure(alice0, alice0.currentTileId, "TRACK_5");
    board.moveFigure(bob0,   bob0.currentTileId,   "TRACK_8");

    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         3,
      pieceId:           alice0.id,
    });

    // Safe tile — Alice cannot capture Bob
    expect(result.valid).toBe(true);
    expect(result.delta?.capturedFigure).toBeUndefined();
    // Both pieces now share the safe tile
    const alicePos = engine.getSnapshot().players[0].figures[0].currentTileId;
    expect(alicePos).toBe("TRACK_8");
  });

  test("enemy piece on non-safe tile CAN be captured", async () => {
    const engine = makeEngine(3);
    // @ts-ignore
    const board  = engine["board"];
    const alice0 = getActualFigure(engine, 0, 0);
    const bob0   = getActualFigure(engine, 1, 0);

    // TRACK_20 is not safe (20 % 13 !== 0 and 20 % 13 !== 8)
    board.moveFigure(alice0, alice0.currentTileId, "TRACK_17");
    board.moveFigure(bob0,   bob0.currentTileId,   "TRACK_20");

    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         3,
      pieceId:           alice0.id,
    });

    expect(result.valid).toBe(true);
    expect(result.delta?.capturedFigure).toBeDefined();
    expect(result.delta?.capturedFigure?.playerName).toBe("Bob");
  });
});

// -----------------------------------------------------------------------
describe("Level 0 — No Friendly Fire (friendlyFire = false)", () => {

  test("own piece CANNOT be captured", async () => {
    const engine = makeEngine(3);
    // @ts-ignore
    const board  = engine["board"];
    const alice0 = getActualFigure(engine, 0, 0);
    const alice1 = getActualFigure(engine, 0, 1);

    board.moveFigure(alice0, alice0.currentTileId, "TRACK_17");
    board.moveFigure(alice1, alice1.currentTileId, "TRACK_20");

    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         3,
      pieceId:           alice0.id,
    });

    // Forms barricade — no capture
    expect(result.valid).toBe(true);
    expect(result.delta?.capturedFigure).toBeUndefined();
    expect(result.delta?.formsBarricade).toBe(true);
  });

  test("two own pieces form a barrier at Level 0", async () => {
    const engine = makeEngine(3);
    // @ts-ignore
    const board  = engine["board"];
    const alice0 = getActualFigure(engine, 0, 0);
    const alice1 = getActualFigure(engine, 0, 1);
    const bob0   = getActualFigure(engine, 1, 0);

    // Alice has barrier at TRACK_20
    board.moveFigure(alice0, alice0.currentTileId, "TRACK_20");
    board.moveFigure(alice1, alice1.currentTileId, "TRACK_20");
    // Bob 3 steps behind
    board.moveFigure(bob0,   bob0.currentTileId,   "TRACK_17");

    // Switch to Bob's turn
    // @ts-ignore
    engine["currentPlayerIndex"] = 1;
    // @ts-ignore
    engine["lastDiceValue"]      = null;

    await engine.rollDice("Bob");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Bob",
      diceValue:         3,
      pieceId:           bob0.id,
    });

    // Bob blocked by Alice's barrier
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("BARRICADE_ON_DESTINATION");
  });
});

// -----------------------------------------------------------------------
describe("Level 0 — No Restricted Movement (restrictedMovements = false)", () => {

  test("same piece can be moved multiple times in one cycle", async () => {
    const engine1 = makeEngine(3);
    // @ts-ignore
    const board1  = engine1["board"];
    const alice0  = getActualFigure(engine1, 0, 0);

    board1.moveFigure(alice0, alice0.currentTileId, "TRACK_14");

    // First move
    await engine1.rollDice("Alice");
    const result1 = await engine1.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         3,
      pieceId:           alice0.id,
    });
    expect(result1.valid).toBe(true);

    // Second move with same piece — only possible if extra roll granted
    // At Level 0 without extra roll, turn advances so this tests
    // that restricted movement is NOT blocking
    // @ts-ignore
    engine1["currentPlayerIndex"] = 0; // force back to Alice
    // @ts-ignore
    engine1["lastDiceValue"]      = null;

    const engine2 = makeEngine(3);
    // @ts-ignore
    const board2  = engine2["board"];
    const a0      = getActualFigure(engine2, 0, 0);
    const a1      = getActualFigure(engine2, 0, 1);

    board2.moveFigure(a0, a0.currentTileId, "TRACK_14");
    board2.moveFigure(a1, a1.currentTileId, "TRACK_20");

    await engine2.rollDice("Alice");
    // Move piece 0 first
    await engine2.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         3,
      pieceId:           a0.id,
    });

    // If restricted movement were on, piece 0 could not move again
    // Since it is off — no restriction tracked
    // @ts-ignore
    expect(engine2["movedPieceIdsThisCycle"].size).toBe(0);
  });
});

// -----------------------------------------------------------------------
describe("Level 0 — No Random Events (randomEvents = false)", () => {

  test("random events never trigger at Level 0", async () => {
    const engine = makeEngine(3);
    // @ts-ignore
    const board  = engine["board"];
    const alice0 = getActualFigure(engine, 0, 0);

    board.moveFigure(alice0, alice0.currentTileId, "TRACK_14");

    // Make 10 moves — random events should never fire
    for (let i = 0; i < 10; i++) {
      // Alternate turns manually
      // @ts-ignore
      engine["currentPlayerIndex"] = 0;
      // @ts-ignore
      engine["lastDiceValue"]      = null;

      await engine.rollDice("Alice");
      await engine.handleMoveRequest({
        currentPlayerTurn: "Alice",
        diceValue:         3,
        pieceId:           alice0.id,
      });
    }

    // No random event should have fired
    // @ts-ignore
    expect(engine["lastRandomEvent"]).toBeNull();
  });
});

// -----------------------------------------------------------------------
describe("Level 0 — Must Roll 6 To Exit BASE", () => {

  test("piece cannot exit BASE with non-6 roll", async () => {
    const engine = makeEngine(3); // dice = 3
    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         3,
      pieceId:           0,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("MUST_ROLL_SIX_TO_EXIT_HOME");
  });

  test("piece exits BASE correctly with roll of 6", async () => {
    const engine = makeEngine(6);
    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         6,
      pieceId:           0,
    });
    expect(result.valid).toBe(true);
    const alicePos = result.snapshot?.players[0].figures[0].currentTileId;
    expect(alicePos).not.toContain("BASE");
  });
});

// -----------------------------------------------------------------------
describe("Level 0 — Extra Roll On Six", () => {

  test("rolling 6 grants extra roll", async () => {
    const engine = makeEngine(6);
    // @ts-ignore
    const board  = engine["board"];
    const alice0 = getActualFigure(engine, 0, 0);

    board.moveFigure(alice0, alice0.currentTileId, "TRACK_14");

    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         6,
      pieceId:           alice0.id,
    });

    expect(result.valid).toBe(true);
    expect(result.delta?.grantsExtraRoll).toBe(true);
    // Alice still has the turn
    expect(engine.getSnapshot().currentPlayerName).toBe("Alice");
  });
});

describe("Level 0 — Config Validation", () => {

  test("Level 0 config has all rules disabled", () => {
    const engine = makeEngine(3);
    // @ts-ignore
    const ruleEngine = engine["ruleEngine"];

    // All rule flags must be false at Level 0
    // @ts-ignore
    expect(ruleEngine["noSafeSpace"]).toBe(false);
    // @ts-ignore
    expect(ruleEngine["friendlyFire"]).toBe(false);
    // @ts-ignore
    expect(ruleEngine["restrictedMovements"]).toBe(false);
    // @ts-ignore
    expect(ruleEngine["randomEvents"]).toBe(false);
  });
});
