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

// ── App factory ───────────────────────────────────────────────────────────────

interface AppDependencies {
  gameService: GameService;
  lobbyService?: LobbyService;
  readinessService?: ReadinessService;
  realtimePublisher?: IGameRealtimePublisher;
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

// ── Frontend Payload Parsers Restored ─────────────────────────────────────────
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
  lobbyService,
  readinessService,
  realtimePublisher,
  leaderboardController,
  authController,
  accountController,
  corsOrigins,
  isProduction = false,
}: AppDependencies) {
  const app = express();

  // ── Security headers & Config (Main Branch) ───────────────────────────────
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
  const lobbyCtrl = lobbyService ? new LobbyController(lobbyService) : undefined;

  if (authController) {
    app.post("/api/auth/callback", asyncHandler(authController.callback.bind(authController)));
    app.post("/api/auth/refresh", asyncHandler(authController.refresh.bind(authController)));
    app.post("/api/auth/logout", authController.logout.bind(authController));
  }

  // Applies Auth optionally to /api routes depending on the checkJwt setup
  app.use("/api", checkJwt);

  if (authController) {
    app.get("/api/auth/session", requireAuth, authController.session.bind(authController));
  }

  app.get("/protected", requireAuth, (req: Request, res: Response) => {
    res.json({
      message: "Authenticated user",
      auth: (req as any).auth ?? null,
    });
  });

  // ── Games Routes (Frontend Inline Logic Restored) ─────────────────────────
  app.get(
    "/api/games",
    asyncHandler(async (req, res) => {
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
    })
  );

  app.post(
    "/api/games",
    asyncHandler(async (req, res) => {
      const level = parseLevel(req.body?.level ?? req.body?.selectedLevel);

      if (level === null) {
        return res.status(400).json({ error: "Invalid level. Must be 0, 1, 2, 3, or 4" });
      }

      const playerNames = parsePlayerNames(req.body);

      // GameService signature here is createGame(playerNames, level).
      // Do not pass numOfAiPlayers as a third argument, otherwise TypeScript breaks.
      const game = await gameService.createGame(playerNames, level);

      realtimePublisher?.gameCreated(game as any);
      return res.status(201).json(game);
    })
  );

  app.get(
    "/api/games/:id",
    asyncHandler(async (req, res) => {
      const game = await gameService.getGameById(req.params.id);
      return game ? res.json(game) : res.status(404).json({ error: "Not found" });
    })
  );

  app.post(
    "/api/games/:id/roll",
    asyncHandler(async (req, res) => {
      const result = await gameService.rollDice(req.params.id);
      realtimePublisher?.gameUpdated(result.gameState as any);
      return res.json({ diceValue: result.diceValue, gameState: result.gameState });
    })
  );

  app.post(
    "/api/games/:id/move",
    asyncHandler(async (req, res) => {
      const currentPlayerTurn = String(req.body?.currentPlayerTurn ?? "");
      const diceValue = Number(req.body?.diceValue);
      const pieceId = Number(req.body?.pieceId);

      if (!currentPlayerTurn) {
        return res.status(400).json({ valid: false, reason: "Missing currentPlayerTurn" });
      }

      if (!Number.isInteger(diceValue) || diceValue < 1 || diceValue > 6) {
        return res.status(400).json({ valid: false, reason: "Invalid diceValue" });
      }

      if (!Number.isInteger(pieceId)) {
        return res.status(400).json({ valid: false, reason: "Invalid pieceId" });
      }

      const result = await gameService.movePiece(req.params.id, {
        playerName: currentPlayerTurn,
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

  // ── Additional Game Routes (From Main) ────────────────────────────────────
  app.get("/api/games/:id/history", asyncHandler(gamesCtrl.getMoveHistory.bind(gamesCtrl)));
  app.get("/api/games/:id/text-state", asyncHandler(gamesCtrl.getTextState.bind(gamesCtrl)));

  // ── Lobby, Account & Leaderboard (From Main) ──────────────────────────────
  if (lobbyCtrl) {
    app.post("/api/lobby", asyncHandler(lobbyCtrl.createLobby.bind(lobbyCtrl)));
    app.get("/api/lobby/:code", asyncHandler(lobbyCtrl.getLobbyByCode.bind(lobbyCtrl)));
    app.post("/api/lobby/:code/join", asyncHandler(lobbyCtrl.joinLobby.bind(lobbyCtrl)));
    app.delete("/api/lobby/:id/player/:playerId", asyncHandler(lobbyCtrl.kickPlayer.bind(lobbyCtrl)));
    app.post("/api/lobby/:id/start", asyncHandler(lobbyCtrl.startLobby.bind(lobbyCtrl)));
    app.delete("/api/lobby/:id", asyncHandler(lobbyCtrl.deleteLobby.bind(lobbyCtrl)));
  }

  if (accountController) {
    app.delete(
      "/api/account",
      requireAuth,
      asyncHandler(accountController.deleteAccount.bind(accountController)),
    );
  }

  if (leaderboardController) {
    app.get("/api/leaderboard/global", asyncHandler(
      leaderboardController.getGlobal.bind(leaderboardController)
    ));
  }

  // ── Swagger UI ────────────────────────────────────────────────────────────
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
