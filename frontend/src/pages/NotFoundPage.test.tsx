import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import NotFoundPage from "./NotFoundPage";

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

describe("NotFoundPage", () => {
  it("renders 404 message correctly", () => {
    render(<NotFoundPage />);

    expect(screen.getByText("404")).toBeInTheDocument();
    expect(screen.getByText("Page not found")).toBeInTheDocument();
    expect(
      screen.getByText(
        "This route does not exist. Go back to the lobby and start a new Ludo match."
      )
    ).toBeInTheDocument();
  });

  it("displays dice emoji", () => {
    render(<NotFoundPage />);

    const diceElement = screen.getByText("🎲");
    expect(diceElement).toBeInTheDocument();
  });

  it("navigates to lobby when 'Back to Lobby' button is clicked", () => {
    render(<NotFoundPage />);

    const lobbyButton = screen.getByRole("button", { name: /Back to Lobby/i });
    fireEvent.click(lobbyButton);

    expect(mockNavigate).toHaveBeenCalledWith("/lobby");
  });

  it("navigates to login when 'Login' button is clicked", () => {
    render(<NotFoundPage />);

    const loginButton = screen.getByRole("button", { name: /Login/i });
    fireEvent.click(loginButton);

    expect(mockNavigate).toHaveBeenCalledWith("/");
  });

  it("renders both action buttons", () => {
    render(<NotFoundPage />);

    expect(screen.getByRole("button", { name: /Back to Lobby/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Login/i })).toBeInTheDocument();
  });
});