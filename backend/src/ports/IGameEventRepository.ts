import { GameEvent } from "@core/domain/GameEvent";

export interface IGameEventRepository {
  saveEvent(event: GameEvent): Promise<void>;
  getEventsByGameId(gameId: string): Promise<GameEvent[]>;
  getAllEvents(): Promise<GameEvent[]>;
}
