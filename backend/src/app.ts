import cors from "cors";
import express, { NextFunction, Request, Response } from "express";

try {
  require("dotenv/config");
} catch {}

import { checkJwt } from "./middleware/auth";
import { createErrorHandler } from "./middleware/errorHandler";
import { GameService } from "./application/services/GameService";
import { ReadinessService } from "./application/services/ReadinessService";
import { IGameRealtimePublisher } from "./ports/IGameRealtimePublisher";

interface AppDependencies {
  gameService: GameService;
  readinessService?: ReadinessService;
  realtimePublisher?: IGameRealtimePublisher;
  corsOrigins?: string[];
  isProduction?: boolean;
}

type AsyncRouteHandler = (
  req: Request,
  res: Response,
  next: NextFunction
) => Promise<unknown>;

const asyncHandler = (handler: AsyncRouteHandler) => {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res, next).catch(next);
  };
};

export function createApp({
  gameService,
  readinessService,
  realtimePublisher,
  corsOrigins,
  isProduction = false,
}: AppDependencies) {
  const app = express();

  app.disable("x-powered-by");

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });

  app.use(cors(corsOrigins ? { origin: corsOrigins } : undefined));
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "ludo-backend" });
  });

  app.get(
    "/ready",
    asyncHandler(async (_req, res) => {
      if (!readinessService) {
        return res.json({ status: "ready", checks: [] });
      }

      const report = await readinessService.getReadiness();
      return res.status(report.status === "ready" ? 200 : 503).json(report);
    })
  );

  app.get(
    "/api/games",
    asyncHandler(async (req, res) => {
      const rawLevel = req.query.level;
      let level: number | undefined;

      if (rawLevel !== undefined) {
        const parsedLevel = Number(rawLevel);

        if (
          !Number.isInteger(parsedLevel) ||
          ![0, 1, 2, 3, 4].includes(parsedLevel)
        ) {
          return res.status(400).json({
            error: "Invalid level. Must be 0, 1, 2, 3, or 4",
          });
        }

        level = parsedLevel;
      }

      const games = await gameService.getAllGames(level);
      return res.json(games);
    })
  );

  app.post(
    "/api/games",
    asyncHandler(async (req, res) => {
      const level = req.body.level !== undefined ? Number(req.body.level) : 0;

      if (!Number.isInteger(level) || ![0, 1, 2, 3, 4].includes(level)) {
        return res.status(400).json({
          error: "Invalid level. Must be 0, 1, 2, 3, or 4",
        });
      }

      const game = await gameService.createGame(level as 0 | 1 | 2 | 3 | 4);

      realtimePublisher?.gameCreated(game as any);

      return res.status(201).json(game);
    })
  );

  app.get(
    "/api/games/:id",
    asyncHandler(async (req, res) => {
      const game = await gameService.getGameById(req.params.id);

      return game
        ? res.json(game)
        : res.status(404).json({ error: "Game not found" });
    })
  );

  app.post(
    "/api/games/:id/roll",
    asyncHandler(async (req, res) => {
      const game = await gameService.getGameById(req.params.id);

      if (!game) {
        return res.status(404).json({ error: "Game not found" });
      }

      const playerName =
        req.body.playerName ||
        req.body.currentPlayerName ||
        req.body.currentPlayerTurn ||
        (game as any).currentPlayerName;

      if (!playerName) {
        return res.status(400).json({
          error: "playerName/currentPlayerName is required",
        });
      }

      const diceValue = await gameService.rollDice(req.params.id, playerName);
      const snapshot = await gameService.getGameById(req.params.id);

      return res.json({
        diceValue,
        snapshot,
      });
    })
  );

  app.post(
    "/api/games/:id/move",
    asyncHandler(async (req, res) => {
      const game = await gameService.getGameById(req.params.id);

      if (!game) {
        return res.status(404).json({ error: "Game not found" });
      }

      const { currentPlayerTurn, diceValue, pieceId } = req.body;

      if (typeof currentPlayerTurn !== "string") {
        return res.status(400).json({
          error: "currentPlayerTurn is required",
        });
      }

      if (typeof diceValue !== "number") {
        return res.status(400).json({
          error: "diceValue is required",
        });
      }

      if (typeof pieceId !== "number") {
        return res.status(400).json({
          error: "pieceId is required",
        });
      }

      const moveResponse = await gameService.handleMoveRequest(req.params.id, {
        currentPlayerTurn,
        diceValue,
        pieceId,
      });

      const snapshot = await gameService.getGameById(req.params.id);

      return res.json({
        ...moveResponse,
        snapshot: moveResponse.snapshot ?? snapshot,
      });
    })
  );

  app.post(
    "/api/games/:id/skip",
    asyncHandler(async (req, res) => {
      const game = await gameService.getGameById(req.params.id);

      if (!game) {
        return res.status(404).json({ error: "Game not found" });
      }

      const playerName =
        req.body.playerName ||
        req.body.currentPlayerName ||
        req.body.currentPlayerTurn ||
        (game as any).currentPlayerName;

      if (!playerName) {
        return res.status(400).json({
          error: "playerName/currentPlayerName is required",
        });
      }

      try {
        const snapshot = await gameService.skipMove(req.params.id, playerName);

        return res.json({
          snapshot,
        });
      } catch (error) {
        return res.status(400).json({
          error: error instanceof Error ? error.message : "Skip move failed",
        });
      }
    })
  );

  app.get("/protected", checkJwt, (_req, res) => {
    res.json({ message: "secured route works" });
  });

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use(createErrorHandler(isProduction));

  return app;
}