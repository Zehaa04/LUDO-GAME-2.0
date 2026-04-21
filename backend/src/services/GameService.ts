export class GameService {
  constructor(private db: any) {}

  async getAllGames() {
    return this.db.getAllGames();
  }

  async getGameById(id: string) {
    return this.db.getGameById(id);
  }

  async createGame() {
    const game = {
      id: Math.random().toString(36).substring(7),
      status: "LOBBY",
      players: [],
      pawnPositions: {},
      currentTurn: "RED"
    };

    await this.db.saveGame(game);
    return game;
  }
}