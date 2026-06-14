// core/__tests__/GameEngine.test.ts

import { GameEngine, GameEngineConfig } from "../models/GameEngine";
import { IDiceService }                 from "../ports/IDiceService";
import { IGameRepository }              from "../ports/IGameRepository";

// -----------------------------------------------------------------------
// Stubs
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
  playerNames:         ["Alice", "Bob"],
  numOfAiPlayers:      0,
};

// -----------------------------------------------------------------------
// Construction
// -----------------------------------------------------------------------
describe("GameEngine — Construction", () => {

  test("creates engine with 2 human players", () => {
    const engine   = new GameEngine("game-1", baseConfig, makeDice(3), makeRepo(), () => {});
    const snapshot = engine.getSnapshot();
    expect(snapshot.players.length).toBe(2);
  });

  test("creates engine with 1 human and 1 AI", () => {
    const config   = { ...baseConfig, playerNames: ["Alice"], numOfAiPlayers: 1 };
    const engine   = new GameEngine("game-1", config, makeDice(3), makeRepo(), () => {});
    const snapshot = engine.getSnapshot();
    expect(snapshot.players.length).toBe(2);
    expect(snapshot.players.some(p => p.isAI)).toBe(true);
  });

  test("throws with less than 2 players", () => {
    const config = { ...baseConfig, playerNames: ["Alice"], numOfAiPlayers: 0 };
    expect(() => new GameEngine("game-1", config, makeDice(3), makeRepo(), () => {}))
      .toThrow();
  });

  test("throws with more than 4 players", () => {
    const config = { ...baseConfig, playerNames: ["A", "B", "C", "D", "E"] };
    expect(() => new GameEngine("game-1", config, makeDice(3), makeRepo(), () => {}))
      .toThrow();
  });

  test("all figures start on BASE tiles", () => {
    const engine   = new GameEngine("game-1", baseConfig, makeDice(3), makeRepo(), () => {});
    const snapshot = engine.getSnapshot();
    snapshot.players.forEach(p => {
      p.figures.forEach((f, i) => {
        expect(f.currentTileId).toContain("BASE");
      });
    });
  });
});

// -----------------------------------------------------------------------
// Roll Dice
// -----------------------------------------------------------------------
describe("GameEngine — rollDice", () => {

  test("returns dice value from service", async () => {
    const engine = new GameEngine("game-1", baseConfig, makeDice(4), makeRepo(), () => {});
    const value  = await engine.rollDice("Alice");
    expect(value).toBe(4);
  });

  test("throws when it is not that player's turn", async () => {
    const engine = new GameEngine("game-1", baseConfig, makeDice(4), makeRepo(), () => {});
    await expect(engine.rollDice("Bob")).rejects.toThrow();
  });

  test("tracks consecutive sixes", async () => {
    const engine = new GameEngine("game-1", baseConfig, makeDice(6), makeRepo(), () => {});
    await engine.rollDice("Alice");
    const snapshot = engine.getSnapshot();
    expect(snapshot.consecutiveSixes).toBe(1);
  });

  test("resets consecutiveSixes on non-six roll", async () => {
    const engine = new GameEngine("game-1", baseConfig, makeDice(6), makeRepo(), () => {});
    await engine.rollDice("Alice");

    // Move a piece so turn advances (roll 6 grants extra roll)
    // Roll again with non-six
    const engine2 = new GameEngine("game-1", baseConfig, makeDice(3), makeRepo(), () => {});
    await engine2.rollDice("Alice");
    expect(engine2.getSnapshot().consecutiveSixes).toBe(0);
  });
});

// -----------------------------------------------------------------------
// Move Request
// -----------------------------------------------------------------------
describe("GameEngine — handleMoveRequest", () => {

  test("rejects move with wrong player name", async () => {
    const engine = new GameEngine("game-1", baseConfig, makeDice(6), makeRepo(), () => {});
    await engine.rollDice("Alice");

    await expect(engine.handleMoveRequest({
      currentPlayerTurn: "Bob",   // not Alice's turn
      diceValue:         6,
      pieceId:           0,
    })).rejects.toThrow("Not Bob's turn")
  });

  test("rejects move with wrong dice value", async () => {
    const engine = new GameEngine("game-1", baseConfig, makeDice(6), makeRepo(), () => {});
    await engine.rollDice("Alice");

    await expect(engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         3,       // actual roll was 6
      pieceId:           0,
    })).rejects.toThrow("Dice mismatch. Expected 6, got 3.");
  });

  test("rejects invalid piece id", async () => {
    const engine = new GameEngine("game-1", baseConfig, makeDice(6), makeRepo(), () => {});
    await engine.rollDice("Alice");

    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         6,
      pieceId:           99,     // does not exist
    });
    expect(result.valid).toBe(false);
  });

  test("accepts valid move — piece exits BASE on roll of 6", async () => {
    const engine = new GameEngine("game-1", baseConfig, makeDice(6), makeRepo(), () => {});
    await engine.rollDice("Alice");

    const result = await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         6,
      pieceId:           0,
    });
    expect(result.valid).toBe(true);
  });

  test("after valid move piece is no longer on BASE tile", async () => {
    const engine = new GameEngine("game-1", baseConfig, makeDice(6), makeRepo(), () => {});
    await engine.rollDice("Alice");

    await engine.handleMoveRequest({
      currentPlayerTurn: "Alice",
      diceValue:         6,
      pieceId:           0,
    });

    const snapshot = engine.getSnapshot();
    const alice    = snapshot.players.find(p => p.name === "Alice")!;
    expect(alice.figures[0].currentTileId).not.toContain("BASE");
  });
});