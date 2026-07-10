import { LobbyService, LobbyState } from "../src/application/services/LobbyService";
import { ILobbyRepository } from "../src/ports/ILobbyRepository";
import { IPlayerRepository } from "../src/ports/IPlayerRepository";
import { IGameManagementRepository } from "../src/ports/IGameManagementRepository";
import { GameService } from "../src/application/services/GameService";

const lobby = (overrides: Partial<LobbyState> = {}): LobbyState => ({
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
  ...overrides,
});

const buildService = (initialLobby = lobby()) => {
  const lobbyRepository: jest.Mocked<ILobbyRepository> = {
    createLobby: jest.fn().mockResolvedValue(initialLobby),
    getLobbyByCode: jest.fn().mockResolvedValue(initialLobby),
    getLobbyById: jest.fn().mockResolvedValue(initialLobby),
    addPlayerToLobby: jest.fn().mockResolvedValue(undefined),
    removePlayerFromLobby: jest.fn().mockResolvedValue(undefined),
    getLobbyPlayerOwner: jest.fn().mockResolvedValue(null),
    updateLobbyStatus: jest.fn().mockResolvedValue(undefined),
    deleteLobby: jest.fn().mockResolvedValue(undefined),
  };

  const playerRepository: jest.Mocked<IPlayerRepository> = {
    findOrCreateByNickname: jest.fn().mockResolvedValue({ id: "charlie-id", nickname: "Charlie" }),
    findOrCreateByIdentity: jest.fn().mockResolvedValue({ id: "charlie-id", nickname: "Charlie" }),
    findById: jest.fn().mockResolvedValue({ id: "charlie-id", nickname: "Charlie" }),
  };

  const gameRepository = {} as IGameManagementRepository;
  const prisma = {
    $transaction: jest.fn(async (callback: (tx: unknown) => unknown) => callback({ tx: true })),
  };
  const gameService = {
    createGame: jest.fn().mockResolvedValue({
      id: "game-1",
      status: "ACTIVE",
      players: ["Alice", "Bob"],
      currentTurn: "Alice",
      board: {},
      level: 2,
    }),
    createGameWithBots: jest.fn().mockResolvedValue({
      id: "game-1",
      status: "ACTIVE",
      players: ["Alice", "AI_RED"],
      currentTurn: "Alice",
      board: {},
      level: 2,
    }),
    registerPlayerOwners: jest.fn(),
  } as unknown as jest.Mocked<GameService>;

  const service = new LobbyService(
    lobbyRepository,
    playerRepository,
    gameRepository,
    prisma as any,
    gameService,
  );

  return { service, lobbyRepository, playerRepository, prisma, gameService };
};

