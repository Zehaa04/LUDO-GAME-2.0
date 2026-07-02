import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import { PrismaClient as GamePrismaClient } from "@prisma/client-game";
import { IGameManagementRepository } from "../../ports/IGameManagementRepository";
import { IGameEventRepository } from "../../ports/IGameEventRepository";
import { IEventPublisher } from "../../ports/IEventPublisher";
import { GameState } from "@core/game.types";
import { createGameEvent } from "@core/domain/createGameEvent";
import { GameEventType } from "@core/domain/GameEventType";
import { Game } from "@core/models/Game";
import { GameSnapshot } from "@core/models/GameEngine";
import { GameFormat, Mode, PlayerColor } from "@core/models/types";
import { IDiceService } from "@core/ports/IDiceService";
import { DiceAdapter } from "../../adapters/out/dice/DiceAdapter";
import { CoreGameRepositoryAdapter } from "../../adapters/out/repositories/CoreGameRepositoryAdapter";
import { BotService } from "./BotService";

type GameLevel = 0 | 1 | 2 | 3 | 4;

export interface MoveRequest {
  playerName: string;
  pieceId: number;
  diceValue: number;
}

export interface MoveResult {
  valid: boolean;
  reason?: string;
  snapshot: GameState;
}

export interface RollResult {
  diceValue: number;
  gameState: GameState;
}

export interface MoveHistoryEntry {
  timestamp: Date;
  playerId: string;
  pieceId: number;
  from: string;
  to: string;
}

export class GameService {
  private readonly games = new Map<string, Game>();
  private readonly gameMetadata = new Map<string, { level: GameLevel }>();
  private readonly coreGameRepo: CoreGameRepositoryAdapter;

  constructor(
    public readonly gameManagementRepository: IGameManagementRepository,
    private readonly eventRepository: IGameEventRepository,
    private readonly eventPublisher: IEventPublisher,
    mainDb: MainPrismaClient,
    gameDb: GamePrismaClient,
    private readonly diceService: IDiceService = new DiceAdapter(),
    public readonly botService?: BotService,
  ) {
    this.coreGameRepo = new CoreGameRepositoryAdapter(mainDb, gameDb);
  }

  async getAllGames(level?: number, status: "LOBBY" | "ACTIVE" | "FINISHED" = "ACTIVE"): Promise<GameState[]> {
    const persistedGames = await this.gameManagementRepository.getAllGamesByStatus(status, level);

    if (status !== "ACTIVE") {
      return persistedGames;
    }

    const gamesById = new Map(persistedGames.map((game) => [game.id, game]));

    for (const [id, game] of this.games.entries()) {
      const metadata = this.gameMetadata.get(id);
      if (level !== undefined && metadata?.level !== level) {
        continue;
      }

      gamesById.set(id, this._toGameState(id, game.getSnapshot(), metadata?.level ?? 0));
    }

    return Array.from(gamesById.values());
  }

  async getGameById(id: string): Promise<GameState | null> {
    const activeGame = this.games.get(id);
    if (activeGame) {
      return this._toGameState(id, activeGame.getSnapshot(), this.gameMetadata.get(id)?.level ?? 0);
    }

    return this.gameManagementRepository.getGameById(id);
  }

  async createGame(
    playerNamesOrLevel?: string[] | GameLevel,
    level: GameLevel = 0,
    numOfAiPlayers: number = 0,
  ): Promise<GameState> {
    const explicitPlayers = Array.isArray(playerNamesOrLevel);
    const playerNames = explicitPlayers ? playerNamesOrLevel : ["Player 1", "Player 2"];
    const gameLevel = explicitPlayers ? level : playerNamesOrLevel ?? 0;

    const config = {
      noSafeSpace: gameLevel >= 2,
      friendlyFire: gameLevel >= 3,
      restrictedMovements: gameLevel >= 4,
      randomEvents: gameLevel >= 1,
      playerNames,
      numOfAiPlayers,
      gameFormat: GameFormat.Individual,
      mode: Mode.Online,
      level: gameLevel,
    };

    const game = new Game(config, this.diceService, this.coreGameRepo);
    const snapshot = game.getSnapshot();

    await this.coreGameRepo.saveInitialState(
      snapshot,
      config.gameFormat,
      config.level,
      config.mode,
    );

    this.games.set(game.gameId, game);
    this.gameMetadata.set(game.gameId, { level: gameLevel });

    if (numOfAiPlayers > 0 && this.botService) {
      for (let i = 0; i < numOfAiPlayers; i++) {
        try {
          await this.botService.addBot(game.gameId, game);
        } catch (error) {
          console.error(`Failed to register bot ${i + 1}:`, error);
          // Continue - don't fail game creation if bot registration fails
        }
      }
    }

    const gameState = this._toGameState(game.gameId, snapshot, gameLevel);
    const gameStartedEvent = createGameEvent(game.gameId, GameEventType.GAME_STARTED, {
      level: gameLevel,
      createdBy: explicitPlayers ? playerNames[0] ?? "system" : "system",
    });

    await Promise.all([
      this.eventRepository.saveEvent(gameStartedEvent),
      this.eventPublisher.publish(gameStartedEvent),
    ]);

    return gameState;
  }

