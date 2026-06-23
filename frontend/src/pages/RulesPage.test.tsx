import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RulesPage from "./RulesPage";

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

describe("RulesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders the rules page with default English content", async () => {
    render(<RulesPage />);

    await waitFor(() => {
      expect(screen.getByText("Game Guide")).toBeInTheDocument();
      expect(screen.getByText("Ludo Rules")).toBeInTheDocument();
    });
  });

  it("loads rules from API for selected language", async () => {
    const mockRules = {
      title: "Ludo Regeln",
      objective: "Sei der Erste, der alle 4 Figuren nach Hause bringt.",
      setup: "Jeder Spieler platziert 4 Figuren in seiner Basis.",
      dice_roll: "Würfle 1-6. Du musst 6 würfeln, um die Basis zu verlassen.",
      movement: "Figuren bewegen sich im Uhrzeigersinn basierend auf dem Würfelwert.",
      safe_zones: "Sternfelder sind sicher vor Gefangennahme.",
      capture: "Lande auf einem Gegner, um seine Figur nach Hause zu schicken.",
      winning: "Der erste Spieler, der alle Figuren nach Hause bringt, gewinnt.",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockRules,
      })
    );

    render(<RulesPage />);

    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "de" } });

    await waitFor(() => {
      expect(screen.getByText("Spielanleitung")).toBeInTheDocument();
      expect(screen.getByText("Ludo Regeln")).toBeInTheDocument();
    });
  });

  it("uses fallback rules when API fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Network error")));

    render(<RulesPage />);

    await waitFor(() => {
      expect(screen.getByText("Ludo Rules")).toBeInTheDocument();
    });
  });

  it("navigates to lobby when back button is clicked", async () => {
    render(<RulesPage />);

    await waitFor(() => {
      const backButton = screen.getByRole("button", { name: /Back to Lobby/i });
      fireEvent.click(backButton);
      expect(mockNavigate).toHaveBeenCalledWith("/lobby");
    });
  });

  it("changes language and saves preference to localStorage", async () => {
    render(<RulesPage />);

    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "tr" } });

    await waitFor(() => {
      expect(localStorage.getItem("ludo-rules-language")).toBe("tr");
      expect(screen.getByText("Oyun Rehberi")).toBeInTheDocument();
    });
  });

  it("applies RTL class when Arabic is selected", async () => {
    render(<RulesPage />);

    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "ar" } });

    await waitFor(() => {
      const rulesPage = document.querySelector(".rules-page");
      expect(rulesPage).toHaveClass("rules-page-rtl");
    });
  });

  it("displays all 7 rule sections", async () => {
    render(<RulesPage />);

    await waitFor(() => {
      expect(screen.getByText("01")).toBeInTheDocument();
      expect(screen.getByText("02")).toBeInTheDocument();
      expect(screen.getByText("03")).toBeInTheDocument();
      expect(screen.getByText("04")).toBeInTheDocument();
      expect(screen.getByText("05")).toBeInTheDocument();
      expect(screen.getByText("06")).toBeInTheDocument();
      expect(screen.getByText("07")).toBeInTheDocument();
    });
  });
});