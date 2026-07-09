import request from "supertest";
import { createApp } from "../src/app";
import { GameService } from "../src/application/services/GameService";
import { LobbyService, LobbyState } from "../src/application/services/LobbyService";
import { ILobbyRealtimePublisher } from "../src/ports/ILobbyRealtimePublisher";

jest.mock("../src/middleware/auth", () => ({
  checkJwt: (req: any, _res: any, next: any) => {
    if (req.headers?.authorization) {
      req.auth = { sub: "auth-player", preferred_username: "keycloak-player" };
    }
    next();
  },
  requireAuth: (_req: any, _res: any, next: any) => next(),
}));

const lobby: LobbyState = {
  id: "lobby-1",
  code: "A7K9B",
  hostId: "host-id",
  players: [
    { id: "host-id", name: "Alice", isHost: true, joinedAt: new Date("2026-06-21T10:00:00Z") },
    { id: "bob-id", name: "Bob", isHost: false, joinedAt: new Date("2026-06-21T10:01:00Z") },
  ],
  status: "WAITING",
  level: 2,
  createdAt: new Date("2026-06-21T10:00:00Z"),
};

const game = {
  id: "game-1",
  status: "ACTIVE",
  players: ["Alice", "Bob"],
  currentTurn: "Alice",
  board: {},
  level: 2,
};

const buildApp = (overrides: Partial<Record<keyof LobbyService, jest.Mock>> = {}) => {
  const gameService = {} as GameService;
  const lobbyService = {
    createLobby: jest.fn().mockResolvedValue(lobby),
    getLobbyByCode: jest.fn().mockResolvedValue(lobby),
    getLobbyById: jest.fn().mockResolvedValue(lobby),
    joinLobby: jest.fn().mockResolvedValue(lobby),
    kickPlayer: jest.fn().mockResolvedValue(lobby),
    leaveLobby: jest.fn().mockResolvedValue(lobby),
    addBotToLobby: jest.fn().mockResolvedValue(lobby),
    startLobby: jest.fn().mockResolvedValue(game),
    deleteLobby: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  } as unknown as jest.Mocked<LobbyService>;
  const lobbyRealtimePublisher: jest.Mocked<ILobbyRealtimePublisher> = {
    lobbyUpdated: jest.fn(),
    lobbyDeleted: jest.fn(),
  };

  return {
    app: createApp({ gameService, lobbyService, lobbyRealtimePublisher }),
    lobbyService,
    lobbyRealtimePublisher,
  };
};

