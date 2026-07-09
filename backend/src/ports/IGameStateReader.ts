import type { GameState } from "@core/game.types";
import type { GameSnapshot } from "@core/models/GameEngine";

export type RealtimeGameState = GameState & {
  snapshot?: GameSnapshot;
};

export interface IGameStateReader {
  getGameViewById(id: string): Promise<RealtimeGameState | null>;
}
