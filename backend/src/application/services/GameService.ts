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
import { MoveDelta } from "@core/models/Move";
import { GameFormat, Mode } from "@core/models/types";
import { IDiceService } from "@core/ports/IDiceService";
import { DiceAdapter } from "../../adapters/out/dice/DiceAdapter";
import { CoreGameRepositoryAdapter } from "../../adapters/out/repositories/CoreGameRepositoryAdapter";
import { IGameRealtimePublisher } from "../../ports/IGameRealtimePublisher";
import { BotService, BotTurnResult } from "./BotService";
import { formatTileDisplay } from "@core/utils/extractTileInfo";

type GameLevel = 0 | 1 | 2 | 3 | 4;

export interface MoveRequest {
  playerName: string;
  pieceId: number;
  diceValue: number;
}

export interface MoveResult {
  valid: boolean;
  reason?: string;
  delta?: MoveDelta;
  snapshot: GameState;
}

export interface RollResult {
  diceValue: number;
  gameState: GameState;
}

export type GameViewState = GameState & {
  snapshot?: GameSnapshot;
};

export interface RestartGameResult {
  previousGameId: string;
  game: GameViewState;
}

export interface MoveHistoryEntry {
  eventType: GameEventType;
  playerId: string;
  diceValue?: number;
  pieceId?: number;
  from?: string;
  to?: string;
  capturedPlayerName?: string;
  capturedPieceId?: number;
  tile?: string;
}

export class GameService {
  private readonly games = new Map<string, Game>();
  private readonly gameMetadata = new Map<string, { level: GameLevel }>();
  private readonly gamePlayerOwners = new Map<string, Map<string, string>>();
  private readonly coreGameRepo: CoreGameRepositoryAdapter;
  private readonly gameActionQueues = new Map<string, Promise<unknown>>();

