import { SimpleBot } from "@core/bot/SimpleBot";
import { Game } from "@core/models/Game";
import { GameSnapshot } from "@core/models/GameEngine";
import { PlayerColor } from "@core/models/types";
import { IDiceService } from "@core/ports/IDiceService";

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

  constructor(private readonly diceService: IDiceService) {}

  addBot(gameId: string, game: Game): void {
    this.games.set(gameId, game);

    const registeredBots = this.bots.get(gameId) ?? new Map<string, BotInstance>();
    const player = game
      .getSnapshot()
      .players.find((candidate) => candidate.isAI && !registeredBots.has(candidate.name));

    if (!player) {
      throw new Error("No unregistered AI player found in game");
    }

    const instance = SimpleBot.createForGame(
      game.getGameEngine(),
      player.color as PlayerColor,
      this.diceService,
    );

    console.log(`[BotService] addBot game=${gameId} bot=${player.name} color=${player.color}`);

    registeredBots.set(player.name, {
      playerName: player.name,
      instance,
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
      console.log(`[BotService] handleTurnChange skipped: already running for game=${gameId}`);
      return [];
    }

    const game = this.games.get(gameId);
    const gameBots = this.bots.get(gameId);
    if (!game || !gameBots) {
      console.log(`[BotService] handleTurnChange aborted: missing game or bots for game=${gameId}`);
      return [];
    }

    this.runningGames.add(gameId);
    const results: BotTurnResult[] = [];

    try {
      for (let turn = 0; turn < 20; turn += 1) {
        const beforeRoll = game.getSnapshot();
        if (!beforeRoll) {
          console.warn(`[BotService] correlation=${gameId}-${Date.now()} game=${gameId} received no snapshot; stopping bot loop`);
          break;
        }

        const correlationId = `${gameId}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
        console.log(`[BotService] correlation=${correlationId} game=${gameId} turn=${turn} currentPlayer=${beforeRoll.currentPlayerName} lastDiceValue=${beforeRoll.lastDiceValue}`);

        if (beforeRoll.isGameOver) {
          console.log(`[BotService] game=${gameId} is over; unregistering bots`);
          this.unregisterGame(gameId);
          break;
        }

        const bot = gameBots.get(beforeRoll.currentPlayerName);
        if (!bot) {
          console.log(`[BotService] game=${gameId} current player ${beforeRoll.currentPlayerName} is not a bot; stopping bot loop`);
          break;
        }

        const diceValue = beforeRoll.lastDiceValue ?? await game.rollDice(bot.playerName);
        console.log(`[BotService] game=${gameId} bot=${bot.playerName} rolled ${diceValue}`);
        const afterRoll = game.getSnapshot();
        if (!afterRoll) {
          console.warn(`[BotService] correlation=${correlationId} game=${gameId} received no post-roll snapshot; stopping bot loop`);
          break;
        }

        if (
          afterRoll.currentPlayerName !== bot.playerName ||
          afterRoll.lastDiceValue === null
        ) {
          console.log(`[BotService] game=${gameId} bot=${bot.playerName} turn ended without move; next player=${afterRoll.currentPlayerName}`);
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
          console.log(`[BotService] correlation=${correlationId} game=${gameId} bot=${bot.playerName} has no move and will skip`);
          try {
            game.skipMove(bot.playerName);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            if (message.includes("Cannot skip — a valid move exists")) {
              console.warn(`[BotService] correlation=${correlationId} bot=${bot.playerName} skipMove failed because a valid move exists; forcing a legal move`);
              const forcedMove = await this.forceBotMove(game, gameId, bot, diceValue, playerBeforeMove, correlationId);
              if (forcedMove) {
                results.push(forcedMove);
                continue;
              }
            }

            // Enhanced diagnostics to catch unexpected skipMove failures in production
            try {
              const board = game.getGameEngine().getBoard();
              const playerSnapshot = afterRoll.players.find((p) => p.name === bot.playerName);
              const candidates = (playerSnapshot?.figures ?? []).map((f) => {
                const destination = board.computeDestination(f.currentTileId, diceValue, playerSnapshot?.color as any);
                const occupants = destination ? board.getOccupants(destination) : [];
                return {
                  figureId: f.id,
                  currentTileId: f.currentTileId,
                  computedDestination: destination,
                  occupantsCount: occupants.length,
                };
              });

              console.warn(`[BotService] correlation=${correlationId} skipMove failed for bot=${bot.playerName} game=${gameId} — collecting diagnostics`);
              console.warn({
                correlationId,
                gameId,
                bot: bot.playerName,
                diceValue,
                beforeRoll,
                afterRoll,
                candidateFigures: candidates,
                error: (error && (error as Error).message) || error,
                stack: (error && (error as Error).stack) || undefined,
              });
            } catch (diagError) {
              console.warn(`[BotService] correlation=${correlationId} failed to collect diagnostics`, diagError);
            }

            console.warn(`[BotService] correlation=${correlationId} game=${gameId} skipMove failed for bot=${bot.playerName}`, error);

            results.push({
              playerName: bot.playerName,
              diceValue,
              skipped: false,
              snapshot: game.getSnapshot(),
            });

            break;
          }
        } else {
          console.log(`[BotService] game=${gameId} bot=${bot.playerName} decided to move figure ${decision.figureId}`);
        }

        const afterMove = game.getSnapshot();
        const figureBeforeMove = decision
          ? playerBeforeMove?.figures.find((figure: { id: number }) => figure.id === decision.figureId)
          : undefined;
        const figureAfterMove = decision
          ? afterMove.players
              .find((player) => player.name === bot.playerName)
              ?.figures.find((figure: { id: number }) => figure.id === decision.figureId)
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
      }
    } catch (error) {
      console.error(`[BotService] handleTurnChange failed for game=${gameId}`, error);
      throw error;
    } finally {
      this.runningGames.delete(gameId);
    }

    console.log(`[BotService] handleTurnChange completed for game=${gameId} turns=${results.length}`);
    return results;
  }

  private async forceBotMove(
    game: Game,
    gameId: string,
    bot: BotInstance,
    diceValue: number,
    playerBeforeMove: any,
    correlationId: string,
  ): Promise<BotTurnResult | null> {
    const playerSnapshot = game.getSnapshot().players.find((player) => player.name === bot.playerName);
    const candidateFigures = (playerSnapshot?.figures ?? []).filter((figure) => !figure.currentTileId.includes("FINISH"));

    for (const figure of candidateFigures) {
      const moveResponse = await bot.instance.makeMove(bot.playerName, diceValue, figure.id);
      if (moveResponse.valid) {
        const afterMove = game.getSnapshot();
        const figureBeforeMove = playerBeforeMove?.figures.find((candidate: { id: number }) => candidate.id === figure.id);
        const figureAfterMove = afterMove.players
          .find((player) => player.name === bot.playerName)
          ?.figures.find((candidate: { id: number }) => candidate.id === figure.id);

        console.log(`[BotService] correlation=${correlationId} game=${gameId} bot=${bot.playerName} forced move figure ${figure.id}`);
        return {
          playerName: bot.playerName,
          diceValue,
          skipped: false,
          figureId: figure.id,
          fromTileId: figureBeforeMove?.currentTileId,
          toTileId: figureAfterMove?.currentTileId,
          snapshot: afterMove,
        };
      }
    }

    console.warn(`[BotService] correlation=${correlationId} bot=${bot.playerName} could not force a legal move after skip rejection`);
    return null;
  }

  unregisterGame(gameId: string): void {
    this.games.delete(gameId);
    this.bots.delete(gameId);
    this.runningGames.delete(gameId);
  }
}
