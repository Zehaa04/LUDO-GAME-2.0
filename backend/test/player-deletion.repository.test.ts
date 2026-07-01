import { PlayerRepository } from "../src/adapters/out/repositories/PlayerRepository";

describe("PlayerRepository account deletion", () => {
  it("removes hosted lobbies and all player relations in one transaction", async () => {
    const tx = {
      playerLobby: {
        findMany: jest.fn().mockResolvedValue([{ lobbyId: "lobby-1" }]),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      lobbyGame: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      lobby: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      statsPlayer: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      playerGame: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      player: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (callback: (client: typeof tx) => Promise<void>) => callback(tx)),
    };
    const repository = new PlayerRepository(prisma as any);

    await repository.deleteById("user-1");

    expect(tx.lobbyGame.updateMany).toHaveBeenCalledWith({
      where: { lobbyId: { in: ["lobby-1"] } },
      data: { lobbyId: null },
    });
    expect(tx.playerLobby.deleteMany).toHaveBeenCalledWith({ where: { playerId: "user-1" } });
    expect(tx.statsPlayer.deleteMany).toHaveBeenCalledWith({ where: { playerId: "user-1" } });
    expect(tx.playerGame.deleteMany).toHaveBeenCalledWith({ where: { playerId: "user-1" } });
    expect(tx.player.deleteMany).toHaveBeenCalledWith({ where: { id: "user-1" } });
  });
});
