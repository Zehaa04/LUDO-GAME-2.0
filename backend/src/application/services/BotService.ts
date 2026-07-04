import { SimpleBot } from "@core/bot/SimpleBot";
import { Game } from "@core/models/Game";
import { GameSnapshot } from "@core/models/GameEngine";
import { PlayerColor } from "@core/models/types";
import { IDiceService } from "@core/ports/IDiceService";
import { IGameRealtimePublisher } from "../../ports/IGameRealtimePublisher";
import { IGameEventRepository } from "../../ports/IGameEventRepository";
import { formatTileDisplay } from "@core/utils/extractTileInfo";
import { createGameEvent } from "@core/domain/createGameEvent";
import { GameEventType } from "@core/domain/GameEventType";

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
  capturedPlayerName?: string;
  capturedPieceId?: number;
  snapshot: GameSnapshot;
}

export class BotService {
  private readonly bots = new Map<string, Map<string, BotInstance>>();
  private readonly games = new Map<string, Game>();
  private readonly runningGames = new Set<string>();

  constructor(
    private readonly diceService: IDiceService,
    private readonly eventRepository: IGameEventRepository,
    private readonly realtimePublisher?: IGameRealtimePublisher,
  ) {}

  addBot(gameId: string, game: Game): void {
    console.log(`[BotService] addBot called for game ${gameId}`);
    
    this.games.set(gameId, game);

    const registeredBots = this.bots.get(gameId) ?? new Map<string, BotInstance>();
    const player = game
      .getSnapshot()
      .players.find((candidate) => candidate.isAI && !registeredBots.has(candidate.name));

    console.log(`[BotService] Found AI player: ${player?.name || 'NONE'}`);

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
    
    console.log(`[BotService] Bot registered successfully. Total bots for game: ${registeredBots.size}`);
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
    console.log(`[BotService] handleTurnChange called for game ${gameId}`);
    console.log(`[BotService] runningGames has ${gameId}: ${this.runningGames.has(gameId)}`);
    console.log(`[BotService] games Map has ${gameId}: ${this.games.has(gameId)}`);
    console.log(`[BotService] bots Map has ${gameId}: ${this.bots.has(gameId)}`);
    
    if (this.runningGames.has(gameId)) {
      return [];
    }

    const game = this.games.get(gameId);
    const gameBots = this.bots.get(gameId);
    console.log(`[BotService] game object: ${game ? 'FOUND' : 'MISSING'}`);
    console.log(`[BotService] gameBots object: ${gameBots ? 'FOUND' : 'MISSING'}, size: ${gameBots?.size || 0}`);
    
    if (!game || !gameBots) {
      return [];
    }

    this.runningGames.add(gameId);
    const results: BotTurnResult[] = [];

    try {
      for (let turn = 0; turn < 20; turn += 1) {
        const beforeRoll = game.getSnapshot();
        console.log(`[BotService] Loop iteration ${turn}: currentPlayer=${beforeRoll.currentPlayerName}, isGameOver=${beforeRoll.isGameOver}`);
        
        if (beforeRoll.isGameOver) {
          this.unregisterGame(gameId);
          break;
        }

        const bot = gameBots.get(beforeRoll.currentPlayerName);
        console.log(`[BotService] Looking for bot: ${beforeRoll.currentPlayerName}, found: ${bot ? 'YES' : 'NO'}`);
        
        if (!bot) {
          break;
        }

        // Small delay to allow polling to detect events individually
        await new Promise(resolve => setTimeout(resolve, 900));

        console.log(`[BotService] Rolling dice for ${bot.playerName}`);
        const diceValue = beforeRoll.lastDiceValue ?? await game.rollDice(bot.playerName);
        console.log(`[BotService] Rolled ${diceValue} for ${bot.playerName}`);
        
        const hasExtraTurn = diceValue === 6;
        const actionMessage = hasExtraTurn
          ? `${bot.playerName} rolled ${diceValue} - extra turn!`
          : `${bot.playerName} rolled ${diceValue}`;
          
        console.log(`[BotService] Publishing DICE_ROLLED event`);
        this.realtimePublisher?.gameAction(gameId, "DICE_ROLLED", { 
          playerId: bot.playerName, 
          diceValue,
          actionMessage,
        });
        
        const afterRoll = game.getSnapshot();
        console.log(`[BotService] After roll: currentPlayer=${afterRoll.currentPlayerName}, lastDiceValue=${afterRoll.lastDiceValue}`);

        if (
          afterRoll.currentPlayerName !== bot.playerName ||
          afterRoll.lastDiceValue === null
        ) {
          // Player rolled but can't act (turn passed or dice reset) - emit skip
          // Don't call game.skipMove() if turn already passed (would throw)
          if (afterRoll.currentPlayerName === bot.playerName && afterRoll.lastDiceValue !== null) {
            game.skipMove(bot.playerName);
          }
          
          // Persist to database
          await this.eventRepository.saveEvent(
            createGameEvent(gameId, GameEventType.TURN_SKIPPED, {
              playerId: bot.playerName,
            })
          );
          
          const actionMessage = `${bot.playerName} skipped turn`;
          this.realtimePublisher?.gameAction(gameId, "TURN_SKIPPED", { 
            playerId: bot.playerName,
            actionMessage,
          });
          
          results.push({
            playerName: bot.playerName,
            diceValue,
            skipped: true,
            snapshot: afterRoll,
          });
          continue;
        }

        console.log(`[BotService] Preparing to make move decision for ${bot.playerName}`);
        
        const playerBeforeMove = afterRoll.players.find(
          (player) => player.name === bot.playerName,
        );
        
        // Save enemy piece positions BEFORE move for capture detection
        const enemyPiecesBefore = new Map<string, Map<number, string>>();
        for (const player of afterRoll.players) {
          if (player.name === bot.playerName) continue;
          const pieces = new Map<number, string>();
          player.figures.forEach((fig, idx) => {
            if (!fig.currentTileId.includes('_BASE_')) {
              pieces.set(idx, fig.currentTileId);
            }
          });
          if (pieces.size > 0) {
            enemyPiecesBefore.set(player.name, pieces);
          }
        }
        
        console.log(`[BotService] Calling makeSmartMove for ${bot.playerName} with dice=${diceValue}`);
        
        try {
          const decision = await bot.instance.makeSmartMove(bot.playerName, diceValue);
          console.log(`[BotService] makeSmartMove returned: ${decision ? `pieceId=${decision.figureId}` : 'NULL'}`);

          if (!decision) {
            console.log(`[BotService] Decision was NULL, skipping move for ${bot.playerName}`);
            game.skipMove(bot.playerName);
            
            // Persist to database
            await this.eventRepository.saveEvent(
              createGameEvent(gameId, GameEventType.TURN_SKIPPED, {
                playerId: bot.playerName,
              })
            );
            
            const actionMessage = `${bot.playerName} skipped turn`;
            this.realtimePublisher?.gameAction(gameId, "TURN_SKIPPED", { 
              playerId: bot.playerName,
              actionMessage,
            });
            
            results.push({
              playerName: bot.playerName,
              diceValue,
              skipped: true,
              snapshot: game.getSnapshot(),
            });
            continue;
          }

          console.log(`[BotService] Getting snapshot after move for ${bot.playerName}`);
          const afterMove = game.getSnapshot();
          console.log(`[BotService] Got afterMove snapshot`);
          
          const figureBeforeMove = playerBeforeMove?.figures.find((figure) => figure.id === decision.figureId);
          const figureAfterMove = afterMove.players
            .find((player) => player.name === bot.playerName)
            ?.figures.find((figure) => figure.id === decision.figureId);
          
          console.log(`[BotService] Figure before: ${figureBeforeMove?.currentTileId}, after: ${figureAfterMove?.currentTileId}`);
          
          // Detect capture: check if any enemy piece returned to BASE that wasn't there before
          let capturedPlayerName: string | undefined;
          let capturedPieceId: number | undefined;
          
          if (figureAfterMove && figureAfterMove.currentTileId.startsWith('TRACK_')) {
            const toTile = figureAfterMove.currentTileId;
            
            // Check each enemy player we tracked
            for (const [enemyName, piecesBefore] of enemyPiecesBefore.entries()) {
              const enemyPlayer = afterMove.players.find(p => p.name === enemyName);
              if (!enemyPlayer) continue;
              
              // Check each enemy piece
              for (const [pieceIdx, beforeTile] of piecesBefore.entries()) {
                const afterTile = enemyPlayer.figures[pieceIdx]?.currentTileId;
                
                // If piece was on track before and is now on BASE, it was captured
                if (beforeTile && !beforeTile.includes('_BASE_') && afterTile && afterTile.includes('_BASE_')) {
                  capturedPlayerName = enemyName;
                  capturedPieceId = pieceIdx;
                  break;
                }
              }
              if (capturedPlayerName) break;
            }
          }

          results.push({
            playerName: bot.playerName,
            diceValue,
            skipped: false,
            figureId: decision.figureId,
            fromTileId: figureBeforeMove?.currentTileId,
            toTileId: figureAfterMove?.currentTileId,
            capturedPlayerName,
            capturedPieceId,
            snapshot: afterMove,
          });

          if (decision) {
            const toTileDisplay = formatTileDisplay(figureAfterMove?.currentTileId ?? "");
            const actionMessage = `${bot.playerName} moved piece ${decision.figureId} to tile ${toTileDisplay}`;
            
            // Persist to database
            await this.eventRepository.saveEvent(
              createGameEvent(gameId, GameEventType.PIECE_MOVED, {
                playerId: bot.playerName,
                pieceId: decision.figureId,
                from: figureBeforeMove?.currentTileId,
                to: figureAfterMove?.currentTileId,
              })
            );
            
            this.realtimePublisher?.gameAction(gameId, "PIECE_MOVED", {
              playerId: bot.playerName,
              pieceId: decision.figureId,
              from: figureBeforeMove?.currentTileId,
              to: figureAfterMove?.currentTileId,
              actionMessage,
            });
          }
        } catch (error: any) {
          // Log the actual error for debugging
          console.error(`[BotService] ERROR for ${bot.playerName}:`, error?.message || error);
          console.error(`[BotService] Stack trace:`, error?.stack);
          
          // On error, skip turn and emit event so frontend shows something
          game.skipMove(bot.playerName);
          
          // Persist to database
          await this.eventRepository.saveEvent(
            createGameEvent(gameId, GameEventType.TURN_SKIPPED, {
              playerId: bot.playerName,
            })
          );
          
          const actionMessage = `${bot.playerName} skipped turn`;
          this.realtimePublisher?.gameAction(gameId, "TURN_SKIPPED", { 
            playerId: bot.playerName,
            actionMessage,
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
