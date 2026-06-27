export interface LeaderboardEntry {
  rank: number;
  nickname: string;
  xp: number;
  score: number;
}

export interface GlobalLeaderboardResult {
  top5: LeaderboardEntry[];
  /**
   * Only populated when the requesting player is authenticated AND
   * not in the top 20. Null for guests or top-20 players.
   */
  requestingPlayer: LeaderboardEntry | null;
}

export interface ILeaderboardRepository {
  /**
   * @param requestingPlayerId - UUID of the authenticated player, or null for guests.
   */
  getGlobalLeaderboard(requestingPlayerId: string | null): Promise<GlobalLeaderboardResult>;
}