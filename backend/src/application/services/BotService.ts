import { SimpleBot } from "@core/bot/SimpleBot";
import { Game } from "@core/models/Game";
import { GameSnapshot } from "@core/models/GameEngine";
import { PlayerColor } from "@core/models/types";
import { GameState } from "@core/game.types";
import { IDiceService } from "@core/ports/IDiceService";
import { IGameRealtimePublisher } from "../../ports/IGameRealtimePublisher";
import { IGameEventRepository } from "../../ports/IGameEventRepository";
import { createGameEvent } from "@core/domain/createGameEvent";
import { GameEventType } from "@core/domain/GameEventType";

interface BotInstance {
  playerName: string;
  playerColor: PlayerColor | string;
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

const BOT_TURN_START_DELAY_MS = 1200;
const BOT_AFTER_ROLL_DELAY_MS = 800;
const BOT_BEFORE_SKIP_DELAY_MS = 1100;

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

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
      playerColor: player.color as any,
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

        // Small delay to allow clients to render turn changes individually.
        await wait(BOT_TURN_START_DELAY_MS);

        const diceValue = beforeRoll.lastDiceValue ?? await game.rollDice(bot.playerName);

        // Persist dice roll to database ONCE per turn (before any decision)
        await this.eventRepository.saveEvent(
          createGameEvent(gameId, GameEventType.DICE_ROLLED, {
            playerId: bot.playerName,
            diceValue,
          })
        );

        const hasExtraTurn = diceValue === 6;
        const hasThreeSixesPenalty = diceValue === 0;
        const actionMessage = hasThreeSixesPenalty
          ? `${bot.playerName} rolled three sixes - piece reset and turn lost!`
          : hasExtraTurn
            ? `${bot.playerName} rolled ${diceValue} - extra turn!`
            : `${bot.playerName} rolled ${diceValue}`;

        this.realtimePublisher?.gameAction(gameId, "DICE_ROLLED", {
          playerId: bot.playerName,
          diceValue,
          actionMessage,
        });

        await wait(BOT_AFTER_ROLL_DELAY_MS);

        const afterRoll = game.getSnapshot();

        if (
          afterRoll.currentPlayerName !== bot.playerName ||
          afterRoll.lastDiceValue === null
        ) {
          // Player rolled but can't act (turn passed or dice reset) - emit skip
          // Don't call game.skipMove() if turn already passed (would throw)
          await wait(BOT_BEFORE_SKIP_DELAY_MS);
          if (afterRoll.currentPlayerName === bot.playerName && afterRoll.lastDiceValue !== null) {
            game.skipMove(bot.playerName);
          }

          // Persist to database
          await this.eventRepository.saveEvent(
            createGameEvent(gameId, GameEventType.TURN_SKIPPED, {
              playerId: bot.playerName,
            })
          );

          const actionMessage = `${bot.playerName} skipped the turn`;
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

          // Emit the same canonical snapshot shape that REST game endpoints return.
          this.realtimePublisher?.gameUpdated(this._toGameViewState(gameId, afterRoll, game.level));

          continue;
        }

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

