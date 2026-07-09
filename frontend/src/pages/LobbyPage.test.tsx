import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LobbyPage from "./LobbyPage";

const mockNavigate = vi.fn();
const lobbySocket = vi.hoisted(() => ({
  joinLobbyRoom: vi.fn(),
  leaveLobbyRoom: vi.fn(),
  subscribeToLobbyUpdates: vi.fn(() => vi.fn()),
}));

vi.mock("../services/gameSocket", () => lobbySocket);

type LobbyFixture = {
  id?: string;
  hostId?: string;
  code: string;
  name: string;
  maxPlayers: number;
  level: number;
  status: "waiting" | "running";
  players: Array<{
    id: string;
    name: string;
    avatar: string;
    isAdmin: boolean;
    isBot?: boolean;
  }>;
};

const createLobbyFixture = (overrides: Partial<LobbyFixture> = {}): LobbyFixture => ({
  id: "lobby-1",
  hostId: "player-1",
  code: "ABC123",
  name: "Test Lobby",
  maxPlayers: 4,
  level: 2,
  status: "waiting",
  players: [
    { id: "player-1", name: "Alice", avatar: "A", isAdmin: true },
  ],
  ...overrides,
});

const backendLobby = (overrides: Record<string, unknown> = {}) => ({
  id: "lobby-1",
  code: "A7K9B",
  hostId: "player-1",
  players: [{ id: "player-1", name: "Emrah", isHost: true }],
  status: "WAITING",
  level: 2,
  ...overrides,
});

const jsonResponse = (body: unknown, ok = true) => ({
  ok,
  json: vi.fn().mockResolvedValue(body),
});

const storeLobby = (lobby: LobbyFixture, active = false) => {
  localStorage.setItem("ludo-lobbies", JSON.stringify({ [lobby.code]: lobby }));
  if (active) {
    localStorage.setItem("ludo-active-lobby", lobby.code);
  }
};

