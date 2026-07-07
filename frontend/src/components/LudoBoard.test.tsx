import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LudoBoard, { normalizeGameSnapshot } from "./LudoBoard";

const gameApi = vi.hoisted(() => ({
  createGame: vi.fn(),
  getGame: vi.fn(),
  rollDice: vi.fn(),
  movePiece: vi.fn(),
  skipMove: vi.fn(),
}));

const gameSocket = vi.hoisted(() => ({
  joinGameRoom: vi.fn(),
  leaveGameRoom: vi.fn(),
  subscribeToGameErrors: vi.fn(() => vi.fn()),
  subscribeToGameEvents: vi.fn(() => vi.fn()),
  subscribeToGameUpdates: vi.fn(() => vi.fn()),
  removeGameSocketListeners: vi.fn(),
}));

vi.mock("../services/gameApi", () => gameApi);
vi.mock("../services/gameSocket", () => gameSocket);
vi.mock("../services/soundEffects", () => ({ playGameSound: vi.fn() }));

const figures = (color: string) =>
  Array.from({ length: 4 }, (_, id) => ({
    id,
    currentTileId: `${color}_base_${id}`,
    state: "BASE",
    isShielded: false,
  }));

const createSnapshot = (overrides: Record<string, unknown> = {}) => ({
  gameId: "game-1",
  currentPlayerName: "Guest",
  lastDiceValue: null,
  consecutiveSixes: 0,
  isGameOver: false,
  winnerId: null,
  players: [
    { name: "Guest", color: "red", isAI: false, figures: figures("red") },
    { name: "Turtle", color: "green", isAI: false, figures: figures("green") },
  ],
  scores: [],
  ...overrides,
});

describe("LudoBoard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    window.history.replaceState({}, "", "/game");
    localStorage.setItem("ludo-user", "Guest");
    localStorage.setItem("player-count", "2");
    gameApi.createGame.mockResolvedValue(createSnapshot());
    gameApi.getGame.mockResolvedValue(createSnapshot());
    gameApi.rollDice.mockResolvedValue(createSnapshot({
      currentPlayerName: "Turtle",
      lastDiceValue: null,
      rolledDiceValue: 4,
      validMovePieceIds: [],
    }));
    gameApi.skipMove.mockResolvedValue(createSnapshot({ currentPlayerName: "Turtle" }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("creates a game with the selected players and joins its socket room", async () => {
    render(<LudoBoard />);

    await waitFor(() => {
      expect(gameApi.createGame).toHaveBeenCalledWith(0, ["Guest", "Turtle"], 0);
      expect(gameSocket.joinGameRoom).toHaveBeenCalledWith("game-1", "Guest");
    });

    expect(screen.getByLabelText("Guest is playing")).toBeInTheDocument();
  });

  it("marks the current game as finished when the end game action is used", async () => {
    render(<LudoBoard />);

    await screen.findByRole("button", { name: "End Game" });
    fireEvent.click(screen.getByRole("button", { name: "End Game" }));

    await waitFor(() => expect(localStorage.getItem("game-status")).toBe("finished"));
    expect(screen.getByText(/The game is over/i)).toBeInTheDocument();
  });

  it("loads the game supplied by the lobby instead of creating another one", async () => {
    window.history.replaceState({}, "", "/game?gameId=lobby-game");
    gameApi.getGame.mockResolvedValue(createSnapshot({ gameId: "lobby-game" }));

    render(<LudoBoard />);

    await waitFor(() => expect(gameApi.getGame).toHaveBeenCalledWith("lobby-game"));
    expect(gameApi.createGame).not.toHaveBeenCalled();
    expect(localStorage.getItem("game-id")).toBe("lobby-game");
  });

  it("uses the backend auto-skip result when a roll has no valid moves", async () => {
    render(<LudoBoard />);

    const rollButton = await screen.findByRole("button", { name: "Roll dice for Guest" });

    fireEvent.click(rollButton);

    await waitFor(() => {
      expect(gameApi.rollDice).toHaveBeenCalledWith("game-1", "Guest");
      expect(gameApi.skipMove).not.toHaveBeenCalled();
      expect(screen.getByLabelText("Turtle is playing")).toBeInTheDocument();
    });
  });

  it("unwraps nested game state payloads from realtime updates", () => {
    const wrapped = {
      id: "game-1",
      status: "ACTIVE",
      players: ["Guest", "Owl"],
      pawnPositions: { "Guest-0": 0 },
      currentTurn: "Guest",
      level: 0,
      snapshot: {
        gameId: "game-1",
        currentPlayerName: "Guest",
        lastDiceValue: null,
        consecutiveSixes: 0,
        isGameOver: false,
        winnerId: null,
        players: [
          {
            name: "Guest",
            color: "green",
            isAI: false,
            figures: [
              { id: 0, currentTileId: "green_BASE_0", state: "BASE", isShielded: false },
            ],
          },
          {
            name: "Owl",
            color: "yellow",
            isAI: false,
            figures: [
              { id: 0, currentTileId: "yellow_BASE_0", state: "BASE", isShielded: false },
            ],
          },
        ],
      },
    };

    const normalized = normalizeGameSnapshot(wrapped, "game-1");

    expect(normalized.currentPlayerName).toBe("Guest");
    expect(normalized.players[0].color).toBe("green");
    expect(normalized.players[0].figures[0].currentTileId).toBe("green_BASE_0");
    expect(normalized.players[1].color).toBe("yellow");
  });

  it("keeps an explicit null dice value from the backend snapshot", () => {
    const normalized = normalizeGameSnapshot({
      diceValue: 4,
      gameState: {
        id: "game-1",
        snapshot: createSnapshot({
          currentPlayerName: "Turtle",
          lastDiceValue: null,
        }),
      },
    }, "game-1");

    expect(normalized.lastDiceValue).toBeNull();
    expect(normalized.rolledDiceValue).toBe(4);
    expect(normalized.currentPlayerName).toBe("Turtle");
  });

  it("preserves player colors when they are explicitly assigned by backend", () => {
    const wrapped = {
      id: "game-1",
      status: "ACTIVE",
      players: ["Guest", "Player 2"],
      currentTurn: "Guest",
      level: 0,
      snapshot: {
        gameId: "game-1",
        currentPlayerName: "Guest",
        lastDiceValue: null,
        consecutiveSixes: 0,
        isGameOver: false,
        winnerId: null,
        players: [
          {
            name: "Guest",
            color: "red",
            isAI: false,
            figures: [{ id: 0, currentTileId: "TRACK_0", state: "BASE", isShielded: false }],
          },
          {
            name: "Player 2",
            color: "green",
            isAI: false,
            figures: [{ id: 0, currentTileId: "TRACK_39", state: "BASE", isShielded: false }],
          },
        ],
      },
    };

    localStorage.setItem("ludo-user", "Guest");
    const normalized = normalizeGameSnapshot(wrapped, "game-1");

    expect(normalized.players[0].color).toBe("red");
    expect(normalized.players[0].name).toBe("Guest");
    expect(normalized.players[1].color).toBe("green");
    expect(normalized.players[1].name).toBe("Player 2");
  });
});
