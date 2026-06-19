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

interface PersistedGameMetadata {
  id: string;
  level: number;
  gameFormat: string;
  mode: string;
  initialState: any;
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
  
  /** Game metadata (level, etc) — keyed by game UUID */
  private readonly gameMetadata = new Map<string, { level: number }>();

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
    this._loadActiveGamesFromDatabase(mainDb);
  }

  private async _loadActiveGamesFromDatabase(mainDb: MainPrismaClient): Promise<void> {
    try {
      if (!(mainDb as any)?.game?.findMany) {
        return;
      }

      const activeGames = await (mainDb as any).game.findMany({
        where: { gameStatus: "InProgress" },
      }) ?? [];

      for (const gameData of activeGames) {
        const snapshot: GameSnapshot = gameData.initialState as GameSnapshot;
        
        // Extract player names from snapshot with safety check
        const playerNames = snapshot?.players?.map((p: any) => p.name) ?? [];
        if (playerNames.length === 0) {
          console.warn(`[GameService] Skipping game ${gameData.id} - no players found`);
          continue;
        }
        
        const config = {
          noSafeSpace: gameData.level >= 2,
          friendlyFire: gameData.level >= 3,
          restrictedMovements: gameData.level >= 4,
          randomEvents: gameData.level >= 1,
          playerNames,
          numOfAiPlayers: 0,
          gameFormat: gameData.gameFormat as GameFormat,
          mode: gameData.mode as Mode,
          level: gameData.level as 0 | 1 | 2 | 3 | 4,
        };

        const game = new Game(config, this.diceService, this.coreGameRepo);
        
        const latestSnapshot = await this.coreGameRepo.loadLatestState(snapshot.gameId);
        if (latestSnapshot) {
          console.log(`[GameService] Recovered game ${snapshot.gameId} with ${playerNames.length} players`);
        }
        
        this.games.set(snapshot.gameId, game);
        this.gameMetadata.set(snapshot.gameId, { level: gameData.level });
      }

      console.log(`[GameService] Loaded ${this.games.size} active games from database`);
    } catch (error) {
      console.error("[GameService] Failed to load active games from database:", error);
    }
  }

  // ── Query ────────────────────────────────────────────────────────────────

  async getAllGames(level?: number, status: "LOBBY" | "ACTIVE" | "FINISHED" = "ACTIVE"): Promise<GameState[]> {
    // Get active games from in-memory map
    const activeGamesFromMemory: GameState[] = [];
    for (const [id, game] of this.games.entries()) {
      const metadata = this.gameMetadata.get(id);
      if (level !== undefined && metadata?.level !== level) {
        continue;
      }
      
      const snapshot = game.getSnapshot();
      const pawnPositions: Record<string, number> = {};
      for (const player of snapshot.players) {
        for (const figure of player.figures) {
          pawnPositions[`${player.name}-${figure.id}`] = parseInt(figure.currentTileId.split("-").pop() || "0");
        }
      }
      
      activeGamesFromMemory.push({
        id: snapshot.gameId,
        status: "ACTIVE",
        level: (metadata?.level ?? 0) as 0 | 1 | 2 | 3 | 4,
        players: snapshot.players.map(p => p.name),
        pawnPositions,
        currentTurn: snapshot.currentPlayerName,
      });
    }
    
    // Filter by status
    switch (status) {
      case "ACTIVE":
        // Return only active games from memory
        return activeGamesFromMemory;
      case "LOBBY":
      case "FINISHED":
        // Query repository for non-active games
        return this.gameManagementRepository.getAllGamesByStatus(status, level);
      default:
        return [];
    }
  }

  async getGameById(id: string): Promise<GameState | null> {
    // Check active games in memory first
    const activeGame = this.games.get(id);
    if (activeGame) {
      const snapshot = activeGame.getSnapshot();
      const metadata = this.gameMetadata.get(id);
      const pawnPositions: Record<string, number> = {};
      for (const player of snapshot.players) {
        for (const figure of player.figures) {
          pawnPositions[`${player.name}-${figure.id}`] = parseInt(figure.currentTileId.split("-").pop() || "0");
        }
      }
      
      return {
        id: snapshot.gameId,
        status: "ACTIVE",
        level: (metadata?.level ?? 0) as 0 | 1 | 2 | 3 | 4,
        players: snapshot.players.map(p => p.name),
        pawnPositions,
        currentTurn: snapshot.currentPlayerName,
      };
    }
    
    // Fallback to repository for finished/inactive games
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
    this.gameMetadata.set(game.gameId, { level });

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
