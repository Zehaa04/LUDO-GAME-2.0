import request from "supertest";
import { createApp } from "../src/app";
import { LeaderboardController } from "../src/controllers/LeaderboardController";
import { GameService } from "../src/application/services/GameService";

jest.mock("../src/middleware/auth", () => ({
  checkJwt: (_req: any, _res: any, next: any) => next(),
  requireAuth: (_req: any, _res: any, next: any) => next(),
}));

const buildApp = (execute = jest.fn().mockResolvedValue({
  top5: [{ rank: 1, nickname: "Alice", xp: 200, score: 50 }],
  requestingPlayer: null,
})) => {
  const leaderboardController = new LeaderboardController({ execute } as any);
  return {
    app: createApp({ gameService: {} as GameService, leaderboardController }),
    execute,
  };
};

describe("HARD-018/HARD-023 leaderboard API contract", () => {
  it("returns global leaderboard for guest requests and forwards null nickname", async () => {
    const { app, execute } = buildApp();

    const res = await request(app).get("/api/leaderboard/global");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      top5: [{ rank: 1, nickname: "Alice", xp: 200, score: 50 }],
      requestingPlayer: null,
    });
    expect(execute).toHaveBeenCalledWith(null);
  });

  it("forwards nickname query and returns requesting player when present", async () => {
    const { app, execute } = buildApp(jest.fn().mockResolvedValue({
      top5: [{ rank: 1, nickname: "Alice", xp: 200, score: 50 }],
      requestingPlayer: { rank: 8, nickname: "Zoe", xp: 40, score: 10 },
    }));

    const res = await request(app).get("/api/leaderboard/global?nickname=Zoe");

    expect(res.status).toBe(200);
    expect(res.body.requestingPlayer).toEqual({ rank: 8, nickname: "Zoe", xp: 40, score: 10 });
    expect(execute).toHaveBeenCalledWith("Zoe");
  });

  it("returns stable JSON 500 when leaderboard loading fails", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { app } = buildApp(jest.fn().mockRejectedValue(new Error("query failed")));

    const res = await request(app).get("/api/leaderboard/global");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Failed to fetch leaderboard" });
    errorSpy.mockRestore();
  });

  it("returns 404 when leaderboard controller is not wired", async () => {
    const app = createApp({ gameService: {} as GameService });

    const res = await request(app).get("/api/leaderboard/global");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found" });
  });
});
