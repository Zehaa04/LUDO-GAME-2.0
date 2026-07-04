import type { GameState } from "@core/game.types";

export type RealtimeGameUpdate = GameState & {
  snapshot?: unknown;
};

export interface IGameRealtimePublisher {
  gameCreated(game: GameState): void;
  gameUpdated(game: RealtimeGameUpdate): void;
}
