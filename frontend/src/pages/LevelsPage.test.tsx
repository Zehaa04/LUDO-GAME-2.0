import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LevelsPage from "./LevelsPage";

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

describe("LevelsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it.each([
    [0, { randomEvents: false, noSafeSpaces: false, friendlyFire: false, restrictedMovement: false }],
    [1, { randomEvents: true, noSafeSpaces: false, friendlyFire: false, restrictedMovement: false }],
    [2, { randomEvents: true, noSafeSpaces: true, friendlyFire: false, restrictedMovement: false }],
    [3, { randomEvents: true, noSafeSpaces: true, friendlyFire: true, restrictedMovement: false }],
    [4, { randomEvents: true, noSafeSpaces: true, friendlyFire: true, restrictedMovement: true }],
  ])("stores level %s settings and navigates to the game", (level, expectedSettings) => {
    const { unmount } = render(<LevelsPage />);

    fireEvent.click(screen.getByText(`Level ${level}`));

    expect(localStorage.getItem("ludo-level")).toBe(String(level));
    expect(JSON.parse(localStorage.getItem("ludo-settings") || "{}")).toEqual(expectedSettings);
    expect(mockNavigate).toHaveBeenCalledWith("/game");

    unmount();
  });
});
