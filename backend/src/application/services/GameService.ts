import { randomUUID } from "crypto";

// --- Main Branch Imports (Database & Architecture) ---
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

type GameLevel = 0 | 1 | 2 | 3 | 4;

// --- Frontend Logic Restored ---
/*
  IMPORTANT:
  This order must match the Core mapping for the UI to render correctly.
  Fox    -> Red
  Owl    -> Blue
  Turtle -> Green
  Rabbit -> Yellow
*/
const DEFAULT_PLAYER_NAMES = ["Fox", "Owl", "Turtle", "Rabbit"];

function normalizePlayers(
  playerNamesInput: string[] = DEFAULT_PLAYER_NAMES,
  numOfAiPlayersInput = 0
) {
  let playerNames = playerNamesInput
    .map((name) => String(name).trim())
    .filter(Boolean);

  if (playerNames.length === 0) {
    playerNames = [...DEFAULT_PLAYER_NAMES];
  }

  while (playerNames.length < 4) {
    const nextName = DEFAULT_PLAYER_NAMES[playerNames.length];
    playerNames.push(nextName);
  }

  playerNames = playerNames.slice(0, 4);

  return {
    playerNames,
    numOfAiPlayers: Math.max(
      0,
      Math.min(4 - playerNames.length, Number(numOfAiPlayersInput || 0))
    ),
  };
}

// --- Interfaces from Main ---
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
  ): Promise<GameState> {
    const explicitPlayers = Array.isArray(playerNamesOrLevel);
    const inputNames = explicitPlayers ? playerNamesOrLevel : [];
    const gameLevel = explicitPlayers ? level : (playerNamesOrLevel as GameLevel) ?? 0;

    // Use frontend normalization to ensure the UI gets the 4 players it expects
    const { playerNames, numOfAiPlayers } = normalizePlayers(inputNames, 0);

    const config = {
      // Restored frontend level configs mapping
      noSafeSpace: false,
      friendlyFire: gameLevel >= 2,
      restrictedMovements: gameLevel >= 3,
      randomEvents: gameLevel >= 4,
      playerNames,
      numOfAiPlayers,
      playerColors: [
        PlayerColor.Red,
        PlayerColor.Blue,
        PlayerColor.Green,
        PlayerColor.Yellow,
      ],
      // Main attributes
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

    const gameState = this._toGameState(game.gameId, snapshot, gameLevel);
    const gameStartedEvent = createGameEvent(game.gameId, GameEventType.GAME_STARTED, {
      level: gameLevel,
      createdBy: playerNames[0], // Safely rely on normalized players
    });

    await Promise.all([
      this.eventRepository.saveEvent(gameStartedEvent),
      this.eventPublisher.publish(gameStartedEvent),
    ]);

    return gameState;
  }

  // Made playerName optional to support frontend API signature, falling back to current turn
  async rollDice(gameId: string, playerName?: string): Promise<RollResult> {
    const game = this._requireGame(gameId);
    const snapshotBeforeRoll = game.getSnapshot();

    // Restored frontend edge-case protection against double-rolling
    if (snapshotBeforeRoll.lastDiceValue !== null) {
      throw new Error(
        "You already rolled. Move a piece first or press Next Turn if no move is possible."
      );
    }

    const actualPlayerName = playerName || snapshotBeforeRoll.currentPlayerName;
    const diceValue = await game.rollDice(actualPlayerName);
    const newSnapshot = game.getSnapshot();

    await this.eventRepository.saveEvent(
      createGameEvent(gameId, GameEventType.DICE_ROLLED, {
        playerId: actualPlayerName,
        diceValue,
      }),
    );

    return { diceValue, gameState: this._toGameState(gameId, newSnapshot, game.level) };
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
    }

    return {
      valid: result.valid,
      reason: result.reason,
      snapshot: this._toGameState(gameId, snapshot, game.level),
    };
  }

  // Aliased to skipTurn but accepting optional player name for frontend backwards compatibility
  async skipMove(gameId: string, playerName?: string): Promise<GameState> {
    return this.skipTurn(gameId, playerName);
  }

  async skipTurn(gameId: string, playerName?: string): Promise<GameState> {
    const game = this._requireGame(gameId);
    const snapshotBefore = game.getSnapshot();
    const actualPlayerName = playerName || snapshotBefore.currentPlayerName;

    const snapshot = game.skipMove(actualPlayerName);
    await this.coreGameRepo.saveStateAfterMove(snapshot);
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