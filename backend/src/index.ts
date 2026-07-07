import { createServer } from "http";
import { createApp } from "./app";
import { loadConfig } from "./config/env";
import { configureRealtimeServer } from "./adapters/in/realtime/configureRealtimeServer";
import { GameManagementRepository } from "./adapters/out/repositories/GameManagementRepository";
import { GameEventRepository } from "./adapters/out/repositories/GameEventRepository";
import { LobbyRepository } from "./adapters/out/repositories/LobbyRepository";
import { PlayerRepository } from "./adapters/out/repositories/PlayerRepository";
import { ConsoleEventPublisher } from "./adapters/out/publishers/ConsoleEventPublisher";
import { SocketGameRealtimePublisher } from "./adapters/out/realtime/SocketGameRealtimePublisher";
import { SocketLobbyRealtimePublisher } from "./adapters/out/realtime/SocketLobbyRealtimePublisher";
import { GameService } from "./application/services/GameService";
import { BotService } from "./application/services/BotService";
import { LobbyService } from "./application/services/LobbyService";
import { ReadinessService } from "./application/services/ReadinessService";
import { PrismaReadinessCheck } from "./adapters/out/readiness/PrismaReadinessCheck";
import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import { PrismaClient as GamePrismaClient } from "@prisma/client-game";
import { KeycloakReadinessCheck } from "./adapters/out/readiness/KeycloakReadinessCheck";
import { WebSocketReadinessCheck } from "./adapters/out/readiness/WebSocketReadinessCheck";
import { LeaderboardRepository } from "./adapters/out/repositories/LeaderboardRepository";
import { GetGlobalLeaderboardUseCase } from "./application/services/usecases/GetGlobalLeaderboardUseCase";
import { LeaderboardController } from "./controllers/LeaderboardController";
import { HttpDiceService } from "./adapters/out/dice/HttpDiceService";
import { KeycloakSessionAdapter } from "./adapters/out/auth/KeycloakSessionAdapter";
import { KeycloakIdentityAdminAdapter } from "./adapters/out/auth/KeycloakIdentityAdminAdapter";
import { AuthSessionService } from "./application/services/AuthSessionService";
import { DeleteAccountUseCase } from "./application/services/usecases/DeleteAccountUseCase";
import { AuthController } from "./controllers/AuthController";
import { AccountController } from "./controllers/AccountController";

const config = loadConfig();

// ── Infrastructure ────────────────────────────────────────────────────────────
const mainDb = new MainPrismaClient({ datasources: { db: { url: config.databaseUrl } } });
const gameDb = new GamePrismaClient({ datasources: { db: { url: config.gameDatabaseUrl } } });

// ── Adapters (out) ────────────────────────────────────────────────────────────
const gameRepository = new GameManagementRepository(mainDb, gameDb);
const eventRepository = new GameEventRepository(gameDb);
const eventPublisher = new ConsoleEventPublisher();
const realtimePublisher = new SocketGameRealtimePublisher();
const lobbyRealtimePublisher = new SocketLobbyRealtimePublisher();
const playerRepository = new PlayerRepository(mainDb);
const lobbyRepository = new LobbyRepository(mainDb, playerRepository);
const leaderboardRepository = new LeaderboardRepository(mainDb);
const getGlobalLeaderboardUseCase = new GetGlobalLeaderboardUseCase(leaderboardRepository);
const leaderboardController = new LeaderboardController(getGlobalLeaderboardUseCase);
const diceService = new HttpDiceService(process.env.DICE_SERVICE_URL);
const keycloakUrl = process.env.KEYCLOAK_URL ?? "http://192.168.64.139:8080";
const keycloakRealm = process.env.KEYCLOAK_REALM ?? "isep-01";
const frontendUrl = (process.env.FRONTEND_URL ?? config.corsOrigins?.[0] ?? "http://localhost:5173")
  .replace(/\/$/, "");
const secureCookies = process.env.AUTH_COOKIE_SECURE === "true";
const sessionAdapter = new KeycloakSessionAdapter(
  keycloakUrl,
  keycloakRealm,
  process.env.KEYCLOAK_FRONTEND_CLIENT_ID ?? "frontend",
);
const identityAdmin = new KeycloakIdentityAdminAdapter(
  keycloakUrl,
  keycloakRealm,
  process.env.KEYCLOAK_ADMIN_CLIENT_ID,
  process.env.KEYCLOAK_ADMIN_CLIENT_SECRET,
);
const authController = new AuthController(
  new AuthSessionService(sessionAdapter),
  frontendUrl,
  secureCookies,
);
const accountController = new AccountController(
  new DeleteAccountUseCase(playerRepository, identityAdmin),
  secureCookies,
);

const readinessService = new ReadinessService([
  new PrismaReadinessCheck("db-main", mainDb),
  new PrismaReadinessCheck("db-game", gameDb),
  new KeycloakReadinessCheck("keycloak", keycloakUrl),
]);

// ── Application services ─────────────────────────────────────────────────────
const botService = new BotService(diceService);

const gameService = new GameService(
  gameRepository,
  eventRepository,
  eventPublisher,
  mainDb,
  gameDb,
  diceService,
  botService,
  realtimePublisher,
);

const lobbyService = new LobbyService(
  lobbyRepository,
  playerRepository,
  gameRepository,
  mainDb,
  gameService,
);

// ── Express app ───────────────────────────────────────────────────────────────
const app = createApp({
  gameService,
  lobbyService,
  readinessService,
  realtimePublisher,
  lobbyRealtimePublisher,
  leaderboardController,
  authController,
  accountController,
  corsOrigins: config.corsOrigins,
  isProduction: config.isProduction,
});

// ── HTTP + Socket.IO ──────────────────────────────────────────────────────────
const httpServer = createServer(app);
const realtimeServer = configureRealtimeServer(httpServer, {
  corsOrigins: config.corsOrigins,
  gameStateReader: {
    getGameById: (gameId) => gameService.getGameViewById(gameId),
  },
});
realtimePublisher.bind(realtimeServer);
lobbyRealtimePublisher.bind(realtimeServer);

readinessService.addCheck(new WebSocketReadinessCheck("websocket", realtimeServer));


const server = httpServer.listen(config.port, () => {
  console.log(`Backend listening on :${config.port}`);
  if (!config.isProduction) {
    console.log(`Swagger UI  → http://localhost:${config.port}/api-docs`);
    console.log(`Health      → http://localhost:${config.port}/health`);
  }
});

// ── Graceful shutdown ─────────────────────────────────────────────────────────
const shutdown = (signal: string) => {
  console.log(`Received ${signal}, shutting down`);

  const timeout = setTimeout(() => {
    console.error("Forced shutdown after timeout");
    process.exit(1);
  }, config.shutdownTimeoutMs);

  server.close(async (error) => {
    clearTimeout(timeout);
    try {
      await new Promise<void>((resolve) => realtimeServer.close(() => resolve()));
      await Promise.all([mainDb.$disconnect(), gameDb.$disconnect()]);
      process.exit(error ? 1 : 0);
    } catch (disconnectError) {
      console.error(disconnectError);
      process.exit(1);
    }
  });
};

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
