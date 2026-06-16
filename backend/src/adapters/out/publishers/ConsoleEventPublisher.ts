import { IEventPublisher } from "../../../ports/IEventPublisher";
import { GameEvent } from "@core/domain/GameEvent";

export class ConsoleEventPublisher implements IEventPublisher {
  async publish(event: GameEvent): Promise<void> {
    console.log(`[EVENT] ${event.type} for game ${event.gameId}:`, event.payload);
  }
}
