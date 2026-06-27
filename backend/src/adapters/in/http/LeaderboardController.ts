// backend/src/adapters/in/http/LeaderboardController.ts

import { Request, Response } from "express";
import { GetGlobalLeaderboardUseCase } from "../../../application/services/usecases/GetGlobalLeaderboardUseCase";

export class LeaderboardController {
  constructor(
    private readonly getGlobalLeaderboard: GetGlobalLeaderboardUseCase
  ) {}

  /**
   * GET /leaderboard/global
   * GET /leaderboard/global?playerId=<uuid>   ← authenticated players
   *
   * playerId is optional. Omitting it (or passing nothing) is the guest path:
   * only the top 20 is returned, requestingPlayer is always null.
   *
   * Response shape:
   * {
   *   top5: [{ rank, playerId, nickname, xp, score }, ...],
   *   requestingPlayer: { rank, playerId, nickname, xp, score } | null
   * }
   */
  async getGlobal(req: Request, res: Response): Promise<void> {
    // null = guest; string = authenticated player
    const nickname = (req.query.nickname as string | undefined) ?? null;

    try {
      const result = await this.getGlobalLeaderboard.execute(nickname);
      res.status(200).json(result);
    } catch (error) {
      console.error("[LeaderboardController] getGlobal error:", error);
      res.status(500).json({ error: "Failed to fetch leaderboard" });
    }
  }
}