import { LeaderboardRepository } from "../src/adapters/out/repositories/LeaderboardRepository";

const row = (overrides: Partial<Record<"rank" | "player_id" | "nickname" | "total_xp" | "total_score", string>> = {}) => ({
  rank: "1",
  player_id: "player-1",
  nickname: "Alice",
  total_xp: "120",
  total_score: "50",
  ...overrides,
});

const buildRepository = (queryMock: jest.Mock) =>
  new LeaderboardRepository({ $queryRawUnsafe: queryMock } as any);

describe("HARD-022 LeaderboardRepository", () => {
  it("returns guest top5 entries with numeric values and without player ids", async () => {
    const query = jest.fn().mockResolvedValue([
      row({ rank: "1", player_id: "player-1", nickname: "Alice", total_xp: "200", total_score: "40" }),
      row({ rank: "2", player_id: "player-2", nickname: "Bob", total_xp: "150", total_score: "60" }),
    ]);
    const repository = buildRepository(query);

    const result = await repository.getGlobalLeaderboard(null);

    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain("WHERE rank <= 5");
    expect(result).toEqual({
      top5: [
        { rank: 1, nickname: "Alice", xp: 200, score: 40 },
        { rank: 2, nickname: "Bob", xp: 150, score: 60 },
      ],
      requestingPlayer: null,
    });
    expect(JSON.stringify(result)).not.toContain("player-1");
  });

  it("returns requestingPlayer only when the requested nickname is outside the top5", async () => {
    const query = jest.fn().mockResolvedValue([
      row({ rank: "1", player_id: "player-1", nickname: "Alice", total_xp: "300", total_score: "70" }),
      row({ rank: "6", player_id: "player-6", nickname: "Zoe", total_xp: "80", total_score: "20" }),
    ]);
    const repository = buildRepository(query);

    const result = await repository.getGlobalLeaderboard("Zoe");

    expect(query).toHaveBeenCalledWith(expect.stringContaining("OR nickname = $1"), "Zoe");
    expect(result).toEqual({
      top5: [{ rank: 1, nickname: "Alice", xp: 300, score: 70 }],
      requestingPlayer: { rank: 6, nickname: "Zoe", xp: 80, score: 20 },
    });
    expect(JSON.stringify(result)).not.toContain("player-6");
  });

  it("does not duplicate requestingPlayer when the requested nickname is already in top5", async () => {
    const query = jest.fn().mockResolvedValue([
      row({ rank: "1", player_id: "player-1", nickname: "Alice", total_xp: "300", total_score: "70" }),
    ]);
    const repository = buildRepository(query);

    await expect(repository.getGlobalLeaderboard("Alice")).resolves.toEqual({
      top5: [{ rank: 1, nickname: "Alice", xp: 300, score: 70 }],
      requestingPlayer: null,
    });
  });

  it("returns null requestingPlayer when authenticated nickname is unknown", async () => {
    const query = jest.fn().mockResolvedValue([
      row({ rank: "1", player_id: "player-1", nickname: "Alice", total_xp: "300", total_score: "70" }),
    ]);
    const repository = buildRepository(query);

    await expect(repository.getGlobalLeaderboard("Missing")).resolves.toEqual({
      top5: [{ rank: 1, nickname: "Alice", xp: 300, score: 70 }],
      requestingPlayer: null,
    });
  });

  it("propagates raw query failures", async () => {
    const query = jest.fn().mockRejectedValue(new Error("database unavailable"));
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const repository = buildRepository(query);

    await expect(repository.getGlobalLeaderboard("Alice")).rejects.toThrow("database unavailable");
    errorSpy.mockRestore();
  });
});
