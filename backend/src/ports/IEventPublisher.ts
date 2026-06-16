import { GameEvent } from "@core/domain/GameEvent";

export interface IEventPublisher {
  publish(event: GameEvent): Promise<void>;
}
