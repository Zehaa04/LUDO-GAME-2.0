import { GameState } from "../../core/game.types";

let mockGames: Record<string, GameState> = {};

export const dbAdapter = {
  getAllGames: async (): Promise<GameState[]> => {
    return Object.values(mockGames).filter(g => g.status === 'LOBBY');
  },
  getGameById: async (id: string): Promise<GameState | null> => {
    return mockGames[id] || null;
  },
  saveGame: async (game: GameState): Promise<void> => {
    mockGames[game.id] = game;
  }
};