import { GameState } from "@core/game.types";

export interface IGameManagementRepository {
    getAllGamesByStatus(status: "LOBBY" | "ACTIVE" | "FINISHED", level?: number): Promise<GameState[]>;
    getGameById(id: string): Promise<GameState | null>;
    saveGame(game: GameState): Promise<void>;
    updateGame(game: GameState): Promise<void>;
}