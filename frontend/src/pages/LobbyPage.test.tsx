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
    expect(
      screen.getByRole("button", { name: /Online Match/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Create Room/i })
    ).toBeInTheDocument();
  });

  it("opens the instructions modal", () => {
    render(<LobbyPage />);

    fireEvent.click(screen.getByRole("button", { name: /Instructions/i }));

    expect(screen.getByText(/Ludo Instructions/i)).toBeInTheDocument();
    expect(screen.getByText(/1. Board Terms/i)).toBeInTheDocument();
  });

  it("stores room settings and goes to level selection when creating a room", () => {
    render(<LobbyPage />);

    fireEvent.click(screen.getByRole("button", { name: /Create Room/i }));
    fireEvent.change(screen.getByPlaceholderText("Enter room name"), {
      target: { value: "Friday Match" },
    });
    fireEvent.click(screen.getByRole("button", { name: "3 Players" }));
    fireEvent.click(screen.getByRole("button", { name: /^Create Room$/ }));

    expect(localStorage.getItem("game-mode")).toBe("private-room");
    expect(localStorage.getItem("room-name")).toBe("Friday Match");
    expect(localStorage.getItem("player-count")).toBe("3");
    expect(localStorage.getItem("joined-room")).toBeNull();
    expect(mockNavigate).toHaveBeenCalledWith("/levels");
  });

  it("stores joined room settings and goes to the game board", () => {
    render(<LobbyPage />);

    fireEvent.click(screen.getByRole("button", { name: "Join" }));

    expect(localStorage.getItem("joined-room")).toBe("room-1");
    expect(localStorage.getItem("player-count")).toBe("4");
    expect(localStorage.getItem("ludo-level")).toBe("0");
    expect(localStorage.getItem("game-mode")).toBe("online");
    expect(mockNavigate).toHaveBeenCalledWith("/game");
  });
});
