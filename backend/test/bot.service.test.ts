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

describe("BotService", () => {
  it("registers and executes one bot move without applying it twice", async () => {
    const makeSmartMove = jest.fn().mockResolvedValue({ figureId: 0, diceValue: 6 });
    const makeMove = jest.fn().mockResolvedValue({ valid: true });
    (SimpleBot.createForGame as jest.Mock).mockReturnValue({ makeSmartMove, makeMove });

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
        .mockReturnValueOnce(afterMove),
      rollDice: jest.fn().mockResolvedValue(6),
      skipMove: jest.fn(),
    } as any;
    const service = new BotService({ roll: jest.fn() });

    service.addBot("game-1", game);
    const turns = await service.handleTurnChange("game-1");

    expect(game.rollDice).toHaveBeenCalledTimes(1);
    expect(makeSmartMove).toHaveBeenCalledTimes(1);
    expect(makeMove).not.toHaveBeenCalled();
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

  it("does not issue a second move after makeSmartMove already executed one", async () => {
    const makeSmartMove = jest.fn().mockResolvedValue({ figureId: 0, diceValue: 6 });
    const makeMove = jest.fn().mockResolvedValue({ valid: true });
    (SimpleBot.createForGame as jest.Mock).mockReturnValue({ makeSmartMove, makeMove });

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
        .mockReturnValueOnce(afterMove),
      rollDice: jest.fn().mockResolvedValue(6),
      skipMove: jest.fn(),
    } as any;
    const service = new BotService({ roll: jest.fn() });

    service.addBot("game-1", game);
    const turns = await service.handleTurnChange("game-1");

    expect(makeSmartMove).toHaveBeenCalledTimes(1);
    expect(makeMove).not.toHaveBeenCalled();
    expect(turns[0]).toMatchObject({ figureId: 0, skipped: false });
  });

  it("reports a skipped bot turn when no move is available", async () => {
    const makeSmartMove = jest.fn().mockResolvedValue(null);
    const makeMove = jest.fn().mockResolvedValue({ valid: true });
    (SimpleBot.createForGame as jest.Mock).mockReturnValue({ makeSmartMove, makeMove });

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
        .mockReturnValueOnce(afterSkip),
      rollDice: jest.fn().mockResolvedValue(2),
      skipMove: jest.fn().mockReturnValue(afterSkip),
    } as any;
    const service = new BotService({ roll: jest.fn() });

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

  it("retries bot decision when skipMove fails because a valid move exists", async () => {
    const makeSmartMove = jest
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ figureId: 0, diceValue: 2 });
    const makeMove = jest.fn().mockResolvedValue({ valid: true });
    (SimpleBot.createForGame as jest.Mock).mockReturnValue({ makeSmartMove, makeMove });

    const afterRoll = { ...botSnapshot, lastDiceValue: 2 };
    const afterRecovery = { ...humanSnapshot, players: botSnapshot.players };
    const game = {
      getGameEngine: jest.fn().mockReturnValue({}),
      getSnapshot: jest
        .fn()
        .mockReturnValueOnce(botSnapshot)
        .mockReturnValueOnce(botSnapshot)
        .mockReturnValueOnce(afterRoll)
        .mockReturnValueOnce(afterRecovery)
        .mockReturnValueOnce(afterRecovery),
      rollDice: jest.fn().mockResolvedValue(2),
      skipMove: jest.fn().mockImplementation(() => {
        throw new Error("Cannot skip — a valid move exists. You must move a piece.");
      }),
    } as any;
    const service = new BotService({ roll: jest.fn() });

    service.addBot("game-1", game);
    const turns = await service.handleTurnChange("game-1");

    expect(game.skipMove).toHaveBeenCalledWith("AI_1");
    expect(makeSmartMove).toHaveBeenCalledTimes(1);
    expect(makeMove).toHaveBeenCalledWith("AI_1", 2, 0);
    expect(turns).toEqual([
      expect.objectContaining({
        playerName: "AI_1",
        diceValue: 2,
        skipped: false,
        figureId: 0,
      }),
    ]);
  });

  it("forces a legal move when skipMove is rejected", async () => {
    const makeSmartMove = jest.fn().mockResolvedValue(null);
    const makeMove = jest.fn().mockResolvedValue({ valid: true });
    (SimpleBot.createForGame as jest.Mock).mockReturnValue({ makeSmartMove, makeMove });

    const afterRoll = { ...botSnapshot, lastDiceValue: 4 };
    const afterMove = {
      ...humanSnapshot,
      players: [
        {
          ...botSnapshot.players[0],
          figures: [{ ...botSnapshot.players[0].figures[0], currentTileId: "TRACK_19" }],
        },
      ],
    };
    const snapshots = [botSnapshot, botSnapshot, afterRoll, afterRoll, afterMove, afterMove, afterMove, afterMove];
    let snapshotIndex = 0;
    const game = {
      getGameEngine: jest.fn().mockReturnValue({}),
      getSnapshot: jest.fn().mockImplementation(() => {
        const snapshot = snapshots[snapshotIndex] ?? afterMove;
        snapshotIndex += 1;
        return snapshot;
      }),
      rollDice: jest.fn().mockResolvedValue(4),
      skipMove: jest.fn().mockImplementation(() => {
        throw new Error("Cannot skip — a valid move exists. You must move a piece.");
      }),
    } as any;
    const service = new BotService({ roll: jest.fn() });

    service.addBot("game-1", game);
    const turns = await service.handleTurnChange("game-1");

    expect(game.skipMove).toHaveBeenCalledWith("AI_1");
    expect(makeMove).toHaveBeenCalledWith("AI_1", 4, 0);
    expect(turns[0]).toMatchObject({
      playerName: "AI_1",
      diceValue: 4,
      skipped: false,
      figureId: 0,
    });
  });

  it("does nothing when the current player is human", async () => {
    const game = {
      getGameEngine: jest.fn().mockReturnValue({}),
      getSnapshot: jest.fn().mockReturnValueOnce(botSnapshot).mockReturnValue(humanSnapshot),
    } as any;
    (SimpleBot.createForGame as jest.Mock).mockReturnValue({ makeSmartMove: jest.fn(), makeMove: jest.fn() });
    const service = new BotService({ roll: jest.fn() });

    service.addBot("game-1", game);

    await expect(service.handleTurnChange("game-1")).resolves.toEqual([]);
  });
});
