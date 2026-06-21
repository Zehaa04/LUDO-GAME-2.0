import type { GameState } from "@core/game.types";

export interface IGameStateReader {
  getGameById(id: string): Promise<GameState | null>;
}
