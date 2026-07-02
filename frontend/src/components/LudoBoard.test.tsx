import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LudoBoard from "./LudoBoard";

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
    { name: "Owl", color: "blue", isAI: false, figures: figures("blue") },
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
    gameApi.rollDice.mockResolvedValue(createSnapshot({ lastDiceValue: 4 }));
    gameApi.skipMove.mockResolvedValue(createSnapshot({ currentPlayerName: "Owl" }));
  });

  it("creates a game with the selected players and joins its socket room", async () => {
    render(<LudoBoard />);

    await waitFor(() => {
      expect(gameApi.createGame).toHaveBeenCalledWith(0, ["Guest", "Owl"], 0);
      expect(gameSocket.joinGameRoom).toHaveBeenCalledWith("game-1", "Guest");
    });

    expect(screen.getByLabelText("Guest is playing")).toBeInTheDocument();
  });

  it("loads the game supplied by the lobby instead of creating another one", async () => {
    window.history.replaceState({}, "", "/game?gameId=lobby-game");
    gameApi.getGame.mockResolvedValue(createSnapshot({ gameId: "lobby-game" }));

    render(<LudoBoard />);

    await waitFor(() => expect(gameApi.getGame).toHaveBeenCalledWith("lobby-game"));
    expect(gameApi.createGame).not.toHaveBeenCalled();
    expect(localStorage.getItem("game-id")).toBe("lobby-game");
  });

  it("rolls and skips through the backend with the current player name", async () => {
    render(<LudoBoard />);

    const rollButton = await screen.findByRole("button", { name: "Roll dice for Guest" });
    fireEvent.click(rollButton);

    await waitFor(() => expect(gameApi.rollDice).toHaveBeenCalledWith("game-1", "Guest"));
    expect(screen.getByText("Guest: move")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    await waitFor(() => expect(gameApi.skipMove).toHaveBeenCalledWith("game-1", "Guest"));
    expect(screen.getByLabelText("Owl is playing")).toBeInTheDocument();
  });
});
