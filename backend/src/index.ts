import { existsSync } from "fs";
import { resolve } from "path";
import dotenv from "dotenv";

const envPaths = [
  resolve(__dirname, "../.env"),
  resolve(__dirname, "../.env.example"),
  resolve(process.cwd(), ".env"),
  resolve(process.cwd(), ".env.example"),
];

let envLoaded = false;
for (const envFile of envPaths) {
  if (!existsSync(envFile)) continue;
  const result = dotenv.config({ path: envFile });
  if (result.error) throw result.error;
  envLoaded = true;
  if (envFile.endsWith(".env.example")) {
    console.warn("Loaded backend environment from .env.example");
  }
  break;
}

if (!envLoaded) {
  dotenv.config();
}

if (!process.env.DATABASE_URL || !process.env.GAME_DATABASE_URL) {
  console.warn(
    "[Backend] DATABASE_URL or GAME_DATABASE_URL is not set after env loading. " +
    "Game DB persistence will be disabled unless these variables are present.",
  );
} else {
  console.log(
    `[Backend] Loaded env: DATABASE_URL=${process.env.DATABASE_URL ? "yes" : "no"}, GAME_DATABASE_URL=${process.env.GAME_DATABASE_URL ? "yes" : "no"}`,
  );
}
//************************
// This for DB Connection Troubleshooting, while Testing */


import { createServer }                          from "http";
import { Server }                                from "socket.io";
import type { IGameRepository }                  from "../../core/ports/IGameRepository";
import type { GameSnapshot }                     from "../../core/models/GameEngine";
import { GameStateRepository }                   from "../../core/infrastructure/driven/GameStateRepository";
import { DiceHttpAdapter }                       from "../../core/infrastructure/driven/DiceHttpAdapter";
import { SocketAdapter }                         from "./adapters/in/SocketAdapter";
import type { IDiceService }                     from "../../core/ports/IDiceService";
import { GameService }                           from "./application/services/GameService";
import { GameManagementRepository }              from "./adapters/out/repositories/GameManagementRepository";

// Prisma clients are optional for lightweight testing. Try to require them at runtime.
let MainPrismaClient: any = null;
let GamePrismaClient: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  MainPrismaClient = require("@prisma/client-main").PrismaClient;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  GamePrismaClient = require("@prisma/client-game").PrismaClient;
} catch (err) {
  console.warn("Prisma clients not available — running without DB clients");
}

class InMemoryGameRepository implements IGameRepository {
  private readonly snapshots = new Map<string, GameSnapshot>();

  async saveInitialState(
    snapshot: GameSnapshot,
    _gameFormat: string,
    _level: number,
    _mode: string,
  ): Promise<void> {
    this.snapshots.set(snapshot.gameId, snapshot);
  }

  async saveStateAfterRoll(snapshot: GameSnapshot): Promise<void> {
    this.snapshots.set(snapshot.gameId, snapshot);
  }

  async saveStateAfterMove(snapshot: GameSnapshot): Promise<void> {
    this.snapshots.set(snapshot.gameId, snapshot);
  }

  async markGameEnded(
    gameId: string,
    _durationMs: bigint,
    _finalScores: any[],
  ): Promise<void> {
    const snapshot = this.snapshots.get(gameId);
    if (snapshot) {
      this.snapshots.set(gameId, { ...snapshot, isGameOver: true });
    }
  }

  async loadLatestState(gameId: string): Promise<GameSnapshot | null> {
    return this.snapshots.get(gameId) ?? null;
  }
}

class RandomDiceService implements IDiceService {
  async roll(): Promise<number> {
    return Math.floor(Math.random() * 6) + 1;
  }
}

const port = Number(process.env.PORT) || 3000;

// --- DB clients ---
let mainDb: any = null;
let gameDb: any = null;
if (MainPrismaClient && GamePrismaClient) {
  try {
    mainDb = new MainPrismaClient();
    gameDb = new GamePrismaClient();
  } catch (err) {
    console.warn("Prisma client initialization failed, continuing without DB:", err);
    mainDb = null;
    gameDb = null;
  }
}

// --- Core driven adapters ---
const gameRepository: IGameRepository =
  (mainDb && gameDb)
    ? new GameStateRepository(mainDb, gameDb)
    : new InMemoryGameRepository();

if (!mainDb || !gameDb) {
  console.warn("[Backend] Using InMemoryGameRepository — game state will not persist");
}


const diceService: IDiceService = process.env.DICE_SERVICE_URL
  ? new DiceHttpAdapter(process.env.DICE_SERVICE_URL)
  : new RandomDiceService();

async function bootstrap() {
  const { createApp } = await import("./app");
  
  let gameManagementRepo;
  if (mainDb && gameDb) {
    gameManagementRepo = new GameManagementRepository(mainDb, gameDb);
  } else {
    console.warn("[Backend] Using fallback for GameService — game state will not persist");
    // Create a minimal fallback if DBs are not available
    gameManagementRepo = {
      getAllGamesByStatus: async () => [],
      getGameById: async () => null,
      saveGame: async () => {},
      updateGame: async () => {},
    };
  }
  
  const gameService = new GameService(gameManagementRepo);
  const app = createApp({ gameService });
  const server = createServer(app);

  // --- Socket.IO ---
  const io = new Server(server, {
    cors: { origin: "*" }, // TODO: tighten in production
  });

  const socketAdapter = new SocketAdapter(io, diceService, gameRepository);

  io.on("connection", (socket) => {
    console.log(`Client connected: ${socket.id}`);
    socketAdapter.registerEvents(socket);
  });

  // --- Start ---
  server.listen(port, () => {
    console.log(`Backend listening on :${port}`);
  });
}

bootstrap().catch((err) => {
  console.error("Backend bootstrap failed", err);
  process.exit(1);
});