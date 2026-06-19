import { createServer } from "http";
import { createApp } from "./app";
import { loadConfig } from "./config/env";
import { configureRealtimeServer } from "./adapters/in/realtime/configureRealtimeServer";
import { GameManagementRepository } from "./adapters/out/repositories/GameManagementRepository";
import { GameEventRepository } from "./adapters/out/repositories/GameEventRepository";
import { ConsoleEventPublisher } from "./adapters/out/publishers/ConsoleEventPublisher";
import { SocketGameRealtimePublisher } from "./adapters/out/realtime/SocketGameRealtimePublisher";
import { GameService } from "./application/services/GameService";
import { ReadinessService } from "./application/services/ReadinessService";
import { PrismaReadinessCheck } from "./adapters/out/readiness/PrismaReadinessCheck";
import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import { PrismaClient as GamePrismaClient } from "@prisma/client-game";

const config = loadConfig();

const mainDb = new MainPrismaClient({ datasources: { db: { url: config.databaseUrl } } });
const gameDb = new GamePrismaClient({ datasources: { db: { url: config.gameDatabaseUrl } } });

const gameRepository = new GameManagementRepository(mainDb, gameDb);
const eventRepository = new GameEventRepository(gameDb);
const eventPublisher = new ConsoleEventPublisher();
const realtimePublisher = new SocketGameRealtimePublisher();
const readinessService = new ReadinessService([
  new PrismaReadinessCheck("db-main", mainDb),
  new PrismaReadinessCheck("db-game", gameDb),
]);
const gameService = new GameService(gameRepository, eventRepository, eventPublisher);

const app = createApp({
  gameService,
  readinessService,
  realtimePublisher,
  corsOrigins: config.corsOrigins,
  isProduction: config.isProduction,
});

const httpServer = createServer(app);
const realtimeServer = configureRealtimeServer(httpServer, {
  corsOrigins: config.corsOrigins,
  gameStateReader: gameService,
});
realtimePublisher.bind(realtimeServer);

const server = httpServer.listen(config.port, () => {
  console.log(`Backend listening on :${config.port}`);
});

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
