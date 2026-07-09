import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

vi.mock("./pages/LoginPage", () => ({
  default: () => <div>Login route marker</div>,
}));

vi.mock("./pages/LobbyPage", () => ({
  default: () => <div>Lobby route marker</div>,
}));

vi.mock("./pages/RulesPage", () => ({
  default: () => <div>Rules route marker</div>,
}));

vi.mock("./pages/LevelsPage", () => ({
  default: () => <div>Levels route marker</div>,
}));

vi.mock("./components/LudoBoard", () => ({
  default: () => <div>Game route marker</div>,
}));

describe("App protected routes", () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.pushState({}, "", "/");
  });

  it("renders protected lobby routes when a session exists", () => {
    localStorage.setItem("ludo-user", "Guest-ABC12345");
    localStorage.setItem("ludo-guest-id", "guest-abc12345");
    window.history.pushState({}, "", "/lobby");

    render(<App />);

    expect(screen.getByText("Lobby route marker")).toBeInTheDocument();
    expect(localStorage.getItem("ludo-session-expired")).toBeNull();
  });

  it("redirects missing sessions to login and stores the session-expired marker", async () => {
    window.history.pushState({}, "", "/lobby");

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText("Login route marker")).toBeInTheDocument();
    });
    expect(localStorage.getItem("ludo-session-expired")).toBe("true");
  });
});
