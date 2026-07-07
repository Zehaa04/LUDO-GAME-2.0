import http from 'http';
import { Server as IOServer } from 'socket.io';
import { io as ClientIo } from 'socket.io-client';
import { SocketGameRealtimePublisher } from '../src/adapters/out/realtime/SocketGameRealtimePublisher';
import { configureRealtimeServer } from '../src/adapters/in/realtime/configureRealtimeServer';
import { GameService } from '../src/application/services/GameService';
import { BotService } from '../src/application/services/BotService';
import { ConsoleEventPublisher } from '../src/adapters/out/publishers/ConsoleEventPublisher';
import { GameManagementRepository } from '../src/adapters/out/repositories/GameManagementRepository';
import { GameEventRepository } from '../src/adapters/out/repositories/GameEventRepository';
import { PlayerRepository } from '../src/adapters/out/repositories/PlayerRepository';

// Minimal mock DB stubs similar to tests
const buildMainDb = () => ({
  game: { create: async () => undefined, update: async () => undefined, findMany: async () => [], findUnique: async () => null },
  playerGame: { updateMany: async () => undefined },
  // used by CoreGameRepositoryAdapter.markGameEnded
  player: { findUnique: async () => null },
  statsPlayer: { upsert: async () => undefined },
});

const buildGameDb = () => ({
  gameState: { create: async () => undefined, aggregate: async () => ({ _max: { serialNo: 1 } }), findFirst: async () => null, findMany: async () => [] },
});

(async function run() {
  const mainDb = buildMainDb() as any;
  const gameDb = buildGameDb() as any;

  const gameRepository = new (GameManagementRepository as any)(mainDb, gameDb);
  const eventRepository = {
    saveEvent: async () => undefined,
    getEventsByGameId: async () => [],
    getAllEvents: async () => [],
  } as any;
  const eventPublisher = new ConsoleEventPublisher();
  const diceService = { roll: async () => Math.floor(Math.random() * 6) + 1 };

  const botService = new BotService(diceService as any);
  const realtimePublisher = new SocketGameRealtimePublisher();

  const gameService = new GameService(
    gameRepository as any,
    eventRepository as any,
    eventPublisher as any,
    mainDb,
    gameDb,
    diceService as any,
    botService as any,
    realtimePublisher as any,
  );

  // HTTP + Socket.IO server
  const appServer = http.createServer();
  const io = configureRealtimeServer(appServer, { gameStateReader: gameService as any });
  realtimePublisher.bind(io as unknown as any);

  const port = 4002;
  appServer.listen(port, async () => {
    console.log('Smoke server listening on', port);

    // Create a game with 1 human "Guest" and 3 AI players
    console.log('Creating game with Guest + 3 AI...');
    const gameState = await gameService.createGame(['Guest'], 2, 3);
    console.log('Game created:', gameState.id, 'currentTurn=', gameState.currentTurn);

    // Connect a socket client to observe events
    const client = ClientIo(`http://localhost:${port}`);
    client.on('connect', () => console.log('Client connected', client.id));
    client.on('game:updated', (g: any) => console.log('EVENT game:updated', JSON.stringify(g).slice(0, 400)));
    client.on('game:state', (g: any) => console.log('EVENT game:state', JSON.stringify(g).slice(0, 400)));

    // Wait 8 seconds to observe events then exit
    setTimeout(async () => {
      console.log('Done observing; shutting down.');
      client.close();
      io.close();
      appServer.close(() => process.exit(0));
    }, 8000);
  });
})();
