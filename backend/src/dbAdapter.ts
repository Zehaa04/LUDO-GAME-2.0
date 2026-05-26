import { GameState } from "../../core/game.types";

let mockGames: Record<string, GameState> = {};

export const __resetMockGames = () => {
  mockGames = {};
};

export const dbAdapter = {
  getAllGames: async (level?: number): Promise<GameState[]> => {
    const games = Object.values(mockGames).filter(g => g.status === 'LOBBY');
    if (level !== undefined && [0, 1, 2, 3, 4].includes(level)) {
      return games.filter(g => g.level === level);
    }
    return games;
  },
  getGameById: async (id: string): Promise<GameState | null> => {
    return mockGames[id] || null;
  },
  saveGame: async (game: GameState): Promise<void> => {
    mockGames[game.id] = game;
  }
};
