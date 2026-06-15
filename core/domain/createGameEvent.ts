import { GameEvent } from "./GameEvent";
import { GameEventType } from "./GameEventType";

export function createGameEvent<T>(
  gameId: string,
  type: GameEventType,
  payload: T
): GameEvent<T> {
  return {
    gameId,
    type,
    timestamp: new Date(),
    payload
  };
}
