import http from 'http';
import { SocketGameRealtimePublisher } from '../src/adapters/out/realtime/SocketGameRealtimePublisher';
import { configureRealtimeServer } from '../src/adapters/in/realtime/configureRealtimeServer';
import { GameService } from '../src/application/services/GameService';
import { BotService as RealBotService } from '../src/application/services/BotService';
import { ConsoleEventPublisher } from '../src/adapters/out/publishers/ConsoleEventPublisher';
import { GameManagementRepository } from '../src/adapters/out/repositories/GameManagementRepository';
import { GameEventRepository } from '../src/adapters/out/repositories/GameEventRepository';
import { Game } from '../../core/models/Game';

// Lightweight mocks for DB adapters
const buildMainDb = () => ({
  game: { create: async () => undefined, update: async () => undefined, findMany: async () => [], findUnique: async () => null },
  playerGame: { updateMany: async () => undefined },
  player: { findUnique: async () => null },
  statsPlayer: { upsert: async () => undefined },
});
const buildGameDb = () => ({
  gameState: { create: async () => undefined, aggregate: async () => ({ _max: { serialNo: 1 } }), findFirst: async () => null, findMany: async () => [] },
  gameEvent: { create: async () => undefined },
});

const gameRepository = (mainDb: any, gameDb: any) => new (GameManagementRepository as any)(mainDb, gameDb);

function buildDefaultRepos() {
  const main = buildMainDb();
  const game = buildGameDb();
  const eventRepositoryMock = { saveEvent: async () => undefined, getEventsByGameId: async () => [] } as any;
  return { main, game, gameRepo: gameRepository(main, game), eventRepositoryMock };
}

// Custom BotService to allow injecting a custom bot instance per game
class CustomBotService extends RealBotService {
  private customInstances = new Map<string, any>();

  setCustomBot(gameId: string, playerName: string, instance: any) {
    const map = this['bots'].get(gameId) ?? new Map();
    map.set(playerName, { playerName, instance });
    this['bots'].set(gameId, map);
  }

  // expose addBot wrapper
  exposeAddBot(gameId: string, game: Game) {
    return super.addBot(gameId, game);
  }
}

async function runScenario1_diceFailure() {
  console.log('\n=== Scenario 1: Dice service failure (bot refuses to roll) ===');
    const { main, game, gameRepo, eventRepositoryMock } = buildDefaultRepos();

  // dice service that throws
  const diceService = { roll: async () => { throw new Error('dice service unavailable'); } };
  const botService = new CustomBotService(diceService as any);
  const realtimePublisher = new SocketGameRealtimePublisher();
  const eventPublisher = new ConsoleEventPublisher();

    const gs = new GameService(gameRepo as any, eventRepositoryMock as any, eventPublisher as any, main as any, game as any, diceService as any, botService as any, realtimePublisher as any);

  try {
    const gameState = await gs.createGame(['Guest'], 0, 1);
    console.log('Created game', gameState.id, 'currentTurn=', gameState.currentTurn);
  } catch (e) {
    console.log('createGame threw', e);
  }

  // Wait a moment to let logs flush
  await new Promise((r) => setTimeout(r, 500));
}

