import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SettingsPage from "./SettingsPage";

const navigate = vi.fn();
const authMocks = vi.hoisted(() => ({
  clearKeycloakSession: vi.fn(),
  hasKeycloakSessionHint: vi.fn(() => true),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return { ...actual, useNavigate: () => navigate };
});

vi.mock("../auth/keycloak", () => authMocks);

describe("SettingsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMocks.hasKeycloakSessionHint.mockReturnValue(true);
  });

  it("requires explicit confirmation before deletion", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    render(<SettingsPage />);

    fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete permanently" }));

    expect(await screen.findByText("Type DELETE to confirm.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("deletes the account with cookie authentication", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    render(<SettingsPage />);

    fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
    fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), {
      target: { value: "DELETE" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Delete permanently" }));

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/", { replace: true }));
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:3000/api/account",
      { method: "DELETE", credentials: "include" },
    );
    expect(authMocks.clearKeycloakSession).toHaveBeenCalledOnce();
  });
});
