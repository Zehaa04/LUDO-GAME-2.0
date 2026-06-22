import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LoginPage from "./LoginPage";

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

describe("LoginPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("navigates to /lobby when backend health is reachable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ status: "ok" }),
      })
    );

    render(<LoginPage />);

    fireEvent.change(screen.getByPlaceholderText("Enter your email"), {
      target: { value: "emrah@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Enter your password"), {
      target: { value: "secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Login" }));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/lobby");
    });
    expect(localStorage.getItem("ludo-user")).toBe("emrah");
    expect(localStorage.getItem("ludo-email")).toBe("emrah@example.com");
  });

  it("shows error feedback and does not navigate when backend is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network error")));

    render(<LoginPage />);

    fireEvent.change(screen.getByPlaceholderText("Enter your email"), {
      target: { value: "emrah@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Enter your password"), {
      target: { value: "secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Login" }));

    await waitFor(() => {
      expect(
        screen.getByText("Backend is not reachable. Please try again later.")
      ).toBeInTheDocument();
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("continues as Guest, clears stale profile fields, and navigates to the lobby", () => {
    localStorage.setItem("ludo-user", "Previous User");
    localStorage.setItem("ludo-username", "previous-user");
    localStorage.setItem("ludo-email", "previous@example.com");

    render(<LoginPage />);

    fireEvent.click(screen.getByRole("button", { name: "Continue as Guest" }));

    expect(localStorage.getItem("ludo-user")).toBe("Guest");
    expect(localStorage.getItem("ludo-username")).toBeNull();
    expect(localStorage.getItem("ludo-email")).toBeNull();
    expect(mockNavigate).toHaveBeenCalledWith("/lobby");
  });

  it("registers a valid player profile and navigates to the lobby", () => {
    render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: "Register" }));

    fireEvent.change(screen.getByPlaceholderText("Choose a username"), {
      target: { value: "  Alice  " },
    });
    fireEvent.change(screen.getByPlaceholderText("Enter your email"), {
      target: { value: "alice@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Enter your password"), {
      target: { value: "secret" },
    });
    fireEvent.change(screen.getByPlaceholderText("Repeat your password"), {
      target: { value: "secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Register" }));

    expect(localStorage.getItem("ludo-user")).toBe("Alice");
    expect(localStorage.getItem("ludo-username")).toBe("Alice");
    expect(localStorage.getItem("ludo-email")).toBe("alice@example.com");
    expect(mockNavigate).toHaveBeenCalledWith("/lobby");
  });

  it.each([
    ["username", "", "alice@example.com", "secret"],
    ["email", "Alice", "", "secret"],
    ["password", "Alice", "alice@example.com", ""],
  ])("rejects registration when %s is missing", (_field, username, email, password) => {
    render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: "Register" }));

    fireEvent.change(screen.getByPlaceholderText("Choose a username"), {
      target: { value: username },
    });
    fireEvent.change(screen.getByPlaceholderText("Enter your email"), {
      target: { value: email },
    });
    fireEvent.change(screen.getByPlaceholderText("Enter your password"), {
      target: { value: password },
    });
    fireEvent.change(screen.getByPlaceholderText("Repeat your password"), {
      target: { value: password },
    });
    fireEvent.click(screen.getByRole("button", { name: "Register" }));

    expect(screen.getByText("Please fill in all required fields.")).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(localStorage.getItem("ludo-user")).toBeNull();
  });

  it("rejects registration when the passwords do not match", () => {
    render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: "Register" }));

    fireEvent.change(screen.getByPlaceholderText("Choose a username"), {
      target: { value: "Alice" },
    });
    fireEvent.change(screen.getByPlaceholderText("Enter your email"), {
      target: { value: "alice@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Enter your password"), {
      target: { value: "secret" },
    });
    fireEvent.change(screen.getByPlaceholderText("Repeat your password"), {
      target: { value: "different" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Register" }));

    expect(screen.getByText("Passwords do not match.")).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(localStorage.getItem("ludo-user")).toBeNull();
  });

  it("clears validation feedback when switching between login and register modes", () => {
    render(<LoginPage />);

    fireEvent.click(screen.getByRole("button", { name: "Login" }));
    expect(screen.getByText("Please enter your email and password.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Register" }));

    expect(screen.getByRole("heading", { name: "Create account" })).toBeInTheDocument();
    expect(screen.queryByText("Please enter your email and password.")).not.toBeInTheDocument();
  });
});
