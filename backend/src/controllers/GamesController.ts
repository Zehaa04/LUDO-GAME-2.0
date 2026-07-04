import { Request, Response } from "express";
import { z } from "zod";
import { GameService } from "../application/services/GameService";
import { IGameRealtimePublisher } from "../ports/IGameRealtimePublisher";

// ── Zod schemas ──────────────────────────────────────────────────────────────

const levelEnum = z.number().int().min(0).max(4);

const createGameSchema = z.object({
  /** Optional list of player names to seat immediately */
  playerNames: z.array(z.string().min(1).max(50)).min(1).max(4).optional(),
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

// ── Controller ───────────────────────────────────────────────────────────────

/**
 * REST controller for game-lifecycle endpoints.
 * All methods must be used via asyncHandler in the router/app —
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

    const { playerNames, level } = parsed.data;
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

    const game = await this.gameService.createGame(names, safeLevel);
    const gameView = await this.gameService.getGameViewById(game.id) ?? game;
    this.realtimePublisher?.gameCreated(gameView);
    res.status(201).json(gameView);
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
      const requestedPlayer = getAuthenticatedName(req) || parsed.data.playerName;

      // Prevent HTTP requests from triggering server-side AI bot rolls.
      const currentView = await this.gameService.getGameViewById(req.params.id);
      const snapshotPlayers = currentView?.snapshot?.players ?? currentView?.snapshot?.players ?? [];
      const requestedPlayerEntry = snapshotPlayers.find((p: any) => String(p.name) === String(requestedPlayer));
      if (requestedPlayerEntry && requestedPlayerEntry.isAI) {
        res.status(400).json({ error: "Cannot roll dice for AI players via HTTP." });
        return;
      }

      const result = await this.gameService.rollDice(
        req.params.id,
        requestedPlayer,
      );
      const gameView = await this.gameService.getGameViewById(req.params.id) ?? result.gameState;
      this.realtimePublisher?.gameUpdated(gameView);
      res.json({ diceValue: result.diceValue, gameState: gameView });
    } catch (err: any) {
      if (err.message === "Game not found or not loaded in memory") {
        res.status(404).json({ error: err.message });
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
      const requestedPlayer = getAuthenticatedName(req) || parsed.data.playerName;
      const currentView = await this.gameService.getGameViewById(req.params.id);
      const snapshotPlayers = currentView?.snapshot?.players ?? currentView?.snapshot?.players ?? [];
      const requestedPlayerEntry = snapshotPlayers.find((p: any) => String(p.name) === String(requestedPlayer));
      if (requestedPlayerEntry && requestedPlayerEntry.isAI) {
        res.status(400).json({ error: "Cannot move pieces for AI players via HTTP." });
        return;
      }

      const result = await this.gameService.movePiece(req.params.id, {
        ...parsed.data,
        playerName: requestedPlayer,
      });
      const snapshot = await this.gameService.getGameViewById(req.params.id) ?? result.snapshot;
      this.realtimePublisher?.gameUpdated(snapshot);
      res.json({ ...result, snapshot });
    } catch (err: any) {
      if (err.message === "Game not found or not loaded in memory") {
        res.status(404).json({ error: err.message });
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
      const requestedPlayer = getAuthenticatedName(req) || parsed.data.playerName;
      const currentView = await this.gameService.getGameViewById(req.params.id);
      const snapshotPlayers = currentView?.snapshot?.players ?? currentView?.snapshot?.players ?? [];
      const requestedPlayerEntry = snapshotPlayers.find((p: any) => String(p.name) === String(requestedPlayer));
      if (requestedPlayerEntry && requestedPlayerEntry.isAI) {
        res.status(400).json({ error: "Cannot skip turns for AI players via HTTP." });
        return;
      }

      const gameState = await this.gameService.skipTurn(
        req.params.id,
        requestedPlayer,
      );
      const gameView = await this.gameService.getGameViewById(req.params.id) ?? gameState;
      this.realtimePublisher?.gameUpdated(gameView);
      res.json(gameView);
    } catch (err: any) {
      if (err.message === "Game not found or not loaded in memory") {
        res.status(404).json({ error: err.message });
        return;
      }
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
