// core/__tests__/ChallengeTracker.test.ts

import { ChallengeTracker, MoveContext } from "../models/ChallengeTracker";
import { ScoreCalculator }               from "../models/ScoreCalculator";

const baseConfig = {
  noSafeSpace: false, friendlyFire: false,
  restrictedMovements: false, randomEvents: false,
};

const makeTracker = (players = ["Alice", "Bob", "Charlie"]) => {
  const calc    = new ScoreCalculator(baseConfig, players);
  const tracker = new ChallengeTracker(calc, players, 0);
  return { tracker, calc };
};

const makeContext = (overrides: Partial<MoveContext> = {}): MoveContext => ({
  movingPlayerName:   "Alice",
  capturedPlayerName: null,
  capturedFigureId:   null,
  figureReachedHome:  false,
  allFiguresHome:     false,
  enemyOneTileBehind: false,
  ...overrides,
});

describe("ChallengeTracker — Payback", () => {

  test("awards XP when player captures piece that captured theirs", () => {
    const { tracker, calc } = makeTracker();

    // Bob captures Alice's figure 0
    tracker.evaluate(makeContext({
      movingPlayerName:   "Bob",
      capturedPlayerName: "Alice",
      capturedFigureId:   0,
    }), ["Alice", "Bob", "Charlie"]);

    // Alice captures that same figure back
    tracker.evaluate(makeContext({
      movingPlayerName:   "Alice",
      capturedPlayerName: "Bob",
      capturedFigureId:   0,
    }), ["Alice", "Bob", "Charlie"]);

    expect(calc.getScore("Alice")?.xp).toBeGreaterThan(0);
  });

  test("does not award Payback if no prior capture on that figure", () => {
    const { tracker, calc } = makeTracker();

    tracker.evaluate(makeContext({
      movingPlayerName:   "Alice",
      capturedPlayerName: "Bob",
      capturedFigureId:   0,
    }), ["Alice", "Bob", "Charlie"]);

    expect(calc.getScore("Alice")?.xp).toBe(0);
  });
});

describe("ChallengeTracker — Risk Taker", () => {

  test("awards XP when enemy is one tile behind", () => {
    const { tracker, calc } = makeTracker();

    tracker.evaluate(makeContext({
      movingPlayerName:   "Alice",
      enemyOneTileBehind: true,
    }), ["Alice", "Bob", "Charlie"]);

    expect(calc.getScore("Alice")?.xp).toBeGreaterThan(0);
  });

  test("Risk Taker can be awarded multiple times", () => {
    const { tracker, calc } = makeTracker();

    tracker.evaluate(makeContext({
      movingPlayerName:   "Alice",
      enemyOneTileBehind: true,
    }), ["Alice", "Bob", "Charlie"]);

    tracker.evaluate(makeContext({
      movingPlayerName:   "Alice",
      enemyOneTileBehind: true,
    }), ["Alice", "Bob", "Charlie"]);

    // XP awarded twice
    expect(calc.getScore("Alice")?.xp).toBe(200);
  });
});

describe("ChallengeTracker — Aggressive", () => {

  test("awards XP when player captures from all other players", () => {
    const { tracker, calc } = makeTracker(["Alice", "Bob", "Charlie"]);

    // Alice captures from Bob
    tracker.evaluate(makeContext({
      movingPlayerName:   "Alice",
      capturedPlayerName: "Bob",
      capturedFigureId:   0,
    }), ["Alice", "Bob", "Charlie"]);

    expect(calc.getScore("Alice")?.xp).toBe(0); // not yet

    // Alice captures from Charlie — now has captured from all others
    tracker.evaluate(makeContext({
      movingPlayerName:   "Alice",
      capturedPlayerName: "Charlie",
      capturedFigureId:   1,
    }), ["Alice", "Bob", "Charlie"]);

    expect(calc.getScore("Alice")?.xp).toBeGreaterThan(0);
  });

  test("Aggressive not awarded if only captured from some players", () => {
    const { tracker, calc } = makeTracker(["Alice", "Bob", "Charlie"]);

    tracker.evaluate(makeContext({
      movingPlayerName:   "Alice",
      capturedPlayerName: "Bob",
      capturedFigureId:   0,
    }), ["Alice", "Bob", "Charlie"]);

    expect(calc.getScore("Alice")?.xp).toBe(0);
  });
});

describe("ChallengeTracker — Pacifist", () => {

  test("awards XP at game end if player never captured", () => {
    const { tracker, calc } = makeTracker();
    tracker.evaluateEndGame(["Alice", "Bob", "Charlie"]);
    expect(calc.getScore("Alice")?.xp).toBeGreaterThan(0);
  });

  test("does not award Pacifist if player captured someone", () => {
    const { tracker, calc } = makeTracker();

    tracker.evaluate(makeContext({
      movingPlayerName:   "Alice",
      capturedPlayerName: "Bob",
      capturedFigureId:   0,
    }), ["Alice", "Bob", "Charlie"]);

    tracker.evaluateEndGame(["Alice", "Bob", "Charlie"]);
    expect(calc.getScore("Alice")?.xp).toBe(0);
  });
});

describe("ChallengeTracker — Fastest Runner", () => {

  test("awards XP when player finishes all pieces before anyone else has one home", () => {
    const { tracker, calc } = makeTracker();

    tracker.evaluate(makeContext({
      movingPlayerName:  "Alice",
      figureReachedHome: true,
      allFiguresHome:    true,  // Alice finished all before anyone else scored
    }), ["Alice", "Bob", "Charlie"]);

    expect(calc.getScore("Alice")?.xp).toBeGreaterThan(0);
  });

  test("does not award Fastest Runner if another player already has a piece home", () => {
    const { tracker, calc } = makeTracker();

    // Bob gets a piece home first
    tracker.evaluate(makeContext({
      movingPlayerName:  "Bob",
      figureReachedHome: true,
      allFiguresHome:    false,
    }), ["Alice", "Bob", "Charlie"]);

    // Now Alice finishes all pieces — too late
    tracker.evaluate(makeContext({
      movingPlayerName:  "Alice",
      figureReachedHome: true,
      allFiguresHome:    true,
    }), ["Alice", "Bob", "Charlie"]);

    expect(calc.getScore("Alice")?.xp).toBe(0);
  });
});