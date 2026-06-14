// core/__tests__/ScoreCalculator.test.ts

import { ScoreCalculator } from "../models/ScoreCalculator";

describe("ScoreCalculator — Basic Rules (no multiplier)", () => {

  const baseConfig = {
    noSafeSpace: false, friendlyFire: false,
    restrictedMovements: false, randomEvents: false,
  };

  test("starts with zero score and xp", () => {
    const calc = new ScoreCalculator(baseConfig, ["Alice", "Bob"]);
    expect(calc.getScore("Alice")?.score).toBe(0);
    expect(calc.getScore("Alice")?.xp).toBe(0);
  });

  test("adds 30 points for bringing piece home", () => {
    const calc = new ScoreCalculator(baseConfig, ["Alice"]);
    calc.recordMoveScore("Alice", { capturedEnemy: false, broughtPieceHome: true, wonGame: false });
    expect(calc.getScore("Alice")?.score).toBe(30);
  });

  test("adds 50 points for capturing enemy", () => {
    const calc = new ScoreCalculator(baseConfig, ["Alice"]);
    calc.recordMoveScore("Alice", { capturedEnemy: true, broughtPieceHome: false, wonGame: false });
    expect(calc.getScore("Alice")?.score).toBe(50);
  });

  test("adds 100 points for winning", () => {
    const calc = new ScoreCalculator(baseConfig, ["Alice"]);
    calc.recordMoveScore("Alice", { capturedEnemy: false, broughtPieceHome: false, wonGame: true });
    expect(calc.getScore("Alice")?.score).toBe(100);
  });

  test("stacks score across multiple events", () => {
    const calc = new ScoreCalculator(baseConfig, ["Alice"]);
    calc.recordMoveScore("Alice", { capturedEnemy: true, broughtPieceHome: true, wonGame: false });
    expect(calc.getScore("Alice")?.score).toBe(80); // 50 + 30
  });
});

describe("ScoreCalculator — With Rules Multiplier", () => {

  test("increments score per enabled rule — 2 rules enabled", () => {
    const config = {
      noSafeSpace: true, friendlyFire: true,
      restrictedMovements: false, randomEvents: false,
    };
    const calc = new ScoreCalculator(config, ["Alice"]);
    calc.recordMoveScore("Alice", { capturedEnemy: true, broughtPieceHome: false, wonGame: false });
    // multiplier = 2, capture = 50 + (30 * 2) = 110
    expect(calc.getScore("Alice")?.score).toBe(110);
  });

  test("all 4 rules enabled — maximum multiplier", () => {
    const config = {
      noSafeSpace: true, friendlyFire: true,
      restrictedMovements: true, randomEvents: true,
    };
    const calc = new ScoreCalculator(config, ["Alice"]);
    calc.recordMoveScore("Alice", { capturedEnemy: false, broughtPieceHome: true, wonGame: false });
    // multiplier = 4, home = 30 + (20 * 4) = 110
    expect(calc.getScore("Alice")?.score).toBe(110);
  });

  test("addXp correctly adds to player xp", () => {
    const calc = new ScoreCalculator(baseConfig, ["Alice"]);
    calc.addXp("Alice", 100);
    expect(calc.getScore("Alice")?.xp).toBe(100);
  });

  test("getFinalScores returns all players", () => {
    const calc    = new ScoreCalculator(baseConfig, ["Alice", "Bob"]);
    const scores  = calc.getFinalScores();
    expect(scores.length).toBe(2);
    expect(scores.map(s => s.playerName)).toContain("Alice");
    expect(scores.map(s => s.playerName)).toContain("Bob");
  });

  test("unknown player name returns null", () => {
    const calc = new ScoreCalculator(baseConfig, ["Alice"]);
    expect(calc.getScore("Unknown")).toBeNull();
  });

  const baseConfig = {
    noSafeSpace: false, friendlyFire: false,
    restrictedMovements: false, randomEvents: false,
  };
});