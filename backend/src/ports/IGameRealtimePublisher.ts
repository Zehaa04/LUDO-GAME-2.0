import { GameState } from "@core/game.types";

export interface IGameRealtimePublisher {
  gameCreated(game: GameState): void;
  gameUpdated(game: GameState): void;
}
