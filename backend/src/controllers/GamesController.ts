import { Request, Response } from "express";
import { z } from "zod";
import { GameService } from "../application/services/GameService";
import { IGameRealtimePublisher } from "../ports/IGameRealtimePublisher";
import { getRequestIdentity } from "../utils/requestIdentity";

// â”€â”€ Zod schemas â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const levelEnum = z.number().int().min(0).max(4);

const createGameSchema = z.object({
  /** Optional list of player names to seat immediately */
  playerNames: z.array(z.string().min(1).max(50)).min(1).max(4).optional(),
  botPlayerNames: z.array(z.string().min(1).max(50)).max(3).optional().default([]),
  level: levelEnum.optional().default(0),
});

const rollDiceSchema = z.object({
  playerName: z.string().min(1).max(50),
});

const movePieceSchema = z.object({
  playerName: z.string().min(1).max(50),
  pieceId: z.number().int().min(0).max(3),
  diceValue: z.number().int().min(1).max(6),
});

const skipTurnSchema = z.object({
  playerName: z.string().min(1).max(50),
});

const getAuthenticatedName = (req: Request) => {
  const auth = (req as any).auth;
  return (auth?.preferred_username || auth?.name || auth?.email) as string | undefined;
};

const getActionPlayerName = (_req: Request, requestedPlayerName: string) => {
  // The core engine uses the game player slot/name, which may differ from a
  // Keycloak username. Authorization belongs in the lobby/session layer; action
  // execution must use the canonical player name from the game snapshot.
  return requestedPlayerName;
};

const handleGameActionError = (err: unknown, res: Response): boolean => {
  const message = err instanceof Error ? err.message : String(err);

  if (message === "Game not found or not loaded in memory" || message === "Game not found") {
    res.status(404).json({ error: message });
    return true;
  }

  if (message === "Forbidden player action") {
    res.status(403).json({ error: message });
    return true;
  }

  const isGameplayConflict =
    /^Not .+'s turn\. Current: .+\.$/.test(message) ||
    message === "Move or skip before rolling again." ||
    message === "Dice must be rolled before a move request." ||
    message.startsWith("Dice mismatch.") ||
    message === "Cannot skip before rolling dice." ||
    message.startsWith("Cannot skip") ||
    /has already ended\.$/.test(message);

  if (isGameplayConflict) {
    res.status(409).json({ error: message });
    return true;
  }

  return false;
};

// â”€â”€ Controller â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * REST controller for game-lifecycle endpoints.
 * All methods must be used via asyncHandler in the router/app â€”
 * they throw on error and never call next() themselves.
 */
export class GamesController {
  constructor(
    private readonly gameService: GameService,
    private readonly realtimePublisher?: IGameRealtimePublisher,
  ) {}

  /**
   * GET /api/games
   * Query params: level (0-4), status (LOBBY|ACTIVE|FINISHED)
   */
  async getAllGames(req: Request, res: Response): Promise<void> {
    const rawLevel = req.query.level as string | undefined;
    const rawStatus = req.query.status as string | undefined;

    let level: number | undefined;
    if (rawLevel !== undefined) {
      const parsed = Number(rawLevel);
      const valid = levelEnum.safeParse(parsed);
      if (!valid.success) {
        res.status(400).json({ error: "Invalid level. Must be 0, 1, 2, 3, or 4" });
        return;
      }
      level = parsed;
    }

    const statusValues = ["LOBBY", "ACTIVE", "FINISHED"] as const;
    let status: "LOBBY" | "ACTIVE" | "FINISHED" | undefined;
    if (rawStatus !== undefined) {
      if (!(statusValues as readonly string[]).includes(rawStatus)) {
        res
          .status(400)
          .json({ error: "Invalid status. Must be LOBBY, ACTIVE, or FINISHED" });
        return;
      }
      status = rawStatus as "LOBBY" | "ACTIVE" | "FINISHED";
    }

    const games = await this.gameService.getAllGames(level, status);
    res.json(games);
  }

  /**
   * GET /api/games/:id
   */
  async getGameById(req: Request, res: Response): Promise<void> {
    const game = await this.gameService.getGameViewById(req.params.id);
    if (!game) {
      res.status(404).json({ error: "Game not found" });
      return;
    }
    res.json(game);
  }

