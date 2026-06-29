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

function parseLevel(value: unknown): 0 | 1 | 2 | 3 | 4 | null {
  const level = value !== undefined ? Number(value) : 0;

  if (!Number.isInteger(level) || ![0, 1, 2, 3, 4].includes(level)) {
    return null;
  }

  return level as 0 | 1 | 2 | 3 | 4;
}

function parsePlayerNames(body: any): string[] {
  if (Array.isArray(body?.playerNames)) {
    const names = body.playerNames
      .map((name: unknown) => String(name).trim())
      .filter(Boolean);

    if (names.length > 0) return names;
  }

  if (Array.isArray(body?.players)) {
    const names = body.players
      .map((player: any) => String(player?.name ?? "").trim())
      .filter(Boolean);

    if (names.length > 0) return names;
  }

  return ["Fox", "Owl", "Turtle", "Rabbit"];
}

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

      return res
        .status(report.status === "ready" ? 200 : 503)
        .json(report);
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
      const level = parseLevel(req.body?.level ?? req.body?.selectedLevel);

      if (level === null) {
        return res.status(400).json({
          error: "Invalid level. Must be 0, 1, 2, 3, or 4",
        });
      }

      const playerNames = parsePlayerNames(req.body);
      const numOfAiPlayers = Number(req.body?.numOfAiPlayers ?? 0);

      const game = await gameService.createGame(
        level,
        playerNames,
        numOfAiPlayers
      );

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
        : res.status(404).json({ error: "Not found" });
    })
  );

  app.post(
    "/api/games/:id/roll",
    asyncHandler(async (req, res) => {
      const game = await gameService.rollDice(req.params.id);

      realtimePublisher?.gameUpdated(game as any);

      return res.json(game);
    })
  );

  app.post(
    "/api/games/:id/move",
    asyncHandler(async (req, res) => {
      const currentPlayerTurn = String(req.body?.currentPlayerTurn ?? "");
      const diceValue = Number(req.body?.diceValue);
      const pieceId = Number(req.body?.pieceId);

      if (!currentPlayerTurn) {
        return res.status(400).json({
          valid: false,
          reason: "Missing currentPlayerTurn",
        });
      }

      if (!Number.isInteger(diceValue) || diceValue < 1 || diceValue > 6) {
        return res.status(400).json({
          valid: false,
          reason: "Invalid diceValue",
        });
      }

      if (!Number.isInteger(pieceId)) {
        return res.status(400).json({
          valid: false,
          reason: "Invalid pieceId",
        });
      }

      const result = await gameService.movePiece(req.params.id, {
        currentPlayerTurn,
        diceValue,
        pieceId,
      });

      if (result.snapshot) {
        realtimePublisher?.gameUpdated(result.snapshot as any);
      }

      return res.json(result);
    })
  );

  app.post(
    "/api/games/:id/skip",
    asyncHandler(async (req, res) => {
      const game = await gameService.skipMove(req.params.id);

      realtimePublisher?.gameUpdated(game as any);

      return res.json(game);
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