describe("API-021 lobby routes", () => {
  it("creates a lobby and prefers authenticated subject over body playerId", async () => {
    const { app, lobbyService } = buildApp();

    const res = await request(app)
      .post("/api/lobby")
      .set("Authorization", "Bearer token")
      .send({ hostName: "Alice", level: 2, playerId: "body-player" });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ id: "lobby-1", code: "A7K9B", level: 2 });
    expect(lobbyService.createLobby).toHaveBeenCalledWith(
      "keycloak-player",
      2,
      "auth-player",
      "auth-player",
    );
  });

  it("gets and joins a lobby by code", async () => {
    const { app, lobbyService, lobbyRealtimePublisher } = buildApp();

    const getRes = await request(app).get("/api/lobby/A7K9B");
    expect(getRes.status).toBe(200);
    expect(getRes.body).toMatchObject({ id: "lobby-1", code: "A7K9B" });
    expect(lobbyService.getLobbyByCode).toHaveBeenCalledWith("A7K9B");

    const joinRes = await request(app)
      .post("/api/lobby/A7K9B/join")
      .set("Authorization", "Bearer token")
      .send({ playerName: "Bob", playerId: "ignored-body-player" });
    expect(joinRes.status).toBe(200);
    expect(lobbyService.joinLobby).toHaveBeenCalledWith(
      "A7K9B",
      "keycloak-player",
      "auth-player",
      "auth-player",
    );
    expect(lobbyRealtimePublisher.lobbyUpdated).toHaveBeenCalledWith(lobby);
  });

  it("passes stable guest owner ids without using them as database player ids", async () => {
    const { app, lobbyService } = buildApp();

    await request(app)
      .post("/api/lobby")
      .set("X-Guest-Id", "guest-11111111-1111-4111-8111-111111111111")
      .send({ hostName: "Guest-11111111", level: 2 });
    await request(app)
      .post("/api/lobby/A7K9B/join")
      .set("X-Guest-Id", "guest-22222222-2222-4222-8222-222222222222")
      .send({ playerName: "Guest-22222222" });

    expect(lobbyService.createLobby).toHaveBeenCalledWith(
      "Guest-11111111",
      2,
      undefined,
      "guest-11111111-1111-4111-8111-111111111111",
    );
    expect(lobbyService.joinLobby).toHaveBeenCalledWith(
      "A7K9B",
      "Guest-22222222",
      undefined,
      "guest-22222222-2222-4222-8222-222222222222",
    );
  });

  it("kicks, starts, and deletes a lobby through admin-controlled routes", async () => {
    const { app, lobbyService } = buildApp();

    const kickRes = await request(app)
      .delete("/api/lobby/lobby-1/player/bob-id")
      .send({ adminId: "host-id" });
    expect(kickRes.status).toBe(200);
    expect(lobbyService.kickPlayer).toHaveBeenCalledWith(
      "lobby-1",
      "bob-id",
      expect.objectContaining({ playerId: "host-id" }),
    );

    const startRes = await request(app)
      .post("/api/lobby/lobby-1/start")
      .send({ adminId: "host-id" });
    expect(startRes.status).toBe(201);
    expect(startRes.body).toMatchObject({ id: "game-1", status: "ACTIVE" });
    expect(lobbyService.startLobby).toHaveBeenCalledWith(
      "lobby-1",
      expect.objectContaining({ playerId: "host-id" }),
    );

    const deleteRes = await request(app)
      .delete("/api/lobby/lobby-1")
      .send({ adminId: "host-id" });
    expect(deleteRes.status).toBe(204);
    expect(lobbyService.deleteLobby).toHaveBeenCalledWith(
      "lobby-1",
      expect.objectContaining({ playerId: "host-id" }),
    );
  });

  it("uses the authenticated subject for host actions", async () => {
    const { app, lobbyService } = buildApp();

    await request(app)
      .delete("/api/lobby/lobby-1/player/bob-id")
      .set("Authorization", "Bearer token")
      .send({ adminId: "body-player" });
    await request(app)
      .post("/api/lobby/lobby-1/start")
      .set("Authorization", "Bearer token")
      .send({});
    await request(app)
      .post("/api/lobby/lobby-1/add-bot")
      .set("Authorization", "Bearer token")
      .send({ adminId: "body-player" });

    expect(lobbyService.kickPlayer).toHaveBeenCalledWith(
      "lobby-1",
      "bob-id",
      { playerId: "auth-player", ownerId: "auth-player" },
    );
    expect(lobbyService.startLobby).toHaveBeenCalledWith(
      "lobby-1",
      { playerId: "auth-player", ownerId: "auth-player" },
    );
    expect(lobbyService.addBotToLobby).toHaveBeenCalledWith(
      "lobby-1",
      { playerId: "auth-player", ownerId: "auth-player" },
    );
  });

  it("allows a guest host to add a bot with the lobby host id", async () => {
    const { app, lobbyService } = buildApp();

    const res = await request(app)
      .post("/api/lobby/lobby-1/add-bot")
      .set("X-Guest-Id", "guest-11111111-1111-4111-8111-111111111111")
      .send({ adminId: "host-id" });

    expect(res.status).toBe(200);
    expect(lobbyService.addBotToLobby).toHaveBeenCalledWith(
      "lobby-1",
      {
        playerId: "host-id",
        ownerId: "guest-11111111-1111-4111-8111-111111111111",
      },
    );
  });

  it("allows a guest host to kick, start, and delete with the lobby host id", async () => {
    const { app, lobbyService } = buildApp();

    await request(app)
      .delete("/api/lobby/lobby-1/player/bob-id")
      .set("X-Guest-Id", "guest-11111111-1111-4111-8111-111111111111")
      .send({ adminId: "host-id" });
    await request(app)
      .post("/api/lobby/lobby-1/start")
      .set("X-Guest-Id", "guest-11111111-1111-4111-8111-111111111111")
      .send({ adminId: "host-id" });
    await request(app)
      .delete("/api/lobby/lobby-1")
      .set("X-Guest-Id", "guest-11111111-1111-4111-8111-111111111111")
      .send({ adminId: "host-id" });

    const guestHostActor = {
      playerId: "host-id",
      ownerId: "guest-11111111-1111-4111-8111-111111111111",
    };
    expect(lobbyService.kickPlayer).toHaveBeenCalledWith("lobby-1", "bob-id", guestHostActor);
    expect(lobbyService.startLobby).toHaveBeenCalledWith("lobby-1", guestHostActor);
    expect(lobbyService.deleteLobby).toHaveBeenCalledWith("lobby-1", guestHostActor);
  });

  it("removes a player from a lobby when they leave", async () => {
    const { app, lobbyService, lobbyRealtimePublisher } = buildApp();

    const res = await request(app)
      .post("/api/lobby/lobby-1/leave")
      .set("X-Guest-Id", "guest-22222222-2222-4222-8222-222222222222")
      .send({ playerId: "bob-id", playerName: "Bob" });

    expect(res.status).toBe(200);
    expect(lobbyService.leaveLobby).toHaveBeenCalledWith(
      "lobby-1",
      "bob-id",
      {
        playerId: "bob-id",
        ownerId: "guest-22222222-2222-4222-8222-222222222222",
      },
    );
    expect(lobbyRealtimePublisher.lobbyUpdated).toHaveBeenCalledWith(lobby);
  });

  it("broadcasts a lobby deletion when the leaving player closes the lobby", async () => {
    const { app, lobbyService, lobbyRealtimePublisher } = buildApp({
      leaveLobby: jest.fn().mockResolvedValue(null),
    });

    const res = await request(app)
      .post("/api/lobby/lobby-1/leave")
      .send({ playerId: "host-id" });

    expect(res.status).toBe(204);
    expect(lobbyService.leaveLobby).toHaveBeenCalledWith(
      "lobby-1",
      "host-id",
      expect.objectContaining({ playerId: "host-id" }),
    );
    expect(lobbyRealtimePublisher.lobbyDeleted).toHaveBeenCalledWith("lobby-1");
  });

  it.each([
    ["create", () => request(buildApp().app).post("/api/lobby").send({ hostName: "", level: 2 })],
    ["create level below range", () => request(buildApp().app).post("/api/lobby").send({ hostName: "Alice", level: -1 })],
    ["create non-integer level", () => request(buildApp().app).post("/api/lobby").send({ hostName: "Alice", level: 2.5 })],
    ["create wrong level type", () => request(buildApp().app).post("/api/lobby").send({ hostName: "Alice", level: "2" })],
    ["join", () => request(buildApp().app).post("/api/lobby/A7K9B/join").send({ playerName: "" })],
    ["kick", () => request(buildApp().app).delete("/api/lobby/lobby-1/player/bob-id").send({})],
    ["start", () => request(buildApp().app).post("/api/lobby/lobby-1/start").send({})],
    ["delete", () => request(buildApp().app).delete("/api/lobby/lobby-1").send({})],
    ["add bot", () => request(buildApp().app).post("/api/lobby/lobby-1/add-bot").send({})],
    ["leave", () => request(buildApp().app).post("/api/lobby/lobby-1/leave").send({})],
  ])("returns 400 for invalid %s payloads", async (_name, requestFactory) => {
    const res = await requestFactory();
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Validation error");
  });

  it("does not call lobby service methods when request validation fails", async () => {
    const { app, lobbyService } = buildApp();

    await request(app).post("/api/lobby").send({ hostName: "", level: 2 }).expect(400);
    await request(app).post("/api/lobby/A7K9B/join").send({ playerName: "" }).expect(400);

    expect(lobbyService.createLobby).not.toHaveBeenCalled();
    expect(lobbyService.joinLobby).not.toHaveBeenCalled();
  });

  it("returns 404 when a lobby lookup or service action cannot find the lobby", async () => {
    const { app } = buildApp({
      getLobbyByCode: jest.fn().mockResolvedValue(null),
      joinLobby: jest.fn().mockRejectedValue(new Error("Lobby not found")),
    });

    await expect(request(app).get("/api/lobby/NOPE1")).resolves.toMatchObject({
      status: 404,
      body: { error: "Lobby not found" },
    });
    await expect(
      request(app).post("/api/lobby/NOPE1/join").send({ playerName: "Bob" }),
    ).resolves.toMatchObject({
      status: 404,
      body: { error: "Lobby not found" },
    });
  });

  it.each([
    ["Lobby is full", 409],
    ["Player already in lobby", 409],
    ["Lobby is not accepting players", 400],
  ])("maps join failure %s to HTTP %s", async (message, expectedStatus) => {
    const { app } = buildApp({
      joinLobby: jest.fn().mockRejectedValue(new Error(message)),
    });

    const res = await request(app)
      .post("/api/lobby/A7K9B/join")
      .send({ playerName: "Bob" });

    expect(res.status).toBe(expectedStatus);
    expect(res.body).toEqual({ error: message });
  });

  it.each([
    ["kickPlayer", "Only host can kick players", () => request(buildApp({ kickPlayer: jest.fn().mockRejectedValue(new Error("Only host can kick players")) }).app).delete("/api/lobby/lobby-1/player/bob-id").send({ adminId: "bob-id" })],
    ["startLobby", "Only host can start the game", () => request(buildApp({ startLobby: jest.fn().mockRejectedValue(new Error("Only host can start the game")) }).app).post("/api/lobby/lobby-1/start").send({ adminId: "bob-id" })],
    ["deleteLobby", "Only host can delete the lobby", () => request(buildApp({ deleteLobby: jest.fn().mockRejectedValue(new Error("Only host can delete the lobby")) }).app).delete("/api/lobby/lobby-1").send({ adminId: "bob-id" })],
  ])("maps non-host %s failures to 403", async (_method, message, requestFactory) => {
    const res = await requestFactory();
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: message });
  });
});
