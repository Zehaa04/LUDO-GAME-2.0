export class GameService {
  constructor(private db: any) {}

  async getAllGames(level?: number) {
    return this.db.getAllGames(level);
  }

  async getGameById(id: string) {
    return this.db.getGameById(id);
  }

  async createGame(level: 0 | 1 | 2 | 3 | 4 = 0) {
    const game = {
      id: Math.random().toString(36).substring(7),
      status: "LOBBY" as const,
      players: [],
      pawnPositions: {},
      currentTurn: "RED",
      level
    };

    await this.db.saveGame(game);
    return game;
  }
}