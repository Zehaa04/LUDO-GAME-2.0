import { SimpleBot } from "@core/bot/SimpleBot";
import { PlayerColor } from "@core/models/types";
import { BotService } from "../src/application/services/BotService";

jest.mock("@core/bot/SimpleBot", () => ({
  SimpleBot: {
    createForGame: jest.fn(),
  },
}));

const humanSnapshot = {
  gameId: "game-1",
  currentPlayerName: "Alice",
  lastDiceValue: null,
  consecutiveSixes: 0,
  isGameOver: false,
  winnerId: null,
  players: [],
};

const botSnapshot = {
  ...humanSnapshot,
  currentPlayerName: "AI_1",
  players: [
    {
      name: "AI_1",
      color: PlayerColor.Red,
      isAI: true,
      figures: [{ id: 0, currentTileId: "Red_BASE_0", state: "BASE", isShielded: false }],
    },
  ],
};

const eventRepository = {
  saveEvent: jest.fn().mockResolvedValue(undefined),
  getEventsByGameId: jest.fn().mockResolvedValue([]),
  getAllEvents: jest.fn().mockResolvedValue([]),
};

describe("BotService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("registers and executes one bot move without applying it twice", async () => {
    const makeSmartMove = jest.fn().mockResolvedValue({ figureId: 0, diceValue: 6 });
    (SimpleBot.createForGame as jest.Mock).mockReturnValue({ makeSmartMove });

    const afterRoll = { ...botSnapshot, lastDiceValue: 6 };
    const afterMove = {
      ...humanSnapshot,
      players: [
        {
          ...botSnapshot.players[0],
          figures: [{ ...botSnapshot.players[0].figures[0], currentTileId: "TRACK_0" }],
        },
      ],
    };
    const game = {
      getGameEngine: jest.fn().mockReturnValue({}),
      getSnapshot: jest
        .fn()
        .mockReturnValueOnce(botSnapshot)
        .mockReturnValueOnce(botSnapshot)
        .mockReturnValueOnce(afterRoll)
        .mockReturnValueOnce(afterMove)
        .mockReturnValue(afterMove),
      rollDice: jest.fn().mockResolvedValue(6),
      skipMove: jest.fn(),
    } as any;
    const service = new BotService({ roll: jest.fn() }, eventRepository);

    service.addBot("game-1", game);
    const turns = await service.handleTurnChange("game-1");

    expect(game.rollDice).toHaveBeenCalledTimes(1);
    expect(makeSmartMove).toHaveBeenCalledTimes(1);
    expect(game.skipMove).not.toHaveBeenCalled();
    expect(turns[0]).toMatchObject({
      playerName: "AI_1",
      diceValue: 6,
      skipped: false,
      figureId: 0,
      fromTileId: "Red_BASE_0",
      toTileId: "TRACK_0",
    });
  });

  it("reports a skipped bot turn when no move is available", async () => {
    const makeSmartMove = jest.fn().mockResolvedValue(null);
    (SimpleBot.createForGame as jest.Mock).mockReturnValue({ makeSmartMove });

    const afterRoll = { ...botSnapshot, lastDiceValue: 2 };
    const afterSkip = { ...humanSnapshot, currentPlayerName: "Alice" };
    const game = {
      getGameEngine: jest.fn().mockReturnValue({}),
      getSnapshot: jest
        .fn()
        .mockReturnValueOnce(botSnapshot)
        .mockReturnValueOnce(botSnapshot)
        .mockReturnValueOnce(afterRoll)
        .mockReturnValueOnce(afterSkip)
        .mockReturnValue(afterSkip),
      rollDice: jest.fn().mockResolvedValue(2),
      skipMove: jest.fn().mockReturnValue(afterSkip),
    } as any;
    const service = new BotService({ roll: jest.fn() }, eventRepository);

    service.addBot("game-1", game);
    const turns = await service.handleTurnChange("game-1");

    expect(game.skipMove).toHaveBeenCalledWith("AI_1");
    expect(turns[0]).toMatchObject({
      playerName: "AI_1",
      diceValue: 2,
      skipped: true,
      snapshot: afterSkip,
    });
  });

  it("does nothing when the current player is human", async () => {
    const game = {
      getGameEngine: jest.fn().mockReturnValue({}),
      getSnapshot: jest.fn().mockReturnValueOnce(botSnapshot).mockReturnValue(humanSnapshot),
    } as any;
    (SimpleBot.createForGame as jest.Mock).mockReturnValue({ makeSmartMove: jest.fn() });
    const service = new BotService({ roll: jest.fn() }, eventRepository);

    service.addBot("game-1", game);

    await expect(service.handleTurnChange("game-1")).resolves.toEqual([]);
  });

  it("uses the engine valid move list when the bot strategy cannot choose a move", async () => {
    const makeSmartMove = jest.fn().mockResolvedValue(null);
    (SimpleBot.createForGame as jest.Mock).mockReturnValue({ makeSmartMove });

    const afterRoll = {
      ...botSnapshot,
      lastDiceValue: 6,
      currentPlayerValidMoves: [{ playerName: "AI_1", pieceId: 0 }],
    };
    const afterMove = {
      ...humanSnapshot,
      players: [
        {
          ...botSnapshot.players[0],
          figures: [{ ...botSnapshot.players[0].figures[0], currentTileId: "TRACK_0" }],
        },
      ],
    };
    const game = {
      level: 0,
      getGameEngine: jest.fn().mockReturnValue({}),
      getSnapshot: jest
        .fn()
        .mockReturnValueOnce(botSnapshot)
        .mockReturnValueOnce(botSnapshot)
        .mockReturnValueOnce(afterRoll)
        .mockReturnValueOnce(afterRoll)
        .mockReturnValueOnce(afterMove)
        .mockReturnValue(afterMove),
      rollDice: jest.fn().mockResolvedValue(6),
      handleMoveRequest: jest.fn().mockResolvedValue({ valid: true }),
      skipMove: jest.fn(),
    } as any;
    const service = new BotService({ roll: jest.fn() }, eventRepository);

    service.addBot("game-1", game);
    const turns = await service.handleTurnChange("game-1");

    expect(game.handleMoveRequest).toHaveBeenCalledWith({
      currentPlayerTurn: "AI_1",
      diceValue: 6,
      pieceId: 0,
    });
    expect(game.skipMove).not.toHaveBeenCalled();
    expect(turns[0]).toMatchObject({
      playerName: "AI_1",
      diceValue: 6,
      skipped: false,
      figureId: 0,
    });
  });

  it("SVC-042 skips a bot turn after a bot decision failure and releases the game", async () => {
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const makeSmartMove = jest.fn().mockRejectedValue(new Error("bot decision failed"));
    (SimpleBot.createForGame as jest.Mock).mockReturnValue({ makeSmartMove });

    const afterRoll = { ...botSnapshot, lastDiceValue: 2 };
    const afterSkip = { ...humanSnapshot, currentPlayerName: "Alice" };
    const game = {
      getGameEngine: jest.fn().mockReturnValue({}),
      getSnapshot: jest
        .fn()
        .mockReturnValueOnce(botSnapshot)
        .mockReturnValueOnce(botSnapshot)
        .mockReturnValueOnce(afterRoll)
        .mockReturnValueOnce(afterSkip)
        .mockReturnValue(afterSkip),
      rollDice: jest.fn().mockResolvedValue(2),
      skipMove: jest.fn().mockReturnValue(afterSkip),
    } as any;
    const service = new BotService({ roll: jest.fn() }, eventRepository);

    let turns;
    try {
      service.addBot("game-1", game);
      turns = await service.handleTurnChange("game-1");
    } finally {
      consoleErrorSpy.mockRestore();
    }

    expect(makeSmartMove).toHaveBeenCalledTimes(1);
    expect(game.skipMove).toHaveBeenCalledWith("AI_1");
    expect(turns).toEqual([
      expect.objectContaining({
        playerName: "AI_1",
        diceValue: 2,
        skipped: true,
        snapshot: afterSkip,
      }),
    ]);
    expect(eventRepository.saveEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "TURN_SKIPPED",
        payload: { playerId: "AI_1" },
      }),
    );
  });
});
