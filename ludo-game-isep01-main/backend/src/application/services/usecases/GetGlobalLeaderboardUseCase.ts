import {
  GlobalLeaderboardResult,
  ILeaderboardRepository,
} from "../../../ports/ILeaderboardRepository";

export class GetGlobalLeaderboardUseCase {
  constructor(private readonly leaderboardRepository: ILeaderboardRepository) {}

  /**
   * @param requestingPlayerNickname - Pass null when the user is a guest.
   */
  async execute(requestingPlayerNickname: string | null): Promise<GlobalLeaderboardResult> {
    return this.leaderboardRepository.getGlobalLeaderboard(requestingPlayerNickname);
  }
}