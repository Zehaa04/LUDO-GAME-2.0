// backend/src/index.ts

import { createApp }                             from "./app";
import { createServer }                          from "http";
import { Server }                                from "socket.io";
import type { IGameRepository }                  from "../../core/ports/IGameRepository";
import type { GameSnapshot }                     from "../../core/models/GameEngine";
import { GameStateRepository }                   from "../../core/infrastructure/driven/GameStateRepository";
import { DiceHttpAdapter }                       from "../../core/infrastructure/driven/DiceHttpAdapter";
import { SocketAdapter }                         from "./adapters/in/SocketAdapter";
import type { IDiceService }                     from "../../core/ports/IDiceService";

// Prisma client is optional for lightweight testing. Try to require at runtime.
let MainPrismaClient: any = null;
let GamePrismaClient: any = null;
// Disabled for now — use InMemoryGameRepository for testing
// try {
//   // eslint-disable-next-line @typescript-eslint/no-var-requires
//   MainPrismaClient = require("@prisma/client").PrismaClient;
//   GamePrismaClient = require("@prisma/client").PrismaClient;
// } catch (err) {
//   console.warn("@prisma/client not available — running without DB clients");
// }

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

// --- Express app ---
const app    = createApp();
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