  /**
   * POST /api/games
   * Body: { playerNames?: string[], level?: 0-4 }
   */
  async createGame(req: Request, res: Response): Promise<void> {
    const parsed = createGameSchema.safeParse(req.body);
    if (!parsed.success) {
      const levelIssue = parsed.error.issues.find(i => i.path.includes("level"));
      if (levelIssue) {
        res.status(400).json({ error: "Invalid level. Must be 0, 1, 2, 3, or 4" });
        return;
      }
      res.status(400).json({ error: "Validation error", details: parsed.error.issues });
      return;
    }

    const { playerNames, botPlayerNames, level } = parsed.data;
    const safeLevel = ([0, 1, 2, 3, 4].includes(level) ? level : 0) as
      | 0
      | 1
      | 2
      | 3
      | 4;

    let names = playerNames;
    const authenticatedName = getAuthenticatedName(req);
    if (authenticatedName) {
      names = names?.length
        ? [authenticatedName, ...names.slice(1)]
        : [authenticatedName, "Player 2"];
    }
    if (!names || names.length === 0) {
      names = ["Player 1", "Player 2"];
    }

    if (names.length + botPlayerNames.length < 2 || names.length + botPlayerNames.length > 4) {
      res.status(400).json({ error: "A game needs 2-4 total players." });
      return;
    }

    const game = botPlayerNames.length > 0
      ? await this.gameService.createGameWithBots(names, botPlayerNames, safeLevel)
      : await this.gameService.createGame(names, safeLevel);
    const gameView = await this.gameService.getGameViewById(game.id) ?? game;
    this.realtimePublisher?.gameCreated(gameView);
    res.status(201).json(gameView);
  }

  /**
   * POST /api/games/:id/restart
   * Creates a fresh game using the existing game setup.
   */
  async restartGame(req: Request, res: Response): Promise<void> {
    const result = await this.gameService.restartGame(req.params.id);
    if (!result) {
      res.status(404).json({ error: "Game not found" });
      return;
    }

    this.realtimePublisher?.gameCreated(result.game);
    res.status(201).json(result);
  }

  /**
   * POST /api/games/:id/roll
   * Body: { playerName: string }
   */
  async rollDice(req: Request, res: Response): Promise<void> {
    const parsed = rollDiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation error", details: parsed.error.issues });
      return;
    }

    try {
      const result = await this.gameService.rollDice(
        req.params.id,
        getActionPlayerName(req, parsed.data.playerName),
        getRequestIdentity(req)?.id,
      );
      const gameState = await this.gameService.getGameViewById(req.params.id) ?? result.gameState;
      this.realtimePublisher?.gameUpdated(gameState);
      res.json({
        diceValue: result.diceValue,
        gameState,
        actionMessage: result.actionMessage,
      });
    } catch (err: any) {
      if (handleGameActionError(err, res)) {
        return;
      }
      throw err;
    }
  }

  /**
   * POST /api/games/:id/move
   * Body: { playerName: string, pieceId: 0-3, diceValue: 1-6 }
   */
  async movePiece(req: Request, res: Response): Promise<void> {
    const parsed = movePieceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation error", details: parsed.error.issues });
      return;
    }

    try {
      const result = await this.gameService.movePiece(req.params.id, {
        ...parsed.data,
        playerName: getActionPlayerName(req, parsed.data.playerName),
      }, getRequestIdentity(req)?.id);
      const snapshot = await this.gameService.getGameViewById(req.params.id) ?? result.snapshot;
      this.realtimePublisher?.gameUpdated(snapshot);
      res.json({
        ...result,
        snapshot,
      });
    } catch (err: any) {
      if (handleGameActionError(err, res)) {
        return;
      }
      throw err;
    }
  }

  /**
   * POST /api/games/:id/skip
   * Body: { playerName: string }
   */
  async skipTurn(req: Request, res: Response): Promise<void> {
    const parsed = skipTurnSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation error", details: parsed.error.issues });
      return;
    }

    try {
      const result = await this.gameService.skipTurn(
        req.params.id,
        getActionPlayerName(req, parsed.data.playerName),
        getRequestIdentity(req)?.id,
      );
      const gameView = await this.gameService.getGameViewById(req.params.id) ?? result;
      this.realtimePublisher?.gameUpdated(gameView);
      res.json(result);
    } catch (err: any) {
      if (handleGameActionError(err, res)) {
        return;
      }
      throw err;
    }
  }

  /**
   * POST /api/games/:id/activate
   * Loads a game from database into memory if it exists but isn't loaded
   */
  async activateGame(req: Request, res: Response): Promise<void> {
    try {
      const state = await this.gameService.activateGame(req.params.id);
      if (!state) {
        res.status(404).json({ error: "Game not found in database" });
        return;
      }
      res.json({ message: "Game activated", gameState: state });
    } catch (err: any) {
      throw err;
    }
  }

  /**
   * GET /api/games/:id/history
   */
  async getMoveHistory(req: Request, res: Response): Promise<void> {
    const history = await this.gameService.getMoveHistory(req.params.id);
    res.json(history);
  }

  /**
   * GET /api/games/:id/text-state
   */
  async getTextState(req: Request, res: Response): Promise<void> {
    try {
      const text = await this.gameService.getTextState(req.params.id);
      res.type("text/plain").send(text);
    } catch (err: any) {
      if (err.message === "Game not found") {
        res.status(404).json({ error: err.message });
        return;
      }
      throw err;
    }
  }
}
