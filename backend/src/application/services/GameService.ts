import { randomUUID } from "crypto";
import { IGameManagementRepository } from "../../ports/IGameManagementRepository";
import { IGameEventRepository } from "../../ports/IGameEventRepository";
import { IEventPublisher } from "../../ports/IEventPublisher";
import { createGameEvent } from "@core/domain/createGameEvent";
import { GameEventType } from "@core/domain/GameEventType";

import {
  GameEngine,
  GameEngineConfig,
  GameSnapshot,
} from "@core/models/GameEngine";
import { MoveRequest, MoveResponse } from "@core/models/Move";
import { PlayerColor } from "@core/models/types";

export class GameService {
  private readonly engines = new Map<string, GameEngine>();

  private readonly diceService = {
    roll: async (): Promise<number> => {
      return Math.floor(Math.random() * 6) + 1;
    },
  };

  private readonly engineRepository = {
    saveStateAfterRoll: async (_snapshot: GameSnapshot): Promise<void> => {},
    saveStateAfterMove: async (_snapshot: GameSnapshot): Promise<void> => {},
  };

  constructor(
    private gameRepository: IGameManagementRepository,
    private eventRepository: IGameEventRepository,
    private eventPublisher: IEventPublisher
  ) {}

  async getAllGames(
    level?: number,
    status: "LOBBY" | "ACTIVE" | "FINISHED" = "ACTIVE"
  ): Promise<any[]> {
    const inMemoryGames = Array.from(this.engines.values()).map((engine) =>
      engine.getSnapshot()
    );

    if (inMemoryGames.length > 0) {
      return inMemoryGames;
    }

    try {
      return await this.gameRepository.getAllGamesByStatus(status, level);
    } catch (error) {
      console.warn(
        "Database is not available. Returning in-memory games only.",
        error
      );
      return [];
    }
  }

  async getGameById(id: string): Promise<any> {
    const engine = this.engines.get(id);

    if (engine) {
      return engine.getSnapshot();
    }

    return null;
  }

  async createGame(level: 0 | 1 | 2 | 3 | 4 = 0): Promise<any> {
    const gameId = randomUUID();

    const config: GameEngineConfig = {
      noSafeSpace: false,
      friendlyFire: false,
      restrictedMovements: false,
      randomEvents: false,
      playerNames: ["Fox", "Turtle", "Rabbit", "Owl"],
      numOfAiPlayers: 0,
      playerColors: [
        PlayerColor.Red,
        PlayerColor.Green,
        PlayerColor.Yellow,
        PlayerColor.Blue,
      ],
    };

    const engine = new GameEngine(
      gameId,
      config,
      this.diceService as any,
      this.engineRepository as any,
      () => {}
    );

    this.engines.set(gameId, engine);

    const snapshot = engine.getSnapshot();

    try {
      const gameStartedEvent = createGameEvent(
        gameId,
        GameEventType.GAME_STARTED,
        {
          level,
          createdBy: "system",
        }
      );

      await Promise.all([
        this.eventRepository.saveEvent(gameStartedEvent),
        this.eventPublisher.publish(gameStartedEvent),
      ]);
    } catch (error) {
      console.warn(
        "Game event could not be saved/published. Continuing without DB.",
        error
      );
    }

    return snapshot;
  }

  async rollDice(gameId: string, playerName: string): Promise<number> {
    const engine = this.engines.get(gameId);

    if (!engine) {
      throw new Error("GAME_NOT_FOUND_OR_ENGINE_NOT_AVAILABLE");
    }

    return engine.rollDice(playerName);
  }

  async handleMoveRequest(
    gameId: string,
    request: MoveRequest
  ): Promise<MoveResponse> {
    const engine = this.engines.get(gameId);

    if (!engine) {
      return {
        valid: false,
        reason: "GAME_NOT_FOUND_OR_ENGINE_NOT_AVAILABLE",
      };
    }

    return engine.handleMoveRequest(request);
  }

  async skipMove(gameId: string, playerName: string): Promise<GameSnapshot> {
    const engine = this.engines.get(gameId);

    if (!engine) {
      throw new Error("GAME_NOT_FOUND_OR_ENGINE_NOT_AVAILABLE");
    }

    return engine.skipMove(playerName);
  }
}
