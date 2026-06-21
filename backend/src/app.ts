import cors from "cors";
import express, { NextFunction, Request, Response } from "express";

try {
  require("dotenv/config");
} catch {}

import { checkJwt } from "./middleware/auth";
import { createErrorHandler } from "./middleware/errorHandler";
import { GameService } from "./application/services/GameService";
import { LobbyService } from "./application/services/LobbyService";
import { GamesController } from "./controllers/GamesController";
import { LobbyController } from "./controllers/LobbyController";
import { ReadinessService } from "./application/services/ReadinessService";
import { IGameRealtimePublisher } from "./ports/IGameRealtimePublisher";
import { swaggerSpec } from "./config/swagger";

// ── App factory ───────────────────────────────────────────────────────────────

interface AppDependencies {
  gameService: GameService;
  lobbyService?: LobbyService;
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
  lobbyService,
  readinessService,
  realtimePublisher,
  corsOrigins,
  isProduction = false,
}: AppDependencies) {
  const app = express();

  // ── Security headers ──────────────────────────────────────────────────────
  app.disable("x-powered-by");

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });

  app.use(cors(corsOrigins ? { origin: corsOrigins } : undefined));
  app.use(express.json({ limit: "1mb" }));

  // ── Request logging ───────────────────────────────────────────────────────
  app.use((req, _res, next) => {
    console.log(`${new Date().toISOString()} ${req.method} ${req.path}`);
    next();
  });

  // ── Infrastructure endpoints ──────────────────────────────────────────────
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

  app.get("/api/games", asyncHandler(async (req, res) => {
    const rawLevel = req.query.level;
    let level: number | undefined;

    if (rawLevel !== undefined) {
      const parsedLevel = Number(rawLevel);
      if (!Number.isInteger(parsedLevel) || ![0, 1, 2, 3, 4].includes(parsedLevel)) {
        return res.status(400).json({ error: "Invalid level. Must be 0, 1, 2, 3, or 4" });
      }
      level = parsedLevel;
    }

    const games = await gameService.getAllGames(level);
    return res.json(games);
  }));

  app.post("/api/games", asyncHandler(async (req, res) => {
    const level = req.body.level !== undefined ? Number(req.body.level) : 0;

    if (!Number.isInteger(level) || ![0, 1, 2, 3, 4].includes(level)) {
      return res.status(400).json({ error: "Invalid level. Must be 0, 1, 2, 3, or 4" });
    }

    const game = await gameService.createGame(level as 0 | 1 | 2 | 3 | 4);
    realtimePublisher?.gameCreated(game);
    return res.status(201).json(game);
  }));

  app.get("/api/games/:id", asyncHandler(async (req, res) => {
    const game = await gameService.getGameById(req.params.id);
    return game ? res.json(game) : res.status(404).json({ error: "Not found" });
  }));

  app.get("/protected", checkJwt, (_req, res) => {
    res.json({ message: "secured route works" });
  });

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use(createErrorHandler(isProduction));

  return app;
}