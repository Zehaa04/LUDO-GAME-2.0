import { SimpleBot } from "../bot/SimpleBot";
import { MoveExecutor } from "../bot/MoveExecutor";
import { Figure } from "../models/Figure";
import { Tile } from "../models/Tile";
import { PlayerColor, TileType } from "../models/types";
import { IBoardReader } from "../ports/IBoardReader";
import { IDiceService } from "../ports/IDiceService";
import { IMoveExecutor } from "../ports/IMoveExecutor";
import { GameEngine } from "../models/GameEngine";

type BoardOverrides = Partial<IBoardReader>;

const figure = (id: number, color: PlayerColor, tileId: string) => new Figure(id, color, tileId);

const tile = (id: string, type: TileType, figures: Figure[] = []) => {
  const result = new Tile(id, type);
  result.currentFigures.push(...figures);
  return result;
};

const buildBoard = (figures: Figure[], overrides: BoardOverrides = {}): jest.Mocked<IBoardReader> => ({
  getTile: jest.fn((tileId: string) => tile(tileId, TileType.Track)),
  getOccupants: jest.fn(() => []),
  stepsToFinish: jest.fn(() => 10),
  getEntryTileId: jest.fn(() => "TRACK_0"),
  getAllActiveFigures: jest.fn(() => figures),
  computeDestination: jest.fn((fromTileId: string, steps: number) => `DEST_${fromTileId}_${steps}`),
  getTrackIndex: jest.fn((tileId: string) => {
    const match = tileId.match(/(\d+)/);
    return match ? Number(match[1]) : null;
  }),
  ...overrides,
} as jest.Mocked<IBoardReader>);

const buildBot = (figures: Figure[], boardOverrides: BoardOverrides = {}) => {
  const diceService: jest.Mocked<IDiceService> = { roll: jest.fn().mockResolvedValue(6) };
  const moveExecutor: jest.Mocked<IMoveExecutor> = {
    executeMove: jest.fn().mockResolvedValue({ valid: true }),
  };
  const board = buildBoard(figures, boardOverrides);
  const bot = new SimpleBot(diceService, board, moveExecutor, PlayerColor.Red);
  return { bot, diceService, moveExecutor, board };
};

