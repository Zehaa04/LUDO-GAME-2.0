import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LobbyPage from "./LobbyPage";

const mockNavigate = vi.fn();

type LobbyFixture = {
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
  }>;
};

const createLobbyFixture = (overrides: Partial<LobbyFixture> = {}): LobbyFixture => ({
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
    vi.unstubAllGlobals();
  });

  it("renders lobby actions for the current user", () => {
    localStorage.setItem("ludo-user", "Emrah");

    render(<LobbyPage />);

    expect(screen.getByText("Welcome back, Emrah")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /1 vs AI/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Online Match/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Create Lobby/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Instructions/i })).toBeInTheDocument();
  });

  it("creates a local lobby with invite code and starts it after another player joins", () => {
    localStorage.setItem("ludo-user", "Emrah");

    render(<LobbyPage />);

    fireEvent.click(screen.getByRole("button", { name: /Create Lobby/i }));
    fireEvent.change(screen.getByPlaceholderText("Enter room name"), {
      target: { value: "Friday Match" },
    });
    fireEvent.click(screen.getByRole("button", { name: "3 Players" }));
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Create Lobby$/ }));

    const roomCode = localStorage.getItem("room-code");

    expect(localStorage.getItem("game-mode")).toBe("private-room");
    expect(localStorage.getItem("room-name")).toBe("Friday Match");
    expect(localStorage.getItem("ludo-level")).toBe("2");
    expect(roomCode).toHaveLength(6);
    expect(localStorage.getItem("ludo-active-lobby")).toBe(roomCode);
    expect(localStorage.getItem("joined-room")).toBeNull();
    expect(screen.getByText("Friday Match")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start Game/i })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Add demo player/i }));
    fireEvent.click(screen.getByRole("button", { name: /Start Game/i }));

    expect(localStorage.getItem("joined-room")).toBe(roomCode);
    expect(localStorage.getItem("player-count")).toBe("2");
    expect(mockNavigate).toHaveBeenCalledWith(`/game?gameId=${roomCode}`);
  });

  it("joins the static online room and goes to the game board", () => {
    render(<LobbyPage />);

    fireEvent.click(screen.getAllByRole("button", { name: "Join" })[1]);

    expect(localStorage.getItem("joined-room")).toBe("CLASS1");
    expect(localStorage.getItem("room-code")).toBe("CLASS1");
    expect(localStorage.getItem("player-count")).toBe("2");
    expect(localStorage.getItem("ludo-level")).toBe("0");
    expect(localStorage.getItem("game-mode")).toBe("online");
    expect(mockNavigate).toHaveBeenCalledWith("/game?gameId=CLASS1");
  });

  it("stores selected player count when starting AI mode", () => {
    render(<LobbyPage />);

    fireEvent.click(screen.getByRole("button", { name: /1 vs AI/i }));

    expect(localStorage.getItem("player-count")).toBe("2");
    expect(mockNavigate).toHaveBeenCalledWith("/levels");
  });

  it.each(["ABC", "ZZZZZZ"])(
    "rejects invalid or unknown lobby code %s",
    (code) => {
      render(<LobbyPage />);

      joinLobbyByCode(code);

      expect(screen.getByText("Invalid Code")).toBeInTheDocument();
      expect(localStorage.getItem("ludo-active-lobby")).toBeNull();
      expect(mockNavigate).not.toHaveBeenCalled();
    }
  );

  it("rejects joining a lobby whose game is already running", () => {
    const lobby = createLobbyFixture({ status: "running" });
    storeLobby(lobby);
    render(<LobbyPage />);

    joinLobbyByCode(lobby.code);

    expect(screen.getByText("Game Running")).toBeInTheDocument();
    expect(localStorage.getItem("ludo-active-lobby")).toBeNull();
  });

  it("rejects joining a full lobby", () => {
    const lobby = createLobbyFixture({
      maxPlayers: 2,
      players: [
        { id: "player-1", name: "Alice", avatar: "A", isAdmin: true },
        { id: "player-2", name: "Bob", avatar: "B", isAdmin: false },
      ],
    });
    storeLobby(lobby);
    render(<LobbyPage />);

    joinLobbyByCode(lobby.code);

    expect(screen.getByText("Lobby Full")).toBeInTheDocument();
    expect(localStorage.getItem("ludo-active-lobby")).toBeNull();
  });

  it("does not duplicate a player who joins the same lobby again", () => {
    localStorage.setItem("ludo-user", "Alice");
    const lobby = createLobbyFixture();
    storeLobby(lobby);
    render(<LobbyPage />);

    joinLobbyByCode(lobby.code);

    const storedLobbies = JSON.parse(localStorage.getItem("ludo-lobbies") ?? "{}");
    expect(storedLobbies[lobby.code].players).toHaveLength(1);
    expect(localStorage.getItem("ludo-active-lobby")).toBe(lobby.code);
    expect(screen.getByText(`Joined lobby ${lobby.code}.`)).toBeInTheDocument();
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

  it("cleans up the active lobby keys when leaving", () => {
    const lobby = createLobbyFixture();
    storeLobby(lobby, true);
    localStorage.setItem("room-code", lobby.code);
    render(<LobbyPage />);

    fireEvent.click(screen.getByRole("button", { name: "Leave Lobby" }));

    expect(localStorage.getItem("ludo-active-lobby")).toBeNull();
    expect(localStorage.getItem("room-code")).toBeNull();
    expect(localStorage.getItem("ludo-lobbies")).not.toBeNull();
    expect(screen.queryByText(lobby.name)).not.toBeInTheDocument();
  });
});