        try {
          const afterRollSnapshot = game.getSnapshot();
          let decision = await bot.instance.makeSmartMove(bot.playerName, diceValue, afterRollSnapshot);
          decision ??= await this.tryFirstValidBotMove(game, bot.playerName, diceValue, afterRollSnapshot);

          if (!decision) {
            await wait(BOT_BEFORE_SKIP_DELAY_MS);
            const afterSkipSnapshot = this.skipBotTurnIfPossible(game, bot.playerName);

            // Persist skip to database (dice roll already saved above)
            await this.eventRepository.saveEvent(
              createGameEvent(gameId, GameEventType.TURN_SKIPPED, {
                playerId: bot.playerName,
              })
            );

            const actionMessage = `${bot.playerName} skipped the turn`;
            this.realtimePublisher?.gameAction(gameId, "TURN_SKIPPED", {
              playerId: bot.playerName,
              actionMessage,
            });

            results.push({
              playerName: bot.playerName,
              diceValue,
              skipped: true,
              snapshot: afterSkipSnapshot,
            });

            // Emit state update immediately after bot skip completes (NULL decision case)
            this.realtimePublisher?.gameUpdated(this._toGameViewState(gameId, afterSkipSnapshot, game.level));

            continue;
          }

          const afterMove = game.getSnapshot();

          const figureBeforeMove = playerBeforeMove?.figures.find((figure) => figure.id === decision.figureId);
          const figureAfterMove = afterMove.players
            .find((player) => player.name === bot.playerName)
            ?.figures.find((figure) => figure.id === decision.figureId);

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
            const toTileId = figureAfterMove?.currentTileId ?? "";
            const fromTileId = figureBeforeMove?.currentTileId ?? "";

            // Check if this move resulted in a capture
            if (capturedPlayerName !== undefined && capturedPieceId !== undefined) {
              // Publish ONLY the capture message (not the move message)
              const captureMessage = `${bot.playerName} captured ${capturedPlayerName}'s piece`;

              await this.eventRepository.saveEvent(
                createGameEvent(gameId, GameEventType.PIECE_CAPTURED, {
                  playerId: bot.playerName,
                  capturedPlayerName,
                  capturedPieceId,
                  tileId: toTileId,
                })
              );

              this.realtimePublisher?.gameAction(gameId, "PIECE_CAPTURED", {
                playerId: bot.playerName,
                capturedPlayerName,
                capturedPieceId,
                tile: toTileId,
                actionMessage: captureMessage,
              });
            } else {
              // No capture - publish normal move message
              const actionMessage = `${bot.playerName} moved a piece`;

              await this.eventRepository.saveEvent(
                createGameEvent(gameId, GameEventType.PIECE_MOVED, {
                  playerId: bot.playerName,
                  pieceId: decision.figureId,
                  from: fromTileId,
                  to: toTileId,
                })
              );

              this.realtimePublisher?.gameAction(gameId, "PIECE_MOVED", {
                playerId: bot.playerName,
                pieceId: decision.figureId,
                from: fromTileId,
                to: toTileId,
                playerColor: bot.playerColor,
                actionMessage,
              });
            }
          }

