import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LudoBoard, { normalizeGameSnapshot } from "./LudoBoard";

const gameApi = vi.hoisted(() => ({
  createGame: vi.fn(),
  getGame: vi.fn(),
  restartGame: vi.fn(),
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
    gameApi.createGame.mockReset();
    gameApi.getGame.mockReset();
    gameApi.restartGame.mockReset();
    gameApi.rollDice.mockReset();
    gameApi.movePiece.mockReset();
    gameApi.skipMove.mockReset();
    localStorage.clear();
    window.history.replaceState({}, "", "/game");
    localStorage.setItem("ludo-user", "Guest");
    localStorage.setItem("player-count", "2");
    gameApi.createGame.mockResolvedValue(createSnapshot());
    gameApi.getGame.mockResolvedValue(createSnapshot());
    gameApi.restartGame.mockResolvedValue(createSnapshot({ gameId: "game-2" }));
    gameApi.rollDice.mockResolvedValue(createSnapshot({ lastDiceValue: 4 }));
    gameApi.skipMove.mockResolvedValue(createSnapshot({ currentPlayerName: "Turtle" }));
  });

  it("creates a game with the selected players and joins its socket room", async () => {
    render(<LudoBoard />);

    await waitFor(() => {
      expect(gameApi.createGame).toHaveBeenCalledWith(0, ["Guest", "Turtle"], []);
      expect(gameSocket.joinGameRoom).toHaveBeenCalledWith("game-1", "Guest");
    });

    expect(screen.getByLabelText("Guest is playing")).toBeInTheDocument();
  });

  it("marks the current game as finished when the end game action is used", async () => {
    localStorage.setItem("game-id", "game-1");
    localStorage.setItem("joined-room", "game-1");
    localStorage.setItem("ludo-active-lobby", "ABC123");
    localStorage.setItem("room-code", "ABC123");

    render(<LudoBoard />);

    await screen.findByRole("button", { name: "End Game" });
    fireEvent.click(screen.getByRole("button", { name: "End Game" }));

    await waitFor(() => expect(localStorage.getItem("game-status")).toBe("finished"));
    expect(localStorage.getItem("game-id")).toBeNull();
    expect(localStorage.getItem("joined-room")).toBeNull();
    expect(localStorage.getItem("ludo-active-lobby")).toBeNull();
    expect(localStorage.getItem("room-code")).toBeNull();
    expect(screen.getByText(/The game is over/i)).toBeInTheDocument();
  });

  it("restarts the current game through the backend", async () => {
    render(<LudoBoard />);

    await screen.findByLabelText("Guest is playing");
    fireEvent.click(screen.getByRole("button", { name: "New Game" }));

    await waitFor(() => expect(gameApi.restartGame).toHaveBeenCalledWith("game-1"));
    expect(gameApi.createGame).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("game-id")).toBe("game-2");
  });

  it("loads the game supplied by the lobby instead of creating another one", async () => {
    window.history.replaceState({}, "", "/game?gameId=lobby-game");
    gameApi.getGame.mockResolvedValue(createSnapshot({ gameId: "lobby-game" }));

    render(<LudoBoard />);

    await waitFor(() => expect(gameApi.getGame).toHaveBeenCalledWith("lobby-game"));
    expect(gameApi.createGame).not.toHaveBeenCalled();
    expect(localStorage.getItem("game-id")).toBe("lobby-game");
  });

  it("does not create a fallback game when a lobby game id is present but the backend is still loading", async () => {
    window.history.replaceState({}, "", "/game?gameId=lobby-game");
    gameApi.getGame.mockRejectedValueOnce(new Error("not ready yet"));

    render(<LudoBoard />);

    await waitFor(() => expect(gameApi.getGame).toHaveBeenCalledWith("lobby-game"));
    expect(gameApi.createGame).not.toHaveBeenCalled();
  });

  it("rolls and skips through the backend with the current player name", async () => {
    render(<LudoBoard />);

    const rollButton = await screen.findByRole("button", { name: "Roll dice for Guest" });
    fireEvent.click(rollButton);

    await waitFor(() => expect(gameApi.rollDice).toHaveBeenCalledWith("game-1", "Guest"));
    expect(screen.getByText("Guest: move")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Skip turn if no valid move is possible" }));

    await waitFor(() => expect(gameApi.skipMove).toHaveBeenCalledWith("game-1", "Guest"));
    expect(screen.getByLabelText("Turtle is playing")).toBeInTheDocument();
  });

  it("shows a fire rescue hint when the backend snapshot reports a fire event", async () => {
    const fireSnapshot = createSnapshot({
      lastRandomEvent: {
        type: "FIRE",
        affected: [{ playerName: "Guest", figureId: 0, fromTileId: "red_BASE_0", toTileId: "red_BASE_0", onFire: true }],
        grantsExtraRoll: false,
      },
      figuresOnFire: [{ playerName: "Guest", figureId: 0, saveRoll: 4 }],
    });

    gameApi.createGame.mockResolvedValueOnce(fireSnapshot);

    render(<LudoBoard />);

    expect(await screen.findByText("Save 4")).toBeInTheDocument();
  });

  it("auto-skips a human turn when the backend reports no valid moves after rolling", async () => {
    const rolledSnapshot = createSnapshot({
      currentPlayerName: "Guest",
      lastDiceValue: 5,
      currentPlayerValidMoves: [],
    });
    gameApi.rollDice.mockResolvedValue(rolledSnapshot);
    gameApi.getGame.mockResolvedValue(rolledSnapshot);
    gameApi.skipMove.mockResolvedValue(createSnapshot({ currentPlayerName: "Turtle" }));

    render(<LudoBoard />);

    const rollButton = await screen.findByRole("button", { name: "Roll dice for Guest" });
    fireEvent.click(rollButton);

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1300));
    });

    await waitFor(
      () => expect(gameApi.skipMove).toHaveBeenCalledWith("game-1", "Guest"),
      { timeout: 2500 }
    );
  });

  it("does not auto-skip when the backend reports at least one valid move", async () => {
    const rolledSnapshot = createSnapshot({
      currentPlayerName: "Guest",
      lastDiceValue: 5,
      currentPlayerValidMoves: [{ playerName: "Guest", pieceId: 0 }],
    });
    gameApi.rollDice.mockResolvedValue(rolledSnapshot);
    gameApi.getGame.mockResolvedValue(rolledSnapshot);

    render(<LudoBoard />);

    const rollButton = await screen.findByRole("button", { name: "Roll dice for Guest" });
    fireEvent.click(rollButton);

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
    });

    expect(gameApi.skipMove).not.toHaveBeenCalled();
  });

  it("creates bot matches with one human player and backend bot names", async () => {
    localStorage.setItem("game-mode", "bot-match");
    localStorage.setItem("lobby-player-names", JSON.stringify(["Guest"]));
    localStorage.setItem("lobby-bot-names", JSON.stringify(["Turtle", "Owl"]));
    localStorage.setItem("player-count", "3");

    render(<LudoBoard />);

    await waitFor(() => {
      expect(gameApi.createGame).toHaveBeenCalledWith(0, ["Guest"], ["Turtle", "Owl"]);
    });
  });

  it("does not execute AI turns from the browser", async () => {
    gameApi.createGame.mockResolvedValue(
      createSnapshot({
        currentPlayerName: "AI_Turtle",
        players: [
          { name: "Guest", color: "red", isAI: false, figures: figures("red") },
          { name: "AI_Turtle", color: "green", isAI: true, figures: figures("green") },
        ],
      })
    );

    render(<LudoBoard />);

    await waitFor(() => expect(gameSocket.joinGameRoom).toHaveBeenCalledWith("game-1", "Guest"));
    await new Promise((resolve) => setTimeout(resolve, 1200));

    expect(gameApi.rollDice).not.toHaveBeenCalled();
    expect(gameApi.movePiece).not.toHaveBeenCalled();
    expect(gameApi.skipMove).not.toHaveBeenCalled();
  });

  it("adds helpful bot realtime move messages to recent actions without a board overlay", async () => {
    const { container } = render(<LudoBoard />);

    await waitFor(() => expect(gameSocket.subscribeToGameEvents).toHaveBeenCalled());

    const handleGameEvent = gameSocket.subscribeToGameEvents.mock.calls[0][0];
    act(() => {
      handleGameEvent({
        type: "PIECE_MOVED",
        playerId: "AI_Turtle",
        playerColor: "green",
        actionMessage: "AI_Turtle moved piece 2 to tile 20(BOARD)",
      });
      handleGameEvent({
        type: "PIECE_MOVED",
        playerId: "AI_Turtle",
        playerColor: "green",
        actionMessage: "AI_Turtle moved a piece",
      });
    });

    const recentActions = screen.getByText("Recent actions").closest(".action-history-card");
    expect(recentActions).toHaveTextContent("AI_Turtle moved a piece");
    expect(recentActions).not.toHaveTextContent("20(BOARD)");
    expect(screen.getAllByText("AI_Turtle moved a piece")).toHaveLength(1);
    expect(container.querySelector(".event-notification-card")).toBeNull();
  });

  it("does not describe a captured human piece returning to base as a human move", async () => {
    gameApi.createGame.mockResolvedValue(
      createSnapshot({
        currentPlayerName: "AI_Turtle",
        players: [
          {
            name: "Guest",
            color: "red",
            isAI: false,
            figures: [{ id: 0, currentTileId: "TRACK_5", state: "BOARD", isShielded: false }],
          },
          {
            name: "AI_Turtle",
            color: "green",
            isAI: true,
            figures: [{ id: 0, currentTileId: "TRACK_1", state: "BOARD", isShielded: false }],
          },
        ],
      })
    );

    render(<LudoBoard />);

    await waitFor(() => expect(gameSocket.subscribeToGameUpdates).toHaveBeenCalled());

    const handleGameUpdate = gameSocket.subscribeToGameUpdates.mock.calls[0][0];
    act(() => {
      handleGameUpdate({
        snapshot: createSnapshot({
          currentPlayerName: "Guest",
          lastDiceValue: null,
          players: [
            {
              name: "Guest",
              color: "red",
              isAI: false,
              figures: [{ id: 0, currentTileId: "Red_BASE_0", state: "BASE", isShielded: false }],
            },
            {
              name: "AI_Turtle",
              color: "green",
              isAI: true,
              figures: [{ id: 0, currentTileId: "TRACK_5", state: "BOARD", isShielded: false }],
            },
          ],
        }),
      });
    });

    const recentActions = screen.getByText("Recent actions").closest(".action-history-card");
    expect(recentActions).not.toHaveTextContent("Guest moved a piece");
  });

  it("syncs the latest server state before rolling from a stale local turn", async () => {
    gameApi.createGame.mockResolvedValue(
      createSnapshot({
        currentPlayerName: "Guest",
        lastDiceValue: null,
        players: [
          { name: "Guest", color: "red", isAI: false, figures: figures("red") },
          { name: "AI_Turtle", color: "green", isAI: true, figures: figures("green") },
        ],
      })
    );
    gameApi.getGame.mockResolvedValueOnce(
      createSnapshot({
        currentPlayerName: "AI_Turtle",
        lastDiceValue: null,
        players: [
          { name: "Guest", color: "red", isAI: false, figures: figures("red") },
          { name: "AI_Turtle", color: "green", isAI: true, figures: figures("green") },
        ],
      })
    );

    render(<LudoBoard />);

    const rollButton = await screen.findByRole("button", { name: "Roll dice for Guest" });
    fireEvent.click(rollButton);

    await waitFor(() => expect(gameApi.getGame).toHaveBeenCalledWith("game-1"));
    expect(gameApi.rollDice).not.toHaveBeenCalled();
    expect(await screen.findByText(/AI_Turtle is playing/i)).toBeInTheDocument();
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

  it("unwraps deeply nested snapshot payloads from the backend", () => {
    const wrapped = {
      snapshot: {
        gameState: {
          gameId: "game-1",
          currentPlayerName: "Guest",
          lastDiceValue: null,
          consecutiveSixes: 0,
          isGameOver: false,
          winnerId: null,
          players: [
            {
              name: "Guest",
              color: "yellow",
              isAI: false,
              figures: [{ id: 0, currentTileId: "TRACK_0", state: "BASE", isShielded: false }],
            },
            {
              name: "Player 2",
              color: "blue",
              isAI: false,
              figures: [{ id: 0, currentTileId: "TRACK_39", state: "BASE", isShielded: false }],
            },
          ],
        },
      },
    };

    const normalized = normalizeGameSnapshot(wrapped, "game-1");

    expect(normalized.players[0].color).toBe("yellow");
    expect(normalized.players[0].name).toBe("Guest");
    expect(normalized.players[1].color).toBe("blue");
    expect(normalized.players[1].name).toBe("Player 2");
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
            color: "yellow",
            isAI: false,
            figures: [{ id: 0, currentTileId: "TRACK_0", state: "BASE", isShielded: false }],
          },
          {
            name: "Player 2",
            color: "blue",
            isAI: false,
            figures: [{ id: 0, currentTileId: "TRACK_39", state: "BASE", isShielded: false }],
          },
        ],
      },
    };

    localStorage.setItem("ludo-user", "Guest");
    const normalized = normalizeGameSnapshot(wrapped, "game-1");

    expect(normalized.players[0].color).toBe("yellow");
    expect(normalized.players[0].name).toBe("Guest");
    expect(normalized.players[1].color).toBe("blue");
    expect(normalized.players[1].name).toBe("Player 2");
  });

  it("uses backend playerColor and playerName fields when present", () => {
    const wrapped = {
      snapshot: {
        gameId: "game-1",
        currentPlayerName: "Alice",
        lastDiceValue: null,
        consecutiveSixes: 0,
        isGameOver: false,
        winnerId: null,
        players: [
          {
            playerName: "Alice",
            playerColor: "green",
            isAI: false,
            figures: [{ id: 0, currentTileId: "TRACK_10", state: "BASE", isShielded: false }],
          },
          {
            playerName: "Bob",
            playerColor: "yellow",
            isAI: false,
            figures: [{ id: 0, currentTileId: "TRACK_20", state: "BASE", isShielded: false }],
          },
        ],
      },
    };

    const normalized = normalizeGameSnapshot(wrapped, "game-1");

    expect(normalized.players[0].name).toBe("Alice");
    expect(normalized.players[0].color).toBe("green");
    expect(normalized.players[1].name).toBe("Bob");
    expect(normalized.players[1].color).toBe("yellow");
  });

  it("renders backend player names in player cards instead of overriding them with saved local names", async () => {
    localStorage.setItem("ludo-user", "Guest");
    gameApi.createGame.mockResolvedValue(
      createSnapshot({
        gameId: "game-2",
        players: [
          { name: "Alice", color: "red", isAI: false, figures: figures("red") },
          { name: "Bob", color: "green", isAI: false, figures: figures("green") },
        ],
      })
    );

    render(<LudoBoard />);

    expect(await screen.findByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.queryByText("Guest")).not.toBeInTheDocument();
  });

  it("keeps existing figures when a later snapshot omits them", () => {
    const previousSnapshot = createSnapshot({
      gameId: "game-1",
      currentPlayerName: "Guest",
      players: [
        {
          name: "Guest",
          color: "red",
          isAI: false,
          figures: [{ id: 0, currentTileId: "TRACK_0", state: "BASE", isShielded: false }],
        },
        {
          name: "Turtle",
          color: "green",
          isAI: false,
          figures: [{ id: 0, currentTileId: "TRACK_13", state: "BASE", isShielded: false }],
        },
      ],
    });

    const laterSnapshot = {
      snapshot: {
        gameId: "game-1",
        currentPlayerName: "Turtle",
        lastDiceValue: null,
        consecutiveSixes: 0,
        isGameOver: false,
        winnerId: null,
        players: [
          { name: "Guest", color: "red", isAI: false },
          { name: "Turtle", color: "green", isAI: true },
        ],
      },
    };

    const normalized = normalizeGameSnapshot(laterSnapshot, "game-1", previousSnapshot as any);

    expect(normalized.players[0].figures).toHaveLength(1);
    expect(normalized.players[0].figures[0].currentTileId).toBe("TRACK_0");
    expect(normalized.players[1].figures).toHaveLength(1);
    expect(normalized.players[1].figures[0].currentTileId).toBe("TRACK_13");
  });

  it("shows pending dice feedback and prevents duplicate roll requests", async () => {
    let resolveRoll: ((snapshot: any) => void) | undefined;
    const pendingRoll = new Promise((resolve) => {
      resolveRoll = resolve;
    });
    gameApi.rollDice.mockReturnValueOnce(pendingRoll);

    render(<LudoBoard />);
    const rollButton = await screen.findByRole("button", { name: "Roll dice for Guest" });
    fireEvent.click(rollButton);

    expect(screen.getByRole("button", { name: "Roll dice for Guest" })).toBeDisabled();
    await waitFor(() => expect(gameApi.rollDice).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Roll dice for Guest" }));
    expect(gameApi.rollDice).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveRoll?.(createSnapshot({ lastDiceValue: 4 }));
    });
    expect(await screen.findByText("Guest: move")).toBeInTheDocument();
  });

  it("recovers from a failed dice request so the player can retry", async () => {
    gameApi.rollDice.mockRejectedValueOnce(new Error("dice service unavailable"));
    render(<LudoBoard />);

    fireEvent.click(await screen.findByRole("button", { name: "Roll dice for Guest" }));

    expect(await screen.findByText("Error")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Roll dice for Guest" })).toBeEnabled());
  });

  it("keeps pass-and-play actions on one offline screen after the turn advances", async () => {
    localStorage.setItem("game-mode", "offline");
    gameApi.rollDice
      .mockResolvedValueOnce(createSnapshot({ lastDiceValue: 4 }))
      .mockResolvedValueOnce(createSnapshot({ currentPlayerName: "Turtle", lastDiceValue: 6 }));
    gameApi.skipMove.mockResolvedValue(createSnapshot({ currentPlayerName: "Turtle", lastDiceValue: null }));

    render(<LudoBoard />);
    fireEvent.click(await screen.findByRole("button", { name: "Roll dice for Guest" }));
    await screen.findByText("Guest: move");
    fireEvent.click(screen.getByRole("button", { name: "Skip turn if no valid move is possible" }));

    const nextTurnRoll = await screen.findByRole("button", { name: "Roll dice for Turtle" });
    expect(nextTurnRoll).toBeEnabled();
    fireEvent.click(nextTurnRoll);

    await waitFor(() => expect(gameApi.rollDice).toHaveBeenLastCalledWith("game-1", "Turtle"));
  });

});
