import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LeaderboardPage from "./LeaderboardPage";

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => vi.fn(),
  };
});

describe("LeaderboardPage", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("treats guest nicknames like Guest-ABC123 as guest users", async () => {
    localStorage.setItem("ludo-user", "Guest-ABC123");

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        top5: [{ rank: 1, nickname: "Guest-ABC123", xp: 10, score: 20 }],
        requestingPlayer: null,
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter>
        <LeaderboardPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/leaderboard/global"),
      expect.objectContaining({ credentials: "include" }),
    );
    expect(screen.getByText(/Guest players see the global top 5 ranking/i)).toBeInTheDocument();
  });
});