          // Emit state update immediately after bot move completes
          const afterMoveSnapshot = game.getSnapshot();
          this.realtimePublisher?.gameUpdated(this._toGameViewState(gameId, afterMoveSnapshot, game.level));
        } catch (error: any) {
          // Log the actual error for debugging
          console.error(`[BotService] ERROR for ${bot.playerName}:`, error?.message || error);
          console.error(`[BotService] Stack trace:`, error?.stack);

          const fallbackDecision = await this.tryFirstValidBotMove(
            game,
            bot.playerName,
            diceValue,
            game.getSnapshot(),
          );
          if (fallbackDecision) {
            const afterFallbackMove = game.getSnapshot();
            const figureBeforeMove = playerBeforeMove?.figures.find((figure) => figure.id === fallbackDecision.figureId);
            const figureAfterMove = afterFallbackMove.players
              .find((player) => player.name === bot.playerName)
              ?.figures.find((figure) => figure.id === fallbackDecision.figureId);
            const toTileId = figureAfterMove?.currentTileId ?? "";
            const fromTileId = figureBeforeMove?.currentTileId ?? "";

            await this.eventRepository.saveEvent(
              createGameEvent(gameId, GameEventType.PIECE_MOVED, {
                playerId: bot.playerName,
                pieceId: fallbackDecision.figureId,
                from: fromTileId,
                to: toTileId,
              })
            );

            const actionMessage = `${bot.playerName} moved a piece`;
            this.realtimePublisher?.gameAction(gameId, "PIECE_MOVED", {
              playerId: bot.playerName,
              pieceId: fallbackDecision.figureId,
              from: fromTileId,
              to: toTileId,
              playerColor: bot.playerColor,
              actionMessage,
            });

            results.push({
              playerName: bot.playerName,
              diceValue,
              skipped: false,
              figureId: fallbackDecision.figureId,
              fromTileId,
              toTileId,
              snapshot: afterFallbackMove,
            });
            this.realtimePublisher?.gameUpdated(this._toGameViewState(gameId, afterFallbackMove, game.level));
            continue;
          }

          // On error, skip turn and emit event so frontend shows something
          await wait(BOT_BEFORE_SKIP_DELAY_MS);
          const afterSkipSnapshot = this.skipBotTurnIfPossible(game, bot.playerName);

          // Persist to database
          await this.eventRepository.saveEvent(
            createGameEvent(gameId, GameEventType.TURN_SKIPPED, {
              playerId: bot.playerName,
            })
          );

          const actionMessage = `${bot.playerName} skipped the turn`;
          this.realtimePublisher?.gameAction(gameId, "TURN_SKIPPED", {
            playerId: bot.playerName,
            actionMessage,
          });

          // Emit state update immediately after bot skip completes (error case)
          results.push({
            playerName: bot.playerName,
            diceValue,
            skipped: true,
            snapshot: afterSkipSnapshot,
          });
          this.realtimePublisher?.gameUpdated(this._toGameViewState(gameId, afterSkipSnapshot, game.level));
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

  private async tryFirstValidBotMove(
    game: Game,
    playerName: string,
    diceValue: number,
    snapshot: GameSnapshot,
  ): Promise<{ figureId: number; diceValue: number } | null> {
    const validMoves = snapshot.currentPlayerValidMoves ?? [];

    for (const move of validMoves) {
      if (move.playerName !== playerName) {
        continue;
      }

      try {
        const response = await game.handleMoveRequest({
          currentPlayerTurn: playerName,
          diceValue,
          pieceId: move.pieceId,
        });

        if (response.valid) {
          return { figureId: move.pieceId, diceValue };
        }
      } catch (error: any) {
        console.error(`[BotService] fallback move failed for ${playerName}:`, error?.message || error);
      }
    }

    return null;
  }

  private skipBotTurnIfPossible(game: Game, playerName: string): GameSnapshot {
    try {
      return game.skipMove(playerName);
    } catch (error: any) {
      console.error(`[BotService] skip failed for ${playerName}:`, error?.message || error);
      return game.getSnapshot();
    }
  }

  private _snapshotToPawnPositions(snapshot: GameSnapshot): Record<string, number> {
    const pawnPositions: Record<string, number> = {};

    for (const player of snapshot.players) {
      for (const figure of player.figures) {
        const pieceId = figure.id;
        const tileId = figure.currentTileId;

        // Skip BASE and FINISH tiles - they're tracked separately via piecesOnBoard
        if (!tileId || tileId.includes("_BASE_") || tileId.endsWith("_FINISH")) {
          continue;
        }

        // Extract position from tile ID
        let position: number;
        if (tileId.startsWith("TRACK_")) {
          // TRACK_40 -> 40
          position = parseInt(tileId.split("_")[1] || "0");
        } else if (tileId.includes("_COLUMN_")) {
          // Red_COLUMN_2 -> 52 + 2 = 54 (home column positions start at 52)
          const columnNum = parseInt(tileId.split("_COLUMN_")[1] || "0");
          position = 52 + columnNum;
        } else {
          // Fallback
          position = 0;
        }

        // Use format expected by CLI: "PlayerName-pieceId"
        const key = `${player.name}-${pieceId}`;
        pawnPositions[key] = position;
      }
    }

    return pawnPositions;
  }

  private _getPiecesOnBoard(snapshot: GameSnapshot): string[] {
    const piecesOnBoard: string[] = [];

    for (const player of snapshot.players) {
      for (const figure of player.figures) {
        const tileId = figure.currentTileId;
        const isOnBase = tileId?.includes("_BASE_");
        const isOnFinish = tileId?.endsWith("_FINISH");

        if (!isOnBase && !isOnFinish) {
          piecesOnBoard.push(`${player.name}-${figure.id}`);
        }
      }
    }

    return piecesOnBoard;
  }

  private _toGameViewState(
    gameId: string,
    snapshot: GameSnapshot,
    level: 0 | 1 | 2 | 3 | 4,
  ): GameState & { snapshot: GameSnapshot } {
    return {
      id: gameId,
      status: snapshot.isGameOver ? "FINISHED" : "ACTIVE",
      players: snapshot.players.map((player) => player.name),
      pawnPositions: this._snapshotToPawnPositions(snapshot),
      currentTurn: snapshot.currentPlayerName,
      level,
      piecesOnBoard: this._getPiecesOnBoard(snapshot),
      snapshot,
    };
  }
}
