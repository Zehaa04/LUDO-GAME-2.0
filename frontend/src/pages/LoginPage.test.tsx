import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LoginPage from "./LoginPage";

const mockNavigate = vi.fn();
const authMocks = vi.hoisted(() => ({
  clearBackendSession: vi.fn(),
  startKeycloakRedirect: vi.fn(),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>(
    "react-router-dom"
  );
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("../auth/keycloak", () => ({
  clearBackendSession: authMocks.clearBackendSession,
  startKeycloakRedirect: authMocks.startKeycloakRedirect,
}));

describe("LoginPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("starts the Keycloak login flow", async () => {
    authMocks.startKeycloakRedirect.mockResolvedValue(undefined);

    render(<LoginPage />);

    fireEvent.click(screen.getByRole("button", { name: "Login with Keycloak" }));

    await waitFor(() => {
      expect(authMocks.startKeycloakRedirect).toHaveBeenCalledWith("login");
    });
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(localStorage.getItem("ludo-user")).toBeNull();
  });

  it("starts the Keycloak registration flow", async () => {
    authMocks.startKeycloakRedirect.mockResolvedValue(undefined);

    render(<LoginPage />);

    fireEvent.click(screen.getByRole("button", { name: "Register with Keycloak" }));

    await waitFor(() => {
      expect(authMocks.startKeycloakRedirect).toHaveBeenCalledWith("register");
    });
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(localStorage.getItem("ludo-user")).toBeNull();
  });

  it("starts the Keycloak password reset flow", async () => {
    authMocks.startKeycloakRedirect.mockResolvedValue(undefined);

    render(<LoginPage />);

    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));

    await waitFor(() => {
      expect(authMocks.startKeycloakRedirect).toHaveBeenCalledWith("reset");
    });
  });

  it("shows feedback when Keycloak cannot be opened", async () => {
    authMocks.startKeycloakRedirect.mockRejectedValue(new Error("network error"));

    render(<LoginPage />);

    fireEvent.click(screen.getByRole("button", { name: "Login with Keycloak" }));

    expect(
      await screen.findByText("Keycloak login could not be started. Please try again later.")
    ).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });


  it("stores a custom guest name before entering the lobby", async () => {
    authMocks.clearBackendSession.mockResolvedValue(undefined);

    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText("Guest name"), {
      target: { value: "Isaac" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue as Guest" }));

    await waitFor(() => {
      expect(localStorage.getItem("ludo-user")).toBe("Isaac");
    });
    expect(mockNavigate).toHaveBeenCalledWith("/lobby");
  });

  it("continues as Guest, clears the backend session, and navigates to the lobby", async () => {
    authMocks.clearBackendSession.mockResolvedValue(undefined);
    localStorage.setItem("ludo-user", "Previous User");
    localStorage.setItem("ludo-username", "previous-user");
    localStorage.setItem("ludo-email", "previous@example.com");
    localStorage.setItem("ludo-access-token", "old-token");

    render(<LoginPage />);

    fireEvent.click(screen.getByRole("button", { name: "Continue as Guest" }));

    await waitFor(() => {
      expect(localStorage.getItem("ludo-user")).toBe("Guest");
    });
    expect(authMocks.clearBackendSession).toHaveBeenCalledOnce();
    expect(mockNavigate).toHaveBeenCalledWith("/lobby");
  });
});
