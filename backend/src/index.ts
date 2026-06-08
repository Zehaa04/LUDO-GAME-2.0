import { createApp } from "./app";
import { GameManagementRepository } from "./adapters/out/repositories/GameManagementRepository";
import { GameService } from "./application/services/GameService";
import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import { PrismaClient as GamePrismaClient } from "@prisma/client-game";

const port = Number(process.env.PORT) || 3000;

const mainDb = new MainPrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
const gameDb = new GamePrismaClient({ datasources: { db: { url: process.env.GAME_DATABASE_URL } } });

const gameRepository = new GameManagementRepository(mainDb, gameDb);
const gameService = new GameService(gameRepository);

const app = createApp({ gameService });

app.listen(port, () => {
  console.log(`Backend listening on :${port}`);
});