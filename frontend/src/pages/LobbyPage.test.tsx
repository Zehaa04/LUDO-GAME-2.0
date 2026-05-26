import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import LobbyPage from "./LobbyPage";

describe("LobbyPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("alert", vi.fn());
  });

  it("shows loading first and then renders fetched games", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          { id: "game-1", status: "LOBBY", level: 2 },
          { id: "game-2", status: "LOBBY", level: 4 },
        ],
      })
    );

    render(<LobbyPage />);

    expect(screen.getByText("Loading games...")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Game ID: game-1")).toBeInTheDocument();
      expect(screen.getByText("Game ID: game-2")).toBeInTheDocument();
    });
  });

  it("shows empty state when API returns []", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [],
      })
    );

    render(<LobbyPage />);

    await waitFor(() => {
      expect(
        screen.getByText("No active games yet. Create the first one")
      ).toBeInTheDocument();
    });
  });

  it("shows error feedback when initial game fetch fails", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("GET failed")));

    render(<LobbyPage />);

    await waitFor(() => {
      expect(globalThis.alert).toHaveBeenCalledWith(
        "Game Discovery API is not reachable"
      );
    });

    consoleErrorSpy.mockRestore();
  });

  it("creates a game and refreshes lobby list", async () => {
    const fetchMock = vi
      .fn()
      // initial GET on mount -> empty state
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [],
      })
      // POST create
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: "new-game", status: "LOBBY", level: 3 }),
      })
      // GET after create -> one game
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [{ id: "new-game", status: "LOBBY", level: 3 }],
      });

    vi.stubGlobal("fetch", fetchMock);

    render(<LobbyPage />);

    await waitFor(() => {
      expect(
        screen.getByText("No active games yet. Create the first one")
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "➕ Create New Game" }));

    await waitFor(() => {
      expect(screen.getByText("Game ID: new-game")).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("shows error feedback when create game fails", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    const fetchMock = vi
      .fn()
      // initial GET
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [],
      })
      // POST create fails
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({}),
      });

    vi.stubGlobal("fetch", fetchMock);

    render(<LobbyPage />);

    await waitFor(() => {
      expect(
        screen.getByText("No active games yet. Create the first one")
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "➕ Create New Game" }));

    await waitFor(() => {
      expect(globalThis.alert).toHaveBeenCalledWith(
        "New game could not be created"
      );
    });

    consoleErrorSpy.mockRestore();
  });

  it("shows creating state and disables button while create request is running", async () => {
    let resolveCreate: ((value: { ok: boolean; json: () => Promise<unknown> }) => void) | undefined;
    const createPromise = new Promise<{ ok: boolean; json: () => Promise<unknown> }>(
      (resolve) => {
        resolveCreate = resolve;
      }
    );

    const fetchMock = vi
      .fn()
      // initial GET
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [],
      })
      // POST create is pending
      .mockReturnValueOnce(createPromise)
      // GET refresh after create finishes
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [{ id: "late-game", status: "LOBBY", level: 1 }],
      });

    vi.stubGlobal("fetch", fetchMock);

    render(<LobbyPage />);

    await waitFor(() => {
      expect(
        screen.getByText("No active games yet. Create the first one")
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "➕ Create New Game" }));

    const creatingButton = screen.getByRole("button", { name: "Creating..." });
    expect(creatingButton).toBeDisabled();

    resolveCreate?.({
      ok: true,
      json: async () => ({ id: "late-game", status: "LOBBY", level: 1 }),
    });

    await waitFor(() => {
      expect(screen.getByText("Game ID: late-game")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "➕ Create New Game" })
      ).not.toBeDisabled();
    });
  });
});