describe("HARD-020 SimpleBot strategy", () => {
  it("exposes bot color, own figures, and delegates dice rolls", async () => {
    const red = figure(0, PlayerColor.Red, "TRACK_1");
    const blue = figure(1, PlayerColor.Blue, "TRACK_2");
    const { bot, diceService, board } = buildBot([red, blue]);

    await expect(bot.rollDice()).resolves.toBe(6);
    expect(diceService.roll).toHaveBeenCalledTimes(1);
    expect(bot.getColor()).toBe(PlayerColor.Red);
    expect(bot.getBoardReader()).toBe(board);
    expect(bot.getMyFigures()).toEqual([red]);
    expect(bot.isMyFigure(red)).toBe(true);
    expect(bot.isMyFigure(blue)).toBe(false);
  });

  it("prioritizes capture opportunities before other move types", async () => {
    const red = figure(2, PlayerColor.Red, "TRACK_10");
    const enemy = figure(1, PlayerColor.Blue, "DEST_TRACK_10_4");
    const { bot, moveExecutor } = buildBot([red, enemy], {
      getTile: jest.fn((tileId: string) => tile(tileId, TileType.Track, tileId === "DEST_TRACK_10_4" ? [enemy] : [])),
    });

    await expect(bot.makeSmartMove("Bot", 4)).resolves.toEqual({ figureId: 2, diceValue: 4 });
    expect(moveExecutor.executeMove).toHaveBeenCalledWith({ currentPlayerTurn: "Bot", diceValue: 4, pieceId: 2 });
  });

  it("does not capture enemies on safe tiles and can choose a safe-space move", async () => {
    const red = figure(0, PlayerColor.Red, "TRACK_4");
    const enemy = figure(1, PlayerColor.Blue, "DEST_TRACK_4_3");
    const { bot, moveExecutor } = buildBot([red, enemy], {
      getTile: jest.fn((tileId: string) => tile(
        tileId,
        tileId === "DEST_TRACK_4_3" ? TileType.Safe : TileType.Track,
        tileId === "DEST_TRACK_4_3" ? [enemy] : [],
      )),
    });

    await expect(bot.makeSmartMove("Bot", 3)).resolves.toEqual({ figureId: 0, diceValue: 3 });
    expect(moveExecutor.executeMove).toHaveBeenCalledWith({ currentPlayerTurn: "Bot", diceValue: 3, pieceId: 0 });
  });

  it("exits base only when a six is rolled", async () => {
    const base = figure(3, PlayerColor.Red, "Red_BASE_3");
    const { bot, moveExecutor } = buildBot([base], {
      computeDestination: jest.fn((fromTileId: string, steps: number) => steps === 6 ? `DEST_${fromTileId}_${steps}` : null),
    });

    await expect(bot.makeSmartMove("Bot", 5)).resolves.toBeNull();
    expect(moveExecutor.executeMove).not.toHaveBeenCalled();

    await expect(bot.makeSmartMove("Bot", 6)).resolves.toEqual({ figureId: 3, diceValue: 6 });
    expect(moveExecutor.executeMove).toHaveBeenCalledWith({ currentPlayerTurn: "Bot", diceValue: 6, pieceId: 3 });
  });

  it("returns null when no valid move exists", async () => {
    const red = figure(0, PlayerColor.Red, "TRACK_4");
    const { bot, moveExecutor } = buildBot([red], {
      computeDestination: jest.fn(() => null),
    });

    await expect(bot.makeSmartMove("Bot", 3)).resolves.toBeNull();
    expect(moveExecutor.executeMove).not.toHaveBeenCalled();
  });

  it("tries all fallback candidates before skipping when some moves are invalid", async () => {
    const first = figure(0, PlayerColor.Red, "TRACK_4");
    const second = figure(1, PlayerColor.Red, "TRACK_8");
    const moveExecutor = {
      executeMove: jest
        .fn()
        .mockResolvedValueOnce({ valid: false, reason: "blocked" })
        .mockResolvedValueOnce({ valid: true }),
    } as unknown as jest.Mocked<IMoveExecutor>;
    const board = buildBoard([first, second], {
      computeDestination: jest.fn((fromTileId: string, steps: number) =>
        fromTileId === "TRACK_4" ? "DEST_TRACK_4_5" : "DEST_TRACK_8_5"
      ),
    });
    const bot = new SimpleBot({ roll: jest.fn().mockResolvedValue(6) } as any, board, moveExecutor, PlayerColor.Red);

    const result = await bot.makeSmartMove("Bot", 5);
    expect(result).toEqual({ figureId: 1, diceValue: 5 });
    expect(moveExecutor.executeMove).toHaveBeenCalledTimes(2);
  });

  it("uses random fallback only among movable figures", async () => {
    const blocked = figure(0, PlayerColor.Red, "TRACK_4");
    const movable = figure(1, PlayerColor.Red, "TRACK_8");
    const randomSpy = jest.spyOn(Math, "random").mockReturnValue(0);
    const { bot, moveExecutor } = buildBot([blocked, movable], {
      computeDestination: jest.fn((fromTileId: string) => fromTileId === "TRACK_8" ? "TRACK_12" : null),
    });

    await expect(bot.makeSmartMove("Bot", 4)).resolves.toEqual({ figureId: 1, diceValue: 4 });
    expect(moveExecutor.executeMove).toHaveBeenCalledWith({ currentPlayerTurn: "Bot", diceValue: 4, pieceId: 1 });
    randomSpy.mockRestore();
  });
});

describe("HARD-020 bot adapters", () => {
  it("MoveExecutor delegates move requests to GameEngine", async () => {
    const response = { valid: true };
    const gameEngine = {
      handleMoveRequest: jest.fn().mockResolvedValue(response),
    } as unknown as GameEngine;

    await expect(new MoveExecutor(gameEngine).executeMove({
      currentPlayerTurn: "Alice",
      diceValue: 6,
      pieceId: 0,
    })).resolves.toBe(response);
    expect(gameEngine.handleMoveRequest).toHaveBeenCalledWith({
      currentPlayerTurn: "Alice",
      diceValue: 6,
      pieceId: 0,
    });
  });

  it("MoveExecutor returns invalid move responses without throwing", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const response = { valid: false, reason: "blocked" };
    const gameEngine = {
      handleMoveRequest: jest.fn().mockResolvedValue(response),
    } as unknown as GameEngine;

    await expect(new MoveExecutor(gameEngine).executeMove({
      currentPlayerTurn: "Alice",
      diceValue: 1,
      pieceId: 0,
    })).resolves.toBe(response);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("createForGame wires the engine board and caller-provided dice service", async () => {
    const diceService: jest.Mocked<IDiceService> = { roll: jest.fn().mockResolvedValue(5) };
    const board = buildBoard([]);
    const gameEngine = {
      getBoard: jest.fn(() => board),
      handleMoveRequest: jest.fn().mockResolvedValue({ valid: true }),
    } as unknown as GameEngine;

    const bot = SimpleBot.createForGame(gameEngine, PlayerColor.Red, diceService);

    await expect(bot.rollDice()).resolves.toBe(5);
    expect(gameEngine.getBoard).toHaveBeenCalledTimes(1);
    expect(bot.getBoardReader()).toBe(board);
  });
});
