import { SimpleBot } from "@core/bot/SimpleBot";
import { Game } from "@core/models/Game";
import { GameSnapshot } from "@core/models/GameEngine";
import { PlayerColor } from "@core/models/types";
import { IDiceService } from "@core/ports/IDiceService";
import { IGameRealtimePublisher } from "../../ports/IGameRealtimePublisher";

interface BotInstance {
  playerName: string;
  instance: SimpleBot;
}

export interface BotTurnResult {
  playerName: string;
  diceValue: number;
  skipped: boolean;
  figureId?: number;
  fromTileId?: string;
  toTileId?: string;
  snapshot: GameSnapshot;
}

export class BotService {
  private readonly bots = new Map<string, Map<string, BotInstance>>();
  private readonly games = new Map<string, Game>();
  private readonly runningGames = new Set<string>();

  constructor(
    private readonly diceService: IDiceService,
    private readonly realtimePublisher?: IGameRealtimePublisher,
  ) {}

  addBot(gameId: string, game: Game): void {
    this.games.set(gameId, game);

    const registeredBots = this.bots.get(gameId) ?? new Map<string, BotInstance>();
    const player = game
      .getSnapshot()
      .players.find((candidate) => candidate.isAI && !registeredBots.has(candidate.name));

    if (!player) {
      throw new Error("No unregistered AI player found in game");
    }

    registeredBots.set(player.name, {
      playerName: player.name,
      instance: SimpleBot.createForGame(
        game.getGameEngine(),
        player.color as PlayerColor,
        this.diceService,
      ),
    });
    this.bots.set(gameId, registeredBots);
  }

  removeBot(gameId: string, playerName: string): void {
    const gameBots = this.bots.get(gameId);
    gameBots?.delete(playerName);
    if (gameBots?.size === 0) {
      this.unregisterGame(gameId);
    }
  }

  hasActiveBot(gameId: string, playerName: string): boolean {
    return this.bots.get(gameId)?.has(playerName) ?? false;
  }

  async handleTurnChange(gameId: string): Promise<BotTurnResult[]> {
    if (this.runningGames.has(gameId)) {
      return [];
    }

    const game = this.games.get(gameId);
    const gameBots = this.bots.get(gameId);
    if (!game || !gameBots) {
      return [];
    }

    this.runningGames.add(gameId);
    const results: BotTurnResult[] = [];

    try {
      for (let turn = 0; turn < 20; turn += 1) {
        const beforeRoll = game.getSnapshot();
        if (beforeRoll.isGameOver) {
          this.unregisterGame(gameId);
          break;
        }

        const bot = gameBots.get(beforeRoll.currentPlayerName);
        if (!bot) {
          break;
        }

        const diceValue = beforeRoll.lastDiceValue ?? await game.rollDice(bot.playerName);
        
        this.realtimePublisher?.gameAction(gameId, "DICE_ROLLED", { playerId: bot.playerName, diceValue });
        
        const afterRoll = game.getSnapshot();

        if (
          afterRoll.currentPlayerName !== bot.playerName ||
          afterRoll.lastDiceValue === null
        ) {
          results.push({
            playerName: bot.playerName,
            diceValue,
            skipped: false,
            snapshot: afterRoll,
          });
          continue;
        }

        const playerBeforeMove = afterRoll.players.find(
          (player) => player.name === bot.playerName,
        );
        const decision = await bot.instance.makeSmartMove(bot.playerName, diceValue);

        if (!decision) {
          game.skipMove(bot.playerName);
          this.realtimePublisher?.gameAction(gameId, "TURN_SKIPPED", { playerId: bot.playerName });
        }

        const afterMove = game.getSnapshot();
        const figureBeforeMove = decision
          ? playerBeforeMove?.figures.find((figure) => figure.id === decision.figureId)
          : undefined;
        const figureAfterMove = decision
          ? afterMove.players
              .find((player) => player.name === bot.playerName)
              ?.figures.find((figure) => figure.id === decision.figureId)
          : undefined;

        results.push({
          playerName: bot.playerName,
          diceValue,
          skipped: !decision,
          figureId: decision?.figureId,
          fromTileId: figureBeforeMove?.currentTileId,
          toTileId: figureAfterMove?.currentTileId,
          snapshot: afterMove,
        });

        if (decision) {
          this.realtimePublisher?.gameAction(gameId, "PIECE_MOVED", {
            playerId: bot.playerName,
            pieceId: decision.figureId,
            from: figureBeforeMove?.currentTileId,
            to: figureAfterMove?.currentTileId,
          });
        }
      }
    } finally {
      this.runningGames.delete(gameId);
    }

    return results;
  }

  unregisterGame(gameId: string): void {
    this.games.delete(gameId);
    this.bots.delete(gameId);
    this.runningGames.delete(gameId);
  }
}
