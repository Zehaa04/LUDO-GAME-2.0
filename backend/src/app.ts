import cors from "cors";
import express, { NextFunction, Request, Response } from "express";
try {
  require("dotenv/config");
} catch {}

import { checkJwt, requireAuth } from "./middleware/auth";
import { createErrorHandler } from "./middleware/errorHandler";
import { GameService } from "./application/services/GameService";
import { LobbyService } from "./application/services/LobbyService";
import { GamesController } from "./controllers/GamesController";
import { LobbyController } from "./controllers/LobbyController";
import { ReadinessService } from "./application/services/ReadinessService";
import { IGameRealtimePublisher } from "./ports/IGameRealtimePublisher";
import { swaggerSpec } from "./config/swagger";
import { LeaderboardController } from "./controllers/LeaderboardController";
import { AuthController } from "./controllers/AuthController";
import { AccountController } from "./controllers/AccountController";
import { ILobbyRealtimePublisher } from "./ports/ILobbyRealtimePublisher";

// ── App factory ───────────────────────────────────────────────────────────────

interface AppDependencies {
  gameService: GameService;
  lobbyService?: LobbyService;
  readinessService?: ReadinessService;
  realtimePublisher?: IGameRealtimePublisher;
  lobbyRealtimePublisher?: ILobbyRealtimePublisher;
  leaderboardController?: LeaderboardController;
  authController?: AuthController;
  accountController?: AccountController;
  corsOrigins?: string[];
  isProduction?: boolean;
}

type AsyncRouteHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;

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
  lobbyRealtimePublisher,
  leaderboardController,
  authController,
  accountController,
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
  app.use(cors({
    origin: corsOrigins ?? true,
    credentials: true,
  }));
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

  app.get("/ready", asyncHandler(async (_req, res) => {
    if (!readinessService) {
      return res.json({ status: "ready", checks: [] });
    }

    const report = await readinessService.getReadiness();
    return res.status(report.status === "ready" ? 200 : 503).json(report);
  }));

  // ── Controllers ───────────────────────────────────────────────────────────
  const gamesCtrl = new GamesController(gameService, realtimePublisher);
  const lobbyCtrl = lobbyService
    ? new LobbyController(lobbyService, lobbyRealtimePublisher)
    : undefined;

  if (authController) {
    app.post("/api/auth/callback", asyncHandler(authController.callback.bind(authController)));
    app.post("/api/auth/refresh", asyncHandler(authController.refresh.bind(authController)));
    app.post("/api/auth/logout", authController.logout.bind(authController));
  }

  app.use("/api", checkJwt);

  if (authController) {
    app.get("/api/auth/session", requireAuth, authController.session.bind(authController));
  }

  app.get("/protected", requireAuth, (req: Request, res: Response) => {
    res.json({ 
      message: "Authenticated user", 
      auth: (req as any).auth ?? null 
    });
  });

  // Games
  app.get("/api/games", asyncHandler(gamesCtrl.getAllGames.bind(gamesCtrl)));
  app.post("/api/games", asyncHandler(gamesCtrl.createGame.bind(gamesCtrl)));
  app.get("/api/games/:id", asyncHandler(gamesCtrl.getGameById.bind(gamesCtrl)));
  app.post("/api/games/:id/roll", asyncHandler(gamesCtrl.rollDice.bind(gamesCtrl)));
  app.post("/api/games/:id/move", asyncHandler(gamesCtrl.movePiece.bind(gamesCtrl)));
  app.post("/api/games/:id/skip", asyncHandler(gamesCtrl.skipTurn.bind(gamesCtrl)));
  app.post("/api/games/:id/activate", asyncHandler(gamesCtrl.activateGame.bind(gamesCtrl)));
  app.get("/api/games/:id/history", asyncHandler(gamesCtrl.getMoveHistory.bind(gamesCtrl)));
  app.get("/api/games/:id/text-state", asyncHandler(gamesCtrl.getTextState.bind(gamesCtrl)));

  // Lobby
  if (lobbyCtrl) {
    app.post("/api/lobby", asyncHandler(lobbyCtrl.createLobby.bind(lobbyCtrl)));
    app.get("/api/lobby/:code", asyncHandler(lobbyCtrl.getLobbyByCode.bind(lobbyCtrl)));
    app.post("/api/lobby/:code/join", asyncHandler(lobbyCtrl.joinLobby.bind(lobbyCtrl)));
    app.delete("/api/lobby/:id/player/:playerId", asyncHandler(lobbyCtrl.kickPlayer.bind(lobbyCtrl)));
    app.post("/api/lobby/:id/start", asyncHandler(lobbyCtrl.startLobby.bind(lobbyCtrl)));
    app.delete("/api/lobby/:id", asyncHandler(lobbyCtrl.deleteLobby.bind(lobbyCtrl)));
    app.post("/api/lobby/:id/add-bot", asyncHandler(lobbyCtrl.addBot.bind(lobbyCtrl)));
  }

  if (accountController) {
    app.delete(
      "/api/account",
      requireAuth,
      asyncHandler(accountController.deleteAccount.bind(accountController)),
    );
  }

  // Leaderboard
  if (leaderboardController) {
  app.get("/api/leaderboard/global", asyncHandler(
    leaderboardController.getGlobal.bind(leaderboardController)
    ));
  }
  // ── Swagger UI ────────────────────────────────────────────────────────────
  // Dynamic import so the app still boots if swagger-ui-express is not installed
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const swaggerUi = require("swagger-ui-express") as typeof import("swagger-ui-express");
    app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));
  } catch {
    app.get("/api-docs", (_req, res) => {
      res.json(swaggerSpec);
    });
  }

  // ── 404 & error handler ───────────────────────────────────────────────────
  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use(createErrorHandler(isProduction));

  return app;
}
