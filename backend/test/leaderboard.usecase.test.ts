import { GetGlobalLeaderboardUseCase } from "../src/application/services/usecases/GetGlobalLeaderboardUseCase";
import { ILeaderboardRepository } from "../src/ports/ILeaderboardRepository";

describe("HARD-018 GetGlobalLeaderboardUseCase", () => {
  it("delegates guest and authenticated nickname requests to the repository", async () => {
    const repository: jest.Mocked<ILeaderboardRepository> = {
      getGlobalLeaderboard: jest.fn().mockResolvedValue({ top5: [], requestingPlayer: null }),
    };
    const useCase = new GetGlobalLeaderboardUseCase(repository);

    await expect(useCase.execute(null)).resolves.toEqual({ top5: [], requestingPlayer: null });
    await expect(useCase.execute("Alice")).resolves.toEqual({ top5: [], requestingPlayer: null });

    expect(repository.getGlobalLeaderboard).toHaveBeenNthCalledWith(1, null);
    expect(repository.getGlobalLeaderboard).toHaveBeenNthCalledWith(2, "Alice");
  });

  it("propagates repository failures", async () => {
    const repository: jest.Mocked<ILeaderboardRepository> = {
      getGlobalLeaderboard: jest.fn().mockRejectedValue(new Error("leaderboard failed")),
    };

    await expect(new GetGlobalLeaderboardUseCase(repository).execute("Alice")).rejects.toThrow("leaderboard failed");
  });
});