describe("SVC-021 LobbyService", () => {
  it("creates a lobby through the repository with an optional host player id", async () => {
    const { service, lobbyRepository, prisma } = buildService();

    const result = await service.createLobby("Alice", 3, "host-id", "owner-host");

    expect(result).toMatchObject({ id: "lobby-1", level: 2 });
    expect(lobbyRepository.createLobby).toHaveBeenCalledWith("Alice", 3, prisma, "host-id", "owner-host");
  });

  it("joins a waiting lobby inside a transaction and returns the updated lobby", async () => {
    const updated = lobby({
      players: [
        { id: "host-id", name: "Alice", isHost: true, joinedAt: new Date("2026-06-21T10:00:00Z") },
        { id: "charlie-id", name: "Charlie", isHost: false, joinedAt: new Date("2026-06-21T10:02:00Z") },
      ],
    });
    const { service, lobbyRepository, playerRepository, prisma } = buildService();
    lobbyRepository.getLobbyById.mockResolvedValueOnce(updated);

    const result = await service.joinLobby("A7K9B", "Charlie");

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(playerRepository.findOrCreateByNickname).toHaveBeenCalledWith("Charlie", { tx: true });
    expect(lobbyRepository.addPlayerToLobby).toHaveBeenCalledWith("lobby-1", "charlie-id", { tx: true }, undefined);
    expect(result.players.map((player) => player.name)).toEqual(["Alice", "Charlie"]);
  });

  it("joins with an authenticated player identity", async () => {
    const { service, playerRepository, lobbyRepository } = buildService();

    await service.joinLobby("A7K9B", "Charlie", "charlie-id", "owner-charlie");
    expect(playerRepository.findOrCreateByIdentity).toHaveBeenCalledWith(
      "charlie-id",
      "Charlie",
      { tx: true },
    );
    expect(lobbyRepository.addPlayerToLobby).toHaveBeenCalledWith("lobby-1", "charlie-id", { tx: true }, "owner-charlie");
  });

  it.each([
    ["missing lobby", null, "Lobby not found"],
    ["started lobby", lobby({ status: "STARTED" }), "Lobby is not accepting players"],
    ["full lobby", lobby({ players: [
      { id: "host-id", name: "Alice", isHost: true, joinedAt: new Date() },
      { id: "p2", name: "Bob", isHost: false, joinedAt: new Date() },
      { id: "p3", name: "Carol", isHost: false, joinedAt: new Date() },
      { id: "p4", name: "Denny", isHost: false, joinedAt: new Date() },
    ] }), "Lobby is full"],
    ["duplicate name", lobby(), "Player already in lobby"],
  ])("rejects join for %s", async (_name, currentLobby, expectedMessage) => {
    const { service, lobbyRepository } = buildService(currentLobby as LobbyState);
    lobbyRepository.getLobbyByCode.mockResolvedValueOnce(currentLobby as LobbyState | null);

    await expect(service.joinLobby("A7K9B", "Bob")).rejects.toThrow(expectedMessage);
  });

  it("kicks a non-host player and returns the updated lobby", async () => {
    const updated = lobby({
      players: [{ id: "host-id", name: "Alice", isHost: true, joinedAt: new Date("2026-06-21T10:00:00Z") }],
    });
    const { service, lobbyRepository, prisma } = buildService();
    lobbyRepository.getLobbyById.mockResolvedValueOnce(lobby()).mockResolvedValueOnce(updated);

    const result = await service.kickPlayer("lobby-1", "bob-id", "host-id");

    expect(lobbyRepository.removePlayerFromLobby).toHaveBeenCalledWith("lobby-1", "bob-id", prisma);
    expect(result.players).toHaveLength(1);
  });

  it("rejects guest host actions when the owner id does not match the host", async () => {
    const { service, lobbyRepository } = buildService();
    lobbyRepository.getLobbyPlayerOwner.mockResolvedValueOnce("owner-alice");

    await expect(
      service.addBotToLobby("lobby-1", { playerId: "host-id", ownerId: "owner-bob" }),
    ).rejects.toThrow("Only host can add bots");
  });

  it("allows guest host actions when the owner id matches the host", async () => {
    const updated = lobby({
      players: [
        ...lobby().players,
        { id: "bot-id", name: "AI_RED", isHost: false, joinedAt: new Date() },
      ],
    });
    const { service, lobbyRepository, playerRepository } = buildService();
    lobbyRepository.getLobbyPlayerOwner.mockResolvedValue("owner-alice");
    lobbyRepository.getLobbyById.mockResolvedValueOnce(lobby()).mockResolvedValueOnce(updated);
    playerRepository.findOrCreateByNickname.mockResolvedValueOnce({ id: "bot-id", nickname: "AI_RED" });

    await expect(
      service.addBotToLobby("lobby-1", { playerId: "host-id", ownerId: "owner-alice" }),
    ).resolves.toMatchObject({ players: expect.arrayContaining([expect.objectContaining({ name: "AI_RED" })]) });
  });

  it("uses the resolved player id when kicking by player name", async () => {
    const updated = lobby({
      players: [{ id: "host-id", name: "Alice", isHost: true, joinedAt: new Date("2026-06-21T10:00:00Z") }],
    });
    const { service, lobbyRepository, prisma } = buildService();
    lobbyRepository.getLobbyById.mockResolvedValueOnce(lobby()).mockResolvedValueOnce(updated);

    await service.kickPlayer("lobby-1", "Bob", "host-id");

    expect(lobbyRepository.removePlayerFromLobby).toHaveBeenCalledWith("lobby-1", "bob-id", prisma);
  });

  it("lets a non-host player leave and returns the updated lobby", async () => {
    const updated = lobby({
      players: [{ id: "host-id", name: "Alice", isHost: true, joinedAt: new Date("2026-06-21T10:00:00Z") }],
    });
    const { service, lobbyRepository, prisma } = buildService();
    lobbyRepository.getLobbyById.mockResolvedValueOnce(lobby()).mockResolvedValueOnce(updated);

    const result = await service.leaveLobby("lobby-1", "bob-id");

    expect(lobbyRepository.removePlayerFromLobby).toHaveBeenCalledWith("lobby-1", "bob-id", prisma);
    expect(result?.players).toHaveLength(1);
  });

  it("lets a player leave a lobby even after it is full or started", async () => {
    const startedFullLobby = lobby({
      status: "STARTED",
      players: [
        { id: "host-id", name: "Alice", isHost: true, joinedAt: new Date() },
        { id: "bob-id", name: "Bob", isHost: false, joinedAt: new Date() },
        { id: "p3", name: "Carol", isHost: false, joinedAt: new Date() },
        { id: "p4", name: "Denny", isHost: false, joinedAt: new Date() },
      ],
    });
    const updated = lobby({
      status: "STARTED",
      players: [
        { id: "host-id", name: "Alice", isHost: true, joinedAt: new Date() },
        { id: "p3", name: "Carol", isHost: false, joinedAt: new Date() },
        { id: "p4", name: "Denny", isHost: false, joinedAt: new Date() },
      ],
    });
    const { service, lobbyRepository, prisma } = buildService(startedFullLobby);
    lobbyRepository.getLobbyById.mockResolvedValueOnce(startedFullLobby).mockResolvedValueOnce(updated);

    const result = await service.leaveLobby("lobby-1", "bob-id");

    expect(lobbyRepository.removePlayerFromLobby).toHaveBeenCalledWith("lobby-1", "bob-id", prisma);
    expect(result?.players.map((player) => player.name)).toEqual(["Alice", "Carol", "Denny"]);
  });

  it("rejects leaving another guest player's slot", async () => {
    const { service, lobbyRepository } = buildService();
    lobbyRepository.getLobbyPlayerOwner.mockResolvedValueOnce("owner-bob");

    await expect(
      service.leaveLobby("lobby-1", "bob-id", { playerId: "bob-id", ownerId: "owner-alice" }),
    ).rejects.toThrow("Only the player can leave the lobby");
  });

  it("deletes the lobby when the host leaves", async () => {
    const { service, lobbyRepository, prisma } = buildService();

    await expect(service.leaveLobby("lobby-1", "host-id")).resolves.toBeNull();

    expect(lobbyRepository.deleteLobby).toHaveBeenCalledWith("lobby-1", prisma);
  });

  it("adds a bot when the lobby host requests it", async () => {
    const updated = lobby({
      players: [
        ...lobby().players,
        { id: "bot-id", name: "AI_RED", isHost: false, joinedAt: new Date() },
      ],
    });
    const { service, lobbyRepository, playerRepository } = buildService();
    lobbyRepository.getLobbyById.mockResolvedValueOnce(lobby()).mockResolvedValueOnce(updated);
    playerRepository.findOrCreateByNickname.mockResolvedValueOnce({ id: "bot-id", nickname: "AI_RED" });

    const result = await service.addBotToLobby("lobby-1", "host-id");

    expect(playerRepository.findOrCreateByNickname).toHaveBeenCalledWith("AI_RED", { tx: true });
    expect(lobbyRepository.addPlayerToLobby).toHaveBeenCalledWith("lobby-1", "bot-id", { tx: true });
    expect(result.players.at(-1)?.name).toBe("AI_RED");
  });

  it("rejects bot addition by a non-host player", async () => {
    const { service } = buildService();

    await expect(service.addBotToLobby("lobby-1", "bob-id")).rejects.toThrow(
      "Only host can add bots",
    );
  });

  it.each([
    ["non-host admin", "bob-id", "charlie-id", "Only host can kick players"],
    ["missing player", "host-id", "missing-id", "Player not found in lobby"],
    ["host target", "host-id", "host-id", "Cannot kick the host"],
  ])("rejects kick for %s", async (_name, adminId, targetId, expectedMessage) => {
    const { service } = buildService();

    await expect(service.kickPlayer("lobby-1", targetId, adminId)).rejects.toThrow(expectedMessage);
  });

  it("starts a lobby by creating a game and marking the lobby as started", async () => {
    const { service, lobbyRepository, prisma, gameService } = buildService();

    const result = await service.startLobby("lobby-1", "host-id");

    expect(gameService.createGame).toHaveBeenCalledWith(["Alice", "Bob"], 2);
    expect(gameService.registerPlayerOwners).not.toHaveBeenCalled();
    expect(lobbyRepository.updateLobbyStatus).toHaveBeenCalledWith("lobby-1", "STARTED", "game-1", { tx: true });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ id: "game-1", status: "ACTIVE" });
  });

  it("starts a lobby with registered bot players", async () => {
    const currentLobby = lobby({
      players: [
        { id: "host-id", name: "Alice", isHost: true, joinedAt: new Date() },
        { id: "bot-id", name: "AI_RED", isHost: false, joinedAt: new Date() },
      ],
    });
    const { service, gameService } = buildService(currentLobby);

    await service.startLobby("lobby-1", "host-id");

    expect(gameService.createGameWithBots).toHaveBeenCalledWith(["Alice"], ["AI_RED"], 2);
  });

  it("registers lobby player owners on the game when known", async () => {
    const initial = lobby({
      players: [
        { id: "host-id", name: "Alice", isHost: true, joinedAt: new Date("2026-06-21T10:00:00Z") },
      ],
    });
    const updated = lobby({
      players: [
        { id: "host-id", name: "Alice", isHost: true, joinedAt: new Date("2026-06-21T10:00:00Z") },
        { id: "charlie-id", name: "Charlie", isHost: false, joinedAt: new Date("2026-06-21T10:02:00Z") },
      ],
    });
    const { service, gameService, lobbyRepository } = buildService(initial);
    lobbyRepository.getLobbyById.mockResolvedValueOnce(updated).mockResolvedValueOnce(updated);

    await service.createLobby("Alice", 2, "host-id", "owner-alice");
    await service.joinLobby("A7K9B", "Charlie", undefined, "owner-charlie");
    await service.startLobby("lobby-1", "host-id");

    expect(gameService.registerPlayerOwners).toHaveBeenCalledWith("game-1", [
      { playerName: "Alice", ownerId: "owner-alice" },
      { playerName: "Charlie", ownerId: "owner-charlie" },
    ]);
  });

  it.each([
    ["non-host admin", lobby(), "bob-id", "Only host can start the game"],
    ["already started", lobby({ status: "STARTED" }), "host-id", "Lobby is not in waiting state"],
    ["one player only", lobby({ players: [{ id: "host-id", name: "Alice", isHost: true, joinedAt: new Date() }] }), "host-id", "Need at least 2 players to start"],
  ])("rejects start for %s", async (_name, currentLobby, adminId, expectedMessage) => {
    const { service } = buildService(currentLobby);

    await expect(service.startLobby("lobby-1", adminId)).rejects.toThrow(expectedMessage);
  });

  it("deletes a lobby only when the host requests it", async () => {
    const { service, lobbyRepository, prisma } = buildService();

    await service.deleteLobby("lobby-1", "host-id");

    expect(lobbyRepository.deleteLobby).toHaveBeenCalledWith("lobby-1", prisma);
    await expect(service.deleteLobby("lobby-1", "bob-id")).rejects.toThrow("Only host can delete the lobby");
  });
});
