import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AuthCallbackPage from "./AuthCallbackPage";

const mockNavigate = vi.fn();
const authMocks = vi.hoisted(() => ({
  clearKeycloakSession: vi.fn(),
  completeKeycloakLogin: vi.fn(),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock("../auth/keycloak", () => ({
  clearKeycloakSession: authMocks.clearKeycloakSession,
  completeKeycloakLogin: authMocks.completeKeycloakLogin,
}));

describe("FE-044 AuthCallbackPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("navigates to the lobby after a successful Keycloak callback", async () => {
    authMocks.completeKeycloakLogin.mockResolvedValue(undefined);

    render(<AuthCallbackPage />);

    expect(screen.getByRole("heading", { name: "Signing you in" })).toBeInTheDocument();
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/lobby", { replace: true });
    });
    expect(authMocks.clearKeycloakSession).not.toHaveBeenCalled();
  });

  it("clears stale client state and exposes a safe recovery action when PKCE or Keycloak fails", async () => {
    authMocks.completeKeycloakLogin.mockRejectedValue(
      new Error("Keycloak login state is invalid. Please start login again."),
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    render(<AuthCallbackPage />);

    expect(await screen.findByRole("heading", { name: "Login failed" })).toBeInTheDocument();
    expect(screen.getByText("Keycloak login state is invalid. Please start login again.")).toBeInTheDocument();
    expect(authMocks.clearKeycloakSession).toHaveBeenCalledOnce();

    screen.getByRole("button", { name: "Back to Login" }).click();
    expect(mockNavigate).toHaveBeenCalledWith("/", { replace: true });
    errorSpy.mockRestore();
  });
});
