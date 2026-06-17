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
import { GameFormat, Mode } from "@core/models/types";
import { DiceAdapter } from "../../adapters/out/dice/DiceAdapter";
import { CoreGameRepositoryAdapter } from "../../adapters/out/repositories/CoreGameRepositoryAdapter";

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

/**
 * Application service that coordinates game lifecycle.
 *
 * In-memory map of live Game engine instances (keyed by gameId) gives us
 * O(1) access for roll/move/skip without a DB round-trip per action.
 * Persistence is handled by CoreGameRepositoryAdapter after every state change.
 */
export class GameService {
  /** Live game engine instances — keyed by game UUID */
  private readonly games = new Map<string, Game>();

  /** Used for dice rolls when no external service is configured */
  private readonly diceService = new DiceAdapter();

  /** Bridges the core IGameRepository port to Prisma */
  private readonly coreGameRepo: CoreGameRepositoryAdapter;

  constructor(
    public readonly gameManagementRepository: IGameManagementRepository,
    private readonly eventRepository: IGameEventRepository,
    private readonly eventPublisher: IEventPublisher,
    mainDb: MainPrismaClient,
    gameDb: GamePrismaClient,
  ) {
    this.coreGameRepo = new CoreGameRepositoryAdapter(mainDb, gameDb);
  }

  // ── Query ────────────────────────────────────────────────────────────────

  async getAllGames(level?: number, status: "LOBBY" | "ACTIVE" | "FINISHED" = "ACTIVE"): Promise<GameState[]> {
    return this.gameManagementRepository.getAllGamesByStatus(status, level);
  }

  async getGameById(id: string): Promise<GameState | null> {
    return this.gameManagementRepository.getGameById(id);
  }

  // ── Mutation ─────────────────────────────────────────────────────────────

  /**
   * Create a new game with the given players and difficulty level.
   * Initialises a Game engine instance and persists the initial state.
   */
  async createGame(
    playerNames: string[],
    level: 0 | 1 | 2 | 3 | 4 = 0,
  ): Promise<GameState> {
    const config = {
      noSafeSpace: level >= 2,
      friendlyFire: level >= 3,
      restrictedMovements: level >= 4,
      randomEvents: level >= 1,
      playerNames,
      numOfAiPlayers: 0,
      gameFormat: GameFormat.Individual,
      mode: Mode.Online,
      level,
    };

    const game = new Game(config, this.diceService, this.coreGameRepo);
    this.games.set(game.gameId, game);

    const snapshot = game.getSnapshot();

    const gameState: GameState = {
      id: game.gameId,
      status: "ACTIVE",
      players: playerNames,
      pawnPositions: {},
      currentTurn: snapshot.currentPlayerName,
      level,
    };

    const gameStartedEvent = createGameEvent(game.gameId, GameEventType.GAME_STARTED, {
      level,
      createdBy: playerNames[0] ?? "system",
    });

    await Promise.all([
      this.eventRepository.saveEvent(gameStartedEvent),
      this.eventPublisher.publish(gameStartedEvent),
    ]);

    return gameState;
  }

  /** Roll the dice for the current player. */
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

  /** Execute a piece move after a dice roll. */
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
    }

    return {
      valid: result.valid,
      reason: result.reason,
      snapshot: this._toGameState(gameId, snapshot, game.level),
    };
  }

  /** Skip the current player's turn when no valid move exists. */
  async skipTurn(gameId: string, playerName: string): Promise<GameState> {
    const game = this._requireGame(gameId);
    const snapshot = game.skipMove(playerName);
    return this._toGameState(gameId, snapshot, game.level);
  }

  // ── History / Text ───────────────────────────────────────────────────────

  async getMoveHistory(gameId: string): Promise<MoveHistoryEntry[]> {
    const events = await this.eventRepository.getEventsByGameId(gameId);
    return events
      .filter((e) => e.type === GameEventType.PIECE_MOVED)
      .map((e) => {
        const payload = e.payload as any;
        return {
          timestamp: e.timestamp,
          playerId: payload.playerId as string,
          pieceId: payload.pieceId as number,
          from: payload.from as string,
          to: payload.to as string,
        };
      });
  }

  async getTextState(gameId: string): Promise<string> {
    const game = this.games.get(gameId);
    if (game) {
      const snap = game.getSnapshot();
      return [
        `Game  : ${gameId}`,
        `Status: ${snap.isGameOver ? "FINISHED" : "ACTIVE"}`,
        `Turn  : ${snap.currentPlayerName}`,
      ].join("\n");
    }

    const state = await this.gameManagementRepository.getGameById(gameId);
    if (!state) throw new Error("Game not found");

    return [
      `Game  : ${state.id}`,
      `Status: ${state.status}`,
      `Turn  : ${state.currentTurn}`,
      `Level : ${state.level}`,
    ].join("\n");
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  private _requireGame(gameId: string): Game {
    const game = this.games.get(gameId);
    if (!game) throw new Error("Game not found or not loaded in memory");
    return game;
  }

  private _toGameState(
    gameId: string,
    snapshot: GameSnapshot,
    level: 0 | 1 | 2 | 3 | 4,
  ): GameState {
    return {
      id: gameId,
      status: snapshot.isGameOver ? "FINISHED" : "ACTIVE",
      players: snapshot.players.map((p: any) => p.name),
      pawnPositions: {},
      currentTurn: snapshot.currentPlayerName,
      level,
    };
  }
}
