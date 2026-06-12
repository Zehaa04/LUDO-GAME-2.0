import { randomUUID } from "crypto";
import { IGameManagementRepository } from "../../ports/IGameManagementRepository";
import { GameState } from "@core/game.types";
import { createGameEvent } from "../../events/createGameEvent";
import { GameEventType } from "../../events/GameEventType";

export class GameService {
  constructor(private gameRepository: IGameManagementRepository) {}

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

    const gameStartedEvent = createGameEvent(
      newGame.id,
      GameEventType.GAME_STARTED,
      {
        level,
        createdBy: "system"
      }
    );

    console.log("EVENT CREATED:", gameStartedEvent);

    await this.gameRepository.saveGame(newGame);
    return newGame;
  }
}
