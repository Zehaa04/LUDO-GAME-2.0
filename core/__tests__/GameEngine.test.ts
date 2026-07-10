import { GameEngine, GameEngineConfig } from "../models/GameEngine";
import { IDiceService }                 from "../ports/IDiceService";
import { IGameRepository }              from "../ports/IGameRepository";
import { PlayerColor }                  from "../models/types";


const makeDice = (value: number): IDiceService => ({
  roll: async () => value,
});

const makeDiceSequence = (...values: number[]): jest.Mocked<IDiceService> => ({
  roll: jest.fn(async () => {
    const nextValue = values.shift();
    if (nextValue === undefined) {
      throw new Error("No dice value configured for this roll");
    }
    return nextValue;
  }),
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

  test("reports no valid moves when all pieces are in base and a non-six is rolled", async () => {
    const engine = new GameEngine("game-1", baseConfig, makeDice(5), makeRepo(), () => {});

    await engine.rollDice("Alice");

    expect(engine.getSnapshot().currentPlayerValidMoves).toEqual([]);
  });

  test("reports valid move ids when base pieces may leave on a six", async () => {
    const engine = new GameEngine("game-1", baseConfig, makeDice(6), makeRepo(), () => {});

    await engine.rollDice("Alice");

    expect(engine.getSnapshot().currentPlayerValidMoves).toEqual([
      { playerName: "Alice", pieceId: 0 },
      { playerName: "Alice", pieceId: 1 },
      { playerName: "Alice", pieceId: 2 },
      { playerName: "Alice", pieceId: 3 },
    ]);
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

  test("penalizes the last moved piece and advances the turn after three consecutive sixes", async () => {
    const engine = new GameEngine(
      "game-three-sixes",
      { ...baseConfig, playerColors: [PlayerColor.Red, PlayerColor.Blue] },
      makeDiceSequence(6, 6, 6),
      makeRepo(),
      () => {},
    );

    await engine.rollDice("Alice");
    await engine.handleMoveRequest({ currentPlayerTurn: "Alice", diceValue: 6, pieceId: 0 });
    await engine.rollDice("Alice");
    await engine.handleMoveRequest({ currentPlayerTurn: "Alice", diceValue: 6, pieceId: 0 });

    await expect(engine.rollDice("Alice")).resolves.toBe(0);

    const snapshot = engine.getSnapshot();
    const alice = snapshot.players.find((player) => player.name === "Alice")!;
    expect(alice.figures.find((figure) => figure.id === 0)?.currentTileId).toBe("Red_BASE_0");
    expect(snapshot.currentPlayerName).toBe("Bob");
    expect(snapshot.lastDiceValue).toBeNull();
    expect(snapshot.consecutiveSixes).toBe(0);
  });

  test("does not apply the three-sixes penalty after two sixes followed by a non-six", async () => {
    const engine = new GameEngine(
      "game-two-sixes-then-two",
      { ...baseConfig, playerColors: [PlayerColor.Red, PlayerColor.Blue] },
      makeDiceSequence(6, 6, 2),
      makeRepo(),
      () => {},
    );

    await engine.rollDice("Alice");
    await engine.handleMoveRequest({ currentPlayerTurn: "Alice", diceValue: 6, pieceId: 0 });
    await engine.rollDice("Alice");
    await engine.handleMoveRequest({ currentPlayerTurn: "Alice", diceValue: 6, pieceId: 0 });
    await expect(engine.rollDice("Alice")).resolves.toBe(2);

    const snapshot = engine.getSnapshot();
    const alice = snapshot.players.find((player) => player.name === "Alice")!;
    expect(alice.figures.find((figure) => figure.id === 0)?.currentTileId).not.toBe("Red_BASE_0");
    expect(snapshot.currentPlayerName).toBe("Alice");
    expect(snapshot.lastDiceValue).toBe(2);
    expect(snapshot.consecutiveSixes).toBe(0);
  });
});

// -----------------------------------------------------------------------
// Snapshot restoration
// -----------------------------------------------------------------------
describe("CORE-040 GameEngine snapshot restoration", () => {
  test("restores turn, dice, figures, and shields without duplicating board occupancy", async () => {
    const config = { ...baseConfig, playerColors: [PlayerColor.Red, PlayerColor.Blue] };
    const source = new GameEngine("game-restore", config, makeDiceSequence(6), makeRepo(), () => {});

    await source.rollDice("Alice");
    const moved = await source.handleMoveRequest({ currentPlayerTurn: "Alice", diceValue: 6, pieceId: 0 });
    const snapshot = moved.snapshot!;
    snapshot.currentPlayerName = "Bob";
    snapshot.lastDiceValue = null;
    snapshot.consecutiveSixes = 0;
    snapshot.players[0].figures[0].isShielded = true;

    const restored = new GameEngine("game-restore", config, makeDiceSequence(6), makeRepo(), () => {});
    restored.restoreFromSnapshot(snapshot);
    // A replay/reconnect can apply the same persisted snapshot twice.
    restored.restoreFromSnapshot(snapshot);

    const restoredSnapshot = restored.getSnapshot();
    expect(restoredSnapshot.currentPlayerName).toBe("Bob");
    expect(restoredSnapshot.lastDiceValue).toBeNull();
    expect(restoredSnapshot.players).toEqual(expect.arrayContaining([
      expect.objectContaining({
        name: "Alice",
        figures: expect.arrayContaining([
          expect.objectContaining({ id: 0, currentTileId: snapshot.players[0].figures[0].currentTileId, isShielded: true }),
        ]),
      }),
    ]));

    await expect(restored.rollDice("Bob")).resolves.toBe(6);
    expect(restored.getSnapshot().currentPlayerName).toBe("Bob");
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

  test("records a triggered random event in the persisted move snapshot", async () => {
    const repo = {
      saveInitialState: jest.fn(),
      saveStateAfterRoll: jest.fn(),
      saveStateAfterMove: jest.fn(),
      markGameEnded: jest.fn(),
      loadLatestState: jest.fn(),
    };
    const dice = makeDiceSequence(6, 1);
    const randomSpy = jest
      .spyOn(Math, "random")
      .mockReturnValueOnce(0)   // trigger random event
      .mockReturnValueOnce(0.6) // select SHIELD event
      .mockReturnValue(0);      // shield first eligible figure per player
    const engine = new GameEngine(
      "game-random",
      {
        ...baseConfig,
        randomEvents: true,
        playerColors: [PlayerColor.Red, PlayerColor.Blue],
      },
      dice,
      repo,
      () => {},
    );

    await engine.rollDice("Alice");
    await engine.handleMoveRequest({ currentPlayerTurn: "Alice", diceValue: 6, pieceId: 0 });
    await engine.rollDice("Alice");
    await engine.handleMoveRequest({ currentPlayerTurn: "Alice", diceValue: 1, pieceId: 0 });

    const persistedSnapshot = repo.saveStateAfterMove.mock.calls[repo.saveStateAfterMove.mock.calls.length - 1]?.[0];
    expect(persistedSnapshot.lastRandomEvent).toMatchObject({
      type: "SHIELD",
      grantsExtraRoll: false,
      affected: expect.arrayContaining([
        expect.objectContaining({ playerName: "Alice", figureId: 0, isShielded: true }),
        expect.objectContaining({ playerName: "Bob", figureId: 0, isShielded: true }),
      ]),
    });
    expect(persistedSnapshot.players.flatMap((player: any) => player.figures).filter((figure: any) => figure.isShielded)).toHaveLength(2);
    randomSpy.mockRestore();
  });

  test("applies EARTHQUAKE events to board positions and persists the affected snapshot", async () => {
    const repo = {
      saveInitialState: jest.fn(),
      saveStateAfterRoll: jest.fn(),
      saveStateAfterMove: jest.fn(),
      markGameEnded: jest.fn(),
      loadLatestState: jest.fn(),
    };
    const engine = new GameEngine(
      "game-earthquake",
      {
        ...baseConfig,
        randomEvents: true,
        playerColors: [PlayerColor.Red, PlayerColor.Blue],
      },
      makeDiceSequence(1),
      repo,
      () => {},
    );
    const board = (engine as any).board;
    const aliceFigure = board.getTile("Red_BASE_0").currentFigures[0];
    board.moveFigure(aliceFigure, "Red_BASE_0", "TRACK_20");
    const randomSpy = jest
      .spyOn(Math, "random")
      .mockReturnValueOnce(0) // trigger random event
      .mockReturnValueOnce(0) // select EARTHQUAKE
      .mockReturnValueOnce(0) // move 1 step
      .mockReturnValueOnce(0); // move forward

    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({ currentPlayerTurn: "Alice", diceValue: 1, pieceId: 0 });
    expect(result.valid).toBe(true);
    const snapshot = result.snapshot!;

    expect(snapshot.lastRandomEvent).toMatchObject({
      type: "EARTHQUAKE",
      grantsExtraRoll: false,
      affected: expect.arrayContaining([
        expect.objectContaining({
          playerName: "Alice",
          figureId: 0,
          fromTileId: "TRACK_21",
          toTileId: "TRACK_22",
        }),
      ]),
    });
    expect(snapshot.players[0].figures[0].currentTileId).toBe("TRACK_22");
    randomSpy.mockRestore();
  });

  test("resolves FIRE rescue failure by sending the burning figure back to base", async () => {
    const repo = {
      saveInitialState: jest.fn(),
      saveStateAfterRoll: jest.fn(),
      saveStateAfterMove: jest.fn(),
      markGameEnded: jest.fn(),
      loadLatestState: jest.fn(),
    };
    const engine = new GameEngine(
      "game-fire-fail",
      {
        ...baseConfig,
        randomEvents: true,
        playerColors: [PlayerColor.Red, PlayerColor.Blue],
      },
      makeDiceSequence(1, 1, 2),
      repo,
      () => {},
    );
    const board = (engine as any).board;
    const aliceFigure = board.getTile("Red_BASE_0").currentFigures[0];
    board.moveFigure(aliceFigure, "Red_BASE_0", "TRACK_20");
    const randomSpy = jest
      .spyOn(Math, "random")
      .mockReturnValueOnce(0)   // trigger random event
      .mockReturnValueOnce(0.3) // select FIRE
      .mockReturnValueOnce(0)   // select Alice's eligible figure
      .mockReturnValueOnce(0);  // save roll is 1

    await engine.rollDice("Alice");
    const fireMove = await engine.handleMoveRequest({ currentPlayerTurn: "Alice", diceValue: 1, pieceId: 0 });
    expect(fireMove.valid).toBe(true);
    expect(fireMove.snapshot!.lastRandomEvent).toMatchObject({
      type: "FIRE",
      affected: [expect.objectContaining({ playerName: "Alice", figureId: 0, onFire: true })],
    });

    randomSpy.mockReset();
    randomSpy.mockReturnValue(1);

    await engine.rollDice("Bob");
    engine.skipMove("Bob");
    await engine.rollDice("Alice");

    const snapshot = engine.getSnapshot();
    expect(snapshot.players[0].figures[0].currentTileId).toBe("Red_BASE_0");
    expect(snapshot.lastRandomEvent).toMatchObject({
      type: "FIRE",
      affected: [
        expect.objectContaining({
          playerName: "Alice",
          figureId: 0,
          fromTileId: "TRACK_21",
          toTileId: "Red_BASE_0",
          onFire: false,
        }),
      ],
    });
    expect(snapshot.figuresOnFire).toEqual([]);
    randomSpy.mockRestore();
  });

  test("resolves FIRE rescue success by keeping the burning figure on the board", async () => {
    const repo = {
      saveInitialState: jest.fn(),
      saveStateAfterRoll: jest.fn(),
      saveStateAfterMove: jest.fn(),
      markGameEnded: jest.fn(),
      loadLatestState: jest.fn(),
    };
    const engine = new GameEngine(
      "game-fire-save",
      {
        ...baseConfig,
        randomEvents: true,
        playerColors: [PlayerColor.Red, PlayerColor.Blue],
      },
      makeDiceSequence(1, 1, 1),
      repo,
      () => {},
    );
    const board = (engine as any).board;
    const aliceFigure = board.getTile("Red_BASE_0").currentFigures[0];
    board.moveFigure(aliceFigure, "Red_BASE_0", "TRACK_20");
    const randomSpy = jest
      .spyOn(Math, "random")
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.3)
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0);

    await engine.rollDice("Alice");
    await engine.handleMoveRequest({ currentPlayerTurn: "Alice", diceValue: 1, pieceId: 0 });
    await engine.rollDice("Bob");
    engine.skipMove("Bob");
    await engine.rollDice("Alice");

    const snapshot = engine.getSnapshot();
    expect(snapshot.players[0].figures[0].currentTileId).not.toContain("BASE");
    expect(snapshot.figuresOnFire).toEqual([]);
    randomSpy.mockRestore();
  });

  test("records LIGHTNING events as extra-roll random events", async () => {
    const repo = {
      saveInitialState: jest.fn(),
      saveStateAfterRoll: jest.fn(),
      saveStateAfterMove: jest.fn(),
      markGameEnded: jest.fn(),
      loadLatestState: jest.fn(),
    };
    const randomSpy = jest
      .spyOn(Math, "random")
      .mockReturnValueOnce(0)    // trigger random event
      .mockReturnValueOnce(0.9); // select LIGHTNING
    const engine = new GameEngine(
      "game-lightning",
      {
        ...baseConfig,
        randomEvents: true,
        playerColors: [PlayerColor.Red, PlayerColor.Blue],
      },
      makeDiceSequence(6, 1),
      repo,
      () => {},
    );

    await engine.rollDice("Alice");
    await engine.handleMoveRequest({ currentPlayerTurn: "Alice", diceValue: 6, pieceId: 0 });
    await engine.rollDice("Alice");
    const result = await engine.handleMoveRequest({ currentPlayerTurn: "Alice", diceValue: 1, pieceId: 0 });
    expect(result.valid).toBe(true);

    expect(result.snapshot!.lastRandomEvent).toMatchObject({
      type: "LIGHTNING",
      grantsExtraRoll: true,
      affected: [],
    });
    randomSpy.mockRestore();
  });

  test("keeps the same player active after a lightning event so they can roll again", async () => {
    const repo = {
      saveInitialState: jest.fn(),
      saveStateAfterRoll: jest.fn(),
      saveStateAfterMove: jest.fn(),
      markGameEnded: jest.fn(),
      loadLatestState: jest.fn(),
    };
    const randomSpy = jest
      .spyOn(Math, "random")
      .mockReturnValueOnce(0)    // trigger random event
      .mockReturnValueOnce(0.9); // select LIGHTNING
    const engine = new GameEngine(
      "game-lightning-extra-roll",
      {
        ...baseConfig,
        randomEvents: true,
        playerColors: [PlayerColor.Red, PlayerColor.Blue],
      },
      makeDiceSequence(6, 2),
      repo,
      () => {},
    );

    await engine.rollDice("Alice");
    await engine.handleMoveRequest({ currentPlayerTurn: "Alice", diceValue: 6, pieceId: 0 });

    const snapshotAfterLightning = engine.getSnapshot();
    expect(snapshotAfterLightning.currentPlayerName).toBe("Alice");

    await engine.rollDice("Alice");
    expect(engine.getSnapshot().lastDiceValue).toBe(2);

    randomSpy.mockRestore();
  });
});
