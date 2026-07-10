import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createGame,
  getGame,
  movePiece,
  normalizeGameSnapshot,
  restartGame,
  rollDice,
  skipMove,
} from "./gameApi";

const jsonResponse = (body: unknown, ok = true, status = 200) => ({
  ok,
  status,
  text: vi.fn().mockResolvedValue(JSON.stringify(body)),
});

describe("FE-040 game API contract normalization", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("normalizes nested backend snapshots while preserving explicit player identity colors", () => {
    const snapshot = normalizeGameSnapshot({
      data: {
        snapshot: {
          id: "game-1",
          activePlayerName: "AI_Green",
          diceValue: 6,
          players: [
            { playerName: "Guest-ABCD", playerColor: "Red", pieces: [{ pieceId: 2, tileId: "Red_BASE_2" }] },
            { playerName: "AI_Green", playerColor: "AI_Green", ai: true, tokens: [{ id: 1, position: "TRACK_13" }] },
            { playerName: "Owl", playerColor: "Owl", figures: [] },
          ],
        },
      },
    });

    expect(snapshot).toMatchObject({
      gameId: "game-1",
      currentPlayerName: "AI_Green",
      lastDiceValue: 6,
      players: [
        { name: "Guest-ABCD", color: "red", figures: [{ id: 2, currentTileId: "Red_BASE_2" }] },
        { name: "AI_Green", color: "green", isAI: true, figures: [{ id: 1, currentTileId: "TRACK_13" }] },
        { name: "Owl", color: "blue", figures: [] },
      ],
    });
  });

  it("attaches the stable guest header to every game request and normalizes action responses", async () => {
    localStorage.setItem("ludo-guest-id", "guest-11111111-1111-4111-8111-111111111111");
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ id: "game-1", currentTurn: "Alice", players: ["Alice", "Bob"] }) as any)
      .mockResolvedValueOnce(jsonResponse({ gameState: { id: "game-1", currentTurn: "Alice", players: ["Alice", "Bob"] } }) as any)
      .mockResolvedValueOnce(jsonResponse({
        valid: true,
        snapshot: {
          id: "game-1",
          currentTurn: "Bob",
          players: ["Alice", "Bob"],
          snapshot: {
            gameId: "game-1",
            currentPlayerName: "Bob",
            players: ["Alice", "Bob"],
          },
        },
      }) as any)
      .mockResolvedValueOnce(jsonResponse({ id: "game-1", currentTurn: "Bob", players: ["Alice", "Bob"] }) as any)
      .mockResolvedValueOnce(jsonResponse({ game: { id: "game-2", currentTurn: "Alice", players: ["Alice", "Bob"] } }) as any)
      .mockResolvedValueOnce(jsonResponse({ id: "game-1", currentTurn: "Bob", players: ["Alice", "Bob"] }) as any);

    await createGame(2, ["Alice", "Bob"]);
    await rollDice("game-1", "Alice");
    const moved = await movePiece("game-1", {
      currentPlayerTurn: "Alice",
      playerName: "Alice",
      diceValue: 6,
      pieceId: 0,
    });
    await skipMove("game-1", "Bob");
    await restartGame("game-1");
    await getGame("game-1");

    expect(moved).toMatchObject({ valid: true, snapshot: { gameId: "game-1", currentPlayerName: "Bob" } });
    for (const [, options] of fetchMock.mock.calls) {
      expect((options as RequestInit).headers).toMatchObject({
        "X-Guest-Id": "guest-11111111-1111-4111-8111-111111111111",
      });
    }
  });

  it("turns non-JSON and JSON API failures into usable errors", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 409,
      text: vi.fn().mockResolvedValue(JSON.stringify({ error: "Not Alice's turn" })),
    } as any);

    await expect(rollDice("game-1", "Alice")).rejects.toThrow("Not Alice's turn");

    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 502,
      text: vi.fn().mockResolvedValue("upstream unavailable"),
    } as any);
    await expect(getGame("game-1")).rejects.toThrow("GET /api/games/game-1 failed with status 502");
  });
});