  constructor(
    public readonly gameManagementRepository: IGameManagementRepository,
    private readonly eventRepository: IGameEventRepository,
    private readonly eventPublisher: IEventPublisher,
    mainDb: MainPrismaClient,
    gameDb: GamePrismaClient,
    private readonly diceService: IDiceService = new DiceAdapter(),
    private readonly botService?: BotService,
    private readonly realtimePublisher?: IGameRealtimePublisher,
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

  registerPlayerOwners(
    gameId: string,
    owners: Array<{ playerName: string; ownerId: string }>,
  ): void {
    const ownerMap = new Map<string, string>();
    for (const owner of owners) {
      if (owner.playerName && owner.ownerId) {
        ownerMap.set(owner.playerName, owner.ownerId);
      }
    }

    if (ownerMap.size > 0) {
      this.gamePlayerOwners.set(gameId, ownerMap);
    }
  }

  async getGameById(id: string): Promise<GameState | null> {
    const activeGame = this.games.get(id);
    if (activeGame) {
      return this._toGameState(id, activeGame.getSnapshot(), this.gameMetadata.get(id)?.level ?? 0);
    }

    return this.gameManagementRepository.getGameById(id);
  }

  async getGameViewById(id: string): Promise<GameViewState | null> {
    const state = await this.getGameById(id);
    if (!state) {
      return null;
    }

    const activeGame = this.games.get(id);
    const snapshot = activeGame?.getSnapshot() ?? await this.coreGameRepo.loadLatestState(id);

    return snapshot ? { ...state, snapshot } : state;
  }

  async activateGame(id: string): Promise<GameState | null> {
    try {
      await this._requireGame(id);
      return await this.getGameById(id);
    } catch (e) {
      return null;
    }
  }

  async createGame(
    playerNamesOrLevel?: string[] | GameLevel,
    level: GameLevel = 0,
    numOfAiPlayers: number = 0,
  ): Promise<GameState> {
    const explicitPlayers = Array.isArray(playerNamesOrLevel);
    const playerNames = explicitPlayers ? playerNamesOrLevel : ["Player 1", "Player 2"];
    const gameLevel = explicitPlayers ? level : playerNamesOrLevel ?? 0;
    const gameFormat = this.resolveGameFormat(playerNames.length, numOfAiPlayers);

    const config = {
      noSafeSpace: gameLevel >= 2,
      friendlyFire: gameLevel >= 3,
      restrictedMovements: gameLevel >= 4,
      randomEvents: gameLevel >= 1,
      playerNames,
      numOfAiPlayers,
      aiPlayerNames: [],
      gameFormat,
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
        this.botService.addBot(game.gameId, game);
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

  async createGameWithBots(
    humanPlayerNames: string[],
    botPlayerNames: string[],
    level: GameLevel = 0,
  ): Promise<GameState> {
    const gameFormat = this.resolveGameFormat(humanPlayerNames.length, botPlayerNames.length);

    const config = {
      noSafeSpace: level >= 2,
      friendlyFire: level >= 3,
      restrictedMovements: level >= 4,
      randomEvents: level >= 1,
      playerNames: humanPlayerNames,
      numOfAiPlayers: botPlayerNames.length,
      aiPlayerNames: botPlayerNames,
      gameFormat,
      mode: Mode.Online,
      level,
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
    this.gameMetadata.set(game.gameId, { level });

    if (botPlayerNames.length > 0 && this.botService) {
      for (const botName of botPlayerNames) {
        this.botService.addBot(game.gameId, game);
      }
    }

    const gameState = this._toGameState(game.gameId, snapshot, level);
    const gameStartedEvent = createGameEvent(game.gameId, GameEventType.GAME_STARTED, {
      level,
      createdBy: humanPlayerNames[0] ?? "system",
    });

    await Promise.all([
      this.eventRepository.saveEvent(gameStartedEvent),
      this.eventPublisher.publish(gameStartedEvent),
    ]);

    return gameState;
  }

  async restartGame(gameId: string): Promise<RestartGameResult | null> {
    const existing = await this.getGameViewById(gameId);
    if (!existing) {
      return null;
    }

    const snapshot = existing.snapshot;
    const playerSource = snapshot?.players?.length
      ? snapshot.players
      : existing.players.map((name) => ({
          name,
          isAI: name.startsWith("AI_"),
        }));

    const humanPlayerNames = playerSource
      .filter((player) => !player.isAI)
      .map((player) => player.name);
    const botPlayerNames = playerSource
      .filter((player) => player.isAI)
      .map((player) => player.name);
    const level = existing.level as GameLevel;

    const created = botPlayerNames.length > 0
      ? await this.createGameWithBots(humanPlayerNames, botPlayerNames, level)
      : await this.createGame(humanPlayerNames, level);
    const game = await this.getGameViewById(created.id) ?? created;

    return {
      previousGameId: gameId,
      game,
    };
  }

  async rollDice(
    gameId: string,
    playerName: string,
    requesterId?: string,
  ): Promise<RollResult & { actionMessage: string }> {
    return this.runGameAction(gameId, async () => {
      const game = await this._requireGame(gameId);
      this.assertActionTargetsCurrentPlayer(game, playerName);
      this.assertPlayerCanAct(gameId, playerName, requesterId);
      const diceValue = await game.rollDice(playerName);
      const snapshot = game.getSnapshot();

      await this.eventRepository.saveEvent(
        createGameEvent(gameId, GameEventType.DICE_ROLLED, {
          playerId: playerName,
          diceValue,
        }),
      );

      const hasExtraTurn = diceValue === 6;
      const hasThreeSixesPenalty = diceValue === 0;
      const actionMessage = hasThreeSixesPenalty
        ? `${playerName} rolled three sixes - piece reset and turn lost!`
        : hasExtraTurn
          ? `${playerName} rolled ${diceValue} - extra turn!`
          : `${playerName} rolled ${diceValue}`;

      this.realtimePublisher?.gameAction(gameId, "DICE_ROLLED", {
        playerId: playerName,
        diceValue,
        actionMessage,
      });

      if (!hasExtraTurn) {
        this.startBotTurns(gameId);
      }

      return {
        diceValue,
        gameState: this._toGameViewState(gameId, snapshot, game.level),
        actionMessage,
      };
    });
  }

  async movePiece(
    gameId: string,
    request: MoveRequest,
    requesterId?: string,
  ): Promise<MoveResult & { actionMessage?: string }> {
    return this.runGameAction(gameId, async () => {
      const game = await this._requireGame(gameId);
      this.assertActionTargetsCurrentPlayer(game, request.playerName);
      this.assertPlayerCanAct(gameId, request.playerName, requesterId);

      const result = await game.handleMoveRequest({
        currentPlayerTurn: request.playerName,
        diceValue: request.diceValue,
        pieceId: request.pieceId,
      });

      const snapshot = game.getSnapshot();

      if (result.valid) {
        const toTileId = result.delta?.movedFigure.toTileId ?? "";
        const fromTileId = result.delta?.movedFigure.fromTileId ?? "";
        const player = game.getSnapshot().players.find((p: any) => p.name === request.playerName);
        const toTileDisplay = formatTileDisplay(toTileId, {
          fromTileId,
          playerColor: player?.color as any,
        });

        await this.eventRepository.saveEvent(
          createGameEvent(gameId, GameEventType.PIECE_MOVED, {
            playerId: request.playerName,
            pieceId: request.pieceId,
            from: fromTileId,
            to: toTileId,
          }),
        );

        const actionMessage = `${request.playerName} moved piece ${request.pieceId} to tile ${toTileDisplay}`;
        this.realtimePublisher?.gameAction(gameId, "PIECE_MOVED", {
          playerId: request.playerName,
          pieceId: request.pieceId,
          from: fromTileId,
          to: toTileId,
          playerColor: player?.color,
          actionMessage,
        });

        if (result.delta?.capturedFigure) {
          const capturedPlayerName = result.delta.capturedFigure.playerName;
          const capturedPieceId = result.delta.capturedFigure.figureId;
          const captureMessage = `${request.playerName} captured ${capturedPlayerName}'s piece ${capturedPieceId} on tile ${toTileDisplay}`;

          await this.eventRepository.saveEvent(
            createGameEvent(gameId, GameEventType.PIECE_CAPTURED, {
              playerId: request.playerName,
              capturedPlayerName,
              capturedPieceId,
              tileId: toTileId,
            })
          );

          this.realtimePublisher?.gameAction(gameId, "PIECE_CAPTURED", {
            playerId: request.playerName,
            capturedPlayerName,
            capturedPieceId,
            tile: toTileId,
            actionMessage: captureMessage,
          });
        }

        this.startBotTurns(gameId);

        return {
          valid: result.valid,
          reason: result.reason,
          delta: result.delta,
          snapshot: this._toGameViewState(gameId, snapshot, game.level),
          actionMessage,
        };
      }

      return {
        valid: result.valid,
        reason: result.reason,
        snapshot: this._toGameViewState(gameId, snapshot, game.level),
      };
    });
  }

  async skipTurn(
    gameId: string,
    playerName: string,
    requesterId?: string,
  ): Promise<GameState & { actionMessage: string }> {
    return this.runGameAction(gameId, async () => {
      console.log(`[GameService] skipTurn called for ${playerName} in game ${gameId}`);

      const game = await this._requireGame(gameId);
      this.assertActionTargetsCurrentPlayer(game, playerName);
      this.assertPlayerCanAct(gameId, playerName, requesterId);
      const snapshot = game.skipMove(playerName);
      await this.eventRepository.saveEvent(
        createGameEvent(gameId, GameEventType.TURN_SKIPPED, {
          playerId: playerName,
        }),
      );

      const actionMessage = `${playerName} skipped turn`;
      this.realtimePublisher?.gameAction(gameId, "TURN_SKIPPED", {
        playerId: playerName,
        actionMessage,
      });

      await this.coreGameRepo.saveStateAfterMove(snapshot);
      this.startBotTurns(gameId);

      return {
        ...this._toGameViewState(gameId, snapshot, game.level),
        actionMessage,
      };
    });
  }

  async getMoveHistory(gameId: string): Promise<MoveHistoryEntry[]> {
    const events = await this.eventRepository.getEventsByGameId(gameId);
    return events
      .filter((event) =>
        event.type === GameEventType.PIECE_MOVED ||
        event.type === GameEventType.DICE_ROLLED ||
        event.type === GameEventType.TURN_SKIPPED ||
        event.type === GameEventType.PIECE_CAPTURED
      )
      .map((event) => {
        const payload = event.payload as any;
        return {
          eventType: event.type,
          playerId: payload.playerId as string,
          diceValue: event.type === GameEventType.DICE_ROLLED ? (payload.diceValue as number) : undefined,
          pieceId: event.type === GameEventType.PIECE_MOVED ? (payload.pieceId as number) : undefined,
          from: event.type === GameEventType.PIECE_MOVED ? (payload.from as string) : undefined,
          to: event.type === GameEventType.PIECE_MOVED ? (payload.to as string) : undefined,
          capturedPlayerName: event.type === GameEventType.PIECE_CAPTURED ? (payload.capturedPlayerName as string) : undefined,
          capturedPieceId: event.type === GameEventType.PIECE_CAPTURED ? (payload.capturedPieceId as number) : undefined,
          tile: event.type === GameEventType.PIECE_CAPTURED ? (payload.tileId as string) : undefined,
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

  private async _requireGame(gameId: string): Promise<Game> {
    let game = this.games.get(gameId);

    if (!game) {
      const metadata = await this.gameManagementRepository.getGameById(gameId);
      if (metadata) {
        const snapshot = await this.coreGameRepo.loadLatestState(gameId);
        if (snapshot) {
          const humanPlayers = metadata.players.filter(p => !p.startsWith("AI_"));
          const aiPlayers = metadata.players.filter(p => p.startsWith("AI_"));

          const config = {
            gameId,
            noSafeSpace: metadata.level >= 2,
            friendlyFire: metadata.level >= 3,
            restrictedMovements: metadata.level >= 4,
            randomEvents: metadata.level === 1 || metadata.level >= 2,
            playerNames: humanPlayers,
            numOfAiPlayers: aiPlayers.length,
            aiPlayerNames: aiPlayers,
            gameFormat: this.resolveGameFormat(humanPlayers.length, aiPlayers.length),
            mode: Mode.Online,
            level: metadata.level,
          };

          game = new Game(config, this.diceService, this.coreGameRepo);
          game.restoreFromSnapshot(snapshot);

          this.games.set(gameId, game);
          this.gameMetadata.set(gameId, { level: metadata.level });

          if (aiPlayers.length > 0 && this.botService) {
            for (let i = 0; i < aiPlayers.length; i++) {
              this.botService.addBot(gameId, game);
            }
          }

          return game;
        }
      }

      throw new Error("Game not found or not loaded in memory");
    }
    return game;
  }

  private startBotTurns(gameId: string): void {
    if (!this.botService) {
      return;
    }

    void this.runGameAction(gameId, async () => {
      const turns = await this.botService!.handleTurnChange(gameId);
      await this.recordBotTurns(gameId, turns);
    })
      .catch((error) => console.error(`Bot turn failed for game ${gameId}`, error));
  }

  private runGameAction<T>(gameId: string, action: () => Promise<T>): Promise<T> {
    const previous = this.gameActionQueues.get(gameId) ?? Promise.resolve();
    const current = previous.catch(() => undefined).then(action);
    const tail = current.then(
      () => undefined,
      () => undefined,
    ).finally(() => {
      if (this.gameActionQueues.get(gameId) === tail) {
        this.gameActionQueues.delete(gameId);
      }
    });

    this.gameActionQueues.set(gameId, tail);
    return current;
  }

  private assertPlayerCanAct(gameId: string, playerName: string, requesterId?: string): void {
    const ownerMap = this.gamePlayerOwners.get(gameId);
    if (!ownerMap || ownerMap.size === 0) {
      return;
    }

    const expectedOwnerId = ownerMap.get(playerName);
    if (!expectedOwnerId) {
      return;
    }

    if (requesterId !== expectedOwnerId) {
      throw new Error("Forbidden player action");
    }
  }

  private assertActionTargetsCurrentPlayer(game: Game, playerName: string): void {
    const currentPlayerName = game.getSnapshot().currentPlayerName;
    if (currentPlayerName !== playerName) {
      throw new Error(`Not ${playerName}'s turn. Current: ${currentPlayerName}.`);
    }
  }

  private resolveGameFormat(humanPlayers: number, botPlayers: number): GameFormat {
    if (botPlayers === 0) {
      return GameFormat.Individual;
    }
    if (humanPlayers === 1 && botPlayers === 1) {
      return GameFormat.OneVAI;
    }
    if (humanPlayers === 1) {
      return GameFormat.OneVAITeam;
    }
    return GameFormat.TeamVAITeam;
  }

  private async recordBotTurns(gameId: string, turns: BotTurnResult[]): Promise<void> {
    for (const turn of turns) {
      if (turn.skipped) {
        await this.coreGameRepo.saveStateAfterMove(turn.snapshot);
      }
    }
  }

  private _toGameState(gameId: string, snapshot: GameSnapshot, level: GameLevel): GameState {
    return {
      id: gameId,
      status: snapshot.isGameOver ? "FINISHED" : "ACTIVE",
      players: snapshot.players.map((player) => player.name),
      pawnPositions: this._snapshotToPawnPositions(snapshot),
      currentTurn: snapshot.currentPlayerName,
      level,
      piecesOnBoard: this._getPiecesOnBoard(snapshot),
    };
  }

  private _toGameViewState(gameId: string, snapshot: GameSnapshot, level: GameLevel): GameViewState {
    return {
      ...this._toGameState(gameId, snapshot, level),
      snapshot,
    };
  }

  private _getPiecesOnBoard(snapshot: GameSnapshot): string[] {
    const piecesOnBoard: string[] = [];

    for (const player of snapshot.players) {
      for (const figure of player.figures) {
        const tileId = figure.currentTileId;
        const isOnBase = tileId.includes("_BASE_");
        const isOnFinish = tileId.endsWith("_FINISH");

        if (!isOnBase && !isOnFinish) {
          piecesOnBoard.push(`${player.name}-${figure.id}`);
        }
      }
    }

    return piecesOnBoard;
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
