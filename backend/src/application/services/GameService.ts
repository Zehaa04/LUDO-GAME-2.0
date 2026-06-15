import { randomUUID } from "crypto";
import { IGameManagementRepository } from "../../ports/IGameManagementRepository";
import { IGameEventRepository } from "../../ports/IGameEventRepository";
import { IEventPublisher } from "../../ports/IEventPublisher";
import { GameState } from "@core/game.types";
import { createGameEvent } from "@core/domain/createGameEvent";
import { GameEventType } from "@core/domain/GameEventType";

export class GameService {
  constructor(
    private gameRepository: IGameManagementRepository,
    private eventRepository: IGameEventRepository,
    private eventPublisher: IEventPublisher
  ) {}

  async getAllGames(level?: number, status: "LOBBY" | "ACTIVE" | "FINISHED" = "ACTIVE"): Promise<GameState[]> {
    return this.gameRepository.getAllGamesByStatus(status, level);
  }

  async getGameById(id: string): Promise<GameState | null> {
    return this.gameRepository.getGameById(id);
  }

  async createGame(level: 0 | 1 | 2 | 3 | 4 = 0): Promise<GameState> {
    const newGame: GameState = {
      id: randomUUID(),
      status: "LOBBY",
      players: [],
      pawnPositions: {},
      currentTurn: "RED",
      level: level
    };

    await this.gameRepository.saveGame(newGame);

    const gameStartedEvent = createGameEvent(
      newGame.id,
      GameEventType.GAME_STARTED,
      {
        level,
        createdBy: "system"
      }
    );

    await Promise.all([
      this.eventRepository.saveEvent(gameStartedEvent),
      this.eventPublisher.publish(gameStartedEvent)
    ]);

    return newGame;
  }
}
