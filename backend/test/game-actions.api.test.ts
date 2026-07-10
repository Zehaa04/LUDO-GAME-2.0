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
    createGame: jest.fn().mockResolvedValue(gameState),
    createGameWithBots: jest.fn().mockResolvedValue(gameState),
    restartGame: jest.fn().mockResolvedValue({ previousGameId: "game-1", game: { ...gameState, id: "game-2" } }),
    activateGame: jest.fn().mockResolvedValue(gameState),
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
    gameAction: jest.fn(),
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
    expect(res.body).toEqual({ diceValue: 6, gameState });
    expect(gameService.rollDice).toHaveBeenCalledWith("game-1", "Alice", undefined);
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
    }, undefined);
    expect(realtimePublisher.gameUpdated).toHaveBeenCalledWith(gameState);
  });

  it("keeps the canonical game player name even when authentication is present", async () => {
    const { app, gameService } = buildApp();

    await request(app)
      .post("/api/games/game-1/roll")
      .set("Authorization", "Bearer token")
      .send({ playerName: "Alice" });

    expect(gameService.rollDice).toHaveBeenCalledWith("game-1", "Alice", "user-1");
  });

  it("skips a turn and publishes the updated game state", async () => {
    const { app, gameService, realtimePublisher } = buildApp();

    const res = await request(app)
      .post("/api/games/game-1/skip")
      .send({ playerName: "Alice" });

    expect(res.status).toBe(200);
    expect(res.body.currentTurn).toBe("Bob");
    expect(gameService.skipTurn).toHaveBeenCalledWith("game-1", "Alice", undefined);
    expect(realtimePublisher.gameUpdated).toHaveBeenCalledWith({ ...gameState, currentTurn: "Bob" });
  });

  it("restarts a game through the backend service and publishes the new game", async () => {
    const { app, gameService, realtimePublisher } = buildApp();

    const res = await request(app).post("/api/games/game-1/restart");

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ previousGameId: "game-1", game: { id: "game-2" } });
    expect(gameService.restartGame).toHaveBeenCalledWith("game-1");
    expect(realtimePublisher.gameCreated).toHaveBeenCalledWith({ ...gameState, id: "game-2" });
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

  it.each([
    ["roll", new Error("Not Bob's turn. Current: Alice.")],
    ["roll", new Error("Move or skip before rolling again.")],
    ["move", new Error("Dice must be rolled before a move request.")],
    ["skip", new Error("Cannot skip before rolling dice.")],
  ])("returns 409 for expected gameplay conflicts on %s", async (action, error) => {
    const { app } = buildApp({
      rollDice: jest.fn().mockRejectedValue(action === "roll" ? error : new Error("unexpected")),
      movePiece: jest.fn().mockRejectedValue(action === "move" ? error : new Error("unexpected")),
      skipTurn: jest.fn().mockRejectedValue(action === "skip" ? error : new Error("unexpected")),
    });

    const requestForAction =
      action === "move"
        ? request(app).post("/api/games/game-1/move").send({ playerName: "Alice", pieceId: 0, diceValue: 6 })
        : action === "skip"
          ? request(app).post("/api/games/game-1/skip").send({ playerName: "Alice" })
          : request(app).post("/api/games/game-1/roll").send({ playerName: "Bob" });

    const res = await requestForAction;

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: error.message });
  });

  it("maps forbidden player ownership failures to HTTP 403", async () => {
    const forbidden = new Error("Forbidden player action");
    const { app } = buildApp({
      rollDice: jest.fn().mockRejectedValue(forbidden),
    });

    const res = await request(app)
      .post("/api/games/game-1/roll")
      .set("X-Guest-Id", "guest-wrong-owner-11111111")
      .send({ playerName: "Alice" });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Forbidden player action" });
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

describe("API-041 create and activate game contracts", () => {
  it("rejects invalid total player counts before creating a game", async () => {
    const { app, gameService } = buildApp();

    const tooFew = await request(app)
      .post("/api/games")
      .send({ playerNames: ["Alice"], botPlayerNames: [] });
    const tooMany = await request(app)
      .post("/api/games")
      .send({ playerNames: ["Alice", "Bob", "Carol", "Denny"], botPlayerNames: ["AI_RED"] });

    expect(tooFew).toMatchObject({ status: 400, body: { error: "A game needs 2-4 total players." } });
    expect(tooMany).toMatchObject({ status: 400, body: { error: "A game needs 2-4 total players." } });
    expect(gameService.createGame).not.toHaveBeenCalled();
    expect(gameService.createGameWithBots).not.toHaveBeenCalled();
  });

  it("uses the authenticated display name for the first human slot and creates bot games", async () => {
    const { app, gameService, realtimePublisher } = buildApp();

    const res = await request(app)
      .post("/api/games")
      .set("Authorization", "Bearer token")
      .send({ playerNames: ["Spoofed", "Bob"], botPlayerNames: ["AI_RED"], level: 2 });

    expect(res.status).toBe(201);
    expect(gameService.createGameWithBots).toHaveBeenCalledWith(
      ["KeycloakAlice", "Bob"],
      ["AI_RED"],
      2,
    );
    expect(realtimePublisher.gameCreated).toHaveBeenCalledWith(gameState);
  });

  it("activates a persisted game and reports a missing persisted game", async () => {
    const { app, gameService } = buildApp();

    const activated = await request(app).post("/api/games/game-1/activate");
    expect(activated).toMatchObject({
      status: 200,
      body: { message: "Game activated", gameState },
    });
    expect(gameService.activateGame).toHaveBeenCalledWith("game-1");

    gameService.activateGame.mockResolvedValueOnce(null);
    const missing = await request(app).post("/api/games/missing/activate");
    expect(missing).toMatchObject({
      status: 404,
      body: { error: "Game not found in database" },
    });
  });
});
