import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LudoBoard from "./LudoBoard";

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

describe("LudoBoard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("redirects unauthenticated users to login and stores the session-expired marker", async () => {
    render(<LudoBoard />);

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/", { replace: true });
    });
    expect(localStorage.getItem("ludo-session-expired")).toBe("true");
  });

  it("rolls dice and advances to the next player", () => {
    localStorage.setItem("ludo-user", "Guest");
    vi.spyOn(Math, "random").mockReturnValue(0.5);

    render(<LudoBoard />);

    expect(screen.getByText("Fox can roll now")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Fox Roll Dice" }));
    expect(screen.getByText("Fox rolled 4")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next Turn" }));
    expect(screen.getByText("Turtle can roll now")).toBeInTheDocument();
  });

  it("shows a demo winner and play again resets the board state", () => {
    localStorage.setItem("ludo-user", "Guest");

    render(<LudoBoard />);

    fireEvent.click(screen.getByRole("button", { name: "Finish Game" }));
    expect(screen.getByRole("heading", { name: "Fox Wins!" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Play Again" }));
    expect(screen.queryByText("Game Finished")).not.toBeInTheDocument();
    expect(screen.getByText("Fox can roll now")).toBeInTheDocument();
  });

  it("renders persisted room code, level, and active level settings", () => {
    localStorage.setItem("ludo-user", "Guest");
    localStorage.setItem("room-code", "AB123");
    localStorage.setItem("ludo-level", "4");
    localStorage.setItem("ludo-settings", JSON.stringify({
      randomEvents: true,
      noSafeSpaces: true,
      friendlyFire: true,
      restrictedMovement: true,
    }));

    render(<LudoBoard />);

    expect(screen.getAllByText("Room AB123")).toHaveLength(2);
    expect(screen.getByText("Level 4")).toBeInTheDocument();
    expect(screen.getByText("Random Events")).toBeInTheDocument();
    expect(screen.getByText("No Safe Spaces")).toBeInTheDocument();
    expect(screen.getByText("Friendly Fire")).toBeInTheDocument();
    expect(screen.getByText("Restricted Movement")).toBeInTheDocument();
  });

  it("returns to lobby and clears room state", () => {
    localStorage.setItem("ludo-user", "Guest");
    localStorage.setItem("room-code", "AB123");
    localStorage.setItem("joined-room", "AB123");

    render(<LudoBoard />);

    fireEvent.click(screen.getByRole("button", { name: "Back to Lobby" }));

    expect(localStorage.getItem("room-code")).toBeNull();
    expect(localStorage.getItem("joined-room")).toBeNull();
    expect(mockNavigate).toHaveBeenCalledWith("/lobby");
  });
});
