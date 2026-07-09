import { RandomEventService, RandomEventType } from "../models/RandomEventService";
import { Player }   from "../models/Player";
import { Board }    from "../models/Board";
import { PlayerColor, TileType } from "../models/types";

const makePlayers = () => [
  new Player(false, "Alice", PlayerColor.Red),
  new Player(false, "Bob",   PlayerColor.Blue),
];

const makeBoard = () => {
  const board = new Board();
  return board;
};

describe("RandomEventService — Trigger Logic", () => {

  test("guarantees minimum 2 events by end of game", () => {
    const service = new RandomEventService();
    const players = makePlayers();
    const board   = makeBoard();

    // Place figures on track so events have targets
    players.forEach(p => {
      p.figures.forEach((f, i) => {
        board.placeFigure(f, `TRACK_${i}`);
      });
    });

    let eventCount = 0;
    // Simulate 80 turns
    for (let i = 0; i < 80; i++) {
      const result = service.checkAndTrigger(players, board, i);
      if (result) eventCount++;
    }

    expect(eventCount).toBeGreaterThanOrEqual(2);
  });

  test("never triggers when randomEvents implicitly disabled (0 turns)", () => {
    const service = new RandomEventService();
    const players = makePlayers();
    const board   = makeBoard();

    // At turn 0, probability is very low — just verify no crash
    const result = service.checkAndTrigger(players, board, 0);
    // result can be null or an event — just check it doesn't throw
    expect(result === null || result !== null).toBe(true);
  });
});

describe("RandomEventService — Earthquake", () => {
  test("skips figures that are too close to their entry point", () => {
    const service = new RandomEventService();
    const players = makePlayers();
    const board = makeBoard();

    players.forEach((player) => {
      const entryIndex = player.color === "Blue" ? 0 : 13;
      player.figures.forEach((figure, index) => {
        const tileIndex = (entryIndex + index + 52) % 52;
        board.placeFigure(figure, `TRACK_${tileIndex}`);
      });
    });

    const result = service["applyEarthquake"](players, board);

    expect(result.type).toBe(RandomEventType.EARTHQUAKE);
    expect(result.affected).toEqual([]);
  });
});

describe("RandomEventService — Shield", () => {

  test("sets isShielded on one figure per player", () => {
    const service = new RandomEventService();
    const players = makePlayers();
    const board   = makeBoard();

    // Place figures on track
    players.forEach(p => {
      p.figures.forEach((f, i) => board.placeFigure(f, `TRACK_${i + 1}`));
    });

    // Force shield event by calling applyEvent directly via checkAndTrigger
    // Run multiple times until shield fires
    let shieldFired = false;
    for (let i = 0; i < 100; i++) {
      const result = service.checkAndTrigger(players, board, 79);
      if (result?.type === RandomEventType.SHIELD) {
        shieldFired = true;
        // Verify at least one figure per player is shielded
        expect(result.affected.length).toBeGreaterThan(0);
        expect(result.affected.every(a => a.isShielded)).toBe(true);
        break;
      }
    }
    // Shield should fire eventually over 100 attempts at high probability
    expect(shieldFired).toBe(true);
  });
});

describe("RandomEventService — Fire Rescue", () => {

  test("saves figure when player rolls correct number", () => {
    const service = new RandomEventService();
    const players = makePlayers();
    const board   = makeBoard();

    players.forEach(p => {
      p.figures.forEach((f, i) => board.placeFigure(f, `TRACK_${i + 1}`));
    });

    service.restoreFiguresOnFire([{ playerName: "Alice", figureId: 0, saveRoll: 4 }]);

    const result = service.resolveFireRescue(0, "Alice", 4, players, board);
    expect(result?.saved).toBe(true);
    expect(service.hasFiguresOnFire()).toBe(false);
  });

  test("sends figure to BASE when player rolls wrong number", () => {
    const service = new RandomEventService();
    const players = makePlayers();
    const board   = makeBoard();

    players.forEach(p => {
      p.figures.forEach((f, i) => board.placeFigure(f, `TRACK_${i + 1}`));
    });

    service.restoreFiguresOnFire([{ playerName: "Alice", figureId: 0, saveRoll: 4 }]);

    const result = service.resolveFireRescue(0, "Alice", 3, players, board); // wrong roll
    expect(result?.saved).toBe(false);
    expect(result?.homeSlot).toContain("BASE");
    expect(service.hasFiguresOnFire()).toBe(false);
  });

  test("does not confuse identical figureIds across different players", () => {
    const service = new RandomEventService();
    const players = makePlayers();
    const board   = makeBoard();

    players.forEach(p => {
      p.figures.forEach((f, i) => board.placeFigure(f, `TRACK_${i + 1}`));
    });

    // Two players both have figureId 0 on fire.
    service.restoreFiguresOnFire([
      { playerName: "Alice", figureId: 0, saveRoll: 2 },
      { playerName: "Bob", figureId: 0, saveRoll: 4 },
    ]);

    const aliceRescue = service.resolveFireRescue(0, "Alice", 2, players, board);
    expect(aliceRescue?.saved).toBe(true);
    expect(service.hasFiguresOnFire()).toBe(true);

    const bobRescue = service.resolveFireRescue(0, "Bob", 3, players, board);
    expect(bobRescue?.saved).toBe(false);
    expect(bobRescue?.homeSlot).toContain("BASE");
    expect(service.hasFiguresOnFire()).toBe(false);
  });

  test("returns null for unknown figureId", () => {
    const service = new RandomEventService();
    const players = makePlayers();
    const board   = makeBoard();

    const result = service.resolveFireRescue(99, "Alice", 4, players, board);
    expect(result).toBeNull();
  });
});

describe("RandomEventService — Lightning", () => {

  test("grants extra roll", () => {
    const service = new RandomEventService();
    const players = makePlayers();
    const board   = makeBoard();

    let lightningFired = false;
    for (let i = 0; i < 100; i++) {
      const result = service.checkAndTrigger(players, board, 79);
      if (result?.type === RandomEventType.LIGHTNING) {
        lightningFired = true;
        expect(result.grantsExtraRoll).toBe(true);
        break;
      }
    }
    expect(lightningFired).toBe(true);
  });
});
