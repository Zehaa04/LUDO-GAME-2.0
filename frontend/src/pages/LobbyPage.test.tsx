import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LobbyPage from "./LobbyPage";

const mockNavigate = vi.fn();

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
    expect(mockNavigate).toHaveBeenCalledWith("/game");
  });

  it("joins the static online room and goes to the game board", () => {
    render(<LobbyPage />);

    fireEvent.click(screen.getAllByRole("button", { name: "Join" })[1]);

    expect(localStorage.getItem("joined-room")).toBe("CLASS1");
    expect(localStorage.getItem("room-code")).toBe("CLASS1");
    expect(localStorage.getItem("player-count")).toBe("2");
    expect(localStorage.getItem("ludo-level")).toBe("0");
    expect(localStorage.getItem("game-mode")).toBe("online");
    expect(mockNavigate).toHaveBeenCalledWith("/game");
  });

  it("stores selected player count when starting AI mode", () => {
    render(<LobbyPage />);

    fireEvent.click(screen.getByRole("button", { name: /1 vs AI/i }));

    expect(localStorage.getItem("player-count")).toBe("2");
    expect(mockNavigate).toHaveBeenCalledWith("/levels");
  });
});
