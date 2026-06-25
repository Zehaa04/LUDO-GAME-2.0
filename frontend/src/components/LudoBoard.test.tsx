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
});