const joinLobbyByCode = (code: string) => {
  fireEvent.change(screen.getByLabelText("Join lobby with invite code"), {
    target: { value: code },
  });
  fireEvent.click(screen.getAllByRole("button", { name: "Join" })[0]);
};

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>(
    "react-router-dom"
  );

  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe("LobbyPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("renders lobby actions for the current user", () => {
    localStorage.setItem("ludo-user", "Emrah");

    render(<LobbyPage />);

    expect(screen.getByText("Welcome back, Emrah")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Play/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Leaderboard/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Instructions/i })).toBeInTheDocument();
  });

  it("creates a lobby, adds a bot, and starts the backend game", async () => {
    localStorage.setItem("ludo-user", "Emrah");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(backendLobby()))
      .mockResolvedValueOnce(jsonResponse(backendLobby({
        players: [
          { id: "player-1", name: "Emrah", isHost: true },
          { id: "bot-id", name: "AI_RED", isHost: false },
        ],
      })))
      .mockResolvedValueOnce(jsonResponse({ id: "game-1" }));
    vi.stubGlobal("fetch", fetchMock);

    render(<LobbyPage />);

    fireEvent.click(screen.getByRole("button", { name: /Play/i }));
    fireEvent.click(screen.getByRole("button", { name: /Create Lobby/i }));
    fireEvent.change(screen.getByPlaceholderText("Enter room name"), {
      target: { value: "Friday Match" },
    });
    fireEvent.click(screen.getByRole("button", { name: "3 Players" }));
    fireEvent.click(screen.getByRole("button", { name: /Level 2 Medium/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Create Lobby$/ }));

    await screen.findByText("Friday Match");
    const roomCode = localStorage.getItem("room-code");

    expect(localStorage.getItem("game-mode")).toBe("private-room");
    expect(localStorage.getItem("room-name")).toBe("Friday Match");
    expect(localStorage.getItem("ludo-level")).toBe("2");
    expect(roomCode).toBe("A7K9B");
    expect(localStorage.getItem("ludo-active-lobby")).toBe(roomCode);
    expect(localStorage.getItem("joined-room")).toBeNull();
    expect(screen.getByText("Friday Match")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start Game/i })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Add Bot/i }));
    await screen.findByText("AI_RED");
    fireEvent.click(screen.getByRole("button", { name: /Start Game/i }));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/game?gameId=game-1"));
    expect(localStorage.getItem("joined-room")).toBe("game-1");
    expect(localStorage.getItem("player-count")).toBe("2");
  });

  it("uses the lobby host id and guest id for add-bot requests from guest sessions", async () => {
    localStorage.setItem("ludo-user", "Guest-1234");
    localStorage.setItem("ludo-guest-id", "guest-11111111-1111-4111-8111-111111111111");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(backendLobby()))
      .mockResolvedValueOnce(jsonResponse(backendLobby({
        players: [
          { id: "player-1", name: "Guest-1234", isHost: true },
          { id: "bot-id", name: "AI_RED", isHost: false },
        ],
      })))
      .mockResolvedValueOnce(jsonResponse({ id: "game-1" }));
    vi.stubGlobal("fetch", fetchMock);

    render(<LobbyPage />);

    fireEvent.click(screen.getByRole("button", { name: /Play/i }));
    fireEvent.click(screen.getByRole("button", { name: /Create Lobby/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Create Lobby$/ }));

    await screen.findByText("My Room");
    fireEvent.click(screen.getByRole("button", { name: /Add Bot/i }));

    await screen.findByText("AI_RED");

    const addBotRequest = fetchMock.mock.calls[1];
    expect(addBotRequest[1]?.headers).toHaveProperty("X-Guest-Id", "guest-11111111-1111-4111-8111-111111111111");
    expect(JSON.parse(addBotRequest[1]?.body as string)).toMatchObject({ adminId: "player-1" });
  });

  it("deletes the active lobby when the host requests it", async () => {
    localStorage.setItem("ludo-user", "Emrah");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(backendLobby()))
      .mockResolvedValueOnce(jsonResponse({}, true));
    vi.stubGlobal("fetch", fetchMock);

    render(<LobbyPage />);

    fireEvent.click(screen.getByRole("button", { name: /Play/i }));
    fireEvent.click(screen.getByRole("button", { name: /Create Lobby/i }));
    fireEvent.change(screen.getByPlaceholderText("Enter room name"), {
      target: { value: "Friday Match" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Create Lobby$/ }));

    await screen.findByText("Friday Match");
    fireEvent.click(screen.getByRole("button", { name: /Leave Lobby/i }));

    await waitFor(() => expect(localStorage.getItem("ludo-active-lobby")).toBeNull());
    expect(screen.queryByText("Friday Match")).not.toBeInTheDocument();
  });

  it("opens the local friends lobby with editable player cards", () => {
    render(<LobbyPage />);

    fireEvent.click(screen.getByRole("button", { name: /Play/i }));
    fireEvent.click(screen.getByRole("button", { name: /Local Friends/i }));

    expect(screen.getByRole("heading", { name: /Local Friends/i })).toBeInTheDocument();
    expect(screen.getByText(/Fox/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add Player/i })).toBeInTheDocument();
  });

  it("starts a bot match with selected backend bot opponents", () => {
    localStorage.setItem("ludo-user", "Emrah");
    render(<LobbyPage />);

    fireEvent.click(screen.getByRole("button", { name: /Play/i }));
    fireEvent.click(screen.getByRole("button", { name: /Play Bots/i }));
    fireEvent.click(screen.getByRole("button", { name: /2 Bots/i }));
    fireEvent.click(screen.getByRole("button", { name: /Level 3 Hard/i }));
    fireEvent.click(screen.getByRole("button", { name: /Start Bot Match/i }));

    expect(localStorage.getItem("game-mode")).toBe("bot-match");
    expect(localStorage.getItem("player-count")).toBe("3");
    expect(localStorage.getItem("ludo-level")).toBe("3");
    expect(localStorage.getItem("lobby-player-names")).toBe(JSON.stringify(["Emrah"]));
    expect(localStorage.getItem("lobby-bot-names")).toBe(JSON.stringify(["Turtle", "Owl"]));
    expect(mockNavigate).toHaveBeenCalledWith("/game");
  });

  it("stores selected player count when starting AI mode", () => {
    render(<LobbyPage />);

    fireEvent.click(screen.getByRole("button", { name: /Play/i }));
    fireEvent.click(screen.getByRole("button", { name: /Create Lobby/i }));
    fireEvent.click(screen.getByRole("button", { name: /3 Players/i }));

    expect(localStorage.getItem("player-count")).toBe("3");
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it.each(["ABC", "ZZZZZZ"])(
    "rejects invalid or unknown lobby code %s",
    async (code) => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ error: "Invalid Code" }, false)));
      render(<LobbyPage />);

      joinLobbyByCode(code);

      expect(await screen.findByText("Invalid Code")).toBeInTheDocument();
      expect(localStorage.getItem("ludo-active-lobby")).toBeNull();
      expect(mockNavigate).not.toHaveBeenCalled();
    }
  );

  it("rejects joining a lobby whose game is already running", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ error: "Game Running" }, false)));
    render(<LobbyPage />);

    joinLobbyByCode("ABC123");

    expect(await screen.findByText("Game Running")).toBeInTheDocument();
    expect(localStorage.getItem("ludo-active-lobby")).toBeNull();
  });

  it("rejects joining a full lobby", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ error: "Lobby Full" }, false)));
    render(<LobbyPage />);

    joinLobbyByCode("ABC123");

    expect(await screen.findByText("Lobby Full")).toBeInTheDocument();
    expect(localStorage.getItem("ludo-active-lobby")).toBeNull();
  });

  it("uses the backend lobby returned when a player joins again", async () => {
    localStorage.setItem("ludo-user", "Alice");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(backendLobby({
      code: "ABC123",
      players: [{ id: "player-1", name: "Alice", isHost: true }],
    }))));
    render(<LobbyPage />);

    joinLobbyByCode("ABC123");

    expect(await screen.findByText("Joined lobby ABC123.")).toBeInTheDocument();
    const storedLobbies = JSON.parse(localStorage.getItem("ludo-lobbies") ?? "{}");
    expect(storedLobbies.ABC123.players).toHaveLength(1);
    expect(localStorage.getItem("ludo-active-lobby")).toBe("ABC123");
  });

  it("copies the active lobby code to the clipboard", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { onLine: true, clipboard: { writeText } });
    const lobby = createLobbyFixture();
    storeLobby(lobby, true);
    render(<LobbyPage />);

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(lobby.code));
    expect(screen.getByRole("button", { name: "Copied!" })).toBeInTheDocument();
  });

  it("updates the host lobby when another player joins", async () => {
    localStorage.setItem("ludo-user", "Alice");
    const lobby = createLobbyFixture();
    storeLobby(lobby, true);
    render(<LobbyPage />);

    expect(lobbySocket.joinLobbyRoom).toHaveBeenCalledWith("lobby-1", "Alice");
    const onUpdate = lobbySocket.subscribeToLobbyUpdates.mock.calls[0][0];
    act(() => {
      onUpdate(backendLobby({
        code: "ABC123",
        players: [
          { id: "player-1", name: "Alice", isHost: true },
          { id: "player-2", name: "Bob", isHost: false },
        ],
      }));
    });

    expect(await screen.findByText("Bob")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start Game" })).toBeEnabled();
  });

  it("refreshes the lobby from PostgreSQL-backed API state when a socket update is missed", async () => {
    vi.useFakeTimers();
    localStorage.setItem("ludo-user", "Alice");
    storeLobby(createLobbyFixture(), true);
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(backendLobby({
      code: "ABC123",
      players: [
        { id: "player-1", name: "Alice", isHost: true },
        { id: "player-2", name: "Bob", isHost: false },
      ],
    })));
    vi.stubGlobal("fetch", fetchMock);
    render(<LobbyPage />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:3000/api/lobby/ABC123",
      expect.objectContaining({ credentials: "include" }),
    );
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start Game" })).toBeEnabled();
  });

  it("moves a joined player into the game when the host starts", async () => {
    localStorage.setItem("ludo-user", "Bob");
    const lobby = createLobbyFixture({
      players: [
        { id: "player-1", name: "Alice", avatar: "A", isAdmin: true },
        { id: "player-2", name: "Bob", avatar: "B", isAdmin: false },
      ],
    });
    storeLobby(lobby, true);
    render(<LobbyPage />);

    const onUpdate = lobbySocket.subscribeToLobbyUpdates.mock.calls[0][0];
    act(() => {
      onUpdate(backendLobby({
        code: "ABC123",
        status: "STARTED",
        gameId: "game-1",
        players: [
          { id: "player-1", name: "Alice", isHost: true },
          { id: "player-2", name: "Bob", isHost: false },
        ],
      }));
    });

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/game?gameId=game-1"));
  });

  it("shows feedback when copying the lobby code fails", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("clipboard unavailable"));
    vi.stubGlobal("navigator", { onLine: true, clipboard: { writeText } });
    const lobby = createLobbyFixture();
    storeLobby(lobby, true);
    render(<LobbyPage />);

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));

    expect(await screen.findByText("Could not copy invite code.")).toBeInTheDocument();
  });

  it("shows the offline banner and removes it when connectivity returns", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    render(<LobbyPage />);

    expect(screen.getByText("Network error — reconnecting...")).toBeInTheDocument();

    fireEvent(window, new Event("online"));

    await waitFor(() => {
      expect(screen.queryByText("Network error — reconnecting...")).not.toBeInTheDocument();
    });
  });

  it("rejects starting a lobby when the current user is not the admin", () => {
    localStorage.setItem("ludo-user", "Bob");
    const lobby = createLobbyFixture({
      players: [
        { id: "player-1", name: "Alice", avatar: "A", isAdmin: true },
        { id: "player-2", name: "Bob", avatar: "B", isAdmin: false },
      ],
    });
    storeLobby(lobby, true);
    render(<LobbyPage />);

    fireEvent.click(screen.getByRole("button", { name: "Start Game" }));

    expect(screen.getByText("Only the lobby admin can start the game.")).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(localStorage.getItem("joined-room")).toBeNull();
  });

  it("cleans up the active lobby keys when leaving", async () => {
    const lobby = createLobbyFixture();
    storeLobby(lobby, true);
    localStorage.setItem("room-code", lobby.code);
    localStorage.setItem("ludo-user", "Alice");
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}, true));
    vi.stubGlobal("fetch", fetchMock);

    render(<LobbyPage />);

    fireEvent.click(screen.getByRole("button", { name: "Leave Lobby" }));

    await waitFor(() => expect(localStorage.getItem("ludo-active-lobby")).toBeNull());
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/lobby/lobby-1/leave"),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ playerId: "player-1", playerName: "Alice" }),
      }),
    );
    expect(localStorage.getItem("room-code")).toBeNull();
    expect(JSON.parse(localStorage.getItem("ludo-lobbies") ?? "{}")).toEqual({});
    expect(screen.queryByText(lobby.name)).not.toBeInTheDocument();
  });

  it("closes a restored guest lobby when only the guest and bots remain", async () => {
    const lobby = createLobbyFixture({
      players: [
        { id: "player-1", name: "Alice", avatar: "A", isAdmin: true },
        { id: "bot-id", name: "AI_RED", avatar: "AI", isAdmin: false, isBot: true },
      ],
    });
    storeLobby(lobby, true);
    localStorage.setItem("room-code", lobby.code);
    localStorage.setItem("ludo-user", "Alice");
    localStorage.setItem("ludo-guest-id", "guest-11111111-1111-4111-8111-111111111111");
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}, true));
    vi.stubGlobal("fetch", fetchMock);

    render(<LobbyPage />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/lobby/lobby-1/leave"),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ playerId: "player-1", playerName: "Alice" }),
      }),
    ));
    expect(localStorage.getItem("ludo-active-lobby")).toBeNull();
    expect(localStorage.getItem("room-code")).toBeNull();
    expect(JSON.parse(localStorage.getItem("ludo-lobbies") ?? "{}")).toEqual({});
    expect(screen.queryByText(lobby.name)).not.toBeInTheDocument();
  });

  it("keeps a restored guest lobby when another real player is still present", async () => {
    const lobby = createLobbyFixture({
      players: [
        { id: "player-1", name: "Alice", avatar: "A", isAdmin: true },
        { id: "player-2", name: "Bob", avatar: "B", isAdmin: false },
        { id: "bot-id", name: "AI_RED", avatar: "AI", isAdmin: false, isBot: true },
      ],
    });
    storeLobby(lobby, true);
    localStorage.setItem("room-code", lobby.code);
    localStorage.setItem("ludo-user", "Alice");
    localStorage.setItem("ludo-guest-id", "guest-11111111-1111-4111-8111-111111111111");
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}, true));
    vi.stubGlobal("fetch", fetchMock);

    render(<LobbyPage />);

    await waitFor(() => expect(lobbySocket.joinLobbyRoom).toHaveBeenCalledWith("lobby-1", "Alice"));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(localStorage.getItem("ludo-active-lobby")).toBe(lobby.code);
    expect(screen.getByText(lobby.name)).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
  });
});
