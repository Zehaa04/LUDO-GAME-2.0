import { GameState } from "../../game.types";

export interface IGameRepository {
    getAllGamesByStatus(status: "LOBBY" | "ACTIVE" | "FINISHED", level?: number): Promise<GameState[]>;
    getGameById(id: string): Promise<GameState | null>;
    saveGame(game: GameState): Promise<void>;
    updateGame(game: GameState): Promise<void>;
    saveGameState(gameId: string, serialNo: number, state: GameState): Promise<void>;
}