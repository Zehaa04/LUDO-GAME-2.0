import request from "supertest";
import { createApp } from "../src/app";
import { GameService } from "../src/application/services/GameService";
import { IGameRealtimePublisher } from "../src/ports/IGameRealtimePublisher";

jest.mock("../src/middleware/auth", () => ({
  checkJwt: (req: any, _res: any, next: any) => {
    if (req.headers?.authorization) {
      req.auth = { sub: "user-1", preferred_username: "KeycloakAlice" };
    }
    next();
  },
  requireAuth: (_req: any, _res: any, next: any) => next(),
}));

const gameState = {
  id: "game-1",
  status: "ACTIVE",
  players: ["Alice", "Bob"],
  currentTurn: "Alice",
  board: {},
  level: 2,
};

const buildApp = (overrides: Partial<Record<keyof GameService, jest.Mock>> = {}) => {
  const gameService = {
    getGameViewById: jest.fn().mockResolvedValue(undefined),
    rollDice: jest.fn().mockResolvedValue({ diceValue: 6, gameState }),
    movePiece: jest.fn().mockResolvedValue({
      valid: true,
      snapshot: gameState,
      delta: { movedPieceId: 0 },
    }),
    skipTurn: jest.fn().mockResolvedValue({ ...gameState, currentTurn: "Bob" }),
    getMoveHistory: jest.fn().mockResolvedValue([
      { playerName: "Alice", pieceId: 0, from: "BASE", to: "START", diceValue: 6 },
    ]),
    getTextState: jest.fn().mockResolvedValue("Alice to move"),
    ...overrides,
  } as unknown as jest.Mocked<GameService>;

  const realtimePublisher: jest.Mocked<IGameRealtimePublisher> = {
    gameCreated: jest.fn(),
    gameUpdated: jest.fn(),
  };

  return {
    app: createApp({ gameService, realtimePublisher }),
    gameService,
    realtimePublisher,
  };
};

