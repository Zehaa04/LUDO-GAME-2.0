import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RulesPage from "./RulesPage";

const mockNavigate = vi.fn();

const translatedRules = {
  title: "Custom Rules",
  objective: "Custom objective",
  setup: "Custom setup",
  dice_roll: "Custom dice roll",
  movement: "Custom movement",
  safe_zones: "Custom safe zones",
  capture: "Custom capture",
  winning: "Custom winning",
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

describe("RulesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads and renders the selected rules language JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => translatedRules,
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<RulesPage />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Custom Rules" })).toBeInTheDocument();
    });
    expect(screen.getByText("Custom objective")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/rules/en.json");
    expect(localStorage.getItem("ludo-rules-language")).toBe("en");
  });

  it("falls back to built-in rules when the language file cannot be loaded", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));

    render(<RulesPage />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Ludo Rules" })).toBeInTheDocument();
    });
    expect(screen.getByText("Be the first to get all 4 pieces home.")).toBeInTheDocument();
  });

  it("persists language changes and reloads the matching JSON file", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => translatedRules,
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<RulesPage />);

    fireEvent.change(screen.getByLabelText("Select language"), {
      target: { value: "de" },
    });

    await waitFor(() => {
      expect(localStorage.getItem("ludo-rules-language")).toBe("de");
    });
    expect(fetchMock).toHaveBeenCalledWith("/rules/de.json");
  });

  it("navigates back to the lobby", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));

    render(<RulesPage />);

    fireEvent.click(screen.getByRole("button", { name: "Back to Lobby" }));

    expect(mockNavigate).toHaveBeenCalledWith("/lobby");
  });
});
