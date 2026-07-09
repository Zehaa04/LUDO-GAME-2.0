import { RandomEventService, RandomEventType } from "../models/RandomEventService";
import { Player }   from "../models/Player";
import { Board }    from "../models/Board";
import { PlayerColor, TileType } from "../models/types";

const mockRandomValues = (...values: number[]) => {
  let index = 0;
  return jest.spyOn(Math, "random").mockImplementation(() => values[index++] ?? values[values.length - 1] ?? 0);
};

afterEach(() => {
  jest.restoreAllMocks();
});

const makePlayers = () => [
  new Player(false, "Alice", PlayerColor.Red),
  new Player(false, "Bob",   PlayerColor.Blue),
];

const makeBoard = () => {
  const board = new Board();
  return board;
};

describe("RandomEventService — Trigger Logic", () => {
  test("does not trigger when the random threshold is not met", () => {
    const service = new RandomEventService();
    const players = makePlayers();
    const board   = makeBoard();

    mockRandomValues(0.99);

    expect(service.checkAndTrigger(players, board, 79)).toBeNull();
  });

  test("does not trigger after reaching the maximum event count", () => {
    const service = new RandomEventService();
    const players = makePlayers();
    const board   = makeBoard();

    // Each pair forces a trigger and then selects LIGHTNING, which needs no
    // additional random values. The sixth call must stop before reading random.
    const random = mockRandomValues(0, 0.99, 0, 0.99, 0, 0.99, 0, 0.99, 0, 0.99, 0);

    for (let index = 0; index < 5; index++) {
      expect(service.checkAndTrigger(players, board, 79)?.type).toBe(RandomEventType.LIGHTNING);
    }

    const callsBeforeLimitCheck = random.mock.calls.length;
    expect(service.checkAndTrigger(players, board, 79)).toBeNull();
    expect(random).toHaveBeenCalledTimes(callsBeforeLimitCheck);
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

    // Trigger at turn 79, select SHIELD (index 2), then select the first
    // eligible figure for each player.
    mockRandomValues(0, 0.5, 0, 0);

    const result = service.checkAndTrigger(players, board, 79);

    expect(result?.type).toBe(RandomEventType.SHIELD);
    expect(result?.affected.length).toBeGreaterThan(0);
    expect(result?.affected.every((affected) => affected.isShielded)).toBe(true);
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

    // Trigger at turn 79 and select LIGHTNING (index 3).
    mockRandomValues(0, 0.99);

    const result = service.checkAndTrigger(players, board, 79);

    expect(result?.type).toBe(RandomEventType.LIGHTNING);
    expect(result?.grantsExtraRoll).toBe(true);
  });
});