describe("API-020 game action endpoints", () => {
  it("rolls dice and publishes the updated game state", async () => {
    const { app, gameService, realtimePublisher } = buildApp();

    const res = await request(app)
      .post("/api/games/game-1/roll")
      .send({ playerName: "Alice" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ diceValue: 6, autoSkipped: false, gameState });
    expect(gameService.rollDice).toHaveBeenCalledWith("game-1", "Alice");
    expect(realtimePublisher.gameUpdated).toHaveBeenCalledWith(gameState);
  });

  it("moves a piece and publishes the resulting snapshot", async () => {
    const { app, gameService, realtimePublisher } = buildApp();

    const res = await request(app)
      .post("/api/games/game-1/move")
      .send({ playerName: "Alice", pieceId: 0, diceValue: 6 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ valid: true, snapshot: gameState });
    expect(gameService.movePiece).toHaveBeenCalledWith("game-1", {
      playerName: "Alice",
      pieceId: 0,
      diceValue: 6,
    });
    expect(realtimePublisher.gameUpdated).toHaveBeenCalledWith(gameState);
  });

  it("uses the authenticated player name for game actions", async () => {
    const { app, gameService } = buildApp();

    await request(app)
      .post("/api/games/game-1/roll")
      .set("Authorization", "Bearer token")
      .send({ playerName: "OtherPlayer" });

    expect(gameService.rollDice).toHaveBeenCalledWith("game-1", "KeycloakAlice");
  });

  it("skips a turn and publishes the updated game state", async () => {
    const { app, gameService, realtimePublisher } = buildApp();

    const res = await request(app)
      .post("/api/games/game-1/skip")
      .send({ playerName: "Alice" });

    expect(res.status).toBe(200);
    expect(res.body.currentTurn).toBe("Bob");
    expect(gameService.skipTurn).toHaveBeenCalledWith("game-1", "Alice");
    expect(realtimePublisher.gameUpdated).toHaveBeenCalledWith({ ...gameState, currentTurn: "Bob" });
  });

  it("returns move history and text state", async () => {
    const { app, gameService } = buildApp();

    const history = await request(app).get("/api/games/game-1/history");
    expect(history.status).toBe(200);
    expect(history.body).toEqual([
      { playerName: "Alice", pieceId: 0, from: "BASE", to: "START", diceValue: 6 },
    ]);
    expect(gameService.getMoveHistory).toHaveBeenCalledWith("game-1");

    const textState = await request(app).get("/api/games/game-1/text-state");
    expect(textState.status).toBe(200);
    expect(textState.headers["content-type"]).toMatch(/text\/plain/);
    expect(textState.text).toBe("Alice to move");
    expect(gameService.getTextState).toHaveBeenCalledWith("game-1");
  });

  it("returns 404 when an in-memory game action cannot find the game", async () => {
    const notFound = new Error("Game not found or not loaded in memory");
    const { app } = buildApp({
      rollDice: jest.fn().mockRejectedValue(notFound),
      movePiece: jest.fn().mockRejectedValue(notFound),
      skipTurn: jest.fn().mockRejectedValue(notFound),
    });

    await expect(
      request(app).post("/api/games/missing/roll").send({ playerName: "Alice" }),
    ).resolves.toMatchObject({ status: 404, body: { error: notFound.message } });
    await expect(
      request(app).post("/api/games/missing/move").send({ playerName: "Alice", pieceId: 0, diceValue: 6 }),
    ).resolves.toMatchObject({ status: 404, body: { error: notFound.message } });
    await expect(
      request(app).post("/api/games/missing/skip").send({ playerName: "Alice" }),
    ).resolves.toMatchObject({ status: 404, body: { error: notFound.message } });
  });

  it("returns 409 for turn and dice rule conflicts", async () => {
    const conflict = new Error("Dice has already been rolled. Move or skip before rolling again.");
    const { app } = buildApp({
      rollDice: jest.fn().mockRejectedValue(conflict),
    });

    const res = await request(app)
      .post("/api/games/game-1/roll")
      .send({ playerName: "Alice" });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: conflict.message });
  });

  it("returns 404 when text-state cannot find the game", async () => {
    const { app } = buildApp({
      getTextState: jest.fn().mockRejectedValue(new Error("Game not found")),
    });

    const res = await request(app).get("/api/games/missing/text-state");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Game not found" });
  });

  it.each([
    ["/api/games/game-1/roll", { playerName: "" }],
    ["/api/games/game-1/roll", {}],
    ["/api/games/game-1/skip", { playerName: "" }],
    ["/api/games/game-1/skip", {}],
    ["/api/games/game-1/move", { playerName: "Alice", pieceId: -1, diceValue: 6 }],
    ["/api/games/game-1/move", { playerName: "Alice", pieceId: 4, diceValue: 6 }],
    ["/api/games/game-1/move", { playerName: "Alice", pieceId: 1.5, diceValue: 6 }],
    ["/api/games/game-1/move", { playerName: "Alice", pieceId: 0, diceValue: 0 }],
    ["/api/games/game-1/move", { playerName: "Alice", pieceId: 0, diceValue: 7 }],
    ["/api/games/game-1/move", { playerName: "Alice", pieceId: 0, diceValue: 2.5 }],
    ["/api/games/game-1/move", { playerName: "Alice", pieceId: 0 }],
  ])("rejects invalid action body for %s", async (path, body) => {
    const { app, gameService, realtimePublisher } = buildApp();

    const res = await request(app).post(path).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Validation error");
    expect(gameService.rollDice).not.toHaveBeenCalled();
    expect(gameService.movePiece).not.toHaveBeenCalled();
    expect(gameService.skipTurn).not.toHaveBeenCalled();
    expect(realtimePublisher.gameUpdated).not.toHaveBeenCalled();
  });
});
