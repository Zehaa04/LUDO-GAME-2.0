import { createApp } from "./app";
import { PrismaGameRepository } from "./adapters/out/repositories";
import { GameService } from "./application/services";
import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import { PrismaClient as GamePrismaClient } from "@prisma/client-game";

const port = Number(process.env.PORT) || 3000;

const mainDb = new MainPrismaClient();
const gameDb = new GamePrismaClient();

const gameRepository = new PrismaGameRepository(mainDb, gameDb);

const gameService = new GameService(gameRepository);

const app = createApp({ gameService });

app.listen(port, () => {
  console.log(`Backend listening on :${port}`);
});