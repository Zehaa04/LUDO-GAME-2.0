import { GameEventType } from "./GameEventType";

export interface GameEvent<T = unknown> {
  gameId: string;
  type: GameEventType;
  timestamp: Date;
  payload: T;
}
