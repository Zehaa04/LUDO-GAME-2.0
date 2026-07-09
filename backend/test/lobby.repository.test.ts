import { LobbyRepository } from "../src/adapters/out/repositories/LobbyRepository";
import { PlayerRepository } from "../src/adapters/out/repositories/PlayerRepository";
import { IPlayerRepository } from "../src/ports/IPlayerRepository";

const dbLobby = {
  id: "lobby-1",
  lobbyCode: "A7K9B",
  currentGameId: null,
  level: 2,
  createdAt: new Date("2026-06-21T10:00:00Z"),
  players: [
    {
      host: true,
      joinedAt: new Date("2026-06-21T10:00:00Z"),
      player: { id: "host-id", nickname: "Alice" },
    },
    {
      host: false,
      joinedAt: new Date("2026-06-21T10:01:00Z"),
      player: { id: "bob-id", nickname: "Bob" },
    },
  ],
};

const buildPrisma = () => ({
  lobby: {
    create: jest.fn().mockResolvedValue({ id: "lobby-1" }),
    findUnique: jest.fn().mockResolvedValue(dbLobby),
    update: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn().mockResolvedValue(undefined),
  },
  playerLobby: {
    create: jest.fn().mockResolvedValue(undefined),
    findUnique: jest.fn().mockResolvedValue({ ownerId: "owner-1" }),
    delete: jest.fn().mockResolvedValue(undefined),
  },
  player: {
    upsert: jest.fn().mockResolvedValue({ id: "player-1", nickname: "Alice" }),
    findUnique: jest.fn().mockResolvedValue({ id: "player-1", nickname: "Alice" }),
    create: jest.fn().mockResolvedValue({ id: "identity-1", nickname: "Alice" }),
  },
});

