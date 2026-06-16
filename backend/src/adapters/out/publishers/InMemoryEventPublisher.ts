import { IEventPublisher } from "../../../ports/IEventPublisher";
import { GameEvent } from "@core/domain/GameEvent";

export class InMemoryEventPublisher implements IEventPublisher {
  private events: GameEvent[] = [];

  async publish(event: GameEvent): Promise<void> {
    this.events.push(event);
  }

  getEvents(): GameEvent[] {
    return [...this.events];
  }

  clear(): void {
    this.events = [];
  }
}