async function runScenario2_skipDespiteValidMove() {
  console.log('\n=== Scenario 2: Bot decides to skip while a valid move exists ===');
  const { main, game, gameRepo, eventRepositoryMock } = buildDefaultRepos();

  // deterministic dice: human roll 6 then bot roll 3
  let calls = 0;
  const diceService = { roll: async () => { calls++; return calls === 1 ? 6 : 3; } };
  const botService = new CustomBotService(diceService as any);
  const realtimePublisher = new SocketGameRealtimePublisher();
  const eventPublisher = new ConsoleEventPublisher();

    const gs = new GameService(gameRepo as any, eventRepositoryMock as any, eventPublisher as any, main as any, game as any, diceService as any, botService as any, realtimePublisher as any);

  // Create game (Guest + 1 AI)
  const state = await gs.createGame(['Guest'], 0, 1);
  console.log('Initial currentTurn=', state.currentTurn);

  // Simulate Guest rolls a 6 and moves a piece out so AI has a valid target later
  const gamesMap = (gs as any).games;
  const gameId = state.id;
  const g: Game = gamesMap.get(gameId);

  // Human rolls
  const hv = await g.rollDice('Guest');
  console.log('Guest rolled', hv);

  // If hv === 6 move a piece: pick pieceId 0
  try {
    await g.handleMoveRequest({ currentPlayerTurn: 'Guest', diceValue: hv, pieceId: 0 });
    console.log('Guest moved piece 0');
  } catch (err) {
    console.log('Guest move failed', err);
  }

  // Now ensure it's AI's turn and AI has a figure on track to have a valid move
  console.log('Post-guest snapshot currentTurn=', g.getSnapshot().currentPlayerName);

  // Override the bot instance to always return null (wants to skip)
  const registeredBots = (botService as any).bots.get(gameId) as Map<string, any>;
  const botEntry = registeredBots?.values().next().value;
  if (botEntry) {
    const inst = {
      makeSmartMove: async () => null,
      makeMove: async () => ({ valid: false }),
      rollDice: async () => 3,
    };
    // replace instance
    (registeredBots as Map<string, any>).set(botEntry.playerName, { playerName: botEntry.playerName, instance: inst });
    console.log('Replaced bot instance to simulate skip decision');
  }

  // Trigger bot turns via GameService.startBotTurns by calling startBotTurns indirectly via createGame? We'll call movePiece with human no-op to invoke startBotTurns.
  // Instead call private startBotTurns via (gs as any).startBotTurns
  const turns = await (gs as any).startBotTurns(gameId);
  console.log('Bot turns returned', turns.length);
  console.log('Snapshot after bot turns currentTurn=', g.getSnapshot().currentPlayerName);

  await new Promise((r) => setTimeout(r, 500));
}

async function runScenario3_moveButNoRealtime() {
  console.log('\n=== Scenario 3: Bot moves but realtime publisher drops events ===');
  const { main, game, gameRepo, eventRepositoryMock } = buildDefaultRepos();

  const diceService = { roll: async () => 4 };

  // BotService normal
  const botService = new CustomBotService(diceService as any);

  // Realtime publisher that silently swallows calls (simulates dropped network)
  const realtimePublisher = {
    bind: () => {},
    gameUpdated: (g: any) => { /* drop */ },
    gameCreated: (g: any) => { /* drop */ },
  } as any;

  const eventPublisher = new ConsoleEventPublisher();
  const gs = new GameService(gameRepo as any, eventRepositoryMock as any, eventPublisher as any, main as any, game as any, diceService as any, botService as any, realtimePublisher as any);

  const state = await gs.createGame(['Guest'], 0, 1);
  console.log('Created game', state.id, 'currentTurn=', state.currentTurn);

  // Now simulate Guest skipping to hand turn to bot
  const gamesMap = (gs as any).games;
  const g: Game = gamesMap.get(state.id);

  // Guest roll and skip: roll dice then skip
  try {
    const v = await g.rollDice('Guest');
    console.log('Guest rolled', v, 'then skipping');
    g.skipMove('Guest');
  } catch (e) {
    console.log('Guest skip/roll error', e);
  }

  // Call startBotTurns
  const turns = await (gs as any).startBotTurns(state.id);
  console.log('Bot turns count', turns.length);
  console.log('RealtimePublisher was a dropper; check db snapshots or server logs to confirm saved state');

  await new Promise((r) => setTimeout(r, 500));
}

(async function main() {
  await runScenario1_diceFailure();
  await runScenario2_skipDespiteValidMove();
  await runScenario3_moveButNoRealtime();
  console.log('\nSimulation finished');
  process.exit(0);
})();