describe("DBA-020 LobbyRepository and PlayerRepository", () => {
  it("creates a lobby with a five-character code and maps host/player relations", async () => {
    const prisma = buildPrisma();
    const playerRepository: jest.Mocked<IPlayerRepository> = {
      findOrCreateByNickname: jest.fn().mockResolvedValue({ id: "host-id", nickname: "Alice" }),
      findOrCreateByIdentity: jest.fn(),
      findById: jest.fn(),
    };
    const repository = new LobbyRepository(prisma as any, playerRepository);

    const result = await repository.createLobby("Alice", 2);

    expect(playerRepository.findOrCreateByNickname).toHaveBeenCalledWith("Alice", prisma);
    expect(prisma.lobby.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          id: expect.any(String),
          lobbyCode: expect.stringMatching(/^[0-9A-Z]{5}$/),
          lobbyMode: "Online",
          level: 2,
          players: {
            create: expect.objectContaining({ playerId: "host-id", host: true }),
          },
        }),
      }),
    );
    expect(result).toMatchObject({
      id: "lobby-1",
      code: "A7K9B",
      hostId: "host-id",
      level: 2,
      status: "WAITING",
      players: [
        { id: "host-id", name: "Alice", isHost: true },
        { id: "bob-id", name: "Bob", isHost: false },
      ],
    });
  });

  it("creates or reuses the authenticated host identity", async () => {
    const prisma = buildPrisma();
    const playerRepository: jest.Mocked<IPlayerRepository> = {
      findOrCreateByNickname: jest.fn(),
      findOrCreateByIdentity: jest.fn().mockResolvedValue({ id: "host-id", nickname: "Alice" }),
      findById: jest.fn(),
    };
    const repository = new LobbyRepository(prisma as any, playerRepository);

    await repository.createLobby("Alice", 1, undefined, "host-id");

    expect(playerRepository.findOrCreateByIdentity).toHaveBeenCalledWith("host-id", "Alice", prisma);
    expect(playerRepository.findOrCreateByNickname).not.toHaveBeenCalled();
  });

  it("maps started lobbies when a current game id exists", async () => {
    const prisma = buildPrisma();
    prisma.lobby.findUnique.mockResolvedValueOnce({ ...dbLobby, currentGameId: "game-1" });
    const repository = new LobbyRepository(prisma as any, {} as IPlayerRepository);

    const result = await repository.getLobbyByCode("A7K9B");

    expect(result).toMatchObject({
      id: "lobby-1",
      gameId: "game-1",
      status: "STARTED",
      hostId: "host-id",
    });
  });

  it("returns null for missing lobbies and propagates Prisma failures", async () => {
    const prisma = buildPrisma();
    const repository = new LobbyRepository(prisma as any, {} as IPlayerRepository);

    prisma.lobby.findUnique.mockResolvedValueOnce(null);
    await expect(repository.getLobbyById("missing-id")).resolves.toBeNull();

    prisma.lobby.findUnique.mockRejectedValueOnce(new Error("db unavailable"));
    await expect(repository.getLobbyByCode("A7K9B")).rejects.toThrow("db unavailable");
  });

  it("adds, removes, updates, and deletes lobby records with the expected Prisma calls", async () => {
    const prisma = buildPrisma();
    const repository = new LobbyRepository(prisma as any, {} as IPlayerRepository);

    await repository.addPlayerToLobby("lobby-1", "player-1");
    expect(prisma.playerLobby.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ lobbyId: "lobby-1", playerId: "player-1", host: false }),
    });

    await expect(repository.getLobbyPlayerOwner("lobby-1", "player-1")).resolves.toBe("owner-1");
    expect(prisma.playerLobby.findUnique).toHaveBeenCalledWith({
      where: { playerId_lobbyId: { playerId: "player-1", lobbyId: "lobby-1" } },
      select: { ownerId: true },
    });

    await repository.removePlayerFromLobby("lobby-1", "player-1");
    expect(prisma.playerLobby.delete).toHaveBeenCalledWith({
      where: { playerId_lobbyId: { playerId: "player-1", lobbyId: "lobby-1" } },
    });

    await repository.updateLobbyStatus("lobby-1", "STARTED", "game-1");
    expect(prisma.lobby.update).toHaveBeenCalledWith({
      where: { id: "lobby-1" },
      data: { currentGameId: "game-1" },
    });

    await repository.deleteLobby("lobby-1");
    expect(prisma.lobby.delete).toHaveBeenCalledWith({ where: { id: "lobby-1" } });
  });

  it("finds or creates players and returns null for missing player ids", async () => {
    const prisma = buildPrisma();
    const repository = new PlayerRepository(prisma as any);

    await expect(repository.findOrCreateByNickname("Alice")).resolves.toEqual({
      id: "player-1",
      nickname: "Alice",
    });
    expect(prisma.player.upsert).toHaveBeenCalledWith({
      where: { nickname: "Alice" },
      create: expect.objectContaining({ id: expect.any(String), nickname: "Alice" }),
      update: {},
    });

    prisma.player.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    await expect(repository.findOrCreateByIdentity("identity-1", "Alice")).resolves.toEqual({
      id: "identity-1",
      nickname: "Alice",
    });
    expect(prisma.player.create).toHaveBeenCalledWith({
      data: { id: "identity-1", nickname: "Alice" },
    });

    prisma.player.findUnique.mockResolvedValueOnce(null);
    await expect(repository.findById("missing-id")).resolves.toBeNull();
  });

  it("DBA-040 preserves an existing identity and disambiguates a nickname collision", async () => {
    const prisma = buildPrisma();
    const repository = new PlayerRepository(prisma as any);

    prisma.player.findUnique.mockResolvedValueOnce({ id: "identity-1", nickname: "Alice" });
    await expect(repository.findOrCreateByIdentity("identity-1", "Changed Alice")).resolves.toEqual({
      id: "identity-1",
      nickname: "Alice",
    });
    expect(prisma.player.create).not.toHaveBeenCalled();

    prisma.player.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "other-id", nickname: "Alice" });
    prisma.player.create.mockResolvedValueOnce({ id: "12345678-identity", nickname: "Alice-12345678" });

    await expect(repository.findOrCreateByIdentity("12345678-identity", "Alice")).resolves.toEqual({
      id: "12345678-identity",
      nickname: "Alice-12345678",
    });
    expect(prisma.player.create).toHaveBeenLastCalledWith({
      data: { id: "12345678-identity", nickname: "Alice-12345678" },
    });
  });

  it.skip("DBA-040 keeps collision suffixing within the database nickname limit", async () => {
    const prisma = buildPrisma();
    const repository = new PlayerRepository(prisma as any);
    const longNickname = "A".repeat(255);

    prisma.player.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "other-id", nickname: longNickname });

    await repository.findOrCreateByIdentity("12345678-identity", longNickname);

    const createdNickname = prisma.player.create.mock.calls.at(-1)?.[0].data.nickname;
    expect(createdNickname).toHaveLength(255);
    expect(createdNickname).toMatch(/^A+-12345678$/);
  });
});