  async rollDice(gameId: string, playerName: string): Promise<RollResult> {
    const game = this._requireGame(gameId);
    const diceValue = await game.rollDice(playerName);
    const snapshot = game.getSnapshot();

    await this.eventRepository.saveEvent(
      createGameEvent(gameId, GameEventType.DICE_ROLLED, {
        playerId: playerName,
        diceValue,
      }),
    );

    return { diceValue, gameState: this._toGameState(gameId, snapshot, game.level) };
  }

  async movePiece(gameId: string, request: MoveRequest): Promise<MoveResult> {
    const game = this._requireGame(gameId);

    const result = await game.handleMoveRequest({
      currentPlayerTurn: request.playerName,
      diceValue: request.diceValue,
      pieceId: request.pieceId,
    });

    const snapshot = game.getSnapshot();

    if (result.valid) {
      await this.eventRepository.saveEvent(
        createGameEvent(gameId, GameEventType.PIECE_MOVED, {
          playerId: request.playerName,
          pieceId: request.pieceId,
          from: result.delta?.movedFigure.fromTileId ?? "",
          to: result.delta?.movedFigure.toTileId ?? "",
        }),
      );
      
      // Notify bot service of turn change
      if (this.botService) {
        this.botService.handleTurnChange(gameId, snapshot.currentPlayerName).catch(console.error);
      }
    }

    return {
      valid: result.valid,
      reason: result.reason,
      snapshot: this._toGameState(gameId, snapshot, game.level),
    };
  }

  async skipTurn(gameId: string, playerName: string): Promise<GameState> {
    const game = this._requireGame(gameId);
    const snapshot = game.skipMove(playerName);
    await this.coreGameRepo.saveStateAfterMove(snapshot);
    
    // Notify bot service of turn change
    if (this.botService) {
      this.botService.handleTurnChange(gameId, snapshot.currentPlayerName).catch(console.error);
    }
    
    return this._toGameState(gameId, snapshot, game.level);
  }

  async getMoveHistory(gameId: string): Promise<MoveHistoryEntry[]> {
    const events = await this.eventRepository.getEventsByGameId(gameId);
    return events
      .filter((event) => event.type === GameEventType.PIECE_MOVED)
      .map((event) => {
        const payload = event.payload as any;
        return {
          timestamp: event.timestamp,
          playerId: payload.playerId as string,
          pieceId: payload.pieceId as number,
          from: payload.from as string,
          to: payload.to as string,
        };
      });
  }

  async getTextState(gameId: string): Promise<string> {
    const activeGame = this.games.get(gameId);
    if (activeGame) {
      const snapshot = activeGame.getSnapshot();
      return [
        `Game  : ${gameId}`,
        `Status: ${snapshot.isGameOver ? "FINISHED" : "ACTIVE"}`,
        `Turn  : ${snapshot.currentPlayerName}`,
      ].join("\n");
    }

    const state = await this.gameManagementRepository.getGameById(gameId);
    if (!state) {
      throw new Error("Game not found");
    }

    return [
      `Game  : ${state.id}`,
      `Status: ${state.status}`,
      `Turn  : ${state.currentTurn}`,
      `Level : ${state.level}`,
    ].join("\n");
  }

  private _requireGame(gameId: string): Game {
    const game = this.games.get(gameId);
    if (!game) {
      throw new Error("Game not found or not loaded in memory");
    }
    return game;
  }

  private _toGameState(gameId: string, snapshot: GameSnapshot, level: GameLevel): GameState {
    return {
      id: gameId,
      status: snapshot.isGameOver ? "FINISHED" : "ACTIVE",
      players: snapshot.players.map((player) => player.name),
      pawnPositions: this._snapshotToPawnPositions(snapshot),
      currentTurn: snapshot.currentPlayerName,
      level,
    };
  }

  private _snapshotToPawnPositions(snapshot: GameSnapshot): Record<string, number> {
    const pawnPositions: Record<string, number> = {};

    for (const player of snapshot.players) {
      for (const figure of player.figures) {
        const position = Number(figure.currentTileId.split("_").pop());
        pawnPositions[`${player.name}-${figure.id}`] = Number.isFinite(position) ? position : 0;
      }
    }

    return pawnPositions;
  }
}